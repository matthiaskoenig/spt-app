<script setup lang="ts">
import type { PlotMouseEvent } from 'plotly.js'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import PatternDoseMatrix from '@/components/PatternDoseMatrix.vue'
import PlotlyChart from '@/components/PlotlyChart.vue'
import VideoPlayer from '@/components/VideoPlayer.vue'
import { profileColumns, timecourseColumns, type ProfileInput } from '@/lib/charts'
import { dataUrl, loadSimulation, useAsync } from '@/lib/data'
import { formatCount, formatField, formatHours, scientific, toDisplay } from '@/lib/format'
import { chrome, patternColor, theme } from '@/lib/palette'
import { nearestIndex } from '@/lib/series'
import { fieldInfo, patternOf, simulationRun, useManifest } from '@/lib/store'
import type { FieldId, SimulationRun } from '@/lib/types'

const manifest = useManifest()
const route = useRoute()
const router = useRouter()
const DEFAULT_RUN = 'sim014'

const runId = computed(() => {
  const value = route.params.run
  return typeof value === 'string' && simulationRun(manifest, value) ? value : DEFAULT_RUN
})
const run = computed(() => simulationRun(manifest, runId.value) as SimulationRun)
const pattern = computed(() => patternOf(manifest, run.value.pattern))
const dose = computed(() => manifest.simulations.doses[run.value.dose])
const flux = computed(() => (dose.value ? scientific(dose.value.flux) : undefined))
const color = computed(() => patternColor(run.value.pattern, theme.value))

const { data: runData, error } = useAsync(() => loadSimulation(runId.value))

// ------------------------------------------------------------- selection matrix

type Metric = 'necrosis' | 'toxic' | 'toxic_peak' | 'onset'
const metrics: { key: Metric; label: string }[] = [
  { key: 'necrosis', label: 'Necrosis at end [%]' },
  { key: 'toxic', label: 'Toxic compound T at end [mM]' },
  { key: 'toxic_peak', label: 'Peak toxic compound T [mM]' },
  { key: 'onset', label: 'Necrosis onset [h]' },
]
const metric = ref<Metric>('necrosis')
const metricValues = computed(() =>
  Object.fromEntries(
    manifest.simulations.runs.map((item) => {
      const value =
        metric.value === 'necrosis'
          ? item.final.rr_necrosis * 100
          : metric.value === 'toxic'
            ? item.final['rr_(T)']
            : metric.value === 'toxic_peak'
              ? item.peak['rr_(T)']
              : item.necrosis_onset_s === null
                ? null
                : item.necrosis_onset_s / 3600
      return [item.id, value]
    }),
  ),
)
const metricRange = computed<[number, number]>(() => {
  if (metric.value === 'necrosis') return [0, 100]
  if (metric.value === 'onset') return [0, 24]
  const values = Object.values(metricValues.value).filter((v): v is number => v !== null)
  return [0, Math.max(...values)]
})
function formatMetric(value: number | null): string {
  if (value === null) return metric.value === 'onset' ? 'none' : '-'
  if (metric.value === 'necrosis') return value.toFixed(0)
  return value.toFixed(1)
}
const flags = Object.fromEntries(
  manifest.simulations.runs
    .filter((item) => !item.complete)
    .map((item) => [item.id, `History ends at ${formatHours(item.tend_s, 2)}`]),
)

function select(next: SimulationRun): void {
  void router.replace({ name: 'simulations', params: { run: next.id }, query: route.query })
}

// ------------------------------------------------------------- time sync

const simTime = ref(0)
const player = ref<InstanceType<typeof VideoPlayer>>()
watch(runId, () => (simTime.value = 0))

function onChartClick(event: PlotMouseEvent): void {
  const x = event.points[0]?.x
  if (typeof x === 'number') player.value?.seek(x * 3600)
}

const timecourse = computed(() => {
  const data = runData.value
  if (!data || data.id !== runId.value) return undefined
  return timecourseColumns(
    {
      id: run.value.id,
      name: run.value.id,
      color: color.value,
      time: data.timecourse.time,
      fields: data.timecourse.fields,
    },
    manifest.fields,
    { cursor: simTime.value, tend: run.value.tend_s },
  )
})

// ------------------------------------------------------------- spatial profiles

const profileIndex = computed(() => {
  const data = runData.value
  if (!data) return 0
  return Math.max(nearestIndex(data.profiles.times, simTime.value), 0)
})
const profileHours = computed(() => formatHours(runData.value?.profiles.times[profileIndex.value]))

