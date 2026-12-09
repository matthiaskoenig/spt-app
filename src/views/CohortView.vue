<script setup lang="ts">
import type { Data, PlotMouseEvent } from 'plotly.js'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import PatternDoseMatrix from '@/components/PatternDoseMatrix.vue'
import PatternIcon from '@/components/PatternIcon.vue'
import PlotlyChart from '@/components/PlotlyChart.vue'
import VideoPlayer from '@/components/VideoPlayer.vue'
import { fieldChart } from '@/lib/charts'
import { loadCohort, useAsync } from '@/lib/data'
import { displayFactor, fieldTitle, formatHours, formatNumber } from '@/lib/format'
import { doseColor, hueRamp, patternColor, theme } from '@/lib/palette'
import { axisStyle, baseLayout } from '@/lib/plot'
import { extent, meanAt } from '@/lib/series'
import { fieldInfo, runFor, simulationRun, useManifest } from '@/lib/store'
import type { FieldId, SimulationRun } from '@/lib/types'

const manifest = useManifest()
const route = useRoute()
const router = useRouter()
const patterns = manifest.simulations.patterns
const doses = manifest.simulations.doses
const proteinMax = Math.max(
  ...patterns.flatMap((p) => p.protein_profile.filter((v): v is number => v !== null)),
)

const { data: cohort, error } = useAsync(() => loadCohort())

const fieldId = computed<FieldId>(() => {
  const match = manifest.fields.find((field) => field.key === route.query.field)
  return match?.id ?? 'rr_necrosis'
})
const field = computed(() => fieldInfo(manifest, fieldId.value))
function setField(key: string): void {
  void router.replace({ query: { ...route.query, field: key } })
}
const showSd = ref(false)
const log = ref(false)

const hoursValue = computed(() => {
  const value = Number(route.query.t)
  return Number.isFinite(value) && value >= 0 && value <= 24 ? value : 24
})
function setHours(value: number): void {
  void router.replace({ query: { ...route.query, t: String(value) } })
}

function openRun(id: string): void {
  if (simulationRun(manifest, id)) void router.push({ name: 'simulations', params: { run: id } })
}

function onLineClick(event: PlotMouseEvent): void {
  const point = event.points[0]
  const id = (point?.data as { meta?: string } | undefined)?.meta
  if (id) openRun(id)
}

// ------------------------------------------------------------- small multiples

const yMax = computed(() => {
  const data = cohort.value
  if (!data) return 1
  const [, high] = extent(
    Object.values(data.runs).flatMap((tc) => {
      const series = tc.fields[fieldId.value]
      return series.mean.map((m, i) =>
        m === null ? null : m + (showSd.value ? (series.std[i] ?? 0) : 0),
      )
    }),
  )
  return high * displayFactor(fieldId.value) * 1.04 || 1
})

const panels = computed(() => {
  const data = cohort.value
  if (!data) return []
  return patterns.map((pattern) => {
    const series = doses.map((dose) => {
      const run = runFor(manifest, pattern.key, dose.key)
      const tc = data.runs[run.id]
      return {
        id: run.id,
        name: dose.label,
        detail: `${pattern.letter} ${pattern.label} · ${run.id}`,
        color: doseColor(pattern.key, dose.key, theme.value),
        time: tc?.time ?? [],
        mean: tc?.fields[fieldId.value].mean ?? [],
        std: tc?.fields[fieldId.value].std,
      }
    })
    const chart = fieldChart(series, field.value, {
      band: showSd.value,
      log: log.value,
      height: 260,
      legend: false,
    })
    for (const [index, trace] of chart.data.entries()) {
      // Tag every mean line with its run for click-through.
      const mean = trace as Data & { name?: string; meta?: string }
      if (mean.name) mean.meta = series.find((item) => item.name === mean.name)?.id
      chart.data[index] = mean
    }
    chart.layout.margin = { l: 52, r: 8, t: 30, b: 40 }
    if (!log.value) chart.layout.yaxis = { ...chart.layout.yaxis, range: [0, yMax.value] }
    return { pattern, chart }
  })
})

// ------------------------------------------------------------- dose response

