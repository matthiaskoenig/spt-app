import type { Data, Layout, Shape } from 'plotly.js'

import { displayFactor, fieldTitle } from './format'
import { chrome, withAlpha } from './palette'
import { axisStyle, baseLayout } from './plot'
import type { FieldInfo, Values } from './types'

export interface SeriesInput {
  id: string
  name: string
  color: string
  time: number[]
  mean: Values
  std?: Values
  /** Extra hover line, for example the condition of a run. */
  detail?: string
  width?: number
  dash?: 'solid' | 'dot' | 'dash'
  showLegend?: boolean
  legendGroup?: string
}

const hours = (time: number[]) => time.map((t) => t / 3600)

function scale(values: Values, factor: number): Values {
  return values.map((value) => (value === null ? null : value * factor))
}

/** Physical upper limit of a readout in display units (necrosis cannot exceed 100 %). */
function ceiling(field: FieldInfo): number {
  return field.id === 'rr_necrosis' ? 100 : Infinity
}

/** Mean line plus an optional translucent ±SD band, in display units. */
export function seriesTraces(
  series: SeriesInput,
  field: FieldInfo,
  axes: { xaxis?: string; yaxis?: string } = {},
  band = true,
): Data[] {
  const factor = displayFactor(field.id)
  const x = hours(series.time)
  const mean = scale(series.mean, factor)
  const traces: Data[] = []
  if (band && series.std) {
    const std = scale(series.std, factor)
    const upper = mean.map((m, i) =>
      m === null || std[i] == null ? null : Math.min(m + (std[i] as number), ceiling(field)),
    )
    const lower = mean.map((m, i) => {
      if (m === null || std[i] == null) return null
      const value = m - (std[i] as number)
      // Every readout is nonnegative; clip the band rather than suggest negative values.
      return Math.max(value, 0)
    })
    traces.push(
      {
        type: 'scatter',
        mode: 'lines',
        x,
        y: upper,
        line: { width: 0, color: series.color },
        hoverinfo: 'skip',
        showlegend: false,
        legendgroup: series.legendGroup ?? series.id,
        ...axes,
      },
      {
        type: 'scatter',
        mode: 'lines',
        x,
        y: lower,
        fill: 'tonexty',
        fillcolor: withAlpha(series.color, 0.16),
        line: { width: 0, color: series.color },
        hoverinfo: 'skip',
        showlegend: false,
        legendgroup: series.legendGroup ?? series.id,
        ...axes,
      },
    )
  }
  traces.push({
    type: 'scatter',
    mode: 'lines',
    name: series.name,
    x,
    y: mean,
    line: { color: series.color, width: series.width ?? 2, dash: series.dash ?? 'solid' },
    customdata: series.std
      ? scale(series.std, factor).map((value) =>
          value === null ? '' : `± ${value.toPrecision(3)}`,
        )
      : undefined,
    hovertemplate:
      `<b>${series.name}</b>${series.detail ? `<br>${series.detail}` : ''}<br>` +
      `t = %{x:.2f} h<br>${field.label} = %{y:.4g}${series.std ? ' %{customdata}' : ''}<extra></extra>`,
    showlegend: series.showLegend ?? true,
    legendgroup: series.legendGroup ?? series.id,
    ...axes,
  } as Data)
  return traces
}

/** Vertical time cursor across the plot area. */
export function cursorShape(seconds: number | undefined): Partial<Shape>[] {
  if (seconds === undefined) return []
  return [
    {
      type: 'line',
      xref: 'x',
      yref: 'paper',
      x0: seconds / 3600,
      x1: seconds / 3600,
      y0: 0,
      y1: 1,
      line: { color: chrome.value.ink, width: 1, dash: 'dot' },
      layer: 'above',
    },
  ]
}

