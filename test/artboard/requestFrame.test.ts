// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { createArtboard } from '~/artboard/createArtboard'
import { dom } from '~/plugins/dom'
import { pluginOptions } from '~/helpers/pluginOptions'
import type { Artboard } from '~/types'

type ObserverCallback = (entries: ResizeObserverEntry[]) => void

// jsdom does not provide ResizeObserver: capture the callback to fire it by hand.
let fireResize: ObserverCallback = () => {}
globalThis.ResizeObserver = class ResizeObserver {
  constructor(cb: ObserverCallback) {
    fireResize = cb
  }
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
  const listener = vi.fn()
  artboard.onRequestFrame(listener)
  return { artboard, rootEl, listener }
}

/** Runs loops until nothing changes anymore and returns the last time. */
function settle(artboard: Artboard, startTime = 0): number {
  let time = startTime
  for (let i = 0; i < 1000; i++) {
    time += 1000 / 60
    if (!artboard.loop(time).changed) {
      return time
    }
  }
  throw new Error('The artboard did not settle.')
}

describe('requestFrame', () => {
  it.each<[string, (artboard: Artboard) => void]>([
    ['setOffset', (a) => a.setOffset(10, 10)],
    ['setScale', (a) => a.setScale(2)],
    ['animateTo', (a) => a.animateTo('test', 0, -100)],
    ['setArtboardSize', (a) => a.setArtboardSize(500, 500)],
    ['setInteraction', (a) => a.setInteraction('dragging')],
    ['setMomentum', (a) => a.setMomentum(10, 10)],
    ['startMomentum with velocity', (a) => a.startMomentum({ x: 5, y: 5 })],
    ['startMomentum without velocity', (a) => a.startMomentum()],
    ['setScaleTarget', (a) => a.setScaleTarget(0, 0, 2)],
    ['setOption', (a) => a.setOption('margin', 10)],
    ['setOptions', (a) => a.setOptions({ margin: 10 })],
    ['options.set', (a) => a.options.set('margin', 10)],
    ['scrollDown', (a) => a.scrollDown()],
    ['zoomIn', (a) => a.zoomIn()],
    ['requestFrame', (a) => a.requestFrame()],
  ])('notifies listeners on %s', (_name, change) => {
    const { artboard, listener } = createTestArtboard()
    settle(artboard)
    listener.mockClear()

    change(artboard)

    expect(listener).toHaveBeenCalled()
  })

  it('notifies listeners on a ResizeObserver entry', () => {
    const { artboard, rootEl, listener } = createTestArtboard()
    settle(artboard)
    listener.mockClear()

    const size = [{ inlineSize: 600, blockSize: 400 }]
    fireResize([
      {
        target: rootEl,
        contentBoxSize: size,
      } as unknown as ResizeObserverEntry,
    ])

    expect(listener).toHaveBeenCalled()
  })

  it('notifies listeners when a plugin is added and when its options change', () => {
    const { artboard, listener } = createTestArtboard()
    settle(artboard)
    listener.mockClear()

    const definition = dom({ element: document.createElement('div') })
    artboard.addPlugin(definition)
    expect(listener).toHaveBeenCalled()

    listener.mockClear()
    definition.options.set('precision', 1)
    expect(listener).toHaveBeenCalledOnce()
  })

  it('stops listening to plugin options after removePlugin', () => {
    const { artboard, listener } = createTestArtboard()
    const definition = dom({ element: document.createElement('div') })
    const instance = artboard.addPlugin(definition)

    artboard.removePlugin(instance)
    listener.mockClear()
    definition.options.set('precision', 1)

    expect(listener).not.toHaveBeenCalled()
  })

  it('stops notifying after unsubscribing and after destroy', () => {
    const { artboard, listener } = createTestArtboard()
    const definition = dom({ element: document.createElement('div') })
    artboard.addPlugin(definition)
    const other = vi.fn()
    const unsubscribe = artboard.onRequestFrame(other)

    unsubscribe()
    artboard.setOffset(10, 10)
    expect(other).not.toHaveBeenCalled()

    artboard.destroy()
    listener.mockClear()
    artboard.setOffset(20, 20)
    definition.options.set('precision', 1)
    expect(listener).not.toHaveBeenCalled()
  })

  it('keeps notifying after a plugin loop threw', () => {
    const { artboard, listener } = createTestArtboard()
    artboard.addPlugin({
      options: pluginOptions({}),
      init: () => ({
        loop() {
          throw new Error('Plugin failed.')
        },
      }),
    })

    expect(() => artboard.loop(16)).toThrow('Plugin failed.')
    listener.mockClear()
    artboard.setOffset(10, 10)

    expect(listener).toHaveBeenCalled()
  })
})

describe('loop() changed', () => {
  it('is true on the first loop and false on a loop without changes', () => {
    const { artboard } = createTestArtboard()

    expect(artboard.loop(16).changed).toBe(true)
    expect(artboard.loop(32).changed).toBe(false)
  })

  it('is true for every frame of an animation including the last one', () => {
    const { artboard } = createTestArtboard()
    const time = settle(artboard)

    artboard.animateTo('test', 0, -500, 1, { duration: 100 })

    const frames: { changed: boolean; y: number }[] = []
    for (let i = 1; i <= 12; i++) {
      const ctx = artboard.loop(time + i * (1000 / 60))
      frames.push({ changed: ctx.changed, y: ctx.offset.y })
    }

    const lastChanged = frames.map((f) => f.changed).lastIndexOf(true)
    expect(frames.slice(0, lastChanged + 1).every((f) => f.changed)).toBe(true)
    // The last changed frame is the one where the animation reached its target.
    expect(frames[lastChanged]!.y).toBe(-500)
    expect(frames[lastChanged + 1]!.changed).toBe(false)
  })

  it('notifies once after the loop when the loop itself changes state', () => {
    const { artboard, listener } = createTestArtboard()
    const time = settle(artboard)

    // Momentum below the threshold ends in the next loop, which resets the
    // interaction from within the loop.
    artboard.setMomentum(1, 1)
    artboard.setInteraction('momentum')
    listener.mockClear()

    artboard.loop(time + 16)

    expect(artboard.getInteraction()).toBe('none')
    expect(listener).toHaveBeenCalledOnce()
  })

  it('applies momentum that starts after the loop was idle', () => {
    const { artboard } = createTestArtboard()
    artboard.loop(1000)
    expect(artboard.loop(1016).changed).toBe(false)

    // Two seconds later the user flicks.
    artboard.setTouchDirection('both')
    artboard.startMomentum({ x: 1000, y: 0 })
    const offsetBefore = artboard.getOffset().x
    artboard.loop(3016)

    expect(artboard.getInteraction()).toBe('momentum')
    expect(artboard.getOffset().x).toBeGreaterThan(offsetBefore)
  })
})
