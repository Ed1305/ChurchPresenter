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

Build the app and update the copy installed on this PC in one go:

```powershell
npm run dist
```

This builds `dist\ChurchPresenter Setup x.y.z.exe` and then runs it silently over the installed app, in the same folder. If ChurchPresenter is open it is closed first and opened again afterwards. Songs, services and settings in `%APPDATA%\ChurchPresenter` stay as they are, and the database is copied to `churchpresenter.before-update.db` beside it first, just in case. The first time, it installs the app. To only build the installer without installing it, run `npm run dist:only`.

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
- Click anything in the library or service to preview it; double-click to send it live. Drag songs, verses and slides into the service.
- **Themes** at the top of the app: make and edit themes (colours, gradients, pictures or video backgrounds, fonts, outline, shadow, position).
- **Slides ▸ Pictures:** add announcement graphics; Ctrl-click several to show them as one slideshow.
- **Songs ▸ import button:** OpenLyrics files (from OpenLP and others), CCLI SongSelect text downloads, or plain text.
- The download button in Service saves a `.cpservice` file (pictures included) to back up a service or open it on another PC. The printer button prints the order of service or saves it as a PDF.
- **Slides ▸ Audio/video:** backing tracks and videos. Sound comes out of the output screen's speakers. A song can have its own backing track (song editor).
- **Chords:** write `[G]Amazing [C]grace` in lyrics. The projector never shows chords; the band opens `http://<media-pc-ip>:4316/#/chords` and can transpose.
- Drag the dividers between the panes to resize them (double-click resets).
- Settings ▸ General ▸ Song usage saves a CSV for your CCLI report.

## Starting it on the media PC

Double-click `win-setup.cmd` after every update (installs, tests and builds; output in `setup-log.txt`), then `win-run.cmd` to start the app.

## OBS, stage screens and the phone remote

The app shares its screens on the church network (port 4316). Open **OBS & devices** at the top of the app to see the addresses and copy them. The app never uses OBS's port (4455, or the port set for the OBS link): if it was set to that, it moves back to 4316 when it starts, so the OBS browser source and phone remote addresses change to `:4316`.

- **OBS:** in OBS choose Sources ▸ + ▸ **Browser**, paste `http://localhost:4316/#/obs`, set width **1920** and height **1080**, and untick “Shutdown source when not visible”. Put it above your camera. The background is transparent, so the words sit over the camera. Pick a separate OBS theme (for example **Lower third (for the stream)**) so the stream gets a lower third while the projector stays full screen. If OBS runs on another PC, use the address with the media PC's IP instead of `localhost`.
- **Go Live switches OBS:** ChurchPresenter can put your scripture scene on air in OBS when you press Go Live, so you don't have to switch in OBS. In OBS (28 or later) open Tools ▸ WebSocket Server Settings, tick **Enable WebSocket server**, and press **Show Connect Info** for the port (usually 4455) and password. In ChurchPresenter open **OBS & devices**, paste the password and press Save, press **Load scenes from OBS**, pick the scripture scene, tick **Go Live puts the scripture scene on air in OBS**, and press **Test switch**. By default only Bible passages switch OBS; choose "Everything I put live" to switch for songs and pictures too. OBS uses its current transition; in Studio Mode the scene goes to Preview and the transition runs. Switching back to a camera stays in OBS.
- **Stage view:** open `http://<media-pc-ip>:4316/#/stage` on a tablet or a TV browser.
- **Phone remote:** open `http://<media-pc-ip>:4316/#/remote` on a phone on the same Wi-Fi. Set a PIN in Stage & OBS so visitors on the Wi-Fi can't control the screen.

The first time, Windows may ask whether ChurchPresenter can use private networks. Allow it, or phones and other PCs won't connect. `localhost` (OBS on the same PC) works either way.

## Verse detection

1. Open the **Listen** tab and press **Start listening**.
2. The first time, the offline speech model downloads (about 80 MB, or 250 MB for the Accurate model). After that it works with no internet.
3. When the preacher says “John chapter 3 verse 16”, “Romains huit vingt-huit” or “premier Corinthiens treize, versets quatre à sept”, a card appears. **When found** decides what happens: suggest only, put it in Preview (default), or go live automatically, with 2 seconds to cancel.
4. English speech uses the English Bible and French speech uses the French Bible (Listening settings).

Tips: use a feed from the mixing desk, not a laptop mic. To try it without a microphone, type a phrase into the test box in the Listen tab.

