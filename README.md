# ChordStage 🎸

A free, mobile-friendly, **local-first, installable chord book** for stage performers.

## What's included in the base version

- Song library: add, search, edit, delete, and save chords and lyrics.
- Chords typed as `[C]`, `[Am]`, `[F#m7]` or `[D/F#]` above the following words.
- Instant chord transposition, including slash-chord bass notes, plus adjustable font size.
- Distraction-reduced stage view with optional fullscreen and screen wake lock.
- Auto-scroll by pixels/second or by song BPM × pixels/beat.
- Audio files saved locally using IndexedDB (device storage permitting).
- Play-along: audio transport, seek controls, live current chord, next chord and countdown.
- Timeline corrections: edit chord symbols and start times; tap cues to seek playback.
- Experimental **major/minor triad** chord estimator running in the browser. Not reliable enough for unreviewed live use.
- Offline app-shell cache with a service worker; works after the first online load on HTTPS.
- JSON export/restore of charts and timing cues **without audio**.


## Chord Composer (v0.2)

In **Add new song**, choose **Chord Composer** to create a bar-by-bar arrangement without typing chord symbols. Set the song name, optional artist, key, scale (major, natural minor, harmonic minor, melodic minor ascending), time signature and tempo. The scale-aware keypad offers correctly spelled diatonic triads; select a bar and tap to insert chords. Select an inserted chord to modify it with **Major, Minor, 7, m7, Major 7, Add9, Aug, Dim, Sus2, Sus4, 6, 9, or 13**. Custom chords can be typed outside the selected scale.

Bar symbols: `|` adds the next bar, `||` marks a phrase end, `|:` starts a repeated section, `:|` ends it, `%` is a one-bar repeat sign, `/` a beat slash and `—` a held/empty token. **This is chord chart notation, not staff notation or a beat-accurate arranger**; tapping a chord adds it to the selected bar in sequence without automatically counting beats. Existing chord sheets can still be typed using the original free-text editor. New composer arrangements save to local storage, display in Stage View, transpose, and are included in JSON backups along with time signature and bar structures. Audio remains separate.

**Testing:** `node tests/composer.test.cjs` validates C major, A natural/harmonic minor, C# major spelling, chord qualities, custom chords and chart formatting. Run a device test before relying on the new editor live.


## Section-based chart building (v0.3)

**Add new song** now opens **Chord Composer** directly. Enter the song details, select the key/scale, choose a section preset (Intro, Verse 1–4, Pre-Chorus, Chorus, Post-Chorus, Bridge, Instrumental, Solo, Interlude, Breakdown, Outro, Ending), or choose **Type… (custom heading)** to supply your own section name.

Tap **Add section**, select any section/bar, and tap a scale chord to insert it instantly. Bar controls, chord variations and out-of-scale custom chords are still available. You can rename, reorder, or remove sections independently. A song may contain multiple ordered sections, each with its own bars. The resulting standard chord-marked sheet is rendered in Stage View and transposes like existing charts. The structured section data is saved offline and included in the JSON backup (audio excluded).

Existing one-section v0.2 compositions are upgraded in memory when opened and preserved when resaved. Previously stored free-text song charts remain supported via the legacy editor; the free-text editor is no longer the primary new-song flow. This is a **chord chart editor**, not full rhythmic notation or lyrics transcription.

Run `node tests/composer.test.cjs` to test legacy conversion, section names, chart serialization and scale-chord generation.


## ChordStage v0.4 — approved chord-composer test layout

The Composer now puts **Chart Preview** and section tabs at the top, followed by matching outlined **Add Section** and **Next Line** buttons. The selected-scale chord keypad, chord variations, notation buttons, and custom-chord field follow below. **Save** spans the bottom of the composer. Tap Add Section to choose a named or custom section, then tap Create Section. The full section/bar editor stays available under **Edit bars, rename and reorder sections**.

**Next Line** creates a new empty bar on a fresh displayed line within the current section; it does not start a new section or introduce untracked free text. Bars and line breaks are retained as structured composition version 3 data. Older version 2 arrangements are automatically displayed using their original one-bar-per-line format; JSON exports include these markers.

**Chord Sound (Preview)** uses offline browser Web Audio synthesis. Tap any selected-scale chord or enter a supported custom chord to hear an approximate piano, electric piano, or plucked guitar-style chord while adding it. The switch, instrument and volume preferences are saved locally. This is **not a sampled guitar library**; certain unusual chord symbols will be stored but may not make a preview sound. Playback is limited to the composer, not Stage View, and mobile browser sound requires a user gesture. Preview sound defaults to On in the composer and can be switched Off.

**Tests:** `node tests/composer.test.cjs`, `node tests/chord-sound.test.cjs`, and `node tests/analyzer.test.cjs`. The final touch, Android install, and audible preview require real-device testing.


## Vocalist Lyrics Library (v0.8)

The sidebar now has two separate library filters: **Chords** and **Lyrics**. Existing chord arrangements stay in the Chords library. Switch to **Lyrics → Add lyrics song** to create a singer-friendly lyric sheet without chord notation.

