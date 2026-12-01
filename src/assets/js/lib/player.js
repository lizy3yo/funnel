import { CONFIG } from '../config.js';
import { local, fmtTime, injectScript, prefetch, onEngage, reducedMotion, track } from './core.js';

/**
 * Lightweight VSL player.
 *  - First paint: a self-hosted WebP poster (the LCP element). Zero JS needed to see it.
 *  - After load + idle: a 9s self-hosted MP4 plays muted on loop (motion grabs attention, ~380 KB, no library).
 *    Skipped on Save-Data / 2G / reduced-motion.
 *  - On tap: the real video streams from Mux over HLS (native on iOS/Safari, hls.js light elsewhere — fetched
 *    on demand, prefetched while idle so the tap feels instant).
 *  - Rewind freely (back 10s / restart), but no skipping ahead past the furthest point watched (VSL rule);
 *    position is saved so returning visitors get "Continue watching".
 */
export function createPlayer(root, opts = {}) {
  const o = {
    playbackId: CONFIG.video.playbackId,
    previewSrc: CONFIG.video.previewSrc,
    duration: CONFIG.video.duration,
    storageKey: 'cai_vsl',
    lockSeek: true,
    progressCurve: 0.6,
    onTime: () => {},
    onEnded: () => {},
    ...opts,
  };

  const $ = (s) => root.querySelector(s);
  const video = $('video');
  const coverMain = $('[data-cover-main]');
  const coverAlt = $('[data-cover-alt]');
  const title = $('[data-cover-title]');
  const sub = $('[data-cover-sub]');
  const toggleBtn = $('[data-toggle]');
  const fsBtn = $('[data-fs]');

  let mainStarted = false;
  let mainReady = false;
  let lastValid = 0;
  let lastSave = 0;
  let hls = null;
  const saved = local.get(o.storageKey) || { t: 0 };
  const resumeFrom = saved.t > 5 && !saved.done ? saved.t : 0;
  let maxWatched = Math.max(saved.max || 0, resumeFrom); // furthest point reached (rewinding never lowers it)
  const rewindBtn = $('[data-rewind]');
  const restartBtn = $('[data-restart]');

  const duration = () => (Number.isFinite(video.duration) && video.duration > 0 ? video.duration : o.duration);

  function setState(state, t, s) {
    root.dataset.state = state;
    if (t != null) title.textContent = t;
    if (s != null) sub.textContent = s;
  }

  /* ---------- Initial state ---------- */
  if (resumeFrom) {
    setState('resume', 'Continue watching', `You stopped at ${fmtTime(resumeFrom)}`);
    coverAlt.hidden = false;
  } else {
    setState('idle', opts.idleTitle || 'Click to watch with sound', opts.idleSub || `${Math.round(o.duration / 60)}-minute video`);
  }

  /* ---------- Muted preview loop ---------- */
  const conn = navigator.connection || {};
  const allowPreview = o.previewSrc && !conn.saveData && !/2g/.test(conn.effectiveType || '') && !reducedMotion();

  // Starts on first engagement (or after 6s), never during page load: the poster is already on screen,
  // and decoding video while the page loads is what blocks slow phones.
  if (allowPreview && !resumeFrom) {
    onEngage(() => {
      if (mainStarted) return;
      video.muted = true;
      video.loop = true;
      video.src = o.previewSrc;
      const p = video.play();
      if (p) p.then(() => {
        if (mainStarted) return;
        root.classList.add('is-preview');
        setState('preview', opts.previewTitle || 'Your video is playing', 'Click to turn on sound');
      }).catch(() => {});
      // Pause the loop when it scrolls off screen — saves battery & CPU.
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(([e]) => {
          if (mainStarted) return;
          if (e.isIntersecting) video.play().catch(() => {});
          else video.pause();
        }, { threshold: 0.2 }).observe(root);
      }
    }, 6000);
  }
  // Native HLS only on Apple WebKit (iOS/iPadOS/macOS Safari): it's the most reliable there and lets play()
  // run synchronously inside the tap. Some Chromium builds answer "maybe" to canPlayType but can't play it.
  const isAppleWebKit = /iP(hone|ad|od)/.test(navigator.userAgent) || (/^((?!chrome|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent));
  const hasMSE = !!(window.MediaSource || window.ManagedMediaSource);
  const useNative = (isAppleWebKit || !hasMSE) && !!video.canPlayType('application/vnd.apple.mpegurl');
  // Warm the HLS library in the HTTP cache (no parse cost) so the tap → sound is instant.
  if (!useNative) onEngage(() => setTimeout(() => prefetch(CONFIG.video.hlsLib), 1500), 8000);

  /* ---------- Main video ---------- */
  async function startMain(from = 0) {
    if (mainStarted) return;
    mainStarted = true;
    root.classList.remove('is-preview');
    root.classList.add('is-main');
    setState('loading');
    lastValid = from;

    // Must stay synchronous inside the tap for iOS to allow sound.
    video.pause();
    video.loop = false;
    video.muted = false;
    const url = `https://stream.mux.com/${o.playbackId}.m3u8`;

    try {
      if (useNative) {
        video.src = url;
        if (from) video.addEventListener('loadedmetadata', () => { video.currentTime = from; }, { once: true });
        await playWithFallback();
      } else {
        video.removeAttribute('src');
        video.load();
        await injectScript(CONFIG.video.hlsLib);
        if (!window.Hls.isSupported()) throw new Error('hls unsupported');
        hls = new window.Hls({ startPosition: from || -1, capLevelToPlayerSize: true, maxBufferLength: 20, startFragPrefetch: true });
        hls.loadSource(url);
        hls.attachMedia(video);
        hls.on(window.Hls.Events.ERROR, (_, d) => {
          if (!d.fatal) return;
          if (d.type === window.Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad();
          else if (d.type === window.Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
          else setState('error', 'Video unavailable', 'Check your connection and tap to retry');
        });
        await new Promise((r) => hls.once(window.Hls.Events.MANIFEST_PARSED, r));
        await playWithFallback();
      }
    } catch {
      setState('error', 'Couldn’t start the video', 'Tap to try again');
      mainStarted = false;
      root.classList.remove('is-main');
      return;
    }
    track('vsl_play', { from: Math.round(from) });
  }

  async function playWithFallback() {
    try {
      await video.play();
    } catch (err) {
      // Browser refused audible playback → play muted and ask for one more tap.
      video.muted = true;
      await video.play();
      setState('muted', 'Your video is playing', 'Click to turn on sound');
    }
  }

  coverMain.addEventListener('click', () => {
    if (!mainStarted) return startMain(root.dataset.state === 'resume' ? resumeFrom : 0);
    const s = root.dataset.state;
    if (s === 'muted') { video.muted = false; setState('playing'); return; }
    if (s === 'ended') { lastValid = 0; video.currentTime = 0; video.play(); return; }
    if (s === 'error' && hls) { hls.startLoad(); video.play().catch(() => {}); return; }
    togglePlay();
  });
  coverAlt.addEventListener('click', (e) => {
    e.stopPropagation();
    coverAlt.hidden = true;
    local.set(o.storageKey, { t: 0, max: maxWatched });
    startMain(0);
  });

  function togglePlay() {
    if (!mainReady) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }
  toggleBtn.addEventListener('click', togglePlay);
  video.addEventListener('click', togglePlay);

  fsBtn.addEventListener('click', () => {
    const el = root;
    if (document.fullscreenElement) return document.exitFullscreen();
    if (el.requestFullscreen) el.requestFullscreen().catch(() => video.webkitEnterFullscreen?.());
    else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
  });

  /* ---------- Events ---------- */
  video.addEventListener('playing', () => {
    if (!mainStarted) return;
    mainReady = true;
    coverAlt.hidden = true;
    if (root.dataset.state !== 'muted') setState('playing');
    toggleBtn.setAttribute('aria-label', 'Pause');
    root.classList.remove('is-paused');
  });
  video.addEventListener('waiting', () => { if (mainStarted && mainReady) root.classList.add('is-buffering'); });
  video.addEventListener('canplay', () => root.classList.remove('is-buffering'));
  video.addEventListener('pause', () => {
    if (!mainStarted || video.ended || !mainReady) return;
    toggleBtn.setAttribute('aria-label', 'Play');
    root.classList.add('is-paused');
    setState('paused', 'Paused', opts.pausedSub ? opts.pausedSub(video.currentTime) : `Tap to keep watching from ${fmtTime(video.currentTime)}`);
  });

  // VSL seeking rule (Vidalytics-style): rewind freely, but never skip ahead past the furthest point watched.
  video.addEventListener('seeking', () => {
    if (!mainStarted || !o.lockSeek) return;
    if (video.currentTime > maxWatched + 1) video.currentTime = Math.min(lastValid, maxWatched);
  });
  video.addEventListener('seeked', () => { if (mainStarted && video.currentTime <= maxWatched + 1) lastValid = video.currentTime; });

  // Back 10 seconds / restart from the beginning
  const seekTo = (t) => {
    if (!mainReady) return;
    lastValid = Math.max(0, t);
    video.currentTime = lastValid;
    if (video.paused) video.play().catch(() => {});
    track('vsl_rewind', { to: Math.round(lastValid) });
  };
  rewindBtn?.addEventListener('click', () => seekTo(video.currentTime - 10));
  restartBtn?.addEventListener('click', () => seekTo(0));

  const milestones = new Set();
  video.addEventListener('timeupdate', () => {
    if (!mainStarted) return;
    const t = video.currentTime;
    if (!video.seeking && t <= maxWatched + 2.5) {
      lastValid = t;
      if (t > maxWatched) maxWatched = t;
    }
    const d = duration();
    // Fast-start progress bar (Vidalytics convention): moves quicker early on so a long video feels shorter.
    root.style.setProperty('--progress', Math.min(1, Math.pow(t / d, o.progressCurve)).toFixed(4));

    if (Math.abs(t - lastSave) > 3) { lastSave = t; local.set(o.storageKey, { t, max: maxWatched }); }
    [25, 50, 75].forEach((m) => {
      if (!milestones.has(m) && t / d >= m / 100) { milestones.add(m); track('vsl_progress', { percent: m }); }
    });
    o.onTime(t, d, maxWatched);
  });

  video.addEventListener('ended', () => {
    if (!mainStarted) return;
    local.set(o.storageKey, { t: 0, done: true, max: duration() });
    setState('ended', 'Watch again', 'Tap to replay from the start');
    track('vsl_complete');
    o.onEnded();
  });

  return {
    video,
    get started() { return mainStarted; },
    get currentTime() { return mainStarted ? video.currentTime : (resumeFrom || 0); },
    resumeFrom,
    get maxWatched() { return maxWatched; },
  };
}
