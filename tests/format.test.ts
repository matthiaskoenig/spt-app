import { describe, expect, it } from 'vitest'

import { fieldTitle, formatField, formatHours, formatNumber, scientific } from '@/lib/format'
import type { FieldInfo } from '@/lib/types'

const necrosis: FieldInfo = {
  id: 'rr_necrosis',
  key: 'necrosis',
  label: 'Necrosis',
  description: '',
  unit: 'fraction',
}
const toxic: FieldInfo = {
  id: 'rr_(T)',
  key: 'toxic',
  label: 'Toxic compound T',
  description: '',
  unit: 'mM',
}
const protein: FieldInfo = {
  id: 'rr_protein',
  key: 'protein',
  label: 'Protein',
  description: '',
  unit: '-',
}

describe('format', () => {
  it('shows necrosis in percent and keeps other units', () => {
    expect(formatField(necrosis, 0.708)).toBe('70.8 %')
    expect(formatField(necrosis, 0.0123)).toBe('1.2 %')
    expect(formatField(toxic, 4.33469)).toBe('4.33 mM')
    expect(formatField(protein, 0.5)).toBe('0.5')
    expect(formatField(toxic, null)).toBe('-')
  })

  it('titles axes with units', () => {
    expect(fieldTitle(necrosis)).toBe('Necrosis [%]')
    expect(fieldTitle(toxic)).toBe('Toxic compound T [mM]')
    expect(fieldTitle(protein)).toBe('Protein [-]')
  })

  it('formats numbers, hours and scientific notation', () => {
    expect(formatNumber(0)).toBe('0')
    expect(formatNumber(0.0001234)).toBe('1.23e-4')
    expect(formatNumber(12.345)).toBe('12.3')
    expect(formatHours(48000)).toBe('13.3 h')
    expect(formatHours(null)).toBe('-')
    expect(scientific(1.60747e-9)).toEqual({ mantissa: '1.61', exponent: -9 })
  })
})