/** Every readout: earlier hourly profiles in grey and the current one with ±SD. */
const profiles = computed(() => {
  const data = runData.value
  if (!data || data.id !== runId.value) return undefined
  const index = profileIndex.value
  const entries = new Map<FieldId, { profiles: ProfileInput[]; yRange: [number, number] }>()
  for (const field of manifest.fields) {
    const stats = data.profiles.fields[field.id]
    // Fixed y-range over the whole history, so profiles stay comparable while playing.
    let top = 0
    stats.mean.forEach((row, i) =>
      row.forEach((mean, j) => {
        if (mean !== null) top = Math.max(top, mean + (stats.std[i]?.[j] ?? 0))
      }),
    )
    const factor = field.id === 'rr_necrosis' ? 100 : 1
    const ceiling = field.id === 'rr_necrosis' ? 100 : Infinity
    const history: ProfileInput[] = stats.mean.slice(0, index).map((mean, i) => ({
      id: `h${i}`,
      name: `${data.profiles.times[i]}`,
      color: chrome.value.axis,
      position: data.profiles.position,
      mean,
      width: 1,
      hover: false,
    }))
    entries.set(field.id, {
      profiles: [
        ...history,
        {
          id: 'current',
          name: `${formatHours(data.profiles.times[index])}`,
          color: color.value,
          position: data.profiles.position,
          mean: stats.mean[index] ?? [],
          std: stats.std[index] ?? [],
          width: 2.25,
        },
      ],
      yRange: [0, Math.min((top || 1) * factor, ceiling) * 1.05],
    })
  }
  return profileColumns(entries, manifest.fields)
})

const endpointRows = computed(() =>
  manifest.fields.map((field) => ({
    field,
    final: formatField(field, run.value.final[field.id]),
    peak: formatField(field, run.value.peak[field.id]),
    now:
      runData.value && runData.value.id === runId.value
        ? formatField(
            field,
            runData.value.timecourse.fields[field.id].mean[
              Math.max(nearestIndex(runData.value.timecourse.time, simTime.value), 0)
            ],
          )
        : '-',
  })),
)
const necrosisNow = computed(() => toDisplay('rr_necrosis', run.value.final.rr_necrosis))
const toxicField = fieldInfo(manifest, 'rr_(T)')
</script>

