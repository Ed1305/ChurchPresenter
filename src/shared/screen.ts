/** Slides are laid out on a canvas 1080 high and scaled to the screen. */
export const BASE_W = 1920
export const BASE_H = 1080

/** Canvas width (at 1080 high) matching the window's shape, so the projector is filled edge to edge:
 *  1440 for a 4:3 screen such as 800x600, 1920 for 16:9. 16:9 until the window has a size. */
export function canvasWidthFor(w: number, h: number): number {
  return w > 0 && h > 0 ? Math.round((BASE_H * w) / h) : BASE_W
}
