// Limits on files brought into ChurchPresenter (pictures, audio, video, songs, Bibles, service
// and theme files). The open dialogs already filter by type, but a name can be typed into them,
// so the type and the size are checked again here before anything is read or copied.
import { statSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { UserError } from './db/repos'

export const PICTURE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp']
export const AUDIO_EXTS = ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus']
export const VIDEO_EXTS = ['mp4', 'webm', 'm4v', 'mov', 'mkv']

const MB = 1024 * 1024
export const MAX_BYTES = {
  picture: 50 * MB,
  audio: 1024 * MB,
  video: 4096 * MB,
  song: 5 * MB,
  bible: 300 * MB,
  /** service and theme files carry their pictures or background video inside them */
  bundle: 500 * MB
} as const

/** "mp4" from "C:\\Videos\\Loop.MP4" */
export const extOf = (file: string): string => extname(file).slice(1).toLowerCase()

export function sizeText(bytes: number): string {
  return bytes >= 1024 * MB ? `${(bytes / (1024 * MB)).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / MB))} MB`
}

/** Throws a friendly error when a size is over the limit. */
export function checkSize(bytes: number, maxBytes: number, name: string): void {
  if (bytes > maxBytes) throw new UserError(`“${name}” is too big (${sizeText(bytes)}). Files like this can be up to ${sizeText(maxBytes)}.`)
}

/**
 * Checks a file on disk before it is read or copied: it must be a file, have one of the
 * expected extensions (when given) and be no bigger than maxBytes.
 */
export function checkFile(path: string, opts: { exts?: readonly string[]; maxBytes: number }): void {
  const name = basename(path)
  if (opts.exts && !opts.exts.includes(extOf(path))) throw new UserError(`“${name}” is not a type of file ChurchPresenter can use here.`)
  let size: number
  try {
    const st = statSync(path)
    if (!st.isFile()) throw new Error('not a file')
    size = st.size
  } catch {
    throw new UserError(`“${name}” could not be opened.`)
  }
  checkSize(size, opts.maxBytes, name)
}

/** The size limit for a picture, audio or video file, by its extension; null for other types. */
export function mediaLimit(file: string): number | null {
  const e = extOf(file)
  if (PICTURE_EXTS.includes(e)) return MAX_BYTES.picture
  if (AUDIO_EXTS.includes(e)) return MAX_BYTES.audio
  if (VIDEO_EXTS.includes(e)) return MAX_BYTES.video
  return null
}
