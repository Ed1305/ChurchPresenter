# Recon map: OpenLP (desktop app → rebuilt as a Windows desktop app, working name ChurchPresenter)

Scope: the worship presentation core: Library (songs, Bibles, custom slides, images, media), Service Manager, Preview and Live slide controllers, the projector output window, themes, alerts, stage view and a phone remote. Presentation (PowerPoint/Impress) control and projector hardware control are out.
Plus one feature OpenLP does not have: **live verse detection**. The app listens to the preacher (English or French), spots Bible references as they are spoken, and puts the verse in front of the operator (S27).
For: Garden's church (Assembly of Saints Bellville) first, installed on the media desk PC (Windows), works with no internet. Could later become a product for other churches.

Change on 2026-12-12: target moved from a web app to a Windows desktop app (Electron) at Garden's request. That removes hard part 2 (projector on a second display is native in Electron) and makes offline the default.
Date: 2026-12-12

Licence note: OpenLP is open source (GPL) and needs no account, so there are no terms-of-service limits on studying it. We still rebuild clean-room: nothing from its source tree, icons, wording or bundled themes is copied. Reference screenshots were not captured from this workspace (it cannot download images). If wanted, take a few from your own OpenLP install and drop them in `replica/screens/` named by screen ID.

## Sources

| # | source | URL | notes |
| --- | --- | --- | --- |
| 1 | marketing site | https://openlp.org/ | pitch, feature areas, platforms, remote apps |
| 2 | manual index | https://manual.openlp.org/ | full table of contents |
| 3 | Library | https://manual.openlp.org/library.html | per-plugin toolbars, song search fields, Bible Find/Select/Options tabs, 4 layout styles |
| 4 | Service Manager | https://manual.openlp.org/service.html | new/open/save, reorder, notes, item themes, keyboard go-live |
| 5 | Songs | https://manual.openlp.org/songs.html | song editor fields, 7 verse types, verse order rules, linked audio, ~27 import formats |
| 6 | Bibles | https://manual.openlp.org/bibles.html | import formats (OSIS, OpenSong, Zefania, CSV, web), reference syntax, dual version, lock results |
| 7 | Themes | https://manual.openlp.org/themes.html | background types, main/footer fonts, alignment, transitions, output area |
| 8 | Configure | https://manual.openlp.org/configure.html | every settings tab, theme levels, blanking rules, loop interval, wrap behaviour |
| 9 | Custom slides | https://manual.openlp.org/custom_slides.html | title, split slide, theme, credits |
| 10 | Alerts | https://manual.openlp.org/alert.html | text + `<>` parameter, saved alerts, Display / Display & Close |
| 11 | Formatting tags | https://manual.openlp.org/display_tags.html | `{st}…{/st}` tag syntax, defaults, custom tags |
| 12 | Stage / Main / Chord view | https://manual.openlp.org/stage_view.html | text-only stage screen, clock, service note, next item, chord transpose |
| 13 | Web remote | https://manual.openlp.org/web_remote.html | service, slides, alerts, search, themes pages; fast-switch bar |
| 14 | Configure UI | https://manual.openlp.org/configure_ui.html | dockable panes, 3 default layouts, lock panels |
| 15 | Glossary | https://manual.openlp.org/glossary.html | names of panes and concepts |
| 16 | Latest release post | https://openlp.org/blog/2025/02/16/openlp-317-pondering-perez-released | current version 3.1.x |

Details marked *(app knowledge)* come from general familiarity with OpenLP's live controller (Hide menu, loop, Go To verse), not from a manual page. Confirm them against your own install.

## Core loop

Build the order of service from the library (songs, scripture, slides), then run it live: step through slides on the projector, blank when needed, move to the next item.

## Screens

Panels in the main console are regions of S01 (they share one route), but each has an ID because they are built and tested separately.

