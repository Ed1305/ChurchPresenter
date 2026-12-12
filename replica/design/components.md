# Component specs (ChurchPresenter)

All values come from `tokens.json` → `src/renderer/src/styles/tokens.css`. Icons: Lucide (ISC licence). No OpenLP icons, images or wording.

| component | variants | states | notes |
| --- | --- | --- | --- |
| Button | primary (accent), live (live red), ghost, danger, icon (28×28) | default, hover (surface-3), focus (2px focus ring), pressed, disabled (50% opacity), loading | min hit area 28px; every icon button has `aria-label` + `title` |
| Toolbar | pane toolbar, controller toolbar | — | height `--toolbar-h`, `surface-2`, buttons gap `--space-2` |
| Pane | Library, Preview, Live, Service, Detect | focused (top border accent), collapsed | title row: `type-md`, uppercase label `type-xs` muted |
| Tabs | pane tabs | selected (text + 2px accent underline), focus | arrow keys move between tabs |
| SearchField | with field select | empty, typing, searching, no results | Enter searches; Esc clears |
| ListRow | library row, service row, slide row | hover, selected (surface-3), live (left 3px live bar), preview (left 3px preview bar), drop target (dashed accent) | 60-char titles truncate with ellipsis + `title` tooltip |
| SlideRow | text slide, image slide | current, live | label chip (V1, C1…) `type-xs` on surface-3; text `type-base`, max 3 lines in list |
| SlideRender | projector, preview, thumbnail | text, image, blank-black, blank-theme, hidden, alert | one component; scaled with CSS transform for thumbnails so preview == projector |
| DetectCard | high / low confidence | new (listening ring 2s), previewed, live, dismissed | reference `type-md`, verse text clamp 3 lines, confidence %, time ago, actions Preview / Live / Add / × |
| LevelMeter | — | idle, signal, clipping | 5 bars, listening colour |
| Modal | small, large | open, submitting, error | focus trapped, Esc closes, returns focus |
| Toast | info, success, error | — | bottom-right, 4 s |
| StatusBadge | Live, Listening, Projector on/off, Unsaved | — | pill radius |