const response = computed(() => {
  const data = cohort.value
  if (!data) return undefined
  const t = hoursValue.value * 3600
  const factor = displayFactor(fieldId.value)
  const values: Record<string, number | null> = {}
  for (const run of manifest.simulations.runs) {
    const tc = data.runs[run.id]
    const value = tc ? meanAt(tc, fieldId.value, t) : null
    values[run.id] = value === null ? null : value * factor
  }
  const traces: Data[] = patterns.map((pattern) => {
    const runs = doses.map((dose) => runFor(manifest, pattern.key, dose.key))
    return {
      type: 'scatter',
      mode: 'lines+markers',
      name: `${pattern.letter} ${pattern.label}`,
      x: doses.map((dose) => dose.label),
      y: runs.map((run) => values[run.id] ?? null),
      customdata: runs.map((run) => run.id),
      line: { color: patternColor(pattern.key, theme.value), width: 2 },
      marker: { size: 8, color: patternColor(pattern.key, theme.value) },
      hovertemplate: `<b>${pattern.letter} ${pattern.label}</b><br>%{x} · %{customdata}<br>${field.value.label} = %{y:.4g}<extra></extra>`,
    } as Data
  })
  const layout = baseLayout({
    height: 380,
    hovermode: 'closest',
    xaxis: { ...axisStyle(), title: { text: 'Dose (substrate inflow)' }, type: 'category' },
    yaxis: {
      ...axisStyle(),
      title: { text: fieldTitle(field.value) },
      type: log.value ? 'log' : 'linear',
      rangemode: 'tozero',
      exponentformat: 'power',
    },
    legend: { orientation: 'h', x: 0, y: -0.3, yanchor: 'top' },
    margin: { l: 60, r: 8, t: 30, b: 48 },
  })
  const finite = Object.values(values).filter((v): v is number => v !== null)
  return {
    values,
    chart: { data: traces, layout },
    range: [0, fieldId.value === 'rr_necrosis' ? 100 : Math.max(...finite, 1e-12)] as [
      number,
      number,
    ],
  }
})

function onResponseClick(event: PlotMouseEvent): void {
  const id = event.points[0]?.customdata
  if (typeof id === 'string') openRun(id)
}

const incomplete = manifest.simulations.runs.filter((run) => !run.complete)
const flags = computed(() =>
  Object.fromEntries(
    incomplete
      .filter((run) => run.tend_s < hoursValue.value * 3600)
      .map((run) => [run.id, `History ends at ${formatHours(run.tend_s, 2)}`]),
  ),
)

// ------------------------------------------------------------- combinations

const combinationDose = ref(5)
const combination = computed(() =>
  manifest.simulations.combinations.find((item) => item.dose === combinationDose.value),
)
const sectorPatterns = computed(() =>
  (combination.value?.media.sector_labels ?? []).map((label) => {
    const match = patterns.find((pattern) =>
      label.toLowerCase().includes(pattern.source_name.toLowerCase()),
    )
    return { label, pattern: match }
  }),
)

function selectRun(run: SimulationRun): void {
  openRun(run.id)
}
</script>

