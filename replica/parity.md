## Parity: 97.7 / 100

features 97.7  (68 counted, must-haves 30 of 30 done)

## By area, weakest first
- bibles                        91.2  (8 features)
- service                       96.0  (11 features)
- songs                         96.4  (14 features)
- console                      100.0  (3 features)
- custom                       100.0  (1 features)
- images                       100.0  (2 features)
- media                        100.0  (2 features)
- controllers                  100.0  (8 features)
- display                      100.0  (6 features)
- themes                       100.0  (5 features)
- alerts                       100.0  (2 features)
- stage                        100.0  (1 features)
- remote                       100.0  (2 features)
- settings                     100.0  (1 features)
- onboarding                   100.0  (1 features)
- platform                     100.0  (1 features)

## Missing, in build order
- [should] service: Rename item / change item theme / media start time, partial  (no media start time)
- [could] bibles: Lock / save search results, no
- [could] songs: Linked background audio on a song, no
- [could] bibles: Bible metadata and custom book names, partial  (name, short name, language, copyright; no custom book names)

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
