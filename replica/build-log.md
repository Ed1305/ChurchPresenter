# Build log

Format: screen | date | status | what is missing | what was harder than expected

| ID | date | status | missing | notes |
| --- | --- | --- | --- | --- |
| shell | 2026-12-13 | done | — | Electron + React + SQLite. DB layer falls back to Node's built-in `node:sqlite` if the native `better-sqlite3` module fails to load, so a bad rebuild can't stop the app on a Sunday. |
| S01 console | 2026-12-13 | partial | resizable/dockable panes, menu bar | fixed four-column layout |
| S01a songs | 2026-12-13 | partial | topic / songbook / CCLI search fields | search-as-you-type over FTS5, accent-insensitive |
| S01b Bible | 2026-12-13 | partial | Select tab (dropdowns), lock results, any-word mode | reference parser takes English and French book names, so “Jean 3.16” works in the search box too |
| S01c slides | 2026-12-13 | done | — | |
| S01d/e images, media | — | not started | everything | next milestone |
| S01f preview | 2026-12-13 | done | — | |
| S01g live | 2026-12-13 | done | Go To verse dropdown | blank black / background only / hide, loop with seconds, clear |
| S01h service | 2026-12-13 | partial | drag from library, rename, export to file | items are snapshots, so editing or deleting a song never breaks a saved service |
| S01i themes panel | — | not started | list, editor UI | 4 built-in themes; the renderer already supports every theme field (gradients, images, video, outline, shadow, areas) |
| S02 projector | 2026-12-13 | done | — | one renderer (1920×1080 canvas, scaled) for projector, preview and live monitors, so they always match; text shrinks to fit |
| S03/S04 song editor | 2026-12-13 | done | spell-check language, formatting-tag menu | “Edit all as text” pastes a whole song; headers like Chorus / Refrain / [C1] set the verse type |
| S05 maintenance | — | not started | | authors are typed as a list for now |
| S06/S07 Bible import | — | not started | OSIS / Zefania / OpenSong / CSV import | KJV and French Darby are bundled and installed on first run (≈1 s each) |
| S08 custom editor | 2026-12-13 | done | — | |
| S09 theme editor | — | not started | | |
| S10 item dialogs | 2026-12-13 | partial | rename, media start time | notes and per-item theme done |
| S11 alert | 2026-12-13 | done | scrolling | `<>` placeholder, saved alerts |
| S12 settings | 2026-12-13 | partial | screens geometry, remote, media tabs | |
| S14 stage view | 2026-12-13 | partial | LAN access for phones/tablets | opens as a window on the media PC |
| S15–S20 chords, remote | — | not started | | |
| S21–S26 import, file, first run, print, usage | — | not started | | song usage is already logged to the DB |
| **S27 verse detection** | 2026-12-13 | partial | run on real hardware with a real mic | bilingual parser: number words (incl. soixante-dix, quatre-vingt-dix-neuf, septante, nonante), ordinals (first/premier/1re), ranges (to/à/jusqu’au), context carry-over (“Romans 8 … verse 28”), fuzzy book names, French “un/une” as article, single-chapter books. 61 unit tests. The Whisper model download could not be exercised from the build sandbox (Hugging Face blocked there). |
| **S28 listening settings** | 2026-12-13 | done | — | engine (offline Whisper / Deepgram), model size, mic, threshold, Bible per language, encrypted API key |

## Round 2 (2026-12-13): all 30 must-haves, OBS, network devices

| ID | date | status | missing | notes |
| --- | --- | --- | --- | --- |
| LAN server | 2026-12-13 | done | — | http + WebSocket on port 4316; same React pages run in any browser through a WebSocket bridge that reconnects by itself |
| OBS overlay `#/obs` | 2026-12-13 | done | — | transparent background, its own theme (e.g. Lower third); verified in Chrome showing the live slide |
| S14 stage view | 2026-12-13 | done | — | now also on tablets/TVs over Wi-Fi |
| S16–S18 phone remote | 2026-12-13 | partial | search and themes pages | service, slides, prev/next, blank, alerts; optional PIN; verified: phone Next moved the projector |
| S06 Bible import | 2026-12-13 | done | — | OSIS (container and milestone verses), Zefania, OpenSong, CSV, .json.gz; notes and cross-references stripped; 8 tests |
| S01b pick from lists | 2026-12-13 | done | — | |
| S01i / S09 themes | 2026-12-13 | done | import/export | manager with previews, editor with live preview: gradient/picture/video backgrounds, outline, shadow, positions |
| auto-split | 2026-12-13 | done | — | long lyrics split into balanced line groups, long verses at sentence boundaries; 4th Bible layout; 6 tests |
| S01h service | 2026-12-13 | done | — | drag from library, expand to slides, go live on any slide, rename, .cpservice files with pictures inside |
| S01a songs | 2026-12-13 | done | maintenance dialog | 9 search fields, topics + songbook in the editor, import OpenLyrics / SongSelect / text (4 tests) |
| S01d pictures | 2026-12-13 | done | replace live background | groups, multi-select into one slideshow |
| S01e audio/video | — | not started | everything | next |

