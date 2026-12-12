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
