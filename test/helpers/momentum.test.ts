import { describe, it, expect } from 'vitest'
import { applyMomentum, applyScaleMomentum } from '~/helpers/momentum'
import type { ArtboardState } from '~/types'
import type { Boundaries } from '~/types/geometry'

/**
 * Create a minimal ArtboardState with only the fields used by momentum functions.
 */
function createState(
  overrides: Partial<
    Pick<
      ArtboardState,
      'offset' | 'scale' | 'momentum' | 'scaleVelocity' | 'lastLoopTimestamp'
    >
  > = {},
): ArtboardState {
  return {
    offset: { x: 0, y: 0 },
    scale: 1,
    animation: null,
    momentum: null,
    momentumStopTimestamp: 0,
    artboardSize: null,
    interaction: 'none',
    touchDirection: 'none',
    lastAnimateToTimestamp: 0,
    lastLoopTimestamp: 0,
    rootRect: {
      x: 0,
      y: 0,
      width: 1000,
      height: 1000,
      top: 0,
      right: 1000,
      bottom: 1000,
      left: 0,
      toJSON() {},
    } as DOMRect,
    rootSize: { width: 1000, height: 1000 },
    scaleVelocity: null,
    ...overrides,
  }
}

const WIDE_BOUNDARIES: Boundaries = {
  xMin: -10000,
  xMax: 10000,
  yMin: -10000,
  yMax: 10000,
}

const TIGHT_BOUNDARIES: Boundaries = {
  xMin: -100,
  xMax: 100,
  yMin: -50,
  yMax: 50,
}

/**
 * Simulate applyMomentum for a fixed duration at a given fps.
 * Returns the final state and number of frames where momentum was still active.
 */
function simulateMomentum(
  fps: number,
  durationSeconds: number,
  initialState: Partial<
    Pick<
      ArtboardState,
      'offset' | 'scale' | 'momentum' | 'scaleVelocity' | 'lastLoopTimestamp'
    >
  >,
  boundaries: Boundaries,
): { state: ArtboardState; activeFrames: number } {
  // Loop timestamps are in milliseconds, like the requestAnimationFrame time.
  const frameDuration = 1000 / fps
  const state = createState(initialState)
  let currentTime = state.lastLoopTimestamp
  let activeFrames = 0

  const totalFrames = Math.round(durationSeconds * fps)
  for (let i = 0; i < totalFrames; i++) {
    currentTime += frameDuration
    const done = applyMomentum(state, currentTime, boundaries)
    state.lastLoopTimestamp = currentTime
    if (!done) {
      activeFrames++
    } else {
      break
    }
  }

  return { state, activeFrames }
}

/**
 * Simulate applyScaleMomentum for a fixed duration at a given fps.
 */
function simulateScaleMomentum(
  fps: number,
  durationSeconds: number,
  initialState: Partial<
    Pick<
      ArtboardState,
      'offset' | 'scale' | 'momentum' | 'scaleVelocity' | 'lastLoopTimestamp'
    >
  >,
  minScale: number,
  maxScale: number,
): { state: ArtboardState; activeFrames: number } {
  // Loop timestamps are in milliseconds, like the requestAnimationFrame time.
  const frameDuration = 1000 / fps
  const state = createState(initialState)
  let currentTime = state.lastLoopTimestamp
  let activeFrames = 0

  const totalFrames = Math.round(durationSeconds * fps)
  for (let i = 0; i < totalFrames; i++) {
    currentTime += frameDuration
    const done = applyScaleMomentum(state, currentTime, minScale, maxScale)
    state.lastLoopTimestamp = currentTime
    if (!done) {
      activeFrames++
    } else {
      break
    }
  }

  return { state, activeFrames }
}

const FPS_VALUES = [30, 60, 120]

