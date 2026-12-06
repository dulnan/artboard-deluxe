// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createArtboard } from '~/artboard/createArtboard'
import { dom } from '~/plugins/dom'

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

function entry(
  target: Element,
  width: number,
  height: number,
): ResizeObserverEntry {
  const size = [{ inlineSize: width, blockSize: height }]
  return {
    target,
    contentBoxSize: size,
    borderBoxSize: size,
    contentRect: { width, height },
  } as unknown as ResizeObserverEntry
}

describe('ResizeObserver handling', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps a root resize when another element resizes in the next frame', () => {
    const rootEl = document.createElement('div')
    const artboardEl = document.createElement('div')
    rootEl.appendChild(artboardEl)
    const artboard = createArtboard(rootEl, [dom({ element: artboardEl })])

    fireResize([entry(rootEl, 1000, 800), entry(artboardEl, 500, 500)])

    fireResize([entry(rootEl, 600, 400)])
    vi.advanceTimersByTime(16)
    fireResize([entry(artboardEl, 700, 700)])
    vi.advanceTimersByTime(1000)

    expect(artboard.getRootSize()).toEqual({ width: 600, height: 400 })
    expect(artboard.getArtboardSize()).toEqual({ width: 700, height: 700 })
  })

  it('applies the first size of an element observed by a plugin added later', () => {
    const rootEl = document.createElement('div')
    const artboardEl = document.createElement('div')
    const artboard = createArtboard(rootEl, [])
    fireResize([entry(rootEl, 1000, 800)])

    artboard.addPlugin(dom({ element: artboardEl }))
    fireResize([entry(artboardEl, 500, 500)])

    expect(artboard.getArtboardSize()).toEqual({ width: 500, height: 500 })
  })
})
