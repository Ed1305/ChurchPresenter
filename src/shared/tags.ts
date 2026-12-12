import { stripChords } from './chords'
// Formatting tags in lyrics: {st}bold{/st}, {it}italic{/it}, {r}red{/r} ...
// Chords ([G]) are removed first: they are for the band's chord view, never the projector.
// Text is HTML-escaped first; only known tags become markup, so lyrics can never inject HTML.

export interface TagDef { tag: string; description: string; open: string; close: string }

export const DEFAULT_TAGS: TagDef[] = [
  { tag: 'r', description: 'Red', open: '<span style="color:#ff4d4d">', close: '</span>' },
  { tag: 'b', description: 'Black', open: '<span style="color:#000">', close: '</span>' },
  { tag: 'bl', description: 'Blue', open: '<span style="color:#4d8bff">', close: '</span>' },
  { tag: 'y', description: 'Yellow', open: '<span style="color:#ffd84d">', close: '</span>' },
  { tag: 'g', description: 'Green', open: '<span style="color:#4dd27a">', close: '</span>' },
  { tag: 'pk', description: 'Pink', open: '<span style="color:#ff7ac8">', close: '</span>' },
  { tag: 'o', description: 'Orange', open: '<span style="color:#ff9a3d">', close: '</span>' },
  { tag: 'pp', description: 'Purple', open: '<span style="color:#b77aff">', close: '</span>' },
  { tag: 'w', description: 'White', open: '<span style="color:#fff">', close: '</span>' },
  { tag: 'st', description: 'Bold', open: '<strong>', close: '</strong>' },
  { tag: 'it', description: 'Italic', open: '<em>', close: '</em>' },
  { tag: 'u', description: 'Underline', open: '<span style="text-decoration:underline">', close: '</span>' },
  { tag: 'su', description: 'Superscript', open: '<sup>', close: '</sup>' },
  { tag: 'sb', description: 'Subscript', open: '<sub>', close: '</sub>' },
  { tag: 'br', description: 'Line break', open: '<br>', close: '' }
]

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function renderTags(text: string, tags: TagDef[] = allTags()): string {
  const byName = new Map(tags.map((t) => [t.tag, t]))
  let html = escapeHtml(stripChords(text))
  html = html.replace(/\{(\/?)([a-z0-9]+)\}/gi, (m, slash: string, name: string) => {
    const t = byName.get(name.toLowerCase())
    if (!t) return m
    return slash ? t.close : t.open
  })
  return html.replace(/\n/g, '<br>')
}

export const stripTags = (text: string) => stripChords(text).replace(/\{\/?[a-z0-9]+\}/gi, '')

/** Custom tags come from the operator; only simple inline markup with styles is allowed. */
export function safeTag(t: TagDef): boolean {
  const html = `${t.open}${t.close}`
  if (!/^[a-z0-9]{1,12}$/i.test(t.tag)) return false
  if (/<\s*(script|iframe|object|embed|link|meta|style|img|svg|a)\b/i.test(html)) return false
  if (/\bon\w+\s*=|javascript:|url\s*\(/i.test(html)) return false
  return /^(<\/?(span|strong|em|u|sup|sub|br|div|p|small|big|b|i)(\s+style="[^"<>]*")?\s*\/?>)*$/i.test(html.replace(/\s+(?=>)/g, ''))
}

let extra: TagDef[] = []
/** Called whenever settings change, in every window. */
export function setCustomTags(tags: TagDef[] | undefined): void {
  extra = (tags ?? []).filter((t) => safeTag(t) && !DEFAULT_TAGS.some((d) => d.tag === t.tag))
}
export const allTags = (): TagDef[] => [...DEFAULT_TAGS, ...extra]
