<script setup lang="ts">
import type { Data, PlotMouseEvent } from 'plotly.js'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import PlotlyChart from '@/components/PlotlyChart.vue'
import VideoPlayer from '@/components/VideoPlayer.vue'
import { cursorShape, fieldChart, profileChart } from '@/lib/charts'
import { dataUrl, loadConvergenceRun, loadDifferences, useAsync } from '@/lib/data'
import { formatCount, formatField, formatHours } from '@/lib/format'
import { meshColors, theme } from '@/lib/palette'
import { axisStyle, baseLayout } from '@/lib/plot'
import { nearestIndex } from '@/lib/series'
import { fieldInfo, patternOf, useManifest } from '@/lib/store'
import type { FieldId, MediaAssets, RunData } from '@/lib/types'

const manifest = useManifest()
const route = useRoute()
const router = useRouter()
const study = manifest.convergence
const meshes = study.runs // coarse to fine
const colors = computed(() => meshColors(meshes.length, theme.value))
const condition = `${patternOf(manifest, study.condition.pattern).label}, ${
  manifest.simulations.doses[study.condition.dose]?.label
}`
const reference = meshes.find((mesh) => mesh.id === study.reference_run)

const { data: runs, error } = useAsync(() =>
  Promise.all(meshes.map((mesh) => loadConvergenceRun(mesh.id))),
)
const { data: differences } = useAsync(() => loadDifferences())

const fieldId = computed<FieldId>(() => {
  const match = manifest.fields.find((field) => field.key === route.query.field)
  return match?.id ?? 'rr_necrosis'
})
const field = computed(() => fieldInfo(manifest, fieldId.value))
function setField(key: string): void {
  void router.replace({ query: { ...route.query, field: key } })
}

// ------------------------------------------------------------- videos

const videoKey = ref<string>(study.combinations[0]?.id ?? meshes[meshes.length - 1]?.id ?? '')
const videoOptions = computed(() => [
  ...study.combinations.map((item) => ({ id: item.id, label: 'Mixed lobule', media: item.media })),
  ...meshes.map((mesh) => ({ id: mesh.id, label: mesh.mesh, media: mesh.media })),
])
const video = computed(
  () => videoOptions.value.find((item) => item.id === videoKey.value) ?? videoOptions.value[0],
)
const simTime = ref(0)
const player = ref<InstanceType<typeof VideoPlayer>>()
watch(videoKey, () => (simTime.value = 0))

function onChartClick(event: PlotMouseEvent): void {
  const x = event.points[0]?.x
  if (typeof x === 'number') player.value?.seek(x * 3600)
}

const sectorText = computed(() => {
  const labels = (video.value?.media as MediaAssets | undefined)?.sector_labels ?? []
  return labels.join(', ')
})

// ------------------------------------------------------------- charts

const loaded = computed(() => (runs.value ?? []) as RunData[])

const timecourses = computed(() => {
  if (!loaded.value.length) return undefined
  return fieldChart(
    meshes.map((mesh, index) => ({
      id: mesh.id,
      name: `${mesh.mesh} (${formatCount(mesh.num_cells_sixth)} cells/sixth)`,
      color: colors.value[index] as string,
      time: loaded.value[index]?.timecourse.time ?? [],
      mean: loaded.value[index]?.timecourse.fields[fieldId.value].mean ?? [],
      std: loaded.value[index]?.timecourse.fields[fieldId.value].std,
      width: mesh.id === study.reference_run ? 2.5 : 1.75,
    })),
    field.value,
    { band: false, cursor: simTime.value, height: 300, legend: false },
  )
})

