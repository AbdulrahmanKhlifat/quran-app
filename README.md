<div align="center">
  <img src="./assets/icon.png" alt="Atqin Logo" width="120" style="border-radius: 24px;" />
  <h1>أتقن (Atqin) — Quran Memorization & Mastery Tracker</h1>
  <p>
    <strong>An offline-first Progressive Web App (PWA) for tracking, testing, and retaining Quran memorization using a hybrid Surah/Page model and weighted spaced repetition.</strong>
  </p>
  <p>
    <a href="https://abdulrahmankhlifat.github.io/quran-app/"><strong>🚀 Try the Live Demo</strong></a>
    ·
    <a href="#key-features">Features</a>
    ·
    <a href="#engineering--architecture-decisions">Architecture</a>
    ·
    <a href="#installation-pwa">Install as App</a>
  </p>
</div>

---

## Why I Built This

Most Quran memorization trackers force an awkward trade-off:
- **Surah-only trackers** are too coarse—marking a 48-page Surah like *Al-Baqarah* as "memorized" hides which exact pages are weak or forgotten.
- **Page-only spreadsheets** are tedious to maintain and don't show progress by Surah or Juz.

While memorizing and reviewing over 110 Surahs, I needed a fast, distraction-free mobile tool that gives a **bird's-eye view by Surah/Juz** while allowing **page-level mastery grading and ayah-level error bookmarking**—without accounts, ads, or server lock-in.

---

## Key Features

- **Hybrid Tracking System (114 Surahs × 604 Pages):** Browse by Surah or Juz with weighted mastery scores (`Mastered`, `Shaky`, `Weak`, `Unmemorized`), then tap any unit to paint page statuses quickly or inspect individual pages.
- **Built-in Mushaf Reader & Ayah Bookmarks:** Read any of the 604 Madinah Mushaf pages in Uthmani script, toggle **Test/Masking Mode** (tap-to-reveal ayahs), and bookmark specific ayahs by mistake type (*Hesitation/Forgetting*, *Mutashabihat*, *Tajweed/Tashkeel*, *Ayah Start*).
- **Smart Daily Review Queue (`ورد اليوم`):** Automatically prioritizes pages based on weakness, bookmarked ayahs, and time decay (configurable stale threshold, default 30 days) with a daily page goal tracker.
- **Weighted Smart Examiner (`المُمتحِن الذكي`):** Probabilistic random testing that weights weak, shaky, bookmarked, and overdue pages higher—breaking the illusion of mastery.
- **Mutashabihat (Similar Verses) Manager:** Bidirectional page-to-page linking, a curated library of 30 common similar passages, an offline text parser, and optional client-side PDF/image extraction via Gemini API (Bring Your Own Key).
- **Safe Visitor Demo Mode & Quick-Fill Presets:** First-time visitors can explore the app with sample data that never touches their own, or mark a whole range of Surahs as memorized in one tap.

---

## Engineering & Architecture Decisions

- Plain HTML, CSS and JavaScript. No build step, no framework, no dependencies.
- All progress lives in `localStorage` on the device. Backups are JSON files; imported files are validated field by field.
- A service worker caches the app shell and fonts. **Raise `CACHE_NAME` in `sw.js` with every release**, or installed apps keep the old version.
- Page text is stored after it is first opened. Audio, tafsir and pages never opened before need a connection.

Run locally: `python3 -m http.server`. Run the tests: `node --test tests/`.

## Installation (PWA)

Open the [live demo](https://abdulrahmankhlifat.github.io/quran-app/) and choose **Install app** (Android/desktop) or **Share → Add to Home Screen** (iPhone).

## Sources & Rights

See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
