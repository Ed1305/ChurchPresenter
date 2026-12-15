import type { Settings, ThemeData } from './types'

export const DEFAULT_THEME: ThemeData = {
  background: { type: 'solid', color: '#000000' },
  main: {
    family: 'Segoe UI', color: '#ffffff', size: 72, lineSpacing: 8, bold: true, italic: false,
    outline: { on: false, color: '#000000', size: 2 },
    shadow: { on: true, color: '#000000', size: 4 }
  },
  footer: { family: 'Segoe UI', color: '#d9d9d9', size: 28, bold: false, italic: false },
  alignH: 'center',
  alignV: 'middle',
  transitions: true,
  mainArea: { auto: true, x: 5, y: 5, w: 90, h: 78 },
  footerArea: { auto: true, x: 5, y: 86, w: 90, h: 11 }
}

/** Bundled with the app (renderer/src/assets/fonts), so it looks the same on every PC. */
export const CLEAN_FONT = 'Source Sans 3'

/** Big enough to read from the back of the hall; long verses still shrink to fit. */
export const SCRIPTURE_TEXT_SIZE = 96
export const SCRIPTURE_FOOTER_SIZE = 34
/** Bold, pure white on a dark plain-ish background, with a firm shadow: easy to read from far. */
export const SCRIPTURE_TEXT_WEIGHT = 700
export const SCRIPTURE_LINE_SPACING = 10
export const SCRIPTURE_SHADOW_SIZE = 4
export const SCRIPTURE_FOOTER_COLOR = '#e1e8f5'
export const SCRIPTURE_BACKGROUND: ThemeData['background'] = { type: 'gradient', from: '#0b1a33', to: '#02040a', direction: 'vertical' }

/** Clean, readable scripture: French on top, English underneath, in the bundled font. */
export const SCRIPTURE_CLEAN_THEME: { name: string; data: ThemeData } = {
  name: 'Scripture (clean)',
  data: {
    ...DEFAULT_THEME,
    background: SCRIPTURE_BACKGROUND,
    main: {
      family: CLEAN_FONT, color: '#ffffff', size: SCRIPTURE_TEXT_SIZE, lineSpacing: SCRIPTURE_LINE_SPACING, bold: true, weight: SCRIPTURE_TEXT_WEIGHT, italic: false,
      outline: { on: false, color: '#000000', size: 2 },
      shadow: { on: true, color: '#000000', size: SCRIPTURE_SHADOW_SIZE }
    },
    footer: { family: CLEAN_FONT, color: SCRIPTURE_FOOTER_COLOR, size: SCRIPTURE_FOOTER_SIZE, bold: false, italic: false },
    alignH: 'center',
    alignV: 'middle'
  }
}

export const BUILTIN_THEMES: { name: string; data: ThemeData }[] = [
  { name: 'Plain black', data: DEFAULT_THEME },
  {
    name: 'Midnight blue',
    data: { ...DEFAULT_THEME, background: { type: 'gradient', from: '#0b1d3a', to: '#02060f', direction: 'vertical' } }
  },
  {
    name: 'Scripture (serif)',
    data: {
      ...DEFAULT_THEME,
      background: { type: 'gradient', from: '#1d1408', to: '#000000', direction: 'radial' },
      main: { ...DEFAULT_THEME.main, family: 'Georgia', bold: false, size: 64 },
      alignH: 'left'
    }
  },
  {
    name: 'Lower third (for the stream)',
    data: {
      ...DEFAULT_THEME,
      background: { type: 'solid', color: '#00ff00' },
      main: { ...DEFAULT_THEME.main, size: 54, outline: { on: true, color: '#000000', size: 3 } },
      alignV: 'bottom',
      mainArea: { auto: false, x: 5, y: 66, w: 90, h: 22 },
      footerArea: { auto: false, x: 5, y: 89, w: 90, h: 8 }
    }
  },
  SCRIPTURE_CLEAN_THEME
]

/**
 * Pick which theme applies to an item.
 * song level: item/song theme > service theme > global
 * service level: service theme > item/song theme > global
 * global level: global only (an explicit per-item override in the service still wins)
 */
export function resolveThemeId(
  level: Settings['themeLevel'],
  ids: { itemOverride: string | null; content: string | null; service: string | null; global: string | null }
): string | null {
  if (ids.itemOverride) return ids.itemOverride
  if (level === 'global') return ids.global
  if (level === 'service') return ids.service ?? ids.content ?? ids.global
  return ids.content ?? ids.service ?? ids.global
}

export function backgroundCss(t: ThemeData, toUrl: (p: string) => string = (p) => p): string {
  const b = t.background
  switch (b.type) {
    case 'solid': return b.color
    case 'gradient': {
      if (b.direction === 'radial') return `radial-gradient(circle at center, ${b.from}, ${b.to})`
      const dir = b.direction === 'horizontal' ? 'to right' : b.direction === 'diagonal' ? 'to bottom right' : 'to bottom'
      return `linear-gradient(${dir}, ${b.from}, ${b.to})`
    }
    case 'image': return `${b.fill} url("${toUrl(b.path)}") center / cover no-repeat`
    case 'video': return b.fill
  }
}

/** The theme with its background swapped for a picture (OpenLP's "replace live background"). */
export function withBackground(t: ThemeData | null, path: string | null): ThemeData | null {
  if (!path) return t
  return { ...(t ?? DEFAULT_THEME), background: { type: 'image', path, fill: '#000000' } }
}
