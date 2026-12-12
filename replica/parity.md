## Parity: 86.8 / 100

features 86.8  (68 counted, must-haves 30 of 30 done)

## By area, weakest first
- onboarding                     0.0  (1 features)
- media                         33.3  (2 features)
- images                        66.7  (2 features)
- console                       75.0  (3 features)
- remote                        75.0  (2 features)
- alerts                        80.0  (2 features)
- songs                         82.1  (14 features)
- bibles                        82.4  (8 features)
- themes                        91.7  (5 features)
- service                       92.0  (11 features)
- controllers                   94.4  (8 features)
- custom                       100.0  (1 features)
- display                      100.0  (6 features)
- stage                        100.0  (1 features)
- settings                     100.0  (1 features)
- platform                     100.0  (1 features)

## Missing, in build order
- [should] console: Resizable panes and saved layout, no  (original has 3 dockable layouts and lock panels; fixed 4-column layout for now)
- [should] media: Audio and video files with transport controls, no  (S01e browser-playable formats only)
- [should] alerts: Alert styling timeout scrolling position, partial  (colour, size, seconds, position; no scrolling)
- [should] bibles: Text search in a Bible (all words or any word), partial  (all words from the search box; any-word mode not in UI)
- [should] remote: Web remote: service slides alerts search themes, partial  (service, slides, alerts, blank; no search or themes page)
- [should] service: Rename item / change item theme / media start time, partial  (rename + item theme; no media yet)
- [should] songs: Authors topics songbooks with maintenance dialog, partial  (authors, topics, songbook typed in the editor; no separate maintenance dialog)
- [should] songs: Formatting tags in lyrics with defaults and custom tags, partial  (S13; default tags render; no custom-tag editor)
- [could] bibles: Bible metadata and custom book names, no  (S07)
- [could] bibles: Lock / save search results, no
- [could] controllers: Go To verse dropdown, no
- [could] images: Replace live background with an image, no
- [could] onboarding: First-run setup, no  (S23)
- [could] service: Print order of service, no  (S25)
- [could] songs: Chords in lyrics with transpose on chord view, no  (S15)
- [could] songs: Linked background audio on a song, no
- [could] songs: Song usage tracking and CSV report, no  (S26)
- [could] themes: Import/export themes, no

## Left out on purpose (not scored)
- Import the other ~24 legacy song formats: legacy formats; build on demand only
- Web-download Bibles (BibleGateway etc.): scraping third-party sites and licensed texts
- CD/DVD device and network streams: browser cannot reach these
- Presentation (PowerPoint/Impress) control: browser cannot drive desktop apps
- Projector hardware control (PJLink): raw TCP to LAN devices
- Native Android/iOS remote apps: web remote covers it

## Yours, not in the original (not scored)
- Ship public-domain Bibles (KJV WEB) as seed
- Import PDF or slide images as an image group
- Verse detection: listen to a mic and transcribe live (EN/FR)
- Spoken reference parser EN + FR (numbers as words; ordinals; ranges)
- Detected-verse cards with Preview / Live / Add / Dismiss
- Auto-preview detected verse (suggest / auto-preview / auto-live modes)
- Pick Bible per language (EN speech -> English Bible; FR -> French Bible)
- Offline speech engine (local Whisper model)
- Cloud speech engine option (Deepgram) for better accuracy
- De-duplicate repeated references and confidence threshold
- Quote matching (verse quoted without a reference)
- Detection history log per service
- Windows installer (NSIS) and auto-start fullscreen projector
- OBS Browser Source overlay (transparent, own theme)
