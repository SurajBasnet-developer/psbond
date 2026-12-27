# BiggerBody — Train · Meditate · Grow 💪❤️

A premium, offline-first **Progressive Web App** for daily fitness, meditation, motivation and mind-care — for both men and women. No database, no backend: everything runs on-device.

**Developed by Suraj Basnet** · Made with ❤️

## ✨ What's inside

| Section | Highlights |
|---|---|
| 💪 **Build & Power (Men)** | Biceps, triceps, shoulders, chest, back, legs, core & full-body programs with animated male coach |
| 🌸 **Slim & Glow (Women)** | Slim-down, core & waist, glutes, arms, flexibility — beginner-friendly with female coach |
| 🧘 **Mind Studio** | Guided meditations, breathwork (4-7-8, box), sleep sounds, SOS calm for anxiety & heavy days, plus **Morning Mantra & Japa Mala** with built-in offline audio recitation (tap a mantra to hear it, slow/fast voice, 1×/3×/∞ loop) |
| 🕉️ **Hindu Books** | A free scripture library — **Bhagavad Gita (18 chapters), Hanuman Chalisa (full), Rudrashtakam, Devi hymns, Vedas, Upanishad wisdom, daily shlokas & purana stories** — bundled offline with a shloka-of-the-day, **built-in mantra audio recitation** (play/pause, speed, 1×/3×/∞ japa loop, mantra-only or mantra + meaning, tap any verse to listen from there — device voices, fully offline), reader with font control, save-shelf & reading progress |
| 🎖️ **Section Officer (Lok Sewa)** | A full **शाखा अधिकृत prep hub** for the Nepal PSC exam — official 2081 syllabus tracker (AAT + 3 papers + final stage) with a completion ring, **preparing-days counter & study-hour logger**, **max→min hour plans** (3h/6h/10h day-plans with ~months-to-ready math), **occupation-based smart scheduler** (pick teacher / office / bank / assistant… → a live study day built around your working hours, with a 24h timeline, NOW-block tracker & बिदा full-power mode), **daily discipline checklist** (+XP & confetti), **20 world-class study-technique cards** (80/20, Pomodoro, Feynman, Active Recall, Memory Palace… with theory, steps & mastery XP in a banking-style animated grid), officer motivation & affirmations, answer-writing counter, and a strategy vault (answer formula, 1-2-4-7 revision, IT test, interview) |
| 📝 **Answer Sheets** | A complete **offline grading studio** for teachers — student & exam details, unlimited question-wise max/obtained marks with Enter-to-add rows, live totals, percentage, GPA, grade & pass/fail, many sheets with undo/redo, autosave to IndexedDB, analytics (trends, grade split, class & subject summaries), custom grading systems, school profile & logo, print-ready A4, real PDF & Excel (.xlsx) & CSV exports, JSON backup/restore & CSV import |
| 💃 **Dance** | Dance cardio programs + a live **beat engine** (house / lo-fi / afro) with tempo control |
| 💫 **Motivation** | Daily quotes (free APIs + offline fallback), affirmation board, shareable vibes |
| 📰 **News** | Read the real portals inside the app — **Onlinekhabar, eKantipur, Gorkhapatra, Shilapatra** — plus a headlines wire with a full **in-app reader** (font-size control, save-offline, share) |
| 💞 **Care** | Daily relationship wisdom (bonding, loyalty, communication) + gratitude journal |
| 📊 **Progress** | 14-day charts, streak calendar, XP levels, 12 achievements, water tracker, BMI, data export |
| 📚 **Library** | 55+ exercises, searchable, with a custom plan builder & shuffle generator |
| 🏠 **GharGym** | 25 strength moves with household kit — water bottles, gagri, rice sacks (bhaari), bricks, towels, stairs |
| 🙏 **Fast & Fest** | Shrawan Sombar & Sankranti auto-tracked from the BS calendar, weekly fast reminders, fasting-safe sessions + Teej/Dashain/Tihar/Chhath day guides |
| 🌤️ **Weather-Smart Days** | Free Open-Meteo sky for 14 Nepali cities or your GPS point — live temp, sunrise/sunset, 3-day forecast & smart tips (heat, rain, storm, fog, cold); on hot days the water goal automatically rises 8 → 10 glasses. Cached on-device, works offline |

### Premium features included (32)
Animated male & female coaches · smart interval timer with voice cues & beeps · full offline mode · generated soundscapes (rain, ocean, om, bowl, night — zero downloads) · breathing trainer · SOS grounding · dance beat engine · mind-care routines · analytics & streaks · achievements · XP levels · daily challenges · hydration tracker · BMI calculator · custom workouts · unlimited library · shuffle generator · relationship wisdom · gratitude journal · sleep sounds · screen wake-lock · haptics · installable app with splash screen · dark & light themes · data export · GharGym (household equipment workouts) · fast & festival mode · **live news reader** · **offline pedometer** · **Hindu books library & Mind Studio mantra audio** · **date in notifications** · **weather-smart days** · **Section Officer (Lok Sewa) prep hub**.