- Enter song name, artist and optional BPM.
- **Paste** lyrics that you have permission to use, or type them directly into editable sections. Your own line breaks are preserved.
- Add custom or preset sections such as Verse 1, Verse 2, Pre-Chorus, Chorus, Bridge or Outro. Rename section headings, duplicate choruses and move sections up/down to create your preferred performance order.
- Save and search lyric songs locally. Reopen a lyric song and press **Edit** to change it. Delete unwanted lyric songs from the editor.
- **Stage View** renders high-contrast, clean, chord-free lyrics with the existing text-size controls, manual scrolling, and auto-scroll (including the BPM/px-per-beat mode).
- Export/restore now preserves `kind:'lyrics'` and `lyricSections` with their order and line breaks; recordings still are not included. Previous chord songs and old JSON backups remain compatible.

**Copyright note:** The app does not automatically fetch lyrics from websites. Paste only lyrics that you have rights or permission to use, especially if you intend to publish or distribute a library. Storage is device-local; back up your songs before clearing site data or uninstalling.

Run `node tests/lyrics.test.cjs` for lyrics ordering, formatting and reading-mode rendering tests.

## What's not included yet

- **Automatic lyrics transcription**: requires a speech recognition model or service; no transcription happens in v0.1.
- Analysis of advanced chord qualities: seventh, suspended, diminished, etc. The estimator outputs only major/minor triads.
- Cloud sync, shared libraries, streaming music, or multi-device synchronization.
- Guaranteed chord accuracy. Always review chord and timing estimates manually.

## Run

1. Create a **new** GitHub repository named `chordstage-app` (keep it separate from other website projects).
2. Upload the **contents** of this folder, including hidden `.nojekyll` and `icons/`.
3. In your repository go to **Settings → Pages → Deploy from a branch → `main` → `/ (root)` → Save**.
4. Open the Pages URL over HTTPS and try it on your phone.
5. In Android Chrome choose **⋮ → Add to Home screen → Install app** (wording differs by device). If installation isn't offered, use the browser shortcut option.

To test locally with service workers, use a local HTTP server (e.g. `python -m http.server 8000`) and open `http://localhost:8000`. Directly opening `index.html` with `file://` won't provide all PWA features.

## How to create a chart

```text
Verse 1:
[C]Sing the first [G]line
[Am]And the next [F]line

Chorus:
[F]Go where the [C]music leads
[G]We can start a[C]gain
```

## Storage and privacy

Charts and uploaded recordings stay in the browser's IndexedDB on the current device. Audio analysis also happens locally. If you clear site data, use private browsing, uninstall in a way that deletes site data, or exceed the browser's storage limits, **songs or recordings may be lost**. Back up your charts regularly and keep original copies of recordings separately. Exported JSON files do NOT contain audio. This app currently needs no sign-in, ads, server, account, API key or recurring hosting charge for a noncommercial prototype.

Do not upload recordings you lack rights to share or distribute. Store private audio only on your own device.

## Technical stack

Vanilla HTML + CSS + JavaScript, IndexedDB, Web Audio API, Service Worker and Web App Manifest. No npm or server required for this first version. Source files can be hosted as static files on GitHub Pages for testing. For a monetized production service, select hosting with terms suited to commercial use.

## Development priorities

1. Test on real Android devices, including airplane mode and very large charts.
2. Improve chord analysis using harmonic/percussive separation, bass tracking, key constraints, onset detection and beat quantization; allow tuning of analyzer sensitivity.
3. Add optional on-device Whisper-based lyric transcription with appropriate memory/storage notices, language selection and a fallback service only if the user opts in.
4. Export/import playable setlists and make multi-device backups safer.

License: currently no license is granted to reuse or redistribute this code beyond rights of the repository owner.

## Setlists (v0.10)

The **Setlists** option appears directly underneath the Chords and Lyrics library buttons. Create as many named setlists as you need (up to 500 locally), add optional details (event, venue, performance notes), and choose songs from both existing libraries.

- Search available songs by name or artist, or filter the picker to **All songs**, **Chords**, or **Lyrics**.
- Tap **+ Add** to put a song into the current setlist. Each tap appends it; repeated song entries are allowed for encores and reprises.
- Move entries up/down, or remove them without deleting the original song. Edit, rename or delete the setlist later.
- Open a setlist to see its numbered playing order and open any saved song in its normal Chord Sheet or Lyrics reader.
- If a song is absent from this device or was deleted, the setlist displays an **Unavailable song** placeholder instead of crashing.
- Setlists use a separate `setlists` IndexedDB store (database schema upgraded to version 2 without clearing songs/audio).
- Export Backup includes songs, lyric sections and setlists. Restore merges them by ID and warns before replacing matching items. Recordings are excluded.

**Important:** Setlists are stored locally on each device and are **not automatically synced** between devices. Use Export Backup and Restore to transfer them. Do not clear browser site storage without exporting a backup.

Testing: `node tests/setlists.test.cjs`; test device interaction, searching, reordering and restoring before using a setlist during a performance.
