import { describe, expect, it } from 'vitest'

import { stackedFields } from '@/lib/charts'
import type { FieldInfo } from '@/lib/types'

const fields: FieldInfo[] = [
  { id: 'rr_(S_ext)', key: 'substrate', label: 'Substrate S', description: '', unit: 'mM' },
  { id: 'rr_necrosis', key: 'necrosis', label: 'Necrosis', description: '', unit: 'fraction' },
]

describe('charts', () => {
  it('stacks one subplot per readout on a shared time axis', () => {
    const { data, layout } = stackedFields(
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
    expect(means.map((trace) => (trace as { yaxis: string }).yaxis)).toEqual(['y', 'y2'])
    // Necrosis is plotted in percent and its band never goes below zero.
    expect((means[1] as { y: number[] }).y).toEqual([0, 50])
    const lower = data[4] as { y: number[] }
    expect(Math.min(...lower.y)).toBe(0)
    expect(layout.shapes?.[0]?.x0).toBe(0.5)
  })
})