const relative = computed(() => {
  const diff = differences.value
  if (!diff) return undefined
  const data: Data[] = meshes
    .map((mesh, index) => ({ mesh, index }))
    .filter(({ mesh }) => mesh.id !== diff.reference_run)
    .map(({ mesh, index }) => {
      const item = diff.means[mesh.id]?.[fieldId.value]
      return {
        type: 'scatter',
        mode: 'lines',
        name: mesh.mesh,
        x: (item?.time ?? []).map((t) => t / 3600),
        y: (item?.relative ?? []).map((v) => (v === null ? null : Math.abs(v) * 100)),
        line: { color: colors.value[index], width: 2 },
        hovertemplate: `<b>${mesh.mesh}</b><br>t = %{x:.2f} h<br>|relative difference| = %{y:.3g} %<extra></extra>`,
      } as Data
    })
  const layout = baseLayout({
    height: 300,
    showlegend: false,
    hovermode: 'closest',
    xaxis: { ...axisStyle(), title: { text: 'Time [h]' }, range: [0, 24], dtick: 4 },
    yaxis: {
      ...axisStyle(),
      title: { text: 'Relative difference [%]' },
      rangemode: 'tozero',
    },
    shapes: cursorShape(simTime.value),
    legend: { orientation: 'h', y: -0.22 },
  })
  return { data, layout }
})

/** Hourly profile nearest to the video time. */
const profileHour = computed(() => Math.round(simTime.value / 3600))
const profiles = computed(() => {
  if (!loaded.value.length) return undefined
  const t = profileHour.value * 3600
  return profileChart(
    meshes.map((mesh, index) => {
      const data = loaded.value[index] as RunData
      const i = Math.max(nearestIndex(data.profiles.times, t), 0)
      return {
        id: mesh.id,
        name: mesh.mesh,
        color: colors.value[index] as string,
        position: data.profiles.position,
        mean: data.profiles.fields[fieldId.value].mean[i] ?? [],
      }
    }),
    field.value,
    { height: 300, legend: false },
  )
})

const rows = computed(() => {
  const diff = differences.value
  return meshes.map((mesh, index) => {
    const item = diff?.means[mesh.id]
    const last = (key: FieldId) => {
      const values = item?.[key]?.relative ?? []
      const value = values[values.length - 1]
      return value === null || value === undefined ? '-' : `${(Math.abs(value) * 100).toFixed(1)} %`
    }
    return {
      mesh,
      color: colors.value[index],
      final: formatField(field.value, mesh.final[fieldId.value]),
      substrate: last('rr_(S_ext)'),
      toxic: last('rr_(T)'),
      necrosis: last('rr_necrosis'),
      reference: mesh.id === diff?.reference_run,
    }
  })
})
const comparisonEnd = computed(() => {
  const diff = differences.value
  if (!diff) return undefined
  const first = Object.values(diff.means)[0]?.[fieldId.value]?.time ?? []
  return first[first.length - 1]
})
</script>

