import { describe, expect, it } from 'vitest'
import { canvasWidthFor } from '../screen'

describe('canvasWidthFor', () => {
  it('fills a 4:3 projector (800x600) with no black bars', () => {
    expect(canvasWidthFor(800, 600)).toBe(1440)
  })
  it('keeps 16:9 for a 1920x1080 screen', () => {
    expect(canvasWidthFor(1920, 1080)).toBe(1920)
  })
  it('stays 16:9 before the window has a size', () => {
    expect(canvasWidthFor(0, 0)).toBe(1920)
  })
})
