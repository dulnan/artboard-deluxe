import { defineArtboardPlugin } from '../defineArtboardPlugin'

/**
 * Registers a requestAnimationFrame callback for the artboard.
 *
 * The loop stops while nothing changes and starts again when the artboard
 * requests a frame.
 */
export const raf = defineArtboardPlugin<{
  /**
   * Cap the frame rate to the given value (e.g. 30, 60, 120).
   *
   * When set, artboard.loop() is only called when the elapsed time since the
   * last frame exceeds the target interval. Useful for debugging frame-rate
   * dependent behavior.
   *
   * When not set, artboard.loop() is called on every animation frame.
   */
  fps?: number
}>(function (artboard, options) {
  let rafId: number | null = null
  let destroyed = false
  const fpsInterval = options.computed((opts) =>
    opts?.fps ? 1000 / opts.fps : 0,
  )
  let lastTime = 0

  function schedule() {
    if (destroyed || rafId !== null) {
      return
    }
    rafId = window.requestAnimationFrame(loop)
  }

  function loop(currentTime: number) {
    rafId = null
    const interval = fpsInterval.value
    if (interval) {
      if (currentTime - lastTime < interval) {
        // Too early for the capped frame rate: try again next frame.
        schedule()
        return
      }
      lastTime = currentTime - ((currentTime - lastTime) % interval)
    }

    const ctx = artboard.loop(currentTime)

    // Keep looping only while something changes.
    if (ctx.changed) {
      schedule()
    }
  }

  const unsubscribe = artboard.onRequestFrame(schedule)

  function destroy() {
    destroyed = true
    unsubscribe()
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId)
      rafId = null
    }
  }

  schedule()

  return {
    options,
    destroy,
  }
})
