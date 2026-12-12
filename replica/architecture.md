# Architecture: ChurchPresenter (Windows desktop, OpenLP-style, with live verse detection)

Reads: `replica/recon.md`, `replica/features.csv`. Date: 2026-12-12.

## 1. Stack

| layer | choice | why |
| --- | --- | --- |
| shell | **Electron** (latest stable) | real Windows app, native multi-monitor windows (`screen.getAllDisplays()`), offline, mic access, same React/TS skills Garden already uses |
| build | **electron-vite** + **electron-builder** (NSIS installer) | one config for main/preload/renderer, hot reload, `.exe` installer |
| UI | **React 18 + TypeScript**, plain CSS on design tokens (`src/renderer/src/styles/tokens.css`) | tokens-only rule is easy to enforce without a utility framework |
| client state | **Zustand** | tiny, no boilerplate, works with IPC push events |
| database | **SQLite via better-sqlite3** in the main process, WAL mode, FTS5 for search | one local file in `%APPDATA%/ChurchPresenter`, fast synchronous queries, no server; prebuilt Electron binaries (no Visual Studio needed in most cases) |
| migrations | numbered `.sql` strings run at startup, `user_version` pragma | boring and reliable |
| live engine | a single `LiveController` in the main process | the one source of truth for what is on screen; every window and device just renders it |
| projector | a second `BrowserWindow` (frameless, fullscreen) on the chosen display, renderer route `#/display` | native, no browser permissions |
| LAN stage + remote | Node `http` + `ws` inside main, port 4316 by default, serving `#/stage` and `#/remote` | phones and tablets on church Wi-Fi, no internet |
| speech (offline) | **Whisper via `@huggingface/transformers`** in a Web Worker (WASM, WebGPU when available); multilingual `whisper-base` default, `whisper-small` optional | no native build, no internet after the model is cached, handles EN + FR |
| speech (cloud, optional) | **Deepgram** streaming (`nova-3`, `language=multi`) over WebSocket from main, key in Electron `safeStorage` | better accuracy and lower latency when the church has internet |
| verse detection | own TypeScript parser in `src/shared/verse-detect/` (EN + FR book names, number words, ordinals, ranges, context carry-over, fuzzy book matching) | deterministic, testable, instant, works with any engine |
| tests | **Vitest** for shared logic (parser, slide fitting, reference parser, theme resolution) | runs anywhere |

Not used: an ORM (SQLite with a typed repository layer is less to go wrong), a remote database, user accounts on the console (the PC is the trust boundary; the LAN remote gets a PIN).

## 2. Process layout

```
main process (Node)
  db/            better-sqlite3, migrations, repositories (songs, bibles, custom, media, themes, services, settings, detections)
  live/          LiveController: preview + live state, blank modes, alerts, loop timer -> emits "live:state"
  windows/       console window, projector window (per chosen display), stage window (optional local)
  lan/           http + ws server for #/stage and #/remote, PIN check, pushes live state
  speech/        Deepgram client (cloud engine); key storage
  ipc.ts         one typed handler map: ipcMain.handle('api', (method, args))
preload
  exposes window.api = { call(method, args), on(event, cb) } with a whitelist of methods
renderer (React, hash routes)
  #/            console (S01 + dialogs)
  #/display     projector output (S02)
  #/stage       stage view (S14)        also served over LAN
  #/remote      phone remote (S16-S20)  also served over LAN
  workers/whisper.worker.ts   offline speech engine
shared (imported by all)
  types.ts, verse-detect/, bible-ref/, slides/ (fitting), themes/ (resolution)
```

Data flow for a slide change: console key press → `api.call('live.next')` → LiveController updates state → broadcasts `live:state` to every BrowserWindow and every LAN socket → each renders. One writer, many readers, so the projector, stage and remote can never disagree.

## 3. Schema (SQLite)

