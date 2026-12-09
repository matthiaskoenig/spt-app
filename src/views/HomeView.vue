<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import PatternDoseMatrix from '@/components/PatternDoseMatrix.vue'
import PatternIcon from '@/components/PatternIcon.vue'
import { formatHours } from '@/lib/format'
import { patternColor, theme } from '@/lib/palette'
import { useManifest } from '@/lib/store'
import type { SimulationRun } from '@/lib/types'

const manifest = useManifest()
const router = useRouter()
const { title, authors, abstract } = manifest.manuscript
const patterns = manifest.simulations.patterns
const doses = manifest.simulations.doses
const runs = manifest.simulations.runs
const proteinMax = Math.max(
  ...patterns.flatMap((p) => p.protein_profile.filter((v): v is number => v !== null)),
)
const threshold = 0.01

const necrosis = computed(() =>
  Object.fromEntries(runs.map((run) => [run.id, run.final.rr_necrosis * 100])),
)

/** Per pattern: first dose with necrosis, necrosis at the highest dose, earliest onset. */
const summary = computed(() =>
  patterns.map((pattern) => {
    const own = runs.filter((run) => run.pattern === pattern.key).sort((a, b) => a.dose - b.dose)
    const first = own.find((run) => run.final.rr_necrosis >= threshold)
    const last = own[own.length - 1] as SimulationRun
    const onsets = own
      .map((run) => run.necrosis_onset_s)
      .filter((value): value is number => value !== null)
    return {
      pattern,
      first: first ? (doses[first.dose]?.label ?? '-') : 'none',
      highest: last.final.rr_necrosis * 100,
      onset: onsets.length ? Math.min(...onsets) : null,
    }
  }),
)

const incomplete = runs.filter((run) => !run.complete)
const flags = Object.fromEntries(
  incomplete.map((run) => [run.id, `History ends at ${formatHours(run.tend_s, 2)}`]),
)

function open(run: SimulationRun): void {
  void router.push({ name: 'simulations', params: { run: run.id } })
}

const convergence = manifest.convergence
const sectionDoses = manifest.sections.videos.filter((video) => video.dose_mg !== null)
const onsets = runs
  .map((run) => run.necrosis_onset_s)
  .filter((value): value is number => value !== null)
const atHighest = runs.filter((run) => run.dose === doses.length - 1)
const necrosisAtHighest = atHighest.map((run) => run.final.rr_necrosis * 100)

const kpis = computed(() => [
  {
    label: 'Simulations',
    value: `${runs.length}`,
    note: `${patterns.length} zonation patterns × ${doses.length} doses`,
  },
  {
    label: 'Cells per lobule',
    value: (runs[0]?.num_cells_lobule ?? 0).toLocaleString('en-US'),
    note: 'cellular SPT models coupled to the lobule',
  },
  {
    label: `Necrosis at ${doses[doses.length - 1]?.label ?? ''}`,
    value: `${Math.min(...necrosisAtHighest).toFixed(0)}-${Math.max(...necrosisAtHighest).toFixed(0)}`,
    unit: '%',
    note: 'of the lobule after 24 h, over patterns',
  },
  {
    label: 'Earliest necrosis',
    value: onsets.length ? formatHours(Math.min(...onsets)).replace(' h', '') : '-',
    unit: 'h',
    note: `first ${threshold * 100} % of the lobule necrotic`,
  },
  {
    label: 'Convergence meshes',
    value: `${convergence.runs.length}`,
    note: `pattern ${patterns[convergence.condition.pattern]?.letter ?? ''}, ${doses[convergence.condition.dose]?.label ?? ''}`,
  },
  {
    label: 'Liver sections',
    value: `${sectionDoses.length}`,
    unit: 'doses',
    note: `APAP ${Math.min(...sectionDoses.map((v) => v.dose_mg ?? 0))}-${Math.max(...sectionDoses.map((v) => v.dose_mg ?? 0))} mg/kg, mouse`,
  },
])

const sections = [
  {
    to: '/simulations',
    title: 'Simulations',
    text: 'All 56 simulations with videos, synchronized lobule means and spatial profiles.',
  },
  {
    to: '/cohort',
    title: 'Patterns & doses',
    text: 'Compare time courses, dose responses and spatial profiles across all zonation patterns.',
  },
  {
    to: '/convergence',
    title: 'Mesh convergence',
    text: 'Six mesh resolutions of the same simulation: videos, time courses and differences.',
  },
  {
    to: '/sections',
    title: 'Liver sections',
    text: 'Model prediction of APAP necrosis on the mouse liver sections over 24 h.',
  },
  {
    to: '/figures',
    title: 'Manuscript figures',
    text: 'All main and supplementary figures with their captions, zoomable.',
  },
]
</script>

