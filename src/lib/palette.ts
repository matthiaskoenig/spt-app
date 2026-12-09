import { computed, ref, watch } from 'vue'

/**
 * Chart colors by role. Categorical slots, sequential ramps and chrome follow
 * the validated reference palette (light and dark steps are selected, not
 * flipped). Zonation patterns take categorical slots 1-7 in manuscript order
 * A-G; doses are an ordinal ramp of their pattern's hue; mesh resolutions an
 * ordinal blue ramp from coarse (light) to fine (dark).
 */

export type Theme = 'light' | 'dark'

const CATEGORICAL: Record<Theme, string[]> = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
}

/** Blue sequential ramp, steps 100 to 700. */
export const BLUE_RAMP = [
  '#cce3fd',
  '#b6d5f8',
  '#9dc8f7',
  '#84b9f3',
  '#6aabf1',
  '#519ced',
  '#338ced',
  '#257de0',
  '#2370cd',
  '#1b64be',
  '#1757ac',
  '#0f4a96',
  '#0e3d7e',
]

interface Chrome {
  surface: string
  page: string
  ink: string
  secondary: string
  grid: string
  axis: string
  border: string
}

const CHROME: Record<Theme, Chrome> = {
  light: {
    surface: '#ffffff',
    page: '#f9f9f9',
    ink: '#191919',
    secondary: '#666666',
    grid: '#e7e7e7',
    axis: '#c2c2c2',
    border: 'rgba(11,11,11,0.10)',
  },
  dark: {
    surface: '#191919',
    page: '#0b0b0b',
    ink: '#efefef',
    secondary: '#9c9c9c',
    grid: '#303030',
    axis: '#474747',
    border: 'rgba(255,255,255,0.10)',
  },
}

const STORAGE_KEY = 'spt-app-theme'

function systemTheme(): Theme {
  return typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
}

function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

/** Active theme: the viewer's choice, else the operating system setting. */
export const theme = ref<Theme>(storedTheme() ?? systemTheme())

export function setTheme(value: Theme): void {
  theme.value = value
  try {
    localStorage.setItem(STORAGE_KEY, value)
  } catch {
    // Storage may be unavailable (private mode); the choice then lasts for the session.
  }
}

if (typeof document !== 'undefined') {
  watch(theme, (value) => (document.documentElement.dataset.theme = value), { immediate: true })
}

export const chrome = computed(() => CHROME[theme.value])

export function patternColor(pattern: number, mode: Theme = theme.value): string {
  const slots = CATEGORICAL[mode]
  return slots[pattern % slots.length] as string
}

// ---------------------------------------------------------------- OKLab

function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
}

function linearToSrgb(channel: number): number {
  const value = channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055
  return Math.min(Math.max(value, 0), 1)
}

export function hexToOklch(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16)
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((c) =>
    srgbToLinear(c / 255),
  ) as [number, number, number]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [L, Math.hypot(A, B), Math.atan2(B, A)]
}

function oklchToLinear(L: number, C: number, h: number): [number, number, number] {
  const A = C * Math.cos(h)
  const B = C * Math.sin(h)
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

/** sRGB hex of an OKLCH color; chroma is reduced until it fits the gamut, keeping L and h. */
export function oklchToHex(L: number, C: number, h: number): string {
  let chroma = C
  let rgb = oklchToLinear(L, chroma, h)
  for (let step = 0; step < 40 && rgb.some((c) => c < -1e-4 || c > 1 + 1e-4); step++) {
    chroma *= 0.92
    rgb = oklchToLinear(L, chroma, h)
  }
  return `#${rgb
    .map((c) =>
      Math.round(linearToSrgb(c) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
}

/**
 * Ordinal ramp of one hue with ``count`` steps, from light to dark on the light
 * surface and from dark to light on the dark surface, so that the highest step
 * always carries the most contrast.
 */
export function hueRamp(hex: string, count: number, mode: Theme = theme.value): string[] {
  const [, C, h] = hexToOklch(hex)
  const [start, end] = mode === 'light' ? [0.74, 0.28] : [0.44, 0.89]
  return Array.from({ length: count }, (_, index) => {
    const t = count === 1 ? 1 : index / (count - 1)
    const L = start + (end - start) * t
    return oklchToHex(L, C, h)
  })
}

export function doseColor(pattern: number, dose: number, mode: Theme = theme.value): string {
  return hueRamp(patternColor(pattern, mode), 8, mode)[dose] as string
}

/** Ordinal blue ramp for mesh resolutions, coarse to fine. */
export function meshColors(count: number, mode: Theme = theme.value): string[] {
  const steps = mode === 'light' ? BLUE_RAMP.slice(3) : BLUE_RAMP.slice(1, 11).reverse()
  return Array.from({ length: count }, (_, index) => {
    const position = count === 1 ? steps.length - 1 : (index * (steps.length - 1)) / (count - 1)
    return steps[Math.round(position)] as string
  })
}

/** Sequential color for a value in [0, 1]; light end recedes toward the surface. */
export function sequentialColor(t: number, mode: Theme = theme.value): string {
  const steps = mode === 'light' ? BLUE_RAMP : [...BLUE_RAMP].reverse()
  const clamped = Math.min(Math.max(Number.isFinite(t) ? t : 0, 0), 1)
  return steps[Math.round(clamped * (steps.length - 1))] as string
}

/** Text ink that stays readable on a sequential fill. */
export function inkOn(fill: string): string {
  const [L] = hexToOklch(fill)
  return L > 0.62 ? '#191919' : '#ffffff'
}

/** Plotly colorscale of the sequential ramp. */
export function sequentialScale(mode: Theme = theme.value): [number, string][] {
  const steps = mode === 'light' ? BLUE_RAMP : [...BLUE_RAMP].reverse()
  return steps.map((color, index) => [index / (steps.length - 1), color])
}

/** ``rgba()`` of a hex color, for translucent SD bands. */
export function withAlpha(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16)
  return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},${alpha})`
}