Harder than expected (round 2):
- **Local pictures in Electron.** A custom `cpmedia:` URL with an empty host got its path folded into the host and lower-cased, so every picture was blank. Caught by the end-to-end run; fixed with a fixed host and the handler now only serves the app's own media folder.
- **OBS needs real HTTP.** OBS's Browser Source can't use Electron's IPC, so the app runs a small web server and the pages switch to a WebSocket bridge automatically.

Verified (round 2): 88 unit tests; real Electron run plus Chrome as OBS, phone (390 px) and stage clients; Bible import end to end; theme edit and save; pictures live; song import; service file saved, reopened with pictures; PIN screen. Screens in `replica/clone-screens/`. Parity 86.8 / 100, must-haves 30 of 30 (`replica/parity.md`).

## Round 3 (2026-12-13): should-haves, could-haves, and the first run on Garden's PC

| ID | status | notes |
| --- | --- | --- |
| S01e audio/video | done | play/pause/seek, start time, sound from the output screen (console plays it when the output is closed) |
| song backing tracks | done | migration 2 adds `songs.audio_path` |
| resizable panes | done | dividers, keyboard, double-click resets, remembered |
| alerts | done | scrolling option |
| Bible | done | any-word search, edit name/language/copyright |
| S15 chord view | done | `[G]` chords in lyrics, hidden on screen, transposable on `#/chords`; 3 tests |
| S16–S20 remote | done | Find (songs, verses: show live or add to the service), Theme |
| S05 / S13 | done | authors/topics/songbooks manager; custom formatting tags limited to safe inline HTML |
| S23 / S25 / S26 | done | welcome steps; print or PDF the order of service; CCLI usage CSV |
| themes | done | export/import `.cptheme` with the background inside |
| live background | done | any picture as the background until cleared |

On Garden's Windows PC (computer use): `npm install`, 88 tests and the build passed; the app started; both Bibles installed (about 1.5 s each); the Whisper model downloaded and **runs on the graphics card (WebGPU)**; typed French and English phrases produced Romains 8:28 (DBY) and 1 Corinthians 13:4-7 (KJV); a verse went live; the output window opened; **OBS Browser Source added in a new scene "ChurchPresenter" and showed the live verse**. Not yet heard: real speech through the microphone (it was 1 am; the level meter stayed flat).

Found on Windows: npm 11 blocks install scripts by default, so Electron never downloaded. `win-setup.cmd` now runs Electron's installer and the native rebuild explicitly.

## Round 4 (2026-12-13): Louis Segond + Berean Standard Bible, both versions on every scripture

- Bundled **LSG 1910** (from the Beblia XML collection, public domain) and the **BSB** (public domain since 2023). Same 31,102-verse numbering, so verses always pair.
- Garden asked for the CSB. It's copyrighted (Holman), so it isn't bundled; the BSB is the closest public-domain match in style. A licensed CSB file can be imported.
- `dualLanguage` (default on): detection shows the spoken language first with the other underneath; the Bible tab pairs LSG and BSB; the footer credits both.
- Upgrade path: bundled Bibles never installed on a computer are installed on next start; defaults move to LSG + BSB once (`bibleDefaultsVersion` 2). Checked on a fresh profile and on an old one that had only KJV and DBY.
- New importer: Beblia XML. 96 tests.

Bigger than it looked:
- **French numbers.** “trois seize” is two numbers but “soixante seize” is one (76), and “un verset” is an article, not the number 1. The number parser decides where one number ends and the next begins; tested both ways.
- **Electron and unsaved changes.** A web-style “are you sure?” on close blocks the window silently in Electron. The main process now shows a real Windows dialog.
- **Offline speech.** ONNX Runtime normally downloads its WebAssembly from a CDN. The build copies those files into the app so only the model itself is downloaded once.

Verified in this build (real Electron app, under a virtual display):
- typecheck clean (main + renderer), 69 unit tests pass, production build succeeds
- console loads with seed data, song → preview → service → live, Down arrow advances, Bible “Jean 3.16-18” finds and adds
- typed French phrase “Romains chapitre huit, verset vingt-huit” → card **Romains 8:28 (DBY)**; English “first Corinthians thirteen four to seven” → **1 Corinthians 13:4-7 (KJV)**, auto-loaded into Preview
- projector window opens and shows the live slide; song editor blocks saving without a title; no console errors
- screenshots in `replica/clone-screens/` (S01, S01b, S02, S03, S27)
