// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { createArtboard } from '~/artboard/createArtboard'
import { touch } from '~/plugins/touch'
import type { Artboard, ArtboardOptions } from '~/types'

// jsdom does not provide ResizeObserver.
globalThis.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof globalThis.ResizeObserver

const NON_FINITE = [NaN, Infinity, -Infinity]

function createTestArtboard(options: ArtboardOptions = {}) {
  const rootEl = document.createElement('div')
  Object.defineProperty(rootEl, 'offsetWidth', { value: 1000 })
  Object.defineProperty(rootEl, 'offsetHeight', { value: 800 })
  const artboard = createArtboard(rootEl, [], options)
  artboard.setArtboardSize(1000, 3000)
  artboard.setOffset(100, -200, true)
  artboard.setScale(1.5, true)
  return { artboard, rootEl }
}

/** Runs loops for one second. */
function runLoops(artboard: Artboard) {
  for (let i = 1; i <= 60; i++) {
    artboard.loop(i * (1000 / 60))
  }
}

function expectFiniteState(artboard: Artboard) {
  const offset = artboard.getOffset()
  expect(Number.isFinite(offset.x)).toBe(true)
  expect(Number.isFinite(offset.y)).toBe(true)
  expect(Number.isFinite(artboard.getScale())).toBe(true)
}

describe('non-finite values', () => {
  describe('initTransform', () => {
    it.each(NON_FINITE)('falls back to the default transform for %s', (v) => {
      const rootEl = document.createElement('div')
      const artboard = createArtboard(rootEl, [], {
        initTransform: { x: v, y: v, scale: v },
      })

      expect(artboard.getOffset()).toEqual({ x: 0, y: 0 })
      expect(artboard.getScale()).toBe(1)
    })
  })

  describe('setOffset', () => {
    describe.each([false, true])('with immediate: %s', (immediate) => {
      it.each(NON_FINITE)('keeps the current x for %s and applies y', (v) => {
        const { artboard } = createTestArtboard()

        artboard.setOffset(v, -300, immediate)

        expect(artboard.getOffset()).toEqual({ x: 100, y: -300 })
      })

      it.each(NON_FINITE)('keeps the current y for %s and applies x', (v) => {
        const { artboard } = createTestArtboard()

        artboard.setOffset(50, v, immediate)

        expect(artboard.getOffset()).toEqual({ x: 50, y: -200 })
      })
    })

    it('keeps the current offset when the options produce an infinite offset', () => {
      const { artboard } = createTestArtboard({ springDamping: Infinity })

      // Past the edges the overshoot is multiplied by the spring damping.
      artboard.setOffset(5000, 5000)

      expect(artboard.getOffset()).toEqual({ x: 100, y: -200 })
    })

    it('keeps a finite offset when overscrollBounds is NaN', () => {
      const { artboard } = createTestArtboard({ overscrollBounds: NaN })

      artboard.setOffset(50, -300, true)

      expect(artboard.getOffset()).toEqual({ x: 50, y: -300 })
    })
  })

  describe('setScale', () => {
    describe.each([false, true])('with immediate: %s', (immediate) => {
      it.each(NON_FINITE)('keeps the current scale for %s', (v) => {
        const { artboard } = createTestArtboard()

        artboard.setScale(v, immediate)

        expect(artboard.getScale()).toBe(1.5)
      })
    })

    it('keeps the current scale when the options produce an infinite scale', () => {
      const { artboard } = createTestArtboard()
      // With minScale above maxScale the dampening divides by zero.
      artboard.setOptions({ minScale: 2, maxScale: 1 })

      artboard.setScale(2)

      expect(artboard.getScale()).toBe(1.5)
    })
  })

  describe('setArtboardSize', () => {
    it.each(NON_FINITE)('keeps the current size for %s', (v) => {
      const { artboard } = createTestArtboard()

      artboard.setArtboardSize(v, 500)
      artboard.setArtboardSize(500, v)

      expect(artboard.getArtboardSize()).toEqual({ width: 1000, height: 3000 })
      // The boundaries stay finite, so offsets can still be set.
      artboard.setOffset(0, 0, true)
      expectFiniteState(artboard)
    })
  })

  describe('loop', () => {
    it('stops an animation to a non-finite target and keeps the offset', () => {
      const { artboard } = createTestArtboard()

      artboard.animateTo('test', NaN, -300)
      runLoops(artboard)

      expect(artboard.getOffset()).toEqual({ x: 100, y: -200 })
      expect(artboard.getAnimation()).toBeNull()
    })

    it('stops a non-finite momentum and keeps the offset', () => {
      const { artboard } = createTestArtboard()

      artboard.setMomentum(Infinity, 0)
      artboard.setInteraction('momentum')
      const ctx = artboard.loop(16)

      expect(ctx.offset).toEqual({ x: 100, y: -200 })
      expect(artboard.getOffset()).toEqual({ x: 100, y: -200 })
      expect(artboard.getMomentum()).toBeNull()
      expect(artboard.getInteraction()).toBe('none')
    })

    it('stops a scale momentum to a non-finite target and keeps the scale', () => {
      const { artboard } = createTestArtboard()

      artboard.setScaleTarget(0, 0, NaN)
      artboard.setInteraction('momentumScaling')
      runLoops(artboard)

      expect(artboard.getScale()).toBe(1.5)
      expect(artboard.getOffset()).toEqual({ x: 100, y: -200 })
      expect(artboard.getScaleTarget()).toBeNull()
      expect(artboard.getInteraction()).toBe('none')
    })
  })

  describe('touch pinch', () => {
    function touchEvent(type: string, points: [number, number][]) {
      const touches = points.map(([clientX, clientY]) => ({
        clientX,
        clientY,
      }))
      const event = new Event(type, { bubbles: true, cancelable: true })
      Object.assign(event, { touches, changedTouches: touches })
      event.preventDefault = vi.fn()
      return event
    }

    it.each<[string, [number, number][]]>([
      [
        'fingers still at the same point (0/0)',
        [
          [300, 300],
          [300, 300],
        ],
      ],
      [
        'fingers moving apart (x/0)',
        [
          [250, 300],
          [350, 300],
        ],
      ],
    ])(
      'keeps a finite state when a pinch starts with both fingers on one point and %s',
      (_name, movePoints) => {
        const { artboard, rootEl } = createTestArtboard()
        artboard.addPlugin(touch())

        rootEl.dispatchEvent(
          touchEvent('touchstart', [
            [300, 300],
            [300, 300],
          ]),
        )
        // The first move starts the drag, the second one scales.
        rootEl.dispatchEvent(
          touchEvent('touchmove', [
            [300, 300],
            [300, 300],
          ]),
        )
        rootEl.dispatchEvent(touchEvent('touchmove', movePoints))
        runLoops(artboard)

        expectFiniteState(artboard)
      },
    )
  })
})