| ID | screen | route / how to reach | purpose | key components | states seen |
| --- | --- | --- | --- | --- | --- |
| S01 | Console (main window) | `/` | the operator's workspace: Library left, Preview + Live centre, Service right | resizable panes, menu bar, keyboard shortcuts | empty (no service), filled, live, blanked, single-screen warning |
| S01a | Library: Songs tab | S01 left pane | find songs, preview, go live, add to service | search box + field dropdown (entire song, title, lyrics, author, topic, songbook, theme, copyright, CCLI), result list, toolbar | empty DB, no results, results, multi-select |
| S01b | Library: Bibles tab | S01 left pane | find scripture by reference or text | Find (type dropdown, query), Select (book/chapter/verse dropdowns), Options (version, second version, layout style), Results/Saved tabs, lock results | no Bible installed, invalid reference popup, results, dual-version |
| S01c | Library: Custom slides tab | S01 left pane | liturgy, announcements | list + toolbar | empty, filled |
| S01d | Library: Images tab | S01 left pane | pictures, groups, replace live background | grouped list, upload, drag-drop | empty, groups, uploading |
| S01e | Library: Media tab | S01 left pane | audio/video files | list, upload | empty, filled, unsupported format |
| S01f | Preview controller | S01 centre-left | look at an item before it goes live; sends nothing to the screen | slide list (label + text), preview render, Go Live button | empty, item loaded |
| S01g | Live controller | S01 centre-right | drive the projector | slide list, live render, prev/next, Hide menu (blank / blank to theme / show desktop) *(app knowledge)*, play-loop + delay *(app knowledge)*, Go To verse dropdown, media transport | empty, live, blanked (3 kinds), looping, media playing |
| S01h | Service Manager | S01 right pane | order of service | toolbar (new, open, save, move top/up/down/bottom, expand/collapse all, delete, go live), item rows with type icon, expandable slides, note icon, theme dropdown, unsaved marker | empty, filled, unsaved, item with note, item with missing file |
| S01i | Theme Manager panel | S01 (tab beside Library) | list themes, set global | theme thumbnails, new/edit/delete/import/export, right-click set global | default only, many, in-use (cannot delete) |
| S02 | Projector output | `/display` (separate window, fullscreen on second screen) | what the congregation sees | full-bleed theme background, main text area, footer, alert banner, fade transitions | logo/idle, text slide, image, video, blanked black, blanked to theme, alert showing, disconnected |
| S03 | Song editor | dialog from S01a Add/Edit | create or change a song | title, alternate title, verse list (label + text), add/edit/edit all/delete verse, verse order field with validation, authors picker + add, topics, songbooks + entry number, theme picker, copyright with © button, CCLI number, comments, linked audio list | new, edit, validation error (bad verse order, missing verse, no title), unused-verse warning, long lyrics |
| S04 | Verse editor | dialog from S03 | edit one verse or all lyrics at once | verse type (7 types) + number, textarea, insert optional split, formatting-tag menu | single verse, edit-all mode, tag error |
| S05 | Song maintenance | dialog from S01a toolbar | authors (first, last, display name), topics, songbooks | 3 tabs, list + add/edit/delete, merge on duplicate | empty, in use (cannot delete) |
| S06 | Bible import wizard | dialog from S01b / File ▸ Import | add a Bible | step 1 format (OSIS, Zefania, OpenSong, CSV), step 2 file(s), step 3 name/copyright/permissions, step 4 progress, finish | each step, parse error, duplicate name, progress |
| S07 | Bible properties | dialog from S01b Edit | metadata and custom book names | Meta Data tab, Custom Book Names tab | — |
| S08 | Custom slide editor | dialog from S01c Add/Edit | write liturgy/announcement slides | title, slide list, add/edit/edit all/delete/reorder, split slide, theme picker, credits | new, edit, empty validation |
| S09 | Theme editor (wizard) | dialog from S01i | design a theme | background (solid, gradient + direction, image, video *(app knowledge)*, transparent), main font (family, colour, size, line spacing, outline, shadow, bold, italic), footer font, horizontal/vertical alignment, transitions on/off, output area X/Y/W/H for main and footer, live layout preview, name | each step, name taken, image missing |
| S10 | Item dialogs | right-click in S01h | notes, rename, change item theme, start time (media) | small modal with field + save/cancel | — |
| S11 | Alert dialog | Tools ▸ Alert / toolbar | message on top of whatever is live | alert text with `<>` placeholder, parameter, saved alerts list (new, save, delete), Display, Display & Close | no saved alerts, missing parameter warning |
| S12 | Settings | Settings ▸ Configure | all preferences | tabs: General, Service/Controller, Themes (global theme, theme level), Screens, Songs, Bibles, Alerts, Remote, Media | — |
| S13 | Formatting tags | Settings ▸ Formatting Tags | manage `{tag}` styles | default tags (read-only), custom tags (description, tag, start HTML/CSS, end) | duplicate tag error |
| S14 | Stage view | `/stage` on any device | big-text view for singers and band | clock (12/24h), service note, verse labels with current highlighted, current + next slide text, next item title, thumbnails for non-text | idle, text, non-text item, disconnected |
| S15 | Chord view | `/chords` | stage view with chords and transpose | chord-over-lyric rendering, transpose up/down | song without chords |
| S16 | Remote: service | `/remote` | phone remote home | service list, tap to go live, fast-switch bar (prev/next item, prev/next slide, blank, theme, desktop, show) | no service, connected, disconnected, auth required |
| S17 | Remote: slides | `/remote/slides` | tap a slide to show it | slide list with current highlighted, prev/next | — |
| S18 | Remote: alerts | `/remote/alerts` | send an alert from the phone | text field, Send | — |
| S19 | Remote: search | `/remote/search` | find a song/verse and go live or add | type picker, query, results with Send Live / Add to Service | no results |
| S20 | Remote: themes | `/remote/themes` | switch global/service theme | theme list | — |
| S21 | Song import wizard | File ▸ Import ▸ Song | bring songs in from other software | format picker, file picker, progress, report of skipped songs | each step, unsupported file, partial import |
| S22 | Service file open/save | S01h toolbar | save/load the order of service as a file (and to the database) | save-as dialog, unsaved-changes prompt, missing-song import prompt | unsaved, conflict, missing songs |
| S23 | First-run setup | first launch | choose content to start with, pick display screen, default theme | steps: welcome, sample songs, Bibles to install, screen, theme, done | each step, skipped |
| S24 | Sign in | `/login` | protect the console when hosted; remote PIN | email/password or PIN | error, locked out |
| S25 | Print order of service | File ▸ Print Service | printable run sheet with notes | options (slide text, notes, media times), print preview | — |
| S26 | Song usage report | Tools ▸ Song Usage | which songs were sung when (CCLI reporting) | date range, enable tracking toggle, export CSV, delete old data | no data |

