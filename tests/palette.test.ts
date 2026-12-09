import { describe, expect, it } from 'vitest'

import { hexToOklch, hueRamp, inkOn, meshColors, oklchToHex, patternColor } from '@/lib/palette'

describe('palette', () => {
  it('round-trips OKLCH conversions', () => {
    for (const hex of ['#257de0', '#f47230', '#00b894', '#191919', '#ffffff']) {
      const [L, C, h] = hexToOklch(hex)
      expect(oklchToHex(L, C, h)).toBe(hex)
    }
  })

  it('builds monotone dose ramps with visible steps in both modes', () => {
    for (const mode of ['light', 'dark'] as const) {
      for (let pattern = 0; pattern < 7; pattern++) {
        const ramp = hueRamp(patternColor(pattern, mode), 8, mode)
        const lightness = ramp.map((hex) => hexToOklch(hex)[0])
        for (let i = 1; i < lightness.length; i++) {
          const step = (lightness[i] as number) - (lightness[i - 1] as number)
          // Light mode darkens, dark mode lightens toward the highest dose.
          expect(mode === 'light' ? -step : step).toBeGreaterThanOrEqual(0.06)
        }
      }
    }
  })

  it('keeps fixed categorical slots and ordinal mesh colors', () => {
    expect(patternColor(0, 'light')).toBe('#257de0')
    expect(patternColor(6, 'dark')).toBe('#9887ef')
    expect(meshColors(6, 'light')).toHaveLength(6)
    expect(new Set(meshColors(6, 'dark')).size).toBe(6)
    expect(inkOn('#ffffff')).toBe('#191919')
    expect(inkOn('#0e3d7e')).toBe('#ffffff')
  })
})