### 📅 Date, always in sight (Android · iOS)
- A slim **date strip is pinned at the top of every screen** — today's Bikram Sambat (Nepali) date, the English date, and today's festival (if any), refreshed right after midnight and on each app reopen.
- **Daily date notification** (Settings → *Date notice — Android & iOS*): pick a time and BiggerBody puts today's full date in your device's notification shade — Android out of the box; iOS 16.4+ once the app is added to the Home Screen. Fired on-device from the same offline calendar — no server, no cost.

### 🌤️ Weather-smart days
- A **Today's sky card on Home**: live temperature & condition from the free **Open-Meteo** API (no key, no account), sunrise/sunset chips, smart advice lines (heat, rain, thunderstorm, fog, cold mornings) and a 3-day mini forecast with a one-tap refresh.
- **Animated sky scenes, zero images**: pure-CSS weather art that matches the live sky — a pulsing sun with rotating rays, a moon with twinkling stars, drifting clouds, falling rain, a blinking lightning bolt, swaying snow and rolling fog (both in the big scene and as tiny animated icons in the 3-day chips).
- **Hydration that follows the sky**: when it is 28 °C or hotter, the daily water goal automatically moves from **8 to 10 glasses** on Home and in Progress — with a small "hot day" hint. Turn it off in Settings → *Weather*.
- **Your place**: pick one of 14 Nepali cities or tap *Use my location* for GPS. The last sky is cached on-device (plus a service-worker cache), so the card still paints offline with your last good weather.

### 📝 Answer Sheets — offline grading studio
- **Built for the classroom**: create as many student sheets as you need. Each keeps student name, roll no, class, section, subject, exam name, date, full marks, pass marks, teacher remarks and unlimited question rows (max marks + obtained marks).
- **Fast Enter flow**: type a question's max marks, press Enter, type obtained marks, press Enter — a fresh blank question row appears and takes focus. New sheets carry over exam details and question max marks for the next student.
- **Live grading**: totals, full marks, percentage, grade, GPA, remaining marks, progress and pass/fail update as you type. Marks over the allocated max are clamped with a clear warning; decimals are sanitised to 2 places and negative values rejected.
- **Smart full marks**: full marks automatically sums question max marks when allocations exist; clear allocations to type a manual full marks value. Pass marks are validated against the effective full marks.
- **Many sheets, safely**: search, sort, duplicate, delete, Clear All with confirmation, per-sheet undo/redo, plus autosave to IndexedDB with a synchronous localStorage recovery journal and flush on page hide — reloads never lose your place.
- **Analytics dashboard**: KPI overview, marks history trend, pass/fail split, grade distribution, score buckets, class-wise & subject-wise summaries, top performers and an all-sheets results table — filterable by class, subject, exam, status and text.
- **School identity & grading**: set school name and teacher name and upload a logo (stored locally); manage multiple grading systems (Letter, GPA 4.0, Descriptive, Division or your own bands) and switch the active scale instantly.
- **Print & export, fully offline**: print-ready A4 layout, real multi-page PDF (canvas-rendered, hand-built PDF 1.44), real Excel `.xlsx` workbooks, CSV exports, JSON backup/restore (merge or replace) and CSV import with preview — no CDN, no libraries, no network.
- **Keyboard shortcuts**: Enter advances mark fields / adds a row; Ctrl+Enter adds a question; Ctrl+Z undo, Ctrl+Y / Ctrl+Shift+Z redo; Ctrl+S save now; Ctrl+P print; Alt+N new sheet; Alt+D duplicate; `/` focus search; `?` shortcut list; Esc closes modals/drawer.
- **Dark & light themes**, responsive layout (sheet list becomes a drawer on small screens, two-column workspace on desktop) and नेपाली UI labels for the section.

### 📣 Announcements (admin, no server)
- A **hidden admin panel** opens only at the unique secret link baked into the code (`src/data/notices.js` → `ADMIN_ROUTE`). No menu entry, no database, no server.
- Workflow: compose → 👁 preview on your own device → 📋 copy the generated snippet → paste it inside `NOTICES` in `src/data/notices.js` → rebuild. The code itself is the database.
- Users get a **beautiful themed card on top of Home** (info / new-feature / important / maker-love styles, date window, optional CTA button) plus a **one-time device notification** per notice on first open.

## 🚀 Run it

```bash
npm install
npm run dev        # development
npm run build      # production build (dist/)
npm run preview    # serve the production build
```

## 📱 Install as an app

- **Android / Chrome / Edge:** open the site → "Install app" button (or install icon in the address bar)
- **iOS / Safari:** Share → **Add to Home Screen**
- **Desktop:** install icon in the browser address bar

Once installed it runs full-screen with a splash screen and works **completely offline** (service worker precaches everything).

## 🛠 Tech

- [Vite](https://vitejs.dev/) + vanilla JS (fast, no framework bloat)
- [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) (Workbox service worker + web manifest)
- News: live RSS + Google-News wires fetched via a resilient CORS proxy chain, parsed with DOMParser; article extraction via reader services; feed & image responses cached by the service worker
- Hand-built animated SVG coaches (requestAnimationFrame, joint-based transforms)
- Web Audio API for beeps, voice cues, soundscapes and the dance beat engine
- localStorage for all progress — no database needed; **Answer Sheets** additionally stores its sheets, profile and grading systems in IndexedDB with a synchronous localStorage recovery journal for crash-safe offline autosave
