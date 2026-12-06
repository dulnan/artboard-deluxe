// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { createArtboard } from '~/artboard/createArtboard'

// jsdom does not provide ResizeObserver.
globalThis.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof globalThis.ResizeObserver

function createTestArtboard() {
  const rootEl = document.createElement('div')
  Object.defineProperty(rootEl, 'offsetWidth', { value: 1000 })
  Object.defineProperty(rootEl, 'offsetHeight', { value: 800 })
  const artboard = createArtboard(rootEl, [])
  artboard.setArtboardSize(1000, 3000)
  return artboard
}

describe('snap-back after overscroll', () => {
  it.each([20, 60, 150, 400])(
    'returns within the boundaries after a release %ipx past the edge without velocity',
    (overscroll) => {
      const artboard = createTestArtboard()
      const { yMax } = artboard.getBoundaries()

      // Drag past the bottom edge (dampened), then release without velocity.
      artboard.setInteraction('dragging')
      artboard.setOffset(null, yMax + overscroll)
      artboard.startMomentum()

      let time = 0
      for (let i = 0; i < 600; i++) {
        time += 1000 / 60
        artboard.loop(time)
      }

      expect(artboard.getInteraction()).toBe('none')
      expect(artboard.getOffset().y).toBeLessThanOrEqual(yMax + 1.5)
    },
  )
})