/** One readout of several series over time. */
export function fieldChart(
  series: SeriesInput[],
  field: FieldInfo,
  options: {
    cursor?: number
    band?: boolean
    log?: boolean
    height?: number
    legend?: boolean
  } = {},
): { data: Data[]; layout: Partial<Layout> } {
  const data = series.flatMap((item) => seriesTraces(item, field, {}, options.band ?? true))
  const layout = baseLayout({
    height: options.height ?? 340,
    showlegend: options.legend ?? series.length > 1,
    hovermode: 'closest',
    xaxis: { ...axisStyle(), title: { text: 'Time [h]' }, range: [0, 24], dtick: 4 },
    yaxis: {
      ...axisStyle(),
      title: { text: fieldTitle(field) },
      type: options.log ? 'log' : 'linear',
      rangemode: options.log ? undefined : 'tozero',
      exponentformat: 'power',
    },
    shapes: cursorShape(options.cursor),
    legend: { orientation: 'h', y: -0.22, font: { color: chrome.value.secondary, size: 11 } },
  })
  return { data, layout }
}

/** Axis names of subplot ``index`` (0-based) in a one-row grid. */
function axisNames(index: number) {
  const suffix = index === 0 ? '' : String(index + 1)
  return { suffix, xaxis: `x${suffix}`, yaxis: `y${suffix}` }
}

/** One row of subplots, one per readout, each titled with the readout and unit. */
function columnLayout(
  fields: FieldInfo[],
  options: { height: number; xTitle: string; xRange: [number, number]; dtick: number },
): Partial<Layout> & Record<string, unknown> {
  const layout: Partial<Layout> & Record<string, unknown> = baseLayout({
    height: options.height,
    showlegend: false,
    hovermode: 'closest',
    margin: { l: 44, r: 8, t: 46, b: 40 },
    grid: {
      rows: 1,
      columns: fields.length,
      subplots: [fields.map((_, index) => `x${index ? index + 1 : ''}y${index ? index + 1 : ''}`)],
      xgap: 0.3,
    } as unknown as Layout['grid'],
  })
  const annotations: Layout['annotations'] = []
  fields.forEach((field, index) => {
    const { suffix } = axisNames(index)
    layout[`xaxis${suffix}`] = {
      ...axisStyle(),
      title: { text: options.xTitle, standoff: 4 },
      range: options.xRange,
      dtick: options.dtick,
    }
    layout[`yaxis${suffix}`] = {
      ...axisStyle(),
      rangemode: 'tozero',
      exponentformat: 'power',
      nticks: 5,
    }
    annotations.push({
      text: `<b>${fieldTitle(field)}</b>`,
      xref: `x${suffix} domain` as 'paper',
      yref: `y${suffix} domain` as 'paper',
      x: 0,
      y: 1,
      xanchor: 'left',
      yanchor: 'bottom',
      yshift: 6,
      showarrow: false,
      font: { size: 11, color: chrome.value.secondary },
    })
  })
  layout.annotations = annotations
  return layout
}

/** All readouts of one run over time, side by side, with a time cursor in each. */
export function timecourseColumns(
  series: Omit<SeriesInput, 'mean' | 'std'> & {
    fields: Record<string, { mean: Values; std: Values }>
  },
  fields: FieldInfo[],
  options: { cursor?: number; band?: boolean; tend?: number; height?: number } = {},
): { data: Data[]; layout: Partial<Layout> } {
  const data: Data[] = []
  const layout = columnLayout(fields, {
    height: options.height ?? 245,
    xTitle: 'Time [h]',
    xRange: [0, Math.max(24, (options.tend ?? 0) / 3600)],
    dtick: 6,
  })
  const shapes: Partial<Shape>[] = []
  fields.forEach((field, index) => {
    const { xaxis, yaxis } = axisNames(index)
    const values = series.fields[field.id]
    if (!values) return
    data.push(
      ...seriesTraces(
        { ...series, mean: values.mean, std: values.std, name: field.label },
        field,
        { xaxis, yaxis },
        options.band ?? true,
      ),
    )
    if (options.cursor !== undefined) {
      shapes.push({
        type: 'line',
        xref: xaxis as 'x',
        yref: `${yaxis} domain` as 'paper',
        x0: options.cursor / 3600,
        x1: options.cursor / 3600,
        y0: 0,
        y1: 1,
        line: { color: chrome.value.ink, width: 1, dash: 'dot' },
        layer: 'above',
      })
    }
  })
  layout.shapes = shapes
  return { data, layout }
}

