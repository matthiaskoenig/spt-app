import type { FieldId, Timecourse, Values } from './types'

/** Index of the last element of ascending ``values`` that is <= ``x`` (0 if before start). */
export function floorIndex(values: readonly number[], x: number): number {
  let low = 0
  let high = values.length - 1
  if (high < 0) return -1
  if (x <= (values[0] as number)) return 0
  if (x >= (values[high] as number)) return high
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if ((values[middle] as number) <= x) low = middle
    else high = middle
  }
  return low
}

/** Index of the element of ascending ``values`` nearest to ``x``. */
export function nearestIndex(values: readonly number[], x: number): number {
  const index = floorIndex(values, x)
  if (index < 0 || index >= values.length - 1) return index
  const lower = values[index] as number
  const upper = values[index + 1] as number
  return x - lower <= upper - x ? index : index + 1
}

/**
 * Linear interpolation of ``ys`` at ``x``. Returns null outside the sampled
 * interval (no extrapolation) and where a neighbouring value is missing.
 */
export function interpolate(xs: readonly number[], ys: Values, x: number): number | null {
  if (!xs.length) return null
  const first = xs[0] as number
  const last = xs[xs.length - 1] as number
  if (x < first - 1e-9 || x > last + 1e-9) return null
  const index = floorIndex(xs, x)
  const x0 = xs[index] as number
  const y0 = ys[index] ?? null
  if (index === xs.length - 1 || Math.abs(x - x0) < 1e-9) return y0
  const x1 = xs[index + 1] as number
  const y1 = ys[index + 1] ?? null
  if (y0 === null || y1 === null) return null
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
}

/** Lobule mean of a field at time ``t`` (seconds), null after the history ends. */
export function meanAt(timecourse: Timecourse, field: FieldId, t: number): number | null {
  return interpolate(timecourse.time, timecourse.fields[field].mean, t)
}

/** Simulation time shown by a video frame at playback position ``seconds``. */
export function frameAt(frameTimes: readonly number[], fps: number, seconds: number): number {
  const frame = Math.floor(seconds * fps + 1e-6)
  return Math.min(Math.max(frame, 0), frameTimes.length - 1)
}

/** Playback position that shows the frame nearest to simulation time ``t``. */
export function playbackPosition(frameTimes: readonly number[], fps: number, t: number): number {
  const frame = nearestIndex(frameTimes, t)
  return (Math.max(frame, 0) + 0.5) / fps
}

/** Minimum and maximum of finite values. */
export function extent(values: Iterable<number | null | undefined>): [number, number] {
  let low = Infinity
  let high = -Infinity
  for (const value of values) {
    if (value === null || value === undefined || !Number.isFinite(value)) continue
    if (value < low) low = value
    if (value > high) high = value
  }
  return low <= high ? [low, high] : [0, 1]
}
