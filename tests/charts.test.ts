import { describe, expect, it } from 'vitest'

import { profileColumns, timecourseColumns } from '@/lib/charts'
import type { FieldInfo } from '@/lib/types'

const fields: FieldInfo[] = [
  { id: 'rr_(S_ext)', key: 'substrate', label: 'Substrate S', description: '', unit: 'mM' },
  { id: 'rr_necrosis', key: 'necrosis', label: 'Necrosis', description: '', unit: 'fraction' },
]

describe('charts', () => {
  it('places one subplot per readout side by side', () => {
    const { data, layout } = timecourseColumns(
      {
        id: 'sim001',
        name: 'sim001',
        color: '#257de0',
        time: [0, 3600],
        fields: {
          'rr_(S_ext)': { mean: [0, 1], std: [0, 0.1] },
          rr_necrosis: { mean: [0, 0.5], std: [0, 0.5] },
        },
      },
      fields,
      { cursor: 1800 },
    )
    // Band (2 traces) + mean per readout.
    expect(data).toHaveLength(6)
    const means = data.filter((trace) => 'name' in trace && trace.name)
    expect(means.map((trace) => (trace as { xaxis: string }).xaxis)).toEqual(['x', 'x2'])
    expect(means.map((trace) => (trace as { yaxis: string }).yaxis)).toEqual(['y', 'y2'])
    // Necrosis is plotted in percent and its band never goes below zero.
    expect((means[1] as { y: number[] }).y).toEqual([0, 50])
    const lower = data[4] as { y: number[] }
    expect(Math.min(...lower.y)).toBe(0)
    // A time cursor in every subplot.
    expect(layout.shapes?.map((shape) => [shape.xref, shape.x0])).toEqual([
      ['x', 0.5],
      ['x2', 0.5],
    ])
  })

  it('draws the spatial profiles of every readout in its own subplot', () => {
    const position = [0.25, 0.75]
    const { data, layout } = profileColumns(
      new Map([
        [
          'rr_(S_ext)',
          { profiles: [{ id: 'a', name: 'a', color: '#000', position, mean: [1, 2] }] },
        ],
        [
          'rr_necrosis',
          {
            profiles: [{ id: 'b', name: 'b', color: '#000', position, mean: [0, 1] }],
            yRange: [0, 105],
          },
        ],
      ]),
      fields,
    )
    expect(data.map((trace) => (trace as { yaxis: string }).yaxis)).toEqual(['y', 'y2'])
    expect((data[1] as { y: number[] }).y).toEqual([0, 100])
    expect((layout as Record<string, { range?: number[] }>).yaxis2?.range).toEqual([0, 105])
  })
})
