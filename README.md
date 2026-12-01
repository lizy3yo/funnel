# Compass AI: VSL funnel redesign

A mobile-first rebuild of the reference funnel ([britequant.com/q8dLy5](https://britequant.com/q8dLy5)) in plain **HTML, CSS and JavaScript**. It keeps the original journey (watch the video → unlock → qualify → register → thank-you call booking) and rebuilds every step for conversion, speed and trust.

- **Pages:** `index.html` (VSL + sign-up), `thank-you.html` (call booking), `legal.html` (the original funnel's policies)
- **Performance (Lighthouse, median of 3 runs):** VSL page **99 mobile / 100 desktop**, thank-you **100 / 100**. Full reports are in [`reports/`](reports/).
- **Size:** ~45 KB HTML with CSS inlined, 23 KB JavaScript, 25 KB font. The 344 KB preview clip loads only after the page is interactive.

---

## 1. Run it

```bash
npm install
npm run build        # → dist/
npm run serve        # http://localhost:5173 (brotli + production cache headers)
npm test             # API tests + browser QA (needs Chrome)
npm run lighthouse   # regenerates reports/
```

QA shortcuts (URL parameters):

| Parameter | What it does |
|---|---|
| `?unlock=1` | Skip the 8:36 gate (reviewers, retargeting traffic) |
| `?hl=no-time` · `no-experience` · `in-control` | Ad-matched headline variants |
| `?debug` | Logs every tracking event and the lead payload to the console |

**Deploy (Vercel):** import the repo. `vercel.json` already sets the build, the output folder and the cache/security headers. Then set `leadEndpoint: '/api/lead'` in `src/assets/js/config.js` and add the environment variables in section 5.

---

## 2. The original funnel, and what was wrong with it

| Original | Problem | Redesign |
|---|---|---|
| The first screen is a video with no headline | A stranger can't tell what it is or who it's for | Headline + highlighted hook + sub-headline above the video; passes the 6-point above-the-fold test at 375px |
| "ACCESS PENDING / WATCH TO UNLOCK" pill | Static; it doesn't show how close you are | **The button itself is the progress bar.** It fills as they watch and turns orange at 8:36 (66% of the video, inside the standard 60–80% VSL window) |
| "12 other people are watching right now" | A fake counter, which cold traffic and ad reviewers recognise | Removed. Proof is config-driven and real only (see CRO §3.6) |
| Fake "rapid" progress bar; seeking locked both ways | Can't rewind a 13-minute video | Fast-start bar (Vidalytics convention). **Rewind freely** (⟲10 s, restart) but **no skipping ahead** past the furthest point watched, the VSL standard. **"Continue watching"** on return |
| Page 1 (8:36 gate) → "Check availability" with invented spots → page 2 with another video and a 1:50 countdown → form | Two gates and a page load; fake scarcity | **One page:** after unlock, one click opens a two-step opt-in popup (2 tap questions → name + email → mobile). Capacity messaging only if real numbers are configured |
| 4 fields + phone on one screen, generic errors | Friction; bad numbers reach the call centre | Split into two short steps; inline validation; email typo fixer (gmial → gmail); per-country phone rules; AU mobiles must start with 04 |
| Thank-you page = video + confirm modal at 0:50 + calendar hold | Doesn't push the thing that actually makes money: an **answered call** | Confirm or fix the number, **"Save our number" contact card**, **"Call me now"** during call-centre hours, time-window booking, calendar invite. The 0:50 nudge is kept |
| Mux web component (~200 KB) + Alpine + 20 scripts | Heavy on slow phones | No framework. Self-hosted poster and 9 s preview clip; the HLS library loads only when someone taps for sound |
| `user-scalable=no` | Blocks pinch-zoom (accessibility) | Removed |

---

## 3. CRO strategy

The goal is the click. Everything on the page either keeps people watching or gets the button clicked.

1. **Above the fold (375 × 667 and larger):** a "sound on" note, the headline with the hook highlighted, the promise in bold, the video, **the button**, and three reassurances (free, no card, free setup call). Short phones (SE) hide the sub-headline so the button stays visible.
2. **One button, one label, everywhere:** "Get My Free Access" appears in the hero, under each section, in the final band, in the sticky mobile bar and in the desktop header. Before unlock, clicking it starts the video (it counts as a user tap) and shows the time left.
3. **The button as the goal-gradient:** a locked button that fills while you watch gives people a reason to keep watching. Unlocking is the page's one animated moment.
4. **Two-step opt-in:** the click is a small commitment, then two tap-only questions, then the form. The answers (experience, budget) go to the CRM so the call centre can prioritise. Progress bar, back button, nothing lost if the popup is closed.
5. **Message match:** each ad links with `?hl=<angle>`. The headline repeats that ad's hook before the first paint (preset text only, never text from the URL), and the angle is saved on the lead so angles can be compared in the CRM.
6. **Trust, honestly:** a risk warning in the footer, a "Can I lose money? Yes" FAQ, no invented testimonials, stars or counters.
   - `config.js → proof` drives a rating line (next to the button and the final submit) and named testimonial cards.
   - In demo mode the testimonial section shows three **sample** reviews (tagged "Sample", experience-based, no profit claims) so the client can see the finished look. Once `leadEndpoint` is set, only real ones show, or the section disappears.
7. **VSL funnel loop (Ad → Video → Form → Buyer, with retargeting and nurture):**
   - *Retargeting:* `VSL_Play`, `VSL_25/50/75/100`, `VSL_Unlocked`, `CTA_Click` and `Form_Abandon` go to the Meta pixel (no personal data), so the media buyer can build audiences like "watched 75%, no lead".
   - *Nurture:* a **partial lead** (name + email) is sent once after the details step (`partialEndpoint`), so email follow-up can start even if the visitor never gives a phone number. There's a consent line under the email field.
   - *Conversion:* the Lead event fires once (deduplicated on refresh) on the thank-you page **and** server-side through the Conversions API with the same `event_id`.
8. **Thank-you page = contact rate:** number confirmation, a save-contact card, "Call me now" (only inside `callHours`), a pre-selected time window (one-tap booking) and an `.ics` invite.

**Tests worth running (traffic, not code):** unlock time (8:36 vs ~6:00), the three headline angles, the button label ("Get My Free Access" vs "See If I Qualify"), and keeping vs dropping the budget question.

---

## 4. Design decisions

- **Palette (3-colour method):** navy (`#0A1F3D`) for finance trust; it also frames the video like a cinema screen. Cool off-white neutrals. **One orange accent (`#FF8A1F`), used only on the button and the hook.** Orange is navy's complementary colour, so the button is the most visible thing on the page. Navy text on orange measures about 7:1 contrast.
- **Type:** Sora (geometric sans, self-hosted variable woff2, 25 KB) for headlines; the system font for body text (zero cost). A metric-matched fallback stops the headline shifting when the font loads.
- **Layout:** the classic centred finance VSL with no navigation: headline → video → button. The page is laid out for 375px first; desktop sizes the video by viewport height so the button stays above the fold at 1440 × 900.
- **Avoiding "AI slop":** checked against [anthropics/skills `frontend-design`](https://github.com/anthropics/skills/tree/main/skills/frontend-design), [pbakaus/impeccable](https://github.com/pbakaus/impeccable), [heydamir/unslop](https://github.com/heydamir/unslop) and [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill). We have no gradient text, glass, blobs, grid overlays, emoji icons, mono labels, fade-up-on-everything, hype words or invented proof. The first concept (cream + serif + orange) was rejected for matching one of those defaults and replaced.
- **Motion:** transform/opacity only, `prefers-reduced-motion` respected. The authored moments are the button unlocking and the hook underline drawing once. The rest is feedback (pressed states, spinners).

---

## 5. Technical implementation

```
src/
  index.html, thank-you.html, legal.html
  assets/css/main.css            tokens, mobile-first, inlined at build
  assets/js/config.js            everything ops/media buyers change (video, unlock time, endpoints, proof, pixels)
  assets/js/index.js             unlock logic, CTA, popup flow, validation, submit, partial lead
  assets/js/thank-you.js         number edit, contact card, call booking, .ics, 0:50 nudge
  assets/js/lib/player.js        VSL player (preview loop, HLS on tap, resume, rewind/restart, no skipping ahead, fast-start bar)
  assets/js/lib/validate.js      phone rules for 29 countries, email typo fixer, names
  assets/js/lib/core.js          safe storage, click-ID capture, tracking bus (dataLayer + Meta), idle pixel loading
api/lead.mjs                     CRM forward + Meta Conversions API (hashed, deduplicated)
build.mjs · serve.mjs            esbuild bundle/minify, CSS inline, hashed file names, host headers
scripts/                         Lighthouse, screenshots, QA (puppeteer-core), API tests
```

**Performance techniques**
- LCP = the poster image: same-origin WebP (11–43 KB at 480/768/1280w), `srcset`, `preload` + `fetchpriority="high"`.
- CSS is inlined (no render-blocking request). One deferred ES module per page, content-hashed and cached for a year.
- Video: the self-hosted 9 s, 344 KB H.264 preview starts 3 s after load. It's skipped on Save-Data, 2G and reduced motion, and pauses when off-screen. The real video streams from Mux over HLS: native on Apple WebKit, `hls.light` everywhere else, *prefetched* while idle and *parsed* only on tap. `capLevelToPlayerSize` keeps phones on small renditions.
- No layout shift: fixed aspect ratios, metric-matched font fallback, headline variants applied before first paint, popup in the top layer.
- Third-party pixels load after the page is idle.

**Tracking and data**
- Click IDs/UTMs (`clickid, subid, clkid, p1–p5, utm_*, fbclid, gclid, ttclid, hl`) are captured once per session and sent with the lead **using the original funnel's field names** (`FirstName, LastName, Email, telephone, phone_e164, telephoneprefix, countryiso, tc, Description, Page, ClickID, subid, P1–P5`), so the CRM mapping doesn't change.
- Honeypot field + time-to-submit check. No CAPTCHA puzzle.
- `api/lead.mjs` environment variables: `CRM_URL`, `META_PIXEL_ID`, `META_CAPI_TOKEN`, optional `META_TEST_EVENT_CODE`, `META_API_VERSION`.

---

## 6. Performance reports

Lighthouse 13.6, production build served with brotli. **Mobile** = Moto G Power emulation, slow 4G, 4× CPU slowdown. Each row is the median of 3 runs.

| Page | Device | Perf | A11y | Best pr. | SEO | FCP | LCP | TBT | CLS | Speed Index | Weight |
|---|---|---|---|---|---|---|---|---|---|---|---|
| VSL | Mobile | **99** | 100 | 100 | 100 | 0.9 s | 1.8 s | 100 ms | 0.001 | 1.0 s | 510 KiB |
| VSL | Desktop | **100** | 100 | 100 | 100 | 0.2 s | 0.4 s | 0 ms | 0 | 0.5 s | 510 KiB |
| Thank-you | Mobile | **100** | 100 | 100 | 54* | 0.9 s | 0.9 s | 90 ms | 0 | 1.0 s | 184 KiB |
| Thank-you | Desktop | **100** | 100 | 100 | 54* | 0.2 s | 0.4 s | 0 ms | 0 | 0.3 s | 184 KiB |

\* The thank-you page is `noindex` on purpose: it's a post-conversion page.
Reports: [`reports/lighthouse-*.html`](reports/) (open in a browser) and `reports/summary.json`. This rebuild's first version scored 69 on mobile (TBT ~3.1 s, caused by non-composited CSS animations); fixing that brought it to 99.

Screenshots of every state (locked, watching, unlocked, each popup step, thank-you, proof, 320/360/390px, desktop) are in [`reports/screens/`](reports/screens/).

---

## 7. Before going live: placeholders to replace

| Item | Where |
|---|---|
| Call-centre caller ID (currently `+61 491 570 156`, an ACMA-reserved *fictional* number) | `config.js → thankYou.callerNumber` |
| Lead / partial-lead / call-hold endpoints | `config.js → leadEndpoint, partialEndpoint, holdEndpoint` |
| Real rating and testimonials (the three "Sample" reviews are demo-only and never render once `leadEndpoint` is set) | `config.js → proof` |
| Real onboarding capacity, if scarcity is used | `config.js → availability` |
| Meta pixel / GTM IDs | `config.js → pixels` |
| Legal text: copied verbatim from the original funnel. It still says "The System" / prospheregen.com, has an unfilled **"[Your Country/State]"** in Governing Law, and its Cookie Policy promises a consent banner the original funnel doesn't show | `legal.html` (needs the client's compliance team) |
| Financial-advertising review (ASIC RG 234) and a consent banner if any EU traffic | Compliance |

---

## 8. Time spent, AI tools and workflow

**Time:** about **1 h 35 min** of working session (20:36–22:11, 1 Dec 2026). That includes a full visual redesign after the first concept was rejected, and about ten rounds of client-style feedback (mobile polish, video controls, sample proof, legal text).

**Tools:** Claude Code (Claude Opus 5.5) in the Claude desktop app did the analysis, design, code, tests and reports, directed and reviewed throughout. Specifically:

| Step | Tool | What it did |
|---|---|---|
| Reverse-engineer the original | Claude's built-in browser + page JS inspection | Read the Alpine/Livewire state, `funnel-settings.js` (unlock timings 516 s / 110 s / 50 s, Mux IDs, hold endpoint), the registration form's hidden fields, and the legal pages |
| Research | Web search; GitHub repos | VSL principles (60–80% CTA reveal, retargeting/nurture loop, Vidalytics player conventions), fintech trust patterns; the four anti-slop rule sets above |
| Design rules | [lizy3yo/AI-Skill](https://github.com/lizy3yo/AI-Skill) skills: `landing-pages-cro`, `design-system`, `ui-ux-design` | Above-the-fold test, one-CTA rule, 3-colour palette method, the template-trait checklist, "never invent proof" |
| Media | `ffmpeg-static` | Cut the 9 s preview clip and WebP posters from the real VSL stream |
| Build | esbuild | Bundling, minifying, CSS inlining, hashed file names |
| QA | puppeteer-core + Chrome, Lighthouse | Every funnel state at 320/360/390/1440 px, overlap/overflow assertions, sample-proof injection, timezone tests for "Call me now", 12 Lighthouse runs |
| Backend | Node test harness | 5 offline tests for `api/lead.mjs` (CRM forward, hashing, dedupe, failure paths, honeypot) |

**How I worked:**
1. Study the original live.
2. Build a v1.
3. Measure it: v1's TBT problem was traced to non-composited CSS animations, and mobile went from 69 to 99.
4. Take feedback ("looks like AI slop", "make it a real VSL", "show How it works and testimonials", "fix mobile").
5. Research the standard behind each piece of feedback.
6. Change only what was asked, then re-verify in a real browser and re-run the reports.