<template>
  <div class="page">
    <header class="head">
      <div class="head__text">
        <p class="eyebrow">Manuscript · interactive results</p>
        <h1>{{ title }}</h1>
        <p class="authors">{{ authors.join(', ') }}</p>
      </div>
      <div class="head__links">
        <a class="button button--primary" href="https://doi.org/10.1101/2024.03.26.586870">
          Preprint (bioRxiv)
        </a>
        <a class="button" href="https://doi.org/10.5281/zenodo.10933166">Results (Zenodo)</a>
        <a class="button" href="https://github.com/matthiaskoenig/spt-model">SPT model (SBML)</a>
      </div>
    </header>

    <section class="kpis" aria-label="Key figures">
      <div v-for="kpi in kpis" :key="kpi.label" class="kpi">
        <p class="kpi__label">{{ kpi.label }}</p>
        <p class="kpi__value">
          {{ kpi.value }} <small v-if="kpi.unit">{{ kpi.unit }}</small>
        </p>
        <p class="kpi__note">{{ kpi.note }}</p>
      </div>
    </section>

    <section class="grid">
      <div class="panel">
        <div class="panel__header">
          <h2>Necrosis after 24 h</h2>
          <span class="small muted">Select a simulation to explore it</span>
        </div>
        <p class="small muted">
          Necrotic fraction of the lobule volume for 7 protein zonation patterns (rows, A-G) and 8
          substrate inflows (columns, D1-D8). Icons show the initial protein profile from periportal
          (left) to perivenous (right).
        </p>
        <PatternDoseMatrix
          :values="necrosis"
          :range="[0, 100]"
          :format="(value) => (value === null ? '-' : `${value.toFixed(0)}`)"
          legend="Necrosis [% of lobule volume]"
          label="Necrosis after 24 hours by zonation pattern and dose"
          :flags="flags"
          @select="open"
        />
        <p v-if="incomplete.length" class="small muted note">
          *
          {{
            incomplete.map((run) => `${run.id} ends at ${formatHours(run.tend_s, 2)}`).join(', ')
          }}; values at the actual end, without extrapolation.
        </p>
      </div>
      <div class="panel">
        <h2>By zonation pattern</h2>
        <div class="table-scroll">
          <table class="data summary">
            <thead>
              <tr>
                <th scope="col">Pattern</th>
                <th scope="col">First necrosis</th>
                <th scope="col">Necrosis at D8</th>
                <th scope="col">Earliest onset</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in summary" :key="row.pattern.key">
                <th scope="row">
                  <span class="pattern-cell">
                    <span
                      class="swatch"
                      :style="{ background: patternColor(row.pattern.key, theme) }"
                    ></span>
                    <PatternIcon
                      :profile="row.pattern.protein_profile"
                      :max="proteinMax"
                      :size="22"
                    />
                    <b>{{ row.pattern.letter }}</b> {{ row.pattern.label }}
                  </span>
                </th>
                <td>{{ row.first }}</td>
                <td>{{ row.highest.toFixed(0) }} %</td>
                <td>{{ formatHours(row.onset) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="small muted note">
          Necrosis counts from {{ threshold * 100 }} % of the lobule volume; onset is the first
          output time reaching it, over all doses of a pattern.
        </p>
      </div>
    </section>

    <section class="bottom">
      <div class="panel">
        <div class="panel__header">
          <h2>Explore</h2>
        </div>
        <ul class="modules">
          <li v-for="section in sections" :key="section.to">
            <RouterLink :to="section.to">{{ section.title }}</RouterLink>
            <span class="small muted">{{ section.text }}</span>
          </li>
        </ul>
      </div>
      <div class="panel">
        <div class="panel__header">
          <h2>Abstract</h2>
        </div>
        <p class="abstract small">{{ abstract }}</p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.75rem 2rem;
  margin-bottom: 1.25rem;
}
.head__text {
  max-width: 78rem;
}
.eyebrow {
  margin: 0 0 0.25rem;
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--accent);
}
.head h1 {
  font-size: 1.375rem;
  margin-bottom: 0.25rem;
}
.authors {
  margin: 0;
  font-size: 0.875rem;
  color: var(--text-secondary);
}
.head__links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.grid {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr);
  gap: var(--gap);
  align-items: start;
}
.grid .panel + .panel {
  margin-top: 0;
}
.note {
  margin-top: 0.75rem;
}
.summary th[scope='col'] {
  white-space: normal;
  vertical-align: bottom;
}
.pattern-cell {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-weight: 400;
  color: var(--text-primary);
}
.swatch {
  width: 4px;
  height: 22px;
  border-radius: 2px;
}
.bottom {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.45fr);
  gap: var(--gap);
  margin-top: var(--gap);
  align-items: start;
}
.bottom .panel + .panel {
  margin-top: 0;
}
.modules {
  list-style: none;
  margin: 0;
  padding: 0;
}
.modules li {
  display: grid;
  grid-template-columns: 9.5rem minmax(0, 1fr);
  gap: 0.75rem;
  padding: 0.45rem 0;
  border-top: 1px solid var(--border);
  align-items: baseline;
}
.modules li:first-child {
  border-top: 0;
  padding-top: 0;
}
.modules a {
  font-weight: 600;
  text-decoration: none;
}
.modules a:hover {
  text-decoration: underline;
}
.abstract {
  margin: 0;
  color: var(--text-secondary);
  max-width: 110ch;
}
@media (max-width: 1100px) {
  .grid,
  .bottom {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 720px) {
  .modules li {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.1rem;
  }
}
</style>
