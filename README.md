# ChurchPresenter

Worship presentation for Windows (songs, Bible, slides, a projector screen and a stage view) with **live verse detection**: it listens to the preacher in English or French and puts the Bible passage he mentions on screen.

Built clean-room from OpenLP's public manual. Planning documents are in `replica/` (recon map, architecture, design tokens, feature matrix, build log).

## Run it on the media PC

You need Node.js 22 or newer.

```powershell
cd C:\ChurchPresenter
npm install          # also rebuilds the SQLite module for Electron
npm run dev          # opens the app
```

Build a Windows installer (`dist\ChurchPresenter Setup x.y.z.exe`):

```powershell
npm run dist
```

If `npm install` cannot rebuild `better-sqlite3`, the app still starts: it falls back to Node's built-in SQLite.

Data (songs, services, settings) lives in `%APPDATA%\ChurchPresenter\churchpresenter.db`. Back it up before upgrading.

## Using it

| key | does |
| --- | --- |
| Down, Page Down, Space | next slide on the live screen |
| Up, Page Up | previous slide |
| Right / Left | next / previous service item |
| B | blank to black (press again to show) |
| T | show only the background |
| Esc | un-blank |
| Enter (in the service list) | send the selected item live |
| Ctrl+S | save the service |

- **Show output** opens the projector screen on the screen picked next to it. With one screen it opens as a window (Esc closes it).
- Click anything in the library or service to preview it; double-click to send it live.

## Verse detection

1. Open the **Listen** tab and press **Start listening**.
2. The first time, the offline speech model downloads (about 80 MB, or 250 MB for the Accurate model). After that it works with no internet.
3. When the preacher says “John chapter 3 verse 16”, “Romains huit vingt-huit” or “premier Corinthiens treize, versets quatre à sept”, a card appears. **When found** decides what happens: suggest only, put it in Preview (default), or go live automatically, with 2 seconds to cancel.
4. English speech uses the English Bible and French speech uses the French Bible (Listening settings).

Tips: use a feed from the mixing desk, not a laptop mic. To try it without a microphone, type a phrase into the test box in the Listen tab.

For better accuracy with internet, choose **Deepgram cloud** in Listening settings and paste your API key. It is stored encrypted on this PC.

Nothing is recorded. Only the matched reference is kept in the history.

## Bibles

The KJV (1769) and the French J.N. Darby (1885) are included because both are public domain. Louis Segond 1910 is also public domain, but it isn't included yet. Importing Bible files (OSIS/Zefania) is the next milestone.

## Development

```powershell
npm test             # parser, numbers, database
npm run typecheck
python scripts/tokens.py   # regenerate CSS tokens after editing replica/design/tokens.json
```

Code map: `src/shared` holds pure logic (verse detection, slides, themes) used everywhere. `src/main` is Electron: database, live controller, windows, cloud speech. `src/renderer` is the React UI (console, projector `#/display`, stage `#/stage`) plus the Whisper worker.