<template>
  <div class="page">
    <h1>Simulation explorer</h1>
    <p class="page__intro">
      Each simulation couples the porous-media lobule with a cellular SPT model at every mesh point.
      Pick a zonation pattern and dose, play the lobule over 24 h and follow lobule means and
      periportal-perivenous profiles at the time on screen. Click a time course to jump there.
    </p>

    <div class="top">
      <section class="panel">
        <div class="panel__header">
          <h2>Select simulation</h2>
          <label class="field-label">
            Color by
            <select v-model="metric" name="metric">
              <option v-for="item in metrics" :key="item.key" :value="item.key">
                {{ item.label }}
              </option>
            </select>
          </label>
        </div>
        <PatternDoseMatrix
          compact
          :values="metricValues"
          :range="metricRange"
          :format="formatMetric"
          :legend="metrics.find((item) => item.key === metric)?.label ?? ''"
          label="Simulations by zonation pattern and dose"
          :selected="runId"
          :flags="flags"
          @select="select"
        />
      </section>

      <section class="panel info" aria-live="polite">
        <div class="info__title">
          <span class="swatch" :style="{ background: color }"></span>
          <div>
            <h2>{{ pattern.letter }} · {{ pattern.label }} · {{ dose?.label }}</h2>
            <p class="muted small">
              <code>{{ run.id }}</code> · substrate inflow
              <template v-if="flux">
                {{ flux.mantissa }}·10<sup>{{ flux.exponent }}</sup> {{ dose?.flux_unit }}
              </template>
            </p>
          </div>
        </div>
        <p v-if="!run.complete" class="notice">
          The solver stopped at {{ formatHours(run.tend_s, 2) }}; values are shown to the actual end
          without extrapolation.
        </p>
        <div class="facts">
          <div class="kpi">
            <p class="kpi__label">Necrosis at end</p>
            <p class="kpi__value">
              {{ necrosisNow === null ? '-' : necrosisNow.toFixed(1) }} <small>%</small>
            </p>
          </div>
          <div class="kpi">
            <p class="kpi__label">Necrosis onset</p>
            <p class="kpi__value">
              {{ run.necrosis_onset_s === null ? 'none' : formatHours(run.necrosis_onset_s) }}
            </p>
          </div>
          <div class="kpi">
            <p class="kpi__label">Peak toxic compound</p>
            <p class="kpi__value">{{ formatField(toxicField, run.peak['rr_(T)']) }}</p>
          </div>
          <div class="kpi">
            <p class="kpi__label">Cells per lobule</p>
            <p class="kpi__value">{{ formatCount(run.num_cells_lobule) }}</p>
          </div>
        </div>
        <p class="small muted">
          Necrosis onset: first output time with
          {{ manifest.settings.necrosis_onset * 100 }} % of the lobule volume necrotic.
        </p>
      </section>
    </div>

    <div class="playback">
      <section class="panel video">
        <VideoPlayer
          ref="player"
          :media="run.media"
          :label="`Lobule time course of ${run.id}: ${pattern.label}, ${dose?.label}`"
          @time="simTime = $event"
        />
      </section>
      <section class="panel">
        <div class="table-scroll">
          <table class="data">
            <thead>
              <tr>
                <th scope="col">Lobule mean</th>
                <th scope="col">At {{ formatHours(simTime) }}</th>
                <th scope="col">At end</th>
                <th scope="col">Peak</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in endpointRows" :key="row.field.id">
                <th scope="row">{{ row.field.label }}</th>
                <td>{{ row.now }}</td>
                <td>{{ row.final }}</td>
                <td>{{ row.peak }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <p v-if="error" class="notice">Could not load the numerical results: {{ error.message }}</p>

    <section class="panel chart-panel">
      <div class="panel__header">
        <h2>Lobule time courses</h2>
        <span class="small muted">Volume-weighted mean ± SD · click a time to jump there</span>
      </div>
      <div v-if="timecourse" class="chart-scroll">
        <PlotlyChart
          :data="timecourse.data"
          :layout="timecourse.layout"
          :label="`Time courses of all readouts for ${run.id}`"
          @click="onChartClick"
        />
      </div>
      <p v-else class="loading">Loading time courses…</p>
    </section>

    <section class="panel chart-panel">
      <div class="panel__header">
        <h2>Spatial profiles at {{ profileHours }}</h2>
        <span class="small muted">
          Periportal (0) to perivenous (1) in {{ manifest.settings.profile_bins }} bins · mean ± SD,
          earlier hours in grey
        </span>
      </div>
      <div v-if="profiles" class="chart-scroll">
        <PlotlyChart
          :data="profiles.data"
          :layout="profiles.layout"
          :label="`Spatial profiles of all readouts for ${run.id} at ${profileHours}`"
        />
      </div>
      <p v-else class="loading">Loading profiles…</p>
    </section>

    <details class="panel snapshots">
      <summary>Snapshots of all readouts</summary>
      <img
        :src="dataUrl(run.media.image)"
        :width="run.media.image_size[0]"
        :height="run.media.image_size[1]"
        :alt="`Snapshots of substrate, product, protein, toxic compound and necrosis for ${run.id}`"
        :style="{ aspectRatio: `${run.media.image_size[0]} / ${run.media.image_size[1]}` }"
        loading="lazy"
      />
    </details>
  </div>
</template>

<style scoped>
.top,
.playback {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  gap: var(--gap);
  margin-bottom: var(--gap);
  align-items: start;
}
.playback {
  grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr);
}
.top .panel + .panel,
.playback .panel + .panel {
  margin-top: 0;
}
.info__title {
  display: flex;
  gap: 0.75rem;
  align-items: stretch;
  margin-bottom: 0.75rem;
}
.info__title h2 {
  margin-bottom: 0.15rem;
}
.swatch {
  width: 5px;
  border-radius: 3px;
  flex: none;
}
.facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.6rem;
  margin-bottom: 0.6rem;
}
.facts .kpi {
  background: var(--surface-2);
  border-color: transparent;
  padding: 0.55rem 0.75rem;
}
.facts .kpi__value {
  font-size: 1.25rem;
}
.notice {
  margin-bottom: 0.75rem;
}
.video {
  padding: 0;
  overflow: hidden;
}
.video :deep(.player) {
  border: 0;
  border-radius: 0;
}
.chart-panel {
  padding-bottom: 0.25rem;
}
.chart-scroll {
  overflow-x: auto;
}
.chart-panel .panel__header {
  margin-bottom: 0.25rem;
}
.snapshots {
  margin-top: var(--gap);
}
.snapshots summary {
  cursor: pointer;
  font-weight: 600;
}
.snapshots img {
  display: block;
  width: 100%;
  max-width: 1100px;
  height: auto;
  margin: 1rem auto 0;
  background: #fff;
}
code {
  font-family: var(--mono);
  font-size: 0.85em;
}
@media (max-width: 1100px) {
  .top,
  .playback {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 900px) {
  /* Five readouts side by side need room; scroll them on narrow screens. */
  .chart-scroll > :deep(*) {
    min-width: 760px;
  }
}
</style>
