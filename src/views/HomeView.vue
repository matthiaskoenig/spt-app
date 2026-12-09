<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import PatternDoseMatrix from '@/components/PatternDoseMatrix.vue'
import PatternIcon from '@/components/PatternIcon.vue'
import { dataUrl } from '@/lib/data'
import { formatHours } from '@/lib/format'
import { patternColor, theme } from '@/lib/palette'
import { useManifest } from '@/lib/store'
import type { SimulationRun } from '@/lib/types'

const manifest = useManifest()
const router = useRouter()
const { title, authors, abstract } = manifest.manuscript
const overview = manifest.figures.find((figure) => figure.number === '1')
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

const sections = [
  {
    to: '/simulations',
    title: 'Simulation explorer',
    text: 'Play any of the 56 simulations with time-synchronized lobule means and spatial profiles.',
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
    to: '/figures',
    title: 'Manuscript figures',
    text: 'All main and supplementary figures with their captions, zoomable.',
  },
]
</script>

<template>
  <div class="page">
    <section class="hero">
      <p class="hero__eyebrow">Interactive results</p>
      <h1>{{ title }}</h1>
      <p class="hero__authors">{{ authors.join(', ') }}</p>
      <div class="hero__links">
        <a class="button button--primary" href="https://doi.org/10.1101/2024.03.26.586870">
          Preprint (bioRxiv)
        </a>
        <a class="button" href="https://doi.org/10.5281/zenodo.10933166">All results (Zenodo)</a>
        <a class="button" href="https://github.com/matthiaskoenig/spt-model">SPT model (SBML)</a>
      </div>
      <details class="hero__abstract">
        <summary>Abstract</summary>
        <p>{{ abstract }}</p>
      </details>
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

    <section v-if="overview" class="panel overview">
      <div class="panel__header">
        <h2>Figure {{ overview.number }}. {{ overview.title }}</h2>
        <RouterLink :to="{ name: 'figures', params: { id: overview.id } }" class="button">
          Open figure
        </RouterLink>
      </div>
      <img
        :src="dataUrl(overview.image)"
        :width="overview.size[0]"
        :height="overview.size[1]"
        :alt="`Figure ${overview.number}: ${overview.title}`"
        :style="{ aspectRatio: `${overview.size[0]} / ${overview.size[1]}` }"
        loading="lazy"
      />
    </section>

    <section class="cards" aria-label="Explore">
      <RouterLink v-for="section in sections" :key="section.to" :to="section.to" class="card">
        <h3>{{ section.title }} <span aria-hidden="true">→</span></h3>
        <p class="small muted">{{ section.text }}</p>
      </RouterLink>
    </section>
  </div>
</template>

<style scoped>
.hero {
  max-width: 64rem;
  margin: 0.5rem 0 1.75rem;
}
.hero__eyebrow {
  text-transform: uppercase;
  letter-spacing: 0.08em;
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--accent);
  margin-bottom: 0.5rem;
}
.hero__authors {
  color: var(--text-secondary);
}
.hero__links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 1rem 0;
}
.hero__abstract summary {
  cursor: pointer;
  font-weight: 600;
}
.hero__abstract p {
  margin-top: 0.5rem;
  max-width: 80ch;
  color: var(--text-secondary);
}
.grid {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr);
  gap: 1.25rem;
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
.overview {
  margin-top: 1.25rem;
}
.overview img {
  width: 100%;
  height: auto;
  display: block;
  background: #fff;
  border-radius: var(--radius-small);
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
  gap: 1rem;
  margin-top: 1.25rem;
}
.card {
  display: block;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 1rem 1.25rem;
  color: var(--text-primary);
  text-decoration: none;
  box-shadow: var(--shadow);
}
.card:hover {
  border-color: var(--accent);
}
.card h3 {
  color: var(--accent);
}
@media (max-width: 1100px) {
  .grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