<template>
  <div class="page">
    <h1>Mesh convergence</h1>
    <p class="page__intro">
      The same simulation ({{ condition }}) on six meshes from
      {{ formatCount(meshes[0]?.num_cells_sixth ?? 0) }} to
      {{ formatCount(meshes[meshes.length - 1]?.num_cells_sixth ?? 0) }} elements per sixth of the
      lobule. Differences are taken against the finest mesh <strong>{{ reference?.mesh }}</strong>.
      Mesh labels are the archived file identifiers.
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
      </div>
    </div>

    <section class="panel">
      <div class="panel__header">
        <h2>Meshes</h2>
        <span v-if="comparisonEnd" class="small muted">
          Differences at {{ formatHours(comparisonEnd) }} relative to the reference
        </span>
      </div>
      <div class="table-scroll">
        <table class="data">
          <thead>
            <tr>
              <th scope="col">Mesh</th>
              <th scope="col">Cells per sixth</th>
              <th scope="col">Cells per lobule</th>
              <th scope="col">History</th>
              <th scope="col">{{ field.label }} at end</th>
              <th scope="col">Δ substrate</th>
              <th scope="col">Δ toxic compound</th>
              <th scope="col">Δ necrosis</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.mesh.id">
              <th scope="row">
                <span class="mesh">
                  <span class="mesh__line" :style="{ background: row.color }"></span>
                  {{ row.mesh.mesh }}
                  <span v-if="row.reference" class="badge">reference</span>
                </span>
              </th>
              <td>{{ formatCount(row.mesh.num_cells_sixth) }}</td>
              <td>{{ formatCount(row.mesh.num_cells_lobule) }}</td>
              <td>
                <span v-if="row.mesh.complete">{{ formatHours(row.mesh.tend_s, 0) }}</span>
                <span v-else class="badge badge--warning"
                  >ends {{ formatHours(row.mesh.tend_s, 2) }}</span
                >
              </td>
              <td>{{ row.final }}</td>
              <td>{{ row.reference ? '-' : row.substrate }}</td>
              <td>{{ row.reference ? '-' : row.toxic }}</td>
              <td>{{ row.reference ? '-' : row.necrosis }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel">
      <div class="panel__header">
        <h2>Videos</h2>
        <div class="segmented" role="group" aria-label="Video">
          <button
            v-for="item in videoOptions"
            :key="item.id"
            type="button"
            :aria-pressed="item.id === videoKey"
            @click="videoKey = item.id"
          >
            {{ item.label }}
          </button>
        </div>
      </div>
      <p v-if="sectorText" class="small muted">Meshes of the six sectors: {{ sectorText }}</p>
      <VideoPlayer
        v-if="video"
        ref="player"
        max-height="15rem"
        :media="video.media"
        :label="`Convergence video: ${video.label}`"
        @time="simTime = $event"
      />
    </section>

    <p v-if="error" class="notice">Could not load the convergence results: {{ error.message }}</p>

    <ul class="legend" aria-label="Mesh colors">
      <li v-for="row in rows" :key="row.mesh.id">
        <span class="mesh__line" :style="{ background: row.color }"></span>
        {{ row.mesh.mesh }}<span v-if="row.reference" class="muted"> (reference)</span>
      </li>
      <li class="muted">Relative difference: |mean - reference| / reference at matched times</li>
    </ul>

    <div class="charts">
      <section class="panel">
        <h2>{{ field.label }}: lobule mean</h2>
        <PlotlyChart
          v-if="timecourses"
          :data="timecourses.data"
          :layout="timecourses.layout"
          :label="`${field.label} over time on all meshes`"
          @click="onChartClick"
        />
        <p v-else class="loading">Loading…</p>
      </section>
      <section class="panel">
        <h2>Relative difference from {{ reference?.mesh }}</h2>
        <PlotlyChart
          v-if="relative"
          :data="relative.data"
          :layout="relative.layout"
          :label="`Relative difference of ${field.label} from the finest mesh`"
          @click="onChartClick"
        />
      </section>
      <section class="panel">
        <div class="panel__header">
          <h2>Spatial profile at {{ profileHour }} h</h2>
        </div>
        <PlotlyChart
          v-if="profiles"
          :data="profiles.data"
          :layout="profiles.layout"
          :label="`Spatial profiles of ${field.label} at ${profileHour} hours on all meshes`"
        />
      </section>
      <details class="panel analysis">
        <summary>Analysis figures from the pipeline</summary>
        <figure v-for="item in study.analysis_figures" :key="item.id" class="analysis__figure">
          <figcaption class="small muted">{{ item.title }}</figcaption>
          <img
            :src="dataUrl(item.image)"
            :width="item.size[0]"
            :height="item.size[1]"
            :style="{ aspectRatio: `${item.size[0]} / ${item.size[1]}` }"
            :alt="`Convergence analysis: ${item.title}`"
            loading="lazy"
          />
        </figure>
      </details>
    </div>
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
.toolbar + .panel {
  margin-top: 0;
}
.mesh {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-weight: 600;
  font-family: var(--mono);
}
.mesh__line {
  width: 16px;
  height: 3px;
  border-radius: 2px;
}
.legend {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 1.25rem;
  margin: var(--gap) 0 0.5rem;
  padding: 0;
  font-size: 0.8125rem;
}
.legend li {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}
.legend li.muted {
  margin-left: auto;
}
.charts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--gap);
  align-items: start;
}
.charts .analysis {
  grid-column: 1 / -1;
}
.charts .panel + .panel {
  margin-top: 0;
}
.analysis summary {
  cursor: pointer;
  font-weight: 600;
}
.analysis__figure {
  margin: 1rem 0 0;
}
.analysis img {
  display: block;
  width: 100%;
  height: auto;
  margin-top: 0.25rem;
  background: #fff;
}
@media (max-width: 1100px) {
  .charts {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
