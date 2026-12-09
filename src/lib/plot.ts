import type { Config, Layout } from 'plotly.js'

import { chrome } from './palette'

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif'

/** Shared chart chrome: recessive grid and axes, system sans, theme surfaces. */
export function baseLayout(overrides: Partial<Layout> = {}): Partial<Layout> {
  const colors = chrome.value
  const axis = {
    gridcolor: colors.grid,
    linecolor: colors.axis,
    zerolinecolor: colors.axis,
    tickcolor: colors.axis,
    tickfont: { color: colors.secondary, size: 11 },
    title: { font: { color: colors.secondary, size: 12 } },
    showline: true,
    automargin: true,
  }
  return {
    font: { family: FONT, color: colors.ink, size: 12 },
    paper_bgcolor: colors.surface,
    plot_bgcolor: colors.surface,
    margin: { l: 56, r: 16, t: 30, b: 44 },
    hoverlabel: {
      bgcolor: colors.surface,
      bordercolor: colors.border,
      font: { family: FONT, color: colors.ink, size: 12 },
    },
    legend: { font: { color: colors.secondary, size: 11 }, bgcolor: 'rgba(0,0,0,0)' },
    xaxis: { ...axis },
    yaxis: { ...axis },
    ...overrides,
  }
}

/** Axis settings with the shared chrome, for subplot axes. */
export function axisStyle(): Record<string, unknown> {
  const colors = chrome.value
  return {
    gridcolor: colors.grid,
    linecolor: colors.axis,
    zerolinecolor: colors.axis,
    tickcolor: colors.axis,
    tickfont: { color: colors.secondary, size: 11 },
    title: { font: { color: colors.secondary, size: 12 } },
    showline: true,
    automargin: true,
  }
}

export const plotConfig: Partial<Config> = {
  responsive: true,
  displayModeBar: 'hover',
  displaylogo: false,
  modeBarButtonsToRemove: ['select2d', 'lasso2d', 'autoScale2d'],
  toImageButtonOptions: { format: 'svg', scale: 1 },
}
