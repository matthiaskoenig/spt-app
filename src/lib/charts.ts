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

/** All readouts of one run, stacked with a shared time axis. */
export function stackedFields(
  series: Omit<SeriesInput, 'mean' | 'std'> & {
    fields: Record<string, { mean: Values; std: Values }>
  },
  fields: FieldInfo[],
  options: { cursor?: number; band?: boolean; tend?: number } = {},
): { data: Data[]; layout: Partial<Layout> } {
  const data: Data[] = []
  const layout: Partial<Layout> & Record<string, unknown> = baseLayout({
    height: 120 * fields.length + 80,
    showlegend: false,
    hovermode: 'x unified',
    margin: { l: 64, r: 12, t: 30, b: 40 },
    grid: {
      rows: fields.length,
      columns: 1,
      subplots: fields.map((_, index) => [index === 0 ? 'xy' : `xy${index + 1}`]),
      roworder: 'top to bottom',
      ygap: 0.38,
    } as unknown as Layout['grid'],
  })
  const annotations: Layout['annotations'] = []
  fields.forEach((field, index) => {
    const suffix = index === 0 ? '' : String(index + 1)
    const values = series.fields[field.id]
    if (!values) return
    data.push(
      ...seriesTraces(
        { ...series, mean: values.mean, std: values.std, name: field.label },
        field,
        { xaxis: 'x', yaxis: `y${suffix}` },
        options.band ?? true,
      ),
    )
    layout[`yaxis${suffix}`] = {
      ...axisStyle(),
      rangemode: 'tozero',
      exponentformat: 'power',
      title: { text: '' },
      nticks: 4,
    }
    annotations.push({
      text: `<b>${fieldTitle(field)}</b>`,
      xref: 'paper',
      yref: `y${suffix} domain` as 'paper',
      x: 0,
      y: 1,
      xanchor: 'left',
      yanchor: 'bottom',
      showarrow: false,
      font: { size: 11, color: chrome.value.secondary },
    })
  })
  layout.xaxis = {
    ...axisStyle(),
    title: { text: 'Time [h]' },
    range: [0, Math.max(24, (options.tend ?? 0) / 3600)],
    dtick: 4,
  }
  layout.annotations = annotations
  layout.shapes = cursorShape(options.cursor)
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

/** Spatial profiles over the normalized periportal-perivenous position. */
export function profileChart(
  profiles: ProfileInput[],
  field: FieldInfo,
  options: { height?: number; yRange?: [number, number]; legend?: boolean } = {},
): { data: Data[]; layout: Partial<Layout> } {
  const factor = displayFactor(field.id)
  const data: Data[] = []
  for (const profile of profiles) {
    const mean = scale(profile.mean, factor)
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
      marker: { size: 5, color: profile.color },
      hovertemplate:
        profile.hover === false
          ? undefined
          : `<b>${profile.name}</b><br>position %{x:.3f}<br>${field.label} = %{y:.4g}<extra></extra>`,
      hoverinfo: profile.hover === false ? 'skip' : undefined,
      showlegend: profile.showLegend ?? true,
    } as Data)
  }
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