export interface ProfileInput {
  id: string
  name: string
  color: string
  position: number[]
  mean: Values
  std?: Values
  width?: number
  showLegend?: boolean
  opacity?: number
  hover?: boolean
}

/** Mean line of a spatial profile with an optional ±SD band, in display units. */
function profileTraces(
  profile: ProfileInput,
  field: FieldInfo,
  axes: { xaxis?: string; yaxis?: string } = {},
): Data[] {
  const factor = displayFactor(field.id)
  const mean = scale(profile.mean, factor)
  const data: Data[] = []
  if (profile.std) {
    const std = scale(profile.std, factor)
    data.push(
      {
        type: 'scatter',
        mode: 'lines',
        x: profile.position,
        y: mean.map((m, i) =>
          m === null || std[i] == null ? null : Math.min(m + (std[i] as number), ceiling(field)),
        ),
        line: { width: 0, color: profile.color },
        hoverinfo: 'skip',
        showlegend: false,
        ...axes,
      },
      {
        type: 'scatter',
        mode: 'lines',
        x: profile.position,
        y: mean.map((m, i) =>
          m === null || std[i] == null ? null : Math.max(m - (std[i] as number), 0),
        ),
        fill: 'tonexty',
        fillcolor: withAlpha(profile.color, 0.16),
        line: { width: 0, color: profile.color },
        hoverinfo: 'skip',
        showlegend: false,
        ...axes,
      },
    )
  }
  data.push({
    type: 'scatter',
    mode: (profile.width ?? 2) < 2 ? 'lines' : 'lines+markers',
    name: profile.name,
    x: profile.position,
    y: mean,
    opacity: profile.opacity ?? 1,
    line: { color: profile.color, width: profile.width ?? 2 },
    marker: { size: 4, color: profile.color },
    hovertemplate:
      profile.hover === false
        ? undefined
        : `<b>${profile.name}</b><br>position %{x:.3f}<br>${field.label} = %{y:.4g}<extra></extra>`,
    hoverinfo: profile.hover === false ? 'skip' : undefined,
    showlegend: profile.showLegend ?? true,
    ...axes,
  } as Data)
  return data
}

/** Spatial profiles over the normalized periportal-perivenous position. */
export function profileChart(
  profiles: ProfileInput[],
  field: FieldInfo,
  options: { height?: number; yRange?: [number, number]; legend?: boolean } = {},
): { data: Data[]; layout: Partial<Layout> } {
  const data = profiles.flatMap((profile) => profileTraces(profile, field))
  const layout = baseLayout({
    height: options.height ?? 320,
    showlegend: options.legend ?? profiles.filter((p) => p.showLegend !== false).length > 1,
    hovermode: 'closest',
    xaxis: {
      ...axisStyle(),
      title: { text: 'Position: periportal (0) → perivenous (1)' },
      range: [0, 1],
      dtick: 0.2,
    },
    yaxis: {
      ...axisStyle(),
      title: { text: fieldTitle(field) },
      range: options.yRange,
      rangemode: 'tozero',
      exponentformat: 'power',
    },
    legend: { orientation: 'h', y: -0.25, font: { color: chrome.value.secondary, size: 11 } },
  })
  return { data, layout }
}

/** Spatial profiles of all readouts side by side, one subplot per readout. */
export function profileColumns(
  profiles: Map<FieldInfo['id'], { profiles: ProfileInput[]; yRange?: [number, number] }>,
  fields: FieldInfo[],
  options: { height?: number } = {},
): { data: Data[]; layout: Partial<Layout> } {
  const layout = columnLayout(fields, {
    height: options.height ?? 245,
    xTitle: 'Position pp → pv',
    xRange: [0, 1],
    dtick: 0.25,
  })
  const data: Data[] = []
  fields.forEach((field, index) => {
    const { suffix, xaxis, yaxis } = axisNames(index)
    const entry = profiles.get(field.id)
    if (!entry) return
    for (const profile of entry.profiles)
      data.push(...profileTraces(profile, field, { xaxis, yaxis }))
    if (entry.yRange) {
      ;(layout[`yaxis${suffix}`] as Record<string, unknown>).range = entry.yRange
    }
  })
  return { data, layout }
}