| S27 | Verse detection panel (new) | S01 tab beside Library, toggle in toolbar | listen to the pulpit mic, show detected references as cards, one click to preview or go live; optional auto-preview | mic picker, engine picker (offline / cloud), language (auto, EN, FR), start/stop with level meter, live transcript strip, detected-verse cards (reference, text, confidence, time), Preview / Live / Add to service / Dismiss | off, listening, no mic permission, engine loading model, engine error, nothing detected yet, detections, low-confidence |
| S28 | Verse detection settings (new) | S12 tab "Listening" | engine, model size, API key, auto-preview vs suggest only vs auto-live, confidence threshold, default Bible per language | — | key missing, model not downloaded, downloading |

Not rebuilt as screens: Projector Manager (PJLink hardware), presentations, CD/DVD and device streams (see Out of scope).

## Flows

```
F01 Prepare Sunday's service
    S01a search song -> add to service -> S01b type "John 3:16-18" -> add -> S01c pick welcome slide -> add
    -> S01h reorder, add note to an item -> S22 save
    happy path clicks: ~12 (3 searches, 3 adds, 1 drag, 1 note, save)
    edge: song not in DB (go to F03), bad scripture reference, two items with the same song, unsaved changes when closing

F02 Run the service live
    S01 open projector window -> S02 on second screen fullscreen
    -> S01h double-click first item -> S01g live -> Down arrow through slides -> Right arrow next item
    -> Hide ▸ blank during prayer -> unblank on next go-live
    happy path clicks: 2 to get live, then keys only
    edge: projector window closed mid-service, single screen, browser refuses fullscreen on the other display,
          slide longer than the screen (auto split), video item, loop images with delay, network drops

F03 Add a new song
    S01a Add -> S03 title, authors -> S04 add V1, C1, V2 -> verse order "V1 C1 V2 C1" -> copyright, CCLI -> save
    happy path clicks: ~10 plus typing
    edge: verse order names a missing verse, unused verse warning, author does not exist yet, very long title,
          formatting tag left open, edit a song already in the service (update service copy?)

F04 Install a Bible
    S06 choose format -> file -> name + copyright -> import -> S01b shows it
    happy path clicks: ~6
    edge: malformed file, very large file (progress), duplicate name, no copyright text

F05 Make a theme and use it
    S01i New -> S09 background image, font, size, alignment, footer, output area -> save
    -> set global, or S03 per-song theme, or S01h service theme, or S10 per-item theme
    theme level setting (S12) decides which wins: song > service > global, service > song, or global only
    happy path clicks: ~10
    edge: image missing later, deleting a theme in use, editing the live theme (reload live)

F06 Show an alert during the service
    S11 pick saved alert "Parent of <> please come to the nursery" -> parameter "Ruby" -> Display & Close
    -> S02 banner for N seconds (scroll + repeat if enabled)
    happy path clicks: 3
    edge: no parameter given, alert while blanked, very long text

F07 Band follows on stage view
    tablet opens /stage -> sees clock, current verse, next verse, next item
    edge: network drop and reconnect, chords on/off, non-text item

F08 Run the service from a phone
    S16 sign in / PIN -> tap item -> S17 tap slides -> fast-switch blank
    edge: two controllers at once (console and phone), stale state after reconnect

F09 Import songs from another program
    S21 choose format -> files -> import -> report
    edge: unknown format, duplicates, partial failures

F10 First run
    S23 welcome -> sample songs -> Bible -> screen -> theme -> S01

F11 Preacher's verse appears without typing (new)
    S27 Start listening -> preacher says "turn with me to John chapter 3 verse 16"
    or "ouvrons nos Bibles dans Jean chapitre trois, verset seize"
    -> card "John 3:16" appears (English Bible for English speech, French Bible for French)
    -> auto-loaded in S01f Preview -> operator presses Go Live (or auto-live if enabled)
    happy path clicks: 1 (Go Live), 0 with auto-live
    edge: reference split across two sentences ("John 3... verse 16"), "verses 16 to 18", "Romans 8:28 and 29",
          numbers as words in both languages ("vingt-huit", "twenty-eight"), ordinal books ("1 Corinthiens", "First Corinthians",
          "premier Corinthiens"), same reference repeated (do not duplicate), chapter only ("Psalm 23"), mis-heard book names,
          the preacher mentions a book without a reference ("in the Gospel of John"), mic unplugged, model still downloading
```