describe('applyMomentum', () => {
  it('travels the same distance at every frame rate', () => {
    const results = FPS_VALUES.map((fps) =>
      simulateMomentum(
        fps,
        2,
        {
          offset: { x: 0, y: 0 },
          momentum: { x: 1000, y: 500, deceleration: 0.95 },
          lastLoopTimestamp: 0,
        },
        WIDE_BOUNDARIES,
      ),
    )

    // A velocity v that decays by 0.95 per 1/60s travels
    // v * (1 - 0.95^(60 * t)) / (-60 * ln(0.95)) within t seconds:
    // 324.24px for 1000px/s after 2s.
    for (const { state } of results) {
      expect(state.offset.x).toBeCloseTo(324.24, 1)
      expect(state.offset.y).toBeCloseTo(162.12, 1)
    }
  })

  it('pulls an overshoot back at the same speed at every frame rate', () => {
    // 60px past xMax, with the momentum animateToBoundary() sets.
    const results = FPS_VALUES.map((fps) =>
      simulateMomentum(
        fps,
        0.1,
        {
          offset: { x: 160, y: 0 },
          momentum: { x: 60, y: 0, deceleration: 0.95 },
          lastLoopTimestamp: 0,
        },
        TIGHT_BOUNDARIES,
      ),
    )

    // Outside the boundaries, velocity and overshoot both decay by 0.85 per
    // 1/60s: (60 + 60 * 0.1) * 0.85^6 = 24.89px overshoot after 100ms.
    for (const { state } of results) {
      expect(state.offset.x).toBeCloseTo(124.89, 1)
    }
  })

  it('settles at the same time at every frame rate after a fling into the edge', () => {
    const results = FPS_VALUES.map((fps) =>
      simulateMomentum(
        fps,
        3,
        {
          offset: { x: 0, y: 0 },
          momentum: { x: 1000, y: 500, deceleration: 0.95 },
          lastLoopTimestamp: 0,
        },
        TIGHT_BOUNDARIES,
      ),
    )

    const durations = results.map((r, i) => r.activeFrames / FPS_VALUES[i]!)
    for (const duration of durations) {
      expect(duration).toBeLessThan(3)
      expect(Math.abs(duration - durations[1]!)).toBeLessThan(0.05)
    }

    for (const { state } of results) {
      expect(state.offset.x).toBeLessThanOrEqual(TIGHT_BOUNDARIES.xMax + 1.5)
      expect(state.offset.y).toBeLessThanOrEqual(TIGHT_BOUNDARIES.yMax + 1.5)
    }
  })

  it('momentum completes at roughly the same time regardless of fps', () => {
    const results = FPS_VALUES.map((fps) =>
      simulateMomentum(
        fps,
        5,
        {
          offset: { x: 0, y: 0 },
          momentum: { x: 1000, y: 500, deceleration: 0.95 },
          lastLoopTimestamp: 0,
        },
        WIDE_BOUNDARIES,
      ),
    )

    // Convert active frames to duration in seconds.
    const durations = results.map((r, i) => r.activeFrames / FPS_VALUES[i]!)

    // All durations should be within 0.1s of each other.
    for (let i = 1; i < durations.length; i++) {
      expect(Math.abs(durations[i]! - durations[0]!)).toBeLessThan(0.1)
    }
  })

  it('returns true immediately when momentum is null', () => {
    const state = createState({ momentum: null, lastLoopTimestamp: 0 })
    const done = applyMomentum(state, 0.016, WIDE_BOUNDARIES)
    expect(done).toBe(true)
  })

  it('returns true and clears momentum when deltaTime > 0.5s', () => {
    const state = createState({
      momentum: { x: 1000, y: 500, deceleration: 0.95 },
      lastLoopTimestamp: 0,
    })
    const done = applyMomentum(state, 1000, WIDE_BOUNDARIES)
    expect(done).toBe(true)
    expect(state.momentum).toBe(null)
  })
})

describe('applyScaleMomentum', () => {
  it('moves scale and offset towards the target independent of the frame rate', () => {
    // 100ms is a whole number of frames at 30, 60 and 120fps.
    const results = FPS_VALUES.map((fps) =>
      simulateScaleMomentum(
        fps,
        0.1,
        {
          offset: { x: 100, y: 100 },
          scale: 1,
          scaleVelocity: { x: 200, y: 200, scale: 2 },
          lastLoopTimestamp: 0,
        },
        0.1,
        5,
      ),
    )

    // At 60fps the remaining distance shrinks by 0.91 per frame:
    // 0.91^6 = 0.5679 of the distance is left after 100ms.
    for (const { state } of results) {
      expect(state.scale).toBeCloseTo(1.4321, 3)
      expect(state.offset.x).toBeCloseTo(143.21, 1)
      expect(state.offset.y).toBeCloseTo(143.21, 1)
    }
  })

  it('decays a target scale above maxScale independent of the frame rate', () => {
    const results = FPS_VALUES.map((fps) =>
      simulateScaleMomentum(
        fps,
        0.1,
        {
          offset: { x: 0, y: 0 },
          scale: 5,
          scaleVelocity: { x: 0, y: 0, scale: 5 },
          lastLoopTimestamp: 0,
        },
        0.1,
        3,
      ),
    )

    // At 60fps the target scale shrinks by 0.95 per frame: 5 * 0.95^6.
    for (const { state } of results) {
      expect(state.scaleVelocity?.scale).toBeCloseTo(3.6755, 3)
    }
  })

  it('returns true immediately when scaleVelocity is null', () => {
    const state = createState({ scaleVelocity: null, lastLoopTimestamp: 0 })
    const done = applyScaleMomentum(state, 0.016, 0.1, 5)
    expect(done).toBe(true)
  })

  it('returns true and clears scaleVelocity when deltaTime > 0.5s', () => {
    const state = createState({
      scaleVelocity: { x: 200, y: 200, scale: 2 },
      lastLoopTimestamp: 0,
    })
    const done = applyScaleMomentum(state, 1000, 0.1, 5)
    expect(done).toBe(true)
    expect(state.scaleVelocity).toBe(null)
  })
})
