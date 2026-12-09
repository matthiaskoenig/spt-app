<script setup lang="ts">
import type { PlotMouseEvent } from 'plotly.js'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import PatternDoseMatrix from '@/components/PatternDoseMatrix.vue'
import PlotlyChart from '@/components/PlotlyChart.vue'
import VideoPlayer from '@/components/VideoPlayer.vue'
import { profileChart, stackedFields, type ProfileInput } from '@/lib/charts'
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
  return stackedFields(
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

// ------------------------------------------------------------- spatial profile

const fieldKeys = manifest.fields.map((field) => field.key)
const profileFieldId = computed<FieldId>(() => {
  const key = route.query.field
  const match = manifest.fields.find((field) => field.key === key)
  return match?.id ?? 'rr_(T)'
})
const profileField = computed(() => fieldInfo(manifest, profileFieldId.value))
function setProfileField(key: string): void {
  void router.replace({ query: { ...route.query, field: key } })
}

const profileIndex = computed(() => {
  const data = runData.value
  if (!data) return 0
  return Math.max(nearestIndex(data.profiles.times, simTime.value), 0)
})

const profile = computed(() => {
  const data = runData.value
  if (!data || data.id !== runId.value) return undefined
  const stats = data.profiles.fields[profileFieldId.value]
  const index = profileIndex.value
  // Fixed y-range over the whole history, so profiles stay comparable while playing.
  let top = 0
  stats.mean.forEach((row, i) =>
    row.forEach((mean, j) => {
      if (mean !== null) top = Math.max(top, mean + (stats.std[i]?.[j] ?? 0))
    }),
  )
  top = top || 1
  const factor = profileFieldId.value === 'rr_necrosis' ? 100 : 1
  const history: ProfileInput[] = stats.mean.slice(0, index).map((mean, i) => ({
    id: `h${i}`,
    name: i === 0 ? 'Earlier hours' : `${data.profiles.times[i]}`,
    color: chrome.value.axis,
    position: data.profiles.position,
    mean,
    width: 1,
    showLegend: i === 0,
    hover: false,
  }))
  return profileChart(
    [
      ...history,
      {
        id: 'current',
        name: `${formatHours(data.profiles.times[index])} (mean ± SD)`,
        color: color.value,
        position: data.profiles.position,
        mean: stats.mean[index] ?? [],
        std: stats.std[index] ?? [],
        width: 2.5,
      },
    ],
    profileField.value,
    {
      yRange: [
        0,
        Math.min(top * factor, profileFieldId.value === 'rr_necrosis' ? 100 : Infinity) * 1.05,
      ],
      legend: true,
      height: 360,
    },
  )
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
              · {{ formatCount(run.num_cells_lobule) }} cells per lobule
            </p>
          </div>
        </div>
        <p v-if="!run.complete" class="notice">
          The solver stopped at {{ formatHours(run.tend_s, 2) }}; values are shown to the actual end
          without extrapolation.
        </p>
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
        <p class="small muted info__onset">
          Necrosis onset ({{ manifest.settings.necrosis_onset * 100 }} % of volume):
          <strong>{{ formatHours(run.necrosis_onset_s) }}</strong>
          <template v-if="necrosisNow !== null">
            · final necrosis {{ necrosisNow.toFixed(1) }} %</template
          >
        </p>
      </section>
    </div>

    <section class="panel video">
      <VideoPlayer
        ref="player"
        :media="run.media"
        :label="`Lobule time course of ${run.id}: ${pattern.label}, ${dose?.label}`"
        @time="simTime = $event"
      />
    </section>

    <p v-if="error" class="notice">Could not load the numerical results: {{ error.message }}</p>

    <div class="charts">
      <section class="panel">
        <div class="panel__header">
          <h2>Lobule time courses</h2>
          <span class="small muted">Volume-weighted mean ± SD over the lobule</span>
        </div>
        <PlotlyChart
          v-if="timecourse"
          :data="timecourse.data"
          :layout="timecourse.layout"
          :label="`Time courses of all readouts for ${run.id}`"
          @click="onChartClick"
        />
        <p v-else class="loading">Loading time courses…</p>
      </section>
      <section class="panel">
        <div class="panel__header">
          <h2>Spatial profile</h2>
          <label class="field-label">
            Readout
            <select
              name="profile-field"
              :value="profileField.key"
              @change="setProfileField(($event.target as HTMLSelectElement).value)"
            >
              <option v-for="(key, index) in fieldKeys" :key="key" :value="key">
                {{ manifest.fields[index]?.label }}
              </option>
            </select>
          </label>
        </div>
        <PlotlyChart
          v-if="profile"
          :data="profile.data"
          :layout="profile.layout"
          :label="`Spatial profile of ${profileField.label} for ${run.id}`"
        />
        <p class="small muted">
          Hourly profiles in {{ manifest.settings.profile_bins }} position bins; the profile nearest
          to the video time is highlighted, earlier hours in grey.
        </p>
      </section>
    </div>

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
.top {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
  gap: 1.25rem;
  margin-bottom: 1.25rem;
}
.top .panel + .panel,
.charts .panel + .panel {
  margin-top: 0;
}
.info__title {
  display: flex;
  gap: 0.75rem;
  align-items: stretch;
  margin-bottom: 0.5rem;
}
.info__title h2 {
  margin-bottom: 0.15rem;
}
.swatch {
  width: 5px;
  border-radius: 3px;
  flex: none;
}
.info__onset {
  margin-top: 0.75rem;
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
.charts {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
  gap: 1.25rem;
  margin-top: 1.25rem;
  align-items: start;
}
.snapshots {
  margin-top: 1.25rem;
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
  .charts {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