## Components

| component | variants | states | used on |
| --- | --- | --- | --- |
| Button | primary, secondary, ghost, danger, icon-only toolbar | default, hover, focus, active/pressed, disabled, loading | all |
| Toolbar | pane toolbar, controller toolbar, remote fast-switch bar | — | S01a–i, S16–17 |
| Pane (dock) | with title bar, tabbed group, collapsible | resizing, collapsed, focused | S01 |
| Tabs | top tabs, bottom tabs (dock groups) | selected, focus | S01a–e, S01b, S05, S07, S12 |
| Search field | with field-type dropdown, search-as-you-type | empty, typing, searching, no results | S01a, S01b, S19 |
| List / item row | library row, service row (icon, title, note badge, theme badge, expand), slide row (label + text), theme thumbnail | selected, multi-selected, live, previewed, dragging, drop target | S01a–i, S16–17 |
| Slide thumbnail render | text, image, video still | current, live, blanked | S01f, S01g, S02, S14 |
| Display canvas | full projector render with background, main area, footer, alert layer | idle/logo, text, image, video, black, theme-only, alert | S02, S01f/g mini, S09 preview |
| Dropdown / select | plain, searchable combobox (authors, themes) | open, focus, disabled | S01b, S03, S09, S12 |
| Text input / textarea | single line, lyrics textarea, numeric, colour | focus, error, disabled | S03, S04, S08, S09, S11 |
| Colour picker | swatch + custom | — | S09, S12 |
| Number stepper | font size, delay seconds, X/Y/W/H | min/max | S01g, S09, S12 |
| Modal dialog | small, large, wizard (steps + back/next/finish) | open, submitting, error | S03–S13, S21–S23 |
| Context menu | per row | — | S01a–i |
| Toast | info, success, error | auto-dismiss | all |
| Confirm prompt | delete, unsaved changes | — | S01h, S03, S05, S22 |
| Status indicator | projector connected, remote clients, unsaved, blanked | ok, warning, off | S01, S16 |
| Clock | 12h/24h | — | S14 |
| Audio/video transport | play, pause, stop, seek, track picker, countdown | playing, paused, ended | S01g, S03 |