For better accuracy with internet, choose **Deepgram cloud** in Listening settings and paste your API key. It is stored encrypted on this PC.

Nothing is recorded. Only the matched reference is kept in the history.

## Bibles

Included and installed on first start:

- **Louis Segond 1910 (LSG)**: French, public domain. The default French Bible.
- **American Standard Version (ASV)**: English, 1901, public domain (built with `node scripts/prepare-asv.mjs` from the `holy-bible` npm package). The default English Bible.
- **World English Bible (WEB)**: modern, plain English, public domain (text from ebible.org, built with `node scripts/prepare-web.mjs`).
- **King James Version (KJV)**: English, 1769 text, public domain.
- **J.N. Darby French (DBY)**: French, 1885, public domain.
- Berean Standard Bible (BSB): modern English, placed in the public domain by its publishers in 2023.

Pick any of them in the Bible tab (main and second version); Settings ▸ Listening sets which one verse detection uses for each language.

**Read again.** Bible ▸ Read lists every passage that went live, newest first and grouped by day, from every service. Click to preview, double-click or ▶ to show it again, + to add it to the service.

**Both languages together.** Every scripture shows in both versions: the one that was spoken or searched on top, the other underneath in italics. A verse the preacher says in French appears as LSG + ASV; one said in English appears as ASV + LSG. Turn this off in Settings ▸ General ▸ "Show every scripture in both languages". In the Bible tab, picking a French or English Bible pairs it with the other automatically.

**The ESV, read online.** Crossway gives churches a free, non-commercial ESV API key (sign up at api.esv.org, then create an application). Paste the key in **Settings ▸ General ▸ ESV API key** and press **Save**, then **Test**. "ESV · English Standard Version (online)" then appears in the Bible tab's version list; to make it the English line everywhere, pick it there. Each passage is read from Crossway when it is shown, so it needs internet. Without internet the installed ASV is shown instead and the Bible tab says so. Following Crossway's terms, at most 500 ESV verses are kept in memory (nothing on disk; the Read list keeps only the reference and reads the passage again), and the ESV notice with esv.org is in the footer. The key is stored encrypted next to the database, never in the settings table or the repository. Word search and the verse pickers use the installed ASV.

**More Bibles through API.Bible (NIV if approved).** API.Bible (api.bible) gives each account a key and a list of Bibles it may read. Make an account and an app there, then paste the app's key in **Settings ▸ General ▸ API.Bible key**, press **Save**, then **Load my Bibles**. Tick the Bibles you want: they appear in the Bible tab's two version boxes and under Listening as the Bible for English or French speech. The NIV is listed only once Biblica has approved the account (ask through api.bible, or Biblica's permission request form). Passages are read when shown, so they need internet; without it the installed Bible of the same language (ASV for English, LSG for French) is shown and the Bible tab says so. At most 500 verses are kept in memory, nothing on disk, and each Bible's copyright line from API.Bible goes in the footer. The key is stored encrypted next to the database, never in the settings table or the repository. API.Bible's usage reporting (FUMS) is not sent yet: its rules are written for websites.

**The NIV and other licensed Bibles.** The New International Version is copyrighted by Biblica, so it can't be included either. If you already have it in OpenLP, choose **Bible ▸ Add a Bible ▸ OpenLP Bible (.sqlite)**; the file picker opens OpenLP's bibles folder (`%APPDATA%\openlp\data\bibles`). Leave "Use it for English verses everywhere" ticked and the NIV replaces the ASV as the English line, in the Bible tab and for verse detection. A Bible that OpenLP downloaded from Bible Gateway only holds the chapters that were opened in OpenLP; the import tells you how many verses it found. Passages already in a service keep their old text until you add them again.

**About the Christian Standard Bible (CSB).** The CSB is copyrighted by Holman Bible Publishers, so it can't be included. If your church wants it, get a licensed file and add it with **Bible ▸ Add a Bible** (OpenLP, OSIS, Zefania, OpenSong, Beblia XML or CSV). Then pick it as the English Bible in Settings ▸ Listening. Check Holman's terms for projecting in services and streaming.

## Development

```powershell
npm test             # parser, numbers, database
npm run typecheck
python scripts/tokens.py   # regenerate CSS tokens after editing replica/design/tokens.json
```

Code map: `src/shared` holds pure logic (verse detection, slides, themes) used everywhere. `src/main` is Electron: database, live controller, windows, cloud speech. `src/renderer` is the React UI (console, projector `#/display`, stage `#/stage`) plus the Whisper worker.