Conventions: `id TEXT PRIMARY KEY` (uuid v4 from `crypto.randomUUID()`), `created_at`/`updated_at` as ISO-8601 UTC text, foreign keys ON, explicit `ON DELETE` rules, index every foreign key and search column. Access control: single-user local DB, so the rule is "only the main process touches the DB; the renderer and LAN clients go through a whitelisted API". LAN write calls need the PIN.

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE themes (
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE,
  data TEXT NOT NULL,              -- JSON: background, mainFont, footerFont, align, transitions, areas
  is_builtin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

CREATE TABLE songs (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, alternate_title TEXT NOT NULL DEFAULT '',
  verses TEXT NOT NULL,            -- JSON [{type:'V'|'C'|'B'|'P'|'I'|'E'|'O', number:int, text}]
  verse_order TEXT NOT NULL DEFAULT '',
  copyright TEXT NOT NULL DEFAULT '', ccli_number TEXT NOT NULL DEFAULT '',
  comments TEXT NOT NULL DEFAULT '',
  theme_id TEXT REFERENCES themes(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX songs_title ON songs(title COLLATE NOCASE);
CREATE INDEX songs_theme ON songs(theme_id);
CREATE VIRTUAL TABLE songs_fts USING fts5(title, alternate_title, lyrics, authors, content='', tokenize='unicode61 remove_diacritics 2');

CREATE TABLE authors (id TEXT PRIMARY KEY, first_name TEXT NOT NULL DEFAULT '', last_name TEXT NOT NULL DEFAULT '', display_name TEXT NOT NULL UNIQUE);
CREATE TABLE song_authors (song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES authors(id) ON DELETE RESTRICT, position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (song_id, author_id));
CREATE INDEX song_authors_author ON song_authors(author_id);
CREATE TABLE topics (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE song_topics (song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE RESTRICT, PRIMARY KEY (song_id, topic_id));
CREATE INDEX song_topics_topic ON song_topics(topic_id);
CREATE TABLE songbooks (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, publisher TEXT NOT NULL DEFAULT '');
CREATE TABLE song_songbooks (song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  songbook_id TEXT NOT NULL REFERENCES songbooks(id) ON DELETE RESTRICT, entry TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (song_id, songbook_id));
CREATE INDEX song_songbooks_book ON song_songbooks(songbook_id);

CREATE TABLE bibles (
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, abbreviation TEXT NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('en','fr','other')),
  copyright TEXT NOT NULL DEFAULT '', permissions TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE bible_books (
  bible_id TEXT NOT NULL REFERENCES bibles(id) ON DELETE CASCADE,
  book_ref INTEGER NOT NULL CHECK (book_ref BETWEEN 1 AND 66),   -- canonical order
  name TEXT NOT NULL, chapters INTEGER NOT NULL,
  PRIMARY KEY (bible_id, book_ref)
);
CREATE TABLE bible_verses (
  bible_id TEXT NOT NULL REFERENCES bibles(id) ON DELETE CASCADE,
  book_ref INTEGER NOT NULL, chapter INTEGER NOT NULL, verse INTEGER NOT NULL, text TEXT NOT NULL,
  PRIMARY KEY (bible_id, book_ref, chapter, verse)
) WITHOUT ROWID;
CREATE VIRTUAL TABLE bible_fts USING fts5(text, bible_id UNINDEXED, book_ref UNINDEXED, chapter UNINDEXED, verse UNINDEXED,
  tokenize='unicode61 remove_diacritics 2');

CREATE TABLE custom_slides (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, slides TEXT NOT NULL,   -- JSON string[]
  credits TEXT NOT NULL DEFAULT '', theme_id TEXT REFERENCES themes(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

CREATE TABLE media (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('image','audio','video')),
  name TEXT NOT NULL, path TEXT NOT NULL,         -- copied into %APPDATA%/ChurchPresenter/media
  group_name TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE INDEX media_kind ON media(kind, group_name);

CREATE TABLE services (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, service_date TEXT,
  theme_id TEXT REFERENCES themes(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE service_items (
  id TEXT PRIMARY KEY, service_id TEXT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('song','bible','custom','image','media')),
  ref_id TEXT,                      -- source row, may dangle; the snapshot is what plays
  title TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
  theme_id TEXT REFERENCES themes(id) ON DELETE SET NULL,
  payload TEXT NOT NULL,            -- JSON snapshot: slides, footer, media path, bible ref
  UNIQUE (service_id, position) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX service_items_service ON service_items(service_id, position);

CREATE TABLE saved_alerts (id TEXT PRIMARY KEY, text TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE detections (
  id TEXT PRIMARY KEY, service_id TEXT REFERENCES services(id) ON DELETE SET NULL,
  spoken_text TEXT NOT NULL, language TEXT NOT NULL CHECK (language IN ('en','fr')),
  book_ref INTEGER NOT NULL, chapter INTEGER NOT NULL, verse_from INTEGER, verse_to INTEGER,
  confidence REAL NOT NULL, action TEXT NOT NULL DEFAULT 'none'
    CHECK (action IN ('none','previewed','live','added','dismissed')),
  detected_at TEXT NOT NULL
);
CREATE INDEX detections_service ON detections(service_id, detected_at);
CREATE TABLE song_usage (id TEXT PRIMARY KEY, song_id TEXT REFERENCES songs(id) ON DELETE SET NULL,
  title TEXT NOT NULL, used_at TEXT NOT NULL);
CREATE INDEX song_usage_time ON song_usage(used_at);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);   -- JSON values
```

Hard constraints the recon found:
- An author, topic or songbook in use cannot be deleted → `ON DELETE RESTRICT`.
- The global theme cannot be deleted → checked in the repository (`settings.globalThemeId`), error surfaced in UI.
- A saved service must play even if the song is later edited or deleted → `service_items.payload` snapshot.
- Service order has no gaps or duplicates → reorder rewrites positions inside one transaction (deferred unique).

## 4. API (IPC methods, by flow)

All calls: `window.api.call(method, args) → Promise`. Validation in main with small hand-written guards. "Who": console = the local renderer; LAN = phone/tablet with PIN.

| method | does | who | input → output | flow |
| --- | --- | --- | --- | --- |
| `songs.search` | FTS / field search | console, LAN | `{q, field}` → `SongSummary[]` | F01 |
| `songs.get` / `songs.save` / `songs.delete` / `songs.clone` | CRUD | console | `id` / `SongInput` → `Song` | F03 |
| `authors.list/save/delete`, `topics.*`, `songbooks.*` | maintenance | console | — | F03 |
| `songs.import` | OpenLyrics / text / SongSelect | console | `{format, paths}` → report | F09 |
| `bibles.list` | installed Bibles | console, LAN | → `Bible[]` | F01 |
| `bibles.lookup` | parse reference + fetch verses | console, LAN | `{bibleId, ref, secondBibleId?}` → `VerseRange` or parse error with examples | F01, F11 |
| `bibles.searchText` | FTS in one Bible | console | `{bibleId, q, mode:'all'|'any'}` → hits | F01 |
| `bibles.import` | OSIS / Zefania / OpenSong / CSV | console | `{format, paths, name, abbreviation, language, copyright}` → progress events | F04 |
| `custom.*` | CRUD custom slide sets | console | — | F01 |
| `media.add/list/delete` | copy files into the media folder | console | `{paths, kind, group}` | F01 |
| `themes.list/get/save/delete/setGlobal` | themes | console, LAN (list/setGlobal) | — | F05 |
| `services.list/open/save/new/delete`, `services.export/import` | services and `.cpservice` (zip of JSON + media) | console | — | F01 |
| `service.add/move/remove/update` | edit the open service | console, LAN (add) | — | F01 |
| `live.preview(item, slide)`, `live.goLive(item, slide)`, `live.next/prev/nextItem/prevItem`, `live.blank(mode)`, `live.loop(on, delay)`, `live.alert(text)` | live control | console, LAN | → `LiveState` (also pushed) | F02, F06, F08 |
| `display.list`, `display.open(displayId)`, `display.close` | projector window | console | — | F02 |
| `settings.get/set` | settings JSON | console | — | all |
| `detect.config`, `detect.cloudStart/Stop`, `detect.log`, `detect.action` | verse detection (cloud audio relay, logging) | console | — | F11 |

Push events (main → renderers and LAN sockets): `live:state`, `service:changed`, `detect:result`, `import:progress`, `displays:changed`.

LAN HTTP: `GET /` → remote, `GET /stage`, `GET /chords`, `WS /ws` (state push + RPC subset), PIN in a cookie after `POST /login`.

Background jobs: loop timer (slide interval) in LiveController; alert timeout; nightly none. No webhooks.

Third-party APIs, official only, the church's own key: Deepgram streaming. Hugging Face hub (public model download, once).

## 5. Verse detection pipeline (S27, F11)

```
mic (getUserMedia, chosen device, echoCancellation off, noiseSuppression on)
  -> AudioWorklet: downmix + resample to 16 kHz mono Float32
  -> engine
       offline: Whisper worker. Rolling 6 s window, step 2 s, skip when RMS below gate.
                Language: auto or forced (en/fr). Returns text + language.
       cloud:   PCM16 frames over IPC to main -> Deepgram WS (interim + final results).
  -> transcript buffer (last ~30 s, per-segment timestamps)
  -> verse-detect parser (shared, pure):
       normalise (lower case, strip accents for matching, unify dashes/colons)
       number words -> digits (EN: "twenty eight", "first"; FR: "vingt-huit", "soixante-dix", "quatre-vingt-dix-neuf", "premier/première")
       find book mentions (EN + FR names, abbreviations, ordinals "1 Corinthians" / "first Corinthians" / "premier Corinthiens" / "1re Corinthiens", fuzzy match for mis-hearing, guarded by context words)
       grammar after a book: "3:16", "3 16", "chapter 3 verse 16", "chapitre 3 verset 16", "verses 16 to 18", "versets 16 à 18", "16 and 17", "16 et 17", chapter only ("Psalm 23")
       carry-over: a later "verse 18" / "au verset 18" within 20 s attaches to the last book+chapter
       confidence: explicit "chapter/verse" words 0.95, "3:16" 0.9, bare "John 3 16" 0.75, fuzzy book -0.15, chapter-only 0.6
       validate against the Bible's real chapter/verse counts (drop "John 30:99")
  -> de-dupe (same ref within 60 s), threshold (default 0.7)
  -> detection card (S27) + action by mode:
       suggest      card only
       auto-preview card + load into Preview (default)
       auto-live    card + go live (opt-in, with a 2 s cancel countdown on the card)
  -> Bible choice: EN speech -> settings.detect.bibleEn (KJV), FR -> settings.detect.bibleFr (Darby FR); fallback to the other
```

Latency budget: offline 2–5 s after the words are spoken (depends on CPU; whisper-base on a typical i5 ≈ 1 s per 6 s window with WASM SIMD); cloud < 1 s.

## 6. The parts that bite

- **Realtime**: single writer (LiveController) avoids conflicts; LAN sockets resend full state on reconnect, not deltas.
- **Offline**: everything works without internet except the cloud speech engine and the first Whisper model download (offer "download now" in settings before Sunday).
- **Text fitting**: the projector renders at its true resolution; slide splitting measures text with the same font metrics in a hidden DOM node in the projector renderer, so preview and live match. The console thumbnails use the same component scaled with CSS transform.
- **Fonts**: only system fonts and fonts the church installs; no bundled licensed fonts.
- **File paths**: media copied into the app data folder so services survive moved files; service export bundles media.
- **Native module**: better-sqlite3 must match Electron's ABI → `electron-builder install-app-deps` on `postinstall`.
- **Mic privacy**: listening is off by default, a clear red "Listening" badge while on, no audio saved to disk; transcripts kept in memory only (detections log stores the matched phrase only).
- **Bible licensing**: ship KJV (1769) and French Darby (1885), both public domain. Louis Segond 1910 is also public domain but not bundled (no clean source reachable here); the import wizard takes an OSIS/Zefania file.
- **Search**: FTS5 with `remove_diacritics 2` so "eternelle" finds "éternelle".
- **Single instance**: `app.requestSingleInstanceLock()`; a second launch focuses the console.
- **Crash safety**: WAL + autosave of the open service every 30 s to a recovery slot.

## 7. Build order

| milestone | screens | tables | methods |
| --- | --- | --- | --- |
| M0 shell | S01 layout, S02, routes for S14/S16 stubs | all (migration 1), seed | settings, display.* |
| M1 vertical slice | S01a (search), S01b (reference), S01h, S01f, S01g, S02 | songs, bibles, services, themes | songs.search, bibles.lookup, service.*, live.* |
| M2 verse detection | S27, S28 | detections | detect.*, Whisper worker, parser |
| M3 must-haves | S03, S04, S06, S08, S09, S01i, S11, S12, S14 | all | CRUD, imports, alerts, stage over LAN |
| M4 should-haves | S05, S10, S13, S16–S20, S21, S22, S01d/e media | media, song_* links | remote, song import, media |
| M5 could-haves | S15, S23, S25, S26, quote matching | song_usage | — |