## Inferred data model

```
Song         id, title, alternate_title, lyrics (ordered verses: type, number, text with tags and [---] splits),
             verse_order (string like "V1 C1 V2"), copyright, ccli_number, comments, theme_id?, search_text,
             created_at, updated_at
             evidence: S03 fields (source 5), search fields (source 3)
             confidence: high
Author       id, first_name, last_name, display_name           evidence: source 5 Manage Authors    confidence: high
SongAuthor   song_id, author_id, role? (words/music)          evidence: footer authors; role is a guess   confidence: medium
Topic        id, name                                         evidence: S05, search by topic       confidence: high
SongBook     id, name, publisher?                             evidence: S05, "songbook as first slide"   confidence: medium
SongBookEntry song_id, songbook_id, entry (e.g. "123")        evidence: songbook search            confidence: medium
SongAudio    song_id, media_id, position                      evidence: linked audio, ordered      confidence: high
Bible        id, name, abbreviation, copyright, permissions, language, source (file | web)
             evidence: S06, S07                               confidence: high
BibleBook    id, bible_id, book_ref_id (canonical 1–66+), name, abbreviation, testament
             evidence: CSV books format (source 6), custom book names   confidence: high
BibleVerse   bible_id, book_id, chapter, verse, text          evidence: CSV verses format          confidence: high
CustomSlideSet id, title, slides (ordered text), credits, theme_id?   evidence: S08   confidence: high
ImageGroup   id, name, parent_id?                             evidence: S01d groups                confidence: high
Image        id, group_id?, file_url, name                    evidence: S01d                       confidence: high
MediaItem    id, file_url, name, kind (audio | video), duration?   evidence: S01e                  confidence: high
Theme        id, name, is_global,
             background {type solid|gradient|image|video|transparent, color, gradient_start/end/direction, image_url, border_color},
             main_font {family, color, size, line_spacing, bold, italic, outline{on,color,size}, shadow{on,color,size}},
             footer_font {family, color, size}, align_h, align_v, transitions (bool),
             main_area {default|x,y,w,h}, footer_area {default|x,y,w,h}
             evidence: S09 (source 7)                         confidence: high
Service      id, name, date, theme_id?, created_at, updated_at, file export (.json)
             evidence: S01h, S22, default service name with date   confidence: high
ServiceItem  id, service_id, position, kind (song | bible | custom | image | media),
             ref_id?, title, slides snapshot (json, so a saved service survives DB changes),
             theme_override_id?, notes, start_time?, expanded (ui)
             evidence: notes, rename, change item theme, start time (source 4); "import missing songs" implies service files carry the song
             confidence: high (snapshot shape is a guess)
LiveState    (realtime, one per church) service_id, item_id, slide_index, preview_item_id, preview_slide_index,
             blank_mode (none | black | theme | desktop), looping, loop_delay, alert {text, until}, updated_at
             evidence: S01g, S02, S14, S16 all show the same state   confidence: high (not persisted in original)
SavedAlert   id, text, parameter?                             evidence: S11                        confidence: high
FormattingTag id, tag, description, start_html, end_html, is_default   evidence: S13 (source 11)  confidence: high
SongUsage    id, song_id, title_snapshot, used_at, source (live | print)   evidence: S26          confidence: medium
Detection    id, service_id?, spoken_text, language (en | fr), reference (book_ref, chapter, verse_from, verse_to),
             confidence, detected_at, action (none | previewed | live | added | dismissed)
             evidence: none in OpenLP; our feature (S27)   confidence: design decision
Setting      key, value (json)                                evidence: S12                        confidence: high
User         id, email, role (operator | viewer), remote_pin?  evidence: remote "user authentication for update functions"; web hosting needs sign-in
             confidence: guess (desktop original has no users)
```

