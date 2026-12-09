<script setup lang="ts">
import { computed } from 'vue'

import PatternIcon from './PatternIcon.vue'
import { inkOn, patternColor, sequentialColor, theme } from '@/lib/palette'
import { useManifest } from '@/lib/store'
import type { SimulationRun } from '@/lib/types'

/**
 * Zonation pattern (rows) by dose (columns) matrix of one readout. Every cell is
 * a button that selects its simulation; the value is printed in the cell so the
 * color never carries the reading alone.
 */
const props = withDefaults(
  defineProps<{
    /** Readout per run id, already in display units; null where undefined. */
    values: Record<string, number | null>
    /** Color scale limits in display units. */
    range: [number, number]
    format: (value: number | null) => string
    legend: string
    selected?: string
    compact?: boolean
    /** Accessible name of the matrix. */
    label: string
    /** Optional marker per run id, for example an incomplete history. */
    flags?: Record<string, string>
  }>(),
  { selected: undefined, compact: false, flags: () => ({}) },
)

const emit = defineEmits<{ select: [run: SimulationRun] }>()

const manifest = useManifest()
const patterns = manifest.simulations.patterns
const doses = manifest.simulations.doses
const proteinMax = Math.max(
  ...patterns.flatMap((pattern) => pattern.protein_profile.filter((v): v is number => v !== null)),
)

const runs = computed(() => {
  const table = new Map<string, SimulationRun>()
  for (const run of manifest.simulations.runs) table.set(`${run.pattern}:${run.dose}`, run)
  return table
})

function cell(pattern: number, dose: number) {
  const run = runs.value.get(`${pattern}:${dose}`) as SimulationRun
  const value = props.values[run.id] ?? null
  const [low, high] = props.range
  const t = value === null ? 0 : (value - low) / (high - low || 1)
  const fill = value === null ? 'transparent' : sequentialColor(t, theme.value)
  return { run, value, fill, ink: value === null ? 'var(--text-secondary)' : inkOn(fill) }
}

const gradient = computed(() => {
  const stops = Array.from({ length: 13 }, (_, index) => sequentialColor(index / 12, theme.value))
  return `linear-gradient(to right, ${stops.join(', ')})`
})
</script>

<template>
  <div class="matrix" :class="{ 'matrix--compact': compact }">
    <div class="matrix__grid" role="grid" :aria-label="label">
      <div class="matrix__corner" role="columnheader">
        <span class="small muted">Pattern \ dose</span>
      </div>
      <div v-for="dose in doses" :key="dose.key" class="matrix__dose" role="columnheader">
        {{ dose.label }}
      </div>
      <template v-for="pattern in patterns" :key="pattern.key">
        <div class="matrix__pattern" role="rowheader">
          <span
            class="matrix__swatch"
            :style="{ background: patternColor(pattern.key, theme) }"
          ></span>
          <PatternIcon
            :profile="pattern.protein_profile"
            :max="proteinMax"
            :size="compact ? 22 : 26"
          />
          <span class="matrix__letter">{{ pattern.letter }}</span>
          <span class="matrix__name">{{ pattern.label }}</span>
        </div>
        <button
          v-for="dose in doses"
          :key="dose.key"
          type="button"
          role="gridcell"
          class="matrix__cell"
          :class="{ 'matrix__cell--selected': cell(pattern.key, dose.key).run.id === selected }"
          :style="{
            background: cell(pattern.key, dose.key).fill,
            color: cell(pattern.key, dose.key).ink,
          }"
          :aria-pressed="cell(pattern.key, dose.key).run.id === selected"
          :aria-label="`${pattern.letter} ${pattern.label}, ${dose.label} (${cell(pattern.key, dose.key).run.id}): ${format(cell(pattern.key, dose.key).value)}`"
          :title="`${cell(pattern.key, dose.key).run.id}: ${pattern.label}, ${dose.label}\n${legend}: ${format(cell(pattern.key, dose.key).value)}${flags[cell(pattern.key, dose.key).run.id] ? `\n${flags[cell(pattern.key, dose.key).run.id]}` : ''}`"
          @click="emit('select', cell(pattern.key, dose.key).run)"
        >
          <span class="matrix__value">{{ format(cell(pattern.key, dose.key).value) }}</span>
          <span
            v-if="flags[cell(pattern.key, dose.key).run.id]"
            class="matrix__flag"
            aria-hidden="true"
            >*</span
          >
        </button>
      </template>
    </div>
    <div class="matrix__legend">
      <span class="small muted">{{ legend }}</span>
      <span class="matrix__ramp-label small">{{ format(range[0]) }}</span>
      <span class="matrix__ramp" :style="{ background: gradient }" aria-hidden="true"></span>
      <span class="matrix__ramp-label small">{{ format(range[1]) }}</span>
    </div>
  </div>
</template>

<style scoped>
.matrix {
  min-width: 0;
}
.matrix__grid {
  display: grid;
  grid-template-columns: minmax(11rem, max-content) repeat(8, minmax(2.75rem, 1fr));
  gap: 2px;
  align-items: stretch;
}
.matrix--compact .matrix__grid {
  grid-template-columns: minmax(9.5rem, max-content) repeat(8, minmax(2.25rem, 1fr));
}
.matrix__corner {
  display: flex;
  align-items: end;
  padding: 0 0.25rem 0.25rem 0;
}
.matrix__dose {
  text-align: center;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--text-secondary);
  padding-bottom: 0.25rem;
}
.matrix__pattern {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding-right: 0.5rem;
  font-size: 0.875rem;
  min-height: 2.5rem;
}
.matrix--compact .matrix__pattern {
  min-height: 2.1rem;
  font-size: 0.8125rem;
}
.matrix__swatch {
  width: 4px;
  align-self: stretch;
  border-radius: 2px;
  flex: none;
}
.matrix__letter {
  font-weight: 700;
  width: 1ch;
}
.matrix__name {
  white-space: nowrap;
}
.matrix__cell {
  position: relative;
  border: 1px solid var(--border);
  border-radius: 4px;
  cursor: pointer;
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  padding: 0;
  min-height: 2.5rem;
  transition: transform 80ms ease-out;
}
.matrix--compact .matrix__cell {
  min-height: 2.1rem;
  font-size: 0.6875rem;
}
.matrix__cell:hover {
  transform: scale(1.06);
  z-index: 1;
  box-shadow:
    0 0 0 2px var(--surface),
    0 0 0 3px var(--text-secondary);
}
.matrix__cell--selected,
.matrix__cell--selected:hover {
  box-shadow:
    0 0 0 2px var(--surface),
    0 0 0 4px var(--text-primary);
  z-index: 2;
}
.matrix__flag {
  position: absolute;
  top: 0;
  right: 3px;
  font-weight: 700;
}
.matrix__legend {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.75rem;
  flex-wrap: wrap;
}
.matrix__ramp {
  width: 10rem;
  height: 0.6rem;
  border-radius: 3px;
  border: 1px solid var(--border);
}
.matrix__ramp-label {
  font-variant-numeric: tabular-nums;
}
@media (max-width: 720px) {
  .matrix__name {
    display: none;
  }
  .matrix__grid,
  .matrix--compact .matrix__grid {
    grid-template-columns: max-content repeat(8, minmax(0, 1fr));
  }
  .matrix__corner span {
    display: none;
  }
  .matrix__ramp {
    width: 6rem;
  }
  .matrix__value {
    font-size: 0.625rem;
  }
}
</style>
