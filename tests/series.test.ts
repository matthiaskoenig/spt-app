import { describe, expect, it } from 'vitest'

import {
  extent,
  floorIndex,
  frameAt,
  interpolate,
  nearestIndex,
  playbackPosition,
} from '@/lib/series'

describe('series', () => {
  const xs = [0, 10, 20, 30]

  it('finds floor and nearest indices', () => {
    expect(floorIndex(xs, -5)).toBe(0)
    expect(floorIndex(xs, 0)).toBe(0)
    expect(floorIndex(xs, 19.9)).toBe(1)
    expect(floorIndex(xs, 20)).toBe(2)
    expect(floorIndex(xs, 99)).toBe(3)
    expect(floorIndex([], 1)).toBe(-1)
    expect(nearestIndex(xs, 14)).toBe(1)
    expect(nearestIndex(xs, 16)).toBe(2)
    expect(nearestIndex(xs, 31)).toBe(3)
  })

  it('interpolates without extrapolating', () => {
    const ys = [0, 1, null, 3]
    expect(interpolate(xs, ys, 5)).toBeCloseTo(0.5)
    expect(interpolate(xs, ys, 10)).toBe(1)
    expect(interpolate(xs, ys, 15)).toBeNull()
    expect(interpolate(xs, ys, 30)).toBe(3)
    expect(interpolate(xs, ys, 30.5)).toBeNull()
    expect(interpolate(xs, ys, -1)).toBeNull()
  })

  it('maps playback positions to frames and back', () => {
    const frames = Array.from({ length: 200 }, (_, i) => (86400 * i) / 199)
    expect(frameAt(frames, 12, 0)).toBe(0)
    expect(frameAt(frames, 12, 1)).toBe(12)
    expect(frameAt(frames, 12, 1000)).toBe(199)
    const seconds = playbackPosition(frames, 12, 43200)
    expect(frames[frameAt(frames, 12, seconds)]).toBeCloseTo(43200, -3)
    for (let frame = 0; frame < frames.length; frame++) {
      expect(frameAt(frames, 12, playbackPosition(frames, 12, frames[frame] as number))).toBe(frame)
    }
  })

  it('computes the extent of finite values', () => {
    expect(extent([3, null, -1, Number.NaN, 2])).toEqual([-1, 3])
    expect(extent([])).toEqual([0, 1])
  })
})