<template>
  <div class="page">
    <h1>Patterns and doses</h1>
    <p class="page__intro">
      Compare all 56 simulations: 7 protein zonation patterns (A-G) by 8 substrate inflows (D1-D8).
      Values are volume-weighted lobule means, resampled every
      {{ (cohort?.step_s ?? 600) / 60 }} min from the native outputs. Click a line or cell to open
      the simulation.
    </p>

    <div class="toolbar panel">
      <div class="controls">
        <span class="field-label">Readout</span>
        <div class="segmented" role="group" aria-label="Readout">
          <button
            v-for="item in manifest.fields"
            :key="item.key"
            type="button"
            :aria-pressed="item.id === fieldId"
            @click="setField(item.key)"
          >
            {{ item.label }}
          </button>
        </div>
        <label class="field-label">
          <input v-model="showSd" name="show-sd" type="checkbox" /> Spatial SD band
        </label>
        <label class="field-label">
          <input v-model="log" name="log-scale" type="checkbox" /> Log scale
        </label>
      </div>
    </div>

    <p v-if="error" class="notice">Could not load the cohort: {{ error.message }}</p>

    <section class="panel">
      <div class="panel__header">
        <h2>{{ field.label }} over time</h2>
        <span class="small muted legend">
          Shade by dose:
          <span v-for="dose in doses" :key="dose.key" class="legend__item">
            <span
              class="legend__swatch"
              :style="{ background: hueRamp('#777777', 8, theme)[dose.key] }"
            ></span
            >{{ dose.label }}
          </span>
          <span class="muted">(each pattern's color, stronger with dose)</span>
        </span>
      </div>
      <div v-if="cohort" class="multiples">
        <figure v-for="panel in panels" :key="panel.pattern.key" class="multiple">
          <figcaption class="multiple__title">
            <span
              class="swatch"
              :style="{ background: patternColor(panel.pattern.key, theme) }"
            ></span>
            <PatternIcon :profile="panel.pattern.protein_profile" :max="proteinMax" :size="22" />
            <b>{{ panel.pattern.letter }}</b> {{ panel.pattern.label }}
          </figcaption>
          <PlotlyChart
            :data="panel.chart.data"
            :layout="panel.chart.layout"
            :label="`${field.label} over time for pattern ${panel.pattern.label}, doses D1 to D8`"
            @click="onLineClick"
          />
        </figure>
      </div>
      <p v-else class="loading">Loading cohort…</p>
    </section>

    <section class="panel">
      <div class="panel__header">
        <h2>Dose response at {{ hoursValue.toFixed(1) }} h</h2>
        <label class="field-label time">
          Time
          <input
            name="time"
            type="range"
            min="0"
            max="24"
            step="0.5"
            :value="hoursValue"
            aria-label="Time in hours"
            @input="setHours(Number(($event.target as HTMLInputElement).value))"
          />
          <span class="time__value">{{ hoursValue.toFixed(1) }} h</span>
        </label>
      </div>
      <div v-if="response" class="response">
        <PlotlyChart
          :data="response.chart.data"
          :layout="response.chart.layout"
          :label="`${field.label} at ${hoursValue} hours by dose for all zonation patterns`"
          @click="onResponseClick"
        />
        <PatternDoseMatrix
          compact
          :values="response.values"
          :range="response.range"
          :format="(value) => formatNumber(value, 2)"
          :legend="fieldTitle(field)"
          :label="`${field.label} at ${hoursValue} hours`"
          :flags="flags"
          @select="selectRun"
        />
      </div>
      <p v-if="Object.keys(flags).length" class="small muted">
        * History ends before {{ hoursValue.toFixed(1) }} h; no value is extrapolated.
      </p>
    </section>

    <section v-if="manifest.simulations.combinations.length" class="panel">
      <div class="panel__header">
        <h2>Patterns side by side</h2>
        <div class="segmented" role="group" aria-label="Dose">
          <button
            v-for="dose in doses"
            :key="dose.key"
            type="button"
            :aria-pressed="dose.key === combinationDose"
            @click="combinationDose = dose.key"
          >
            {{ dose.label }}
          </button>
        </div>
      </div>
      <p class="small muted">
        Six sixths of different zonation patterns assembled into one lobule for visual comparison at
        the same dose; each sector is an independent simulation.
        <template v-if="sectorPatterns.length">
          Patterns shown:
          {{
            sectorPatterns
              .map((sector) =>
                sector.pattern ? `${sector.pattern.letter} ${sector.pattern.label}` : sector.label,
              )
              .join(', ')
          }}.
        </template>
      </p>
      <VideoPlayer
        v-if="combination"
        :media="combination.media"
        max-height="15rem"
        :label="`All zonation patterns at ${doses[combinationDose]?.label}`"
      />
    </section>
  </div>
</template>

<style scoped>
.toolbar {
  position: sticky;
  top: var(--topbar-height);
  z-index: 3;
  margin-bottom: 1.25rem;
  padding: 0.6rem 1rem;
}
.toolbar + .panel,
.notice + .panel {
  margin-top: 0;
}
.multiples {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(19rem, 1fr));
  gap: 1rem 1.25rem;
}
.multiple {
  margin: 0;
  min-width: 0;
}
.multiple__title {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.875rem;
}
.swatch {
  width: 4px;
  height: 22px;
  border-radius: 2px;
}
.legend {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.6rem;
}
.legend__item {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}
.legend__swatch {
  width: 14px;
  height: 3px;
  border-radius: 2px;
}
.response {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  gap: 1.5rem;
  align-items: start;
}
.time input {
  width: 14rem;
  accent-color: var(--accent);
}
.time__value {
  font-variant-numeric: tabular-nums;
  min-width: 3.5rem;
  color: var(--text-primary);
}
@media (max-width: 1100px) {
  .response {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