Relationships: Song n-n Author, Song n-n Topic, Song n-n SongBook (with entry), Song 1-n SongAudio → MediaItem, Song n-1 Theme; Bible 1-n BibleBook 1-n BibleVerse; ImageGroup 1-n Image; Service 1-n ServiceItem → (Song | BibleVerse range | CustomSlideSet | Image(s) | MediaItem); Service n-1 Theme; ServiceItem n-1 Theme (override); LiveState → ServiceItem.

## Feature matrix

See `features.csv`. Must: 37, should: 27, could: 17, skip: 6 (AI and desktop rows added 2026-12-12).

## Out of scope (cannot or should not be cloned)

- **Presentation control** (driving PowerPoint/Impress): a browser cannot automate desktop programs. Offer PDF/image import instead (could).
- **Projector Manager** (PJLink power/input control): needs raw TCP to LAN hardware, not reachable from a browser.
- **CD/DVD, device and network streams via VLC**: browser media only plays files and web-friendly streams.
- **Web-download Bibles** (Crosswalk, BibleServer, BibleGateway): that is scraping their sites, and most modern translations are licensed. Ship public-domain texts (KJV, WEB) and let the church import files it is licensed to use.
- **The ~27 legacy song importers**: rebuild a few (OpenLyrics, plain text, CCLI SongSelect text, OpenLP export); the rest are skip unless your church needs one.
- **Song content and licensing**: songs are copyrighted; CCLI licence and SongSelect login belong to the church. The clone stores the church's own songs, it ships none.
- **Native Android/iOS remote apps**: the web remote covers this.

## Size

Screens 28 (with 9 console panels), flows 11, entities 22.
Hard parts:
1. **Realtime state across windows and devices**: console, projector window, stage view and phone remote must agree on the live slide within a fraction of a second, and keep working if the internet drops mid-service (same-machine channel plus a LAN or hosted realtime fallback).
2. **Live verse detection in two languages**: speech-to-text that copes with a preacher over a PA, French and English (sometimes mixed), then a parser that turns "Jean chapitre trois verset seize" or "first Corinthians thirteen four to seven" into a reference, fast enough to be useful (a few seconds), offline by default. (The web-only projector problem went away with Electron.)
3. **Text fitting and slide splitting**: turning lyrics + theme (font size, area, line spacing) into slides that never overflow, with optional split markers, and rendering identically in the preview, live and projector.
Also: Bible reference parser (book names, abbreviations, ranges, lists), theme renderer with outline/shadow/transitions, video backgrounds, offline/PWA reliability.

Size: **L** for everything here. The core (S01 panels, S02, S03/S04, S06, S08, S09, F01–F05) is **M**, a few weeks.
