import { dampen, lerp } from '.'
import type { ArtboardState } from '../types'
import type { Boundaries } from '../types/geometry'

/** Deceleration per 1/60s while an axis is outside the boundaries. */
const OVERSCROLL_DECELERATION = 0.85

/** How far an offset may be outside the boundaries to count as inside. */
const BOUNDARY_TOLERANCE = 1.5

/** Below this velocity (px/s) the momentum of an axis is finished. */
const MIN_VELOCITY = 2

/**
 * The distance travelled within `deltaTime` seconds by a velocity that decays
 * by `deceleration` per 1/60s.
 *
 * Integrating the decay (instead of moving by the velocity of the frame) makes
 * the distance independent of the frame rate.
 */
function decayingDistance(
  velocity: number,
  deceleration: number,
  deltaTime: number,
): number {
  if (deceleration >= 1) {
    return velocity * deltaTime
  }
  if (deceleration <= 0) {
    return 0
  }
  const rate = -60 * Math.log(deceleration)
  return (velocity * (1 - Math.pow(deceleration, deltaTime * 60))) / rate
}

/**
 * Advances one axis by `deltaTime` seconds.
 *
 * Inside the boundaries the velocity decays by `deceleration` per 1/60s.
 * Outside, the velocity and the overshoot both decay by
 * OVERSCROLL_DECELERATION per 1/60s, which pulls the axis back.
 *
 * @returns The new offset and velocity.
 */
function advanceAxis(
  offset: number,
  velocity: number,
  min: number,
  max: number,
  deceleration: number,
  deltaTime: number,
): [number, number] {
  const frames = deltaTime * 60

  if (offset - max > BOUNDARY_TOLERANCE || offset - min < -BOUNDARY_TOLERANCE) {
    // Exact solution for an overshoot o pushed by a velocity v, where both
    // decay at the same rate: o(t) = (o + v * t) * decay(t).
    const bound = offset > max ? max : min
    const decay = Math.pow(OVERSCROLL_DECELERATION, frames)
    return [
      bound + (offset - bound + velocity * deltaTime) * decay,
      velocity * decay,
    ]
  }

  const decay = Math.pow(Math.max(deceleration, 0), frames)
  const newOffset = offset + decayingDistance(velocity, deceleration, deltaTime)

  // Crossing a boundary in this frame dampens the overshoot.
  return [dampen(newOffset, min, max, decay), velocity * decay]
}

function isWithinBoundaries(offset: number, min: number, max: number) {
  return (
    offset - min >= -BOUNDARY_TOLERANCE && offset - max <= BOUNDARY_TOLERANCE
  )
}

/**
 * Applies the momentum.
 *
 * @returns Whether the momentum animation has reached its end.
 */
export function applyMomentum(
  state: ArtboardState,
  currentTime: number,
  boundaries: Boundaries,
): boolean {
  if (state.momentum === null) {
    return true
  }
  const deltaTime = (currentTime - state.lastLoopTimestamp) / 1000

  if (deltaTime > 0.5) {
    state.momentum = null
    return true
  }

  const inBoundsX = isWithinBoundaries(
    state.offset.x,
    boundaries.xMin,
    boundaries.xMax,
  )
  const inBoundsY = isWithinBoundaries(
    state.offset.y,
    boundaries.yMin,
    boundaries.yMax,
  )

  const deceleration = state.momentum.deceleration

  const [x, velocityX] = advanceAxis(
    state.offset.x,
    state.momentum.x,
    boundaries.xMin,
    boundaries.xMax,
    deceleration,
    deltaTime,
  )
  const [y, velocityY] = advanceAxis(
    state.offset.y,
    state.momentum.y,
    boundaries.yMin,
    boundaries.yMax,
    deceleration,
    deltaTime,
  )

  state.offset.x = x
  state.offset.y = y
  state.momentum.x = velocityX
  state.momentum.y = velocityY

  // Momentum is finished when the velocity is below a certain threshold and
  // the offset is within the boundaries.
  return (
    Math.abs(velocityX) < MIN_VELOCITY &&
    Math.abs(velocityY) < MIN_VELOCITY &&
    inBoundsX &&
    inBoundsY
  )
}

export function applyScaleMomentum(
  state: ArtboardState,
  currentTime: number,
  _minScale: number,
  maxScale: number,
): boolean {
  const deceleration = 0.09
  const minThreshold = 0.01

  if (!state.scaleVelocity) {
    return true
  }

  const deltaTime = (currentTime - state.lastLoopTimestamp) / 1000

  if (deltaTime > 0.5) {
    state.scaleVelocity = null
    return true
  }

  if (state.scaleVelocity.scale > maxScale) {
    state.scaleVelocity.scale =
      state.scaleVelocity.scale * Math.pow(0.95, deltaTime * 60)
  }

  const dtDeceleration = 1 - Math.pow(1 - deceleration, deltaTime * 60)
  state.offset.x = lerp(state.offset.x, state.scaleVelocity.x, dtDeceleration)
  state.offset.y = lerp(state.offset.y, state.scaleVelocity.y, dtDeceleration)
  state.scale = lerp(state.scale, state.scaleVelocity.scale, dtDeceleration)

  const vxDone = Math.abs(state.scaleVelocity.x - state.offset.x) < minThreshold
  const vyDone = Math.abs(state.scaleVelocity.y - state.offset.y) < minThreshold
  const scaleDone =
    Math.abs(state.scaleVelocity.scale - state.scale) < minThreshold

  const isDone = vxDone && vyDone && scaleDone

  if (isDone) {
    state.offset.x = state.scaleVelocity.x
    state.offset.y = state.scaleVelocity.y
    state.scale = state.scaleVelocity.scale
  }

  return isDone
}
