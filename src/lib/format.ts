import type { FieldId, FieldInfo } from './types'

/** Necrosis is stored as a fraction and shown in percent of tissue volume. */
export function displayFactor(field: FieldId): number {
  return field === 'rr_necrosis' ? 100 : 1
}

export function displayUnit(field: FieldInfo): string {
  if (field.id === 'rr_necrosis') return '%'
  return field.unit === '-' ? '' : field.unit
}

/** Axis or column title with unit, for example ``Toxic compound T [mM]``. */
export function fieldTitle(field: FieldInfo): string {
  const unit = displayUnit(field)
  return unit ? `${field.label} [${unit}]` : `${field.label} [-]`
}

/** Scale a stored value for display. */
export function toDisplay(field: FieldId, value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null
  return value * displayFactor(field)
}

/** Compact number with up to ``digits`` significant digits. */
export function formatNumber(value: number | null | undefined, digits = 3): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-'
  if (value === 0) return '0'
  const magnitude = Math.abs(value)
  if (magnitude >= 1e5 || magnitude < 1e-3) {
    return value.toExponential(Math.max(digits - 1, 0))
  }
  return Number(value.toPrecision(digits)).toString()
}

/** Display value with unit, for example ``71 %`` or ``4.33 mM``. */
export function formatField(
  field: FieldInfo,
  value: number | null | undefined,
  digits = 3,
): string {
  const shown = toDisplay(field.id, value)
  if (shown === null) return '-'
  const unit = displayUnit(field)
  const text = field.id === 'rr_necrosis' ? shown.toFixed(1) : formatNumber(shown, digits)
  return unit ? `${text} ${unit}` : text
}

/** Time in hours, for example ``13.3 h``. */
export function formatHours(seconds: number | null | undefined, digits = 1): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '-'
  return `${(seconds / 3600).toFixed(digits)} h`
}

/** Mantissa and power of ten, for rendering as ``m·10<sup>e</sup>``. */
export function scientific(value: number, digits = 3): { mantissa: string; exponent: number } {
  const [mantissa, exponent] = value.toExponential(Math.max(digits - 1, 0)).split('e')
  return { mantissa: mantissa ?? '0', exponent: Number(exponent) }
}

/** Integer with thin-space thousands separators. */
export function formatCount(value: number): string {
  return value.toLocaleString('en-US').replace(/,/g, ' ')
}
