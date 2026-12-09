<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import VideoPlayer from '@/components/VideoPlayer.vue'
import { dataUrl } from '@/lib/data'
import { useManifest } from '@/lib/store'
import type { SectionVideo } from '@/lib/types'

const manifest = useManifest()
const route = useRoute()
const router = useRouter()
const sections = manifest.sections
const videos = sections.videos
const doses = videos.filter((video) => video.dose_mg !== null)

const selected = computed<SectionVideo>(
  () => videos.find((video) => video.id === route.query.video) ?? (videos[0] as SectionVideo),
)

function select(video: SectionVideo): void {
  void router.replace({ query: { ...route.query, video: video.id } })
}

function figure(id: string | null) {
  return manifest.figures.find((item) => item.id === id) ?? null
}

const selectedFigure = computed(() => figure(selected.value.figure))
const figurePanel = ref<HTMLElement>()

/** Scroll the figure of the selected dose into view below the sticky bars. */
function showFigure(): void {
  const element = figurePanel.value
  if (!element) return
  const offset = 112
  window.scrollTo({ top: element.getBoundingClientRect().top + window.scrollY - offset })
}
const overviewFigure = figure(sections.overview_figure)
const mappingFigure = figure(sections.mapping_figure)
// Every animal of a dose: one supplementary figure per dose.
const doseFigures = doses
  .map((video) => figure(video.figure))
  .filter((item): item is NonNullable<typeof item> => item !== null)
const manuscriptFigures = [overviewFigure, mappingFigure, ...doseFigures].filter(
  (item): item is NonNullable<typeof item> => item !== null,
)
const doseRange = computed(() => {
  const values = doses.map((video) => video.dose_mg as number)
  return `${Math.min(...values)} to ${Math.max(...values)} mg/kg`
})

const title = computed(() =>
  selected.value.dose_mg === null
    ? 'All doses side by side'
    : `${selected.value.label} · animal ${selected.value.animal}`,
)

const legend = [
  {
    swatch: 'linear-gradient(90deg, #b36b85, #bc7b75, #c88a64, #d49e4f)',
    label: 'CYP2E1 zonation (SPT input)',
    text: 'measured on the section, in steps from local low to high; sets the protein pattern at every pixel',
  },
  {
    swatch: '#648bc4',
    label: 'Necrosis (SPT simulation)',
    text: 'simulated necrosis at the lobule position of every pixel, opacity from 0 to 1',
  },
  {
    swatch: '#7abe94',
    label: 'Necrosis over high CYP2E1',
    text: 'necrotic tissue in the CYP2E1-rich pericentral zone',
  },
]
</script>

<template>
  <div class="page">
    <h1>Liver sections</h1>
    <p class="page__intro">
      Model prediction of necrosis on whole-slide images of mouse livers 24 h after APAP ({{
        doseRange
      }}). The CYP2E1 zonation measured on each section is the protein pattern of the SPT model at
      every pixel's lobule position, and the dose sets the substrate supply through the fitted dose
      mapping. Play the 24 h prediction for one animal per dose or all doses side by side.
    </p>

    <div class="toolbar panel" role="group" aria-label="Section video">
      <span class="field-label">Dose</span>
      <div class="segmented">
        <button
          v-for="video in videos"
          :key="video.id"
          type="button"
          :aria-pressed="video.id === selected.id"
          @click="select(video)"
        >
          {{ video.label }}
        </button>
      </div>
      <span class="toolbar__meta small muted">
        {{ doses.length }} doses · frame every 10 min · 0 to 24 h
      </span>
    </div>

    <section class="panel">
      <div class="panel__header">
        <h2>Model prediction: {{ title }}</h2>
        <button
          v-if="selectedFigure"
          type="button"
          class="button button--primary"
          @click="showFigure"
        >
          {{ selected.dose_mg === null ? 'Measured and simulated' : 'Every animal' }} · Fig.
          {{ selectedFigure.number }} ↓
        </button>
      </div>
      <VideoPlayer
        :key="selected.id"
        max-height="calc(100vh - 25rem)"
        :media="selected.media"
        :label="selected.media.title ?? title"
      />
      <ul class="legend" aria-label="Colors in the video">
        <li v-for="item in legend" :key="item.label">
          <span class="legend__swatch" :style="{ background: item.swatch }"></span>
          <span>
            <b>{{ item.label }}</b>
            <span class="muted"> - {{ item.text }}</span>
          </span>
        </li>
      </ul>
    </section>

    <section v-if="selectedFigure" ref="figurePanel" class="panel figure-panel">
      <div class="panel__header">
        <h2>
          <span class="figure-panel__number">Fig. {{ selectedFigure.number }}</span>
          {{ selectedFigure.title }}
        </h2>
        <RouterLink
          class="button button--primary"
          :to="{ name: 'figures', params: { id: selectedFigure.id } }"
        >
          Open full size
        </RouterLink>
      </div>
      <p class="small muted">
        {{
          selected.dose_mg === null
            ? 'Image analysis and model prediction for one animal per dose, necrotic share per region and over time.'
            : `Every animal at ${selected.label}: H&E, CYP2E1, image analysis and model prediction, as whole sections and the 1 mm field in the box.`
        }}
      </p>
      <RouterLink
        class="figure-panel__image"
        :to="{ name: 'figures', params: { id: selectedFigure.id } }"
        :aria-label="`Open Fig. ${selectedFigure.number} full size`"
      >
        <img
          :src="dataUrl(selectedFigure.image)"
          :width="selectedFigure.size[0]"
          :height="selectedFigure.size[1]"
          :alt="`Fig. ${selectedFigure.number}: ${selectedFigure.title}`"
          loading="lazy"
        />
      </RouterLink>
    </section>

    <section class="panel">
      <div class="panel__header">
        <h2>Sections at 24 h</h2>
        <span class="small muted">Last frame of each dose; select one to play it</span>
      </div>
      <div class="posters">
        <button
          v-for="video in doses"
          :key="video.id"
          type="button"
          class="poster"
          :aria-pressed="video.id === selected.id"
          @click="select(video)"
        >
          <img
            :src="dataUrl(video.media.image)"
            :width="video.media.image_size[0]"
            :height="video.media.image_size[1]"
            :alt="`Model prediction at 24 h on the section of ${video.animal} at ${video.label}`"
            loading="lazy"
          />
          <span class="poster__label">
            <b>{{ video.label }}</b>
            <span class="muted mono">{{ video.animal }}</span>
          </span>
        </button>
      </div>
    </section>

    <div class="grid">
      <section class="panel">
        <div class="panel__header">
          <h2>Simulated necrotic share over 24 h</h2>
        </div>
        <img
          class="figure"
          :src="dataUrl(sections.time_course.image)"
          :width="sections.time_course.size[0]"
          :height="sections.time_course.size[1]"
          alt="Simulated necrotic share of the sections over 24 h per dose (mean ± SD over the animals) and the necrotic share measured by image analysis at 24 h"
          loading="lazy"
        />
        <p class="small muted">
          Model prediction per dose (mean ± SD over the animals of a dose) and the necrotic share
          measured by image analysis at 24 h.
        </p>
      </section>
      <section class="panel">
        <div class="panel__header">
          <h2>In the manuscript</h2>
        </div>
        <ul class="links">
          <li v-for="item in manuscriptFigures" :key="item.id">
            <RouterLink
              class="fig-link"
              :class="{ 'fig-link--active': item.id === selectedFigure?.id }"
              :to="{ name: 'figures', params: { id: item.id } }"
            >
              <span class="fig-link__number">Fig. {{ item.number }}</span>
              <span class="fig-link__title">{{ item.title }}</span>
            </RouterLink>
          </li>
        </ul>
        <p class="small muted">
          The CYP2E1 profile of the control livers is the CYP2E1 zonation pattern (G) of the
          <RouterLink :to="{ name: 'cohort' }">simulation cohort</RouterLink>.
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.toolbar {
  position: sticky;
  top: var(--topbar-height);
  z-index: 3;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
  padding: 0.5rem 1rem;
  margin-bottom: var(--gap);
}
.toolbar + .panel {
  margin-top: 0;
}
.toolbar__meta {
  margin-left: auto;
}
.legend {
  list-style: none;
  margin: 0.75rem 0 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
  gap: 0.5rem 1.25rem;
  font-size: 0.8125rem;
}
.legend li {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
}
.legend__swatch {
  flex: none;
  width: 1.75rem;
  height: 0.7rem;
  border-radius: 2px;
  transform: translateY(1px);
}
.posters {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
  gap: 0.75rem;
}
.poster {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  overflow: hidden;
  cursor: pointer;
  text-align: left;
}
.poster:hover {
  border-color: var(--border-strong);
}
.poster[aria-pressed='true'] {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}
.poster img {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 16 / 9;
  object-fit: cover;
  background: #fff;
}
.poster__label {
  display: flex;
  justify-content: space-between;
  padding: 0 0.6rem 0.45rem;
  font-size: 0.8125rem;
}
.figure-panel {
  margin-top: var(--gap);
}
.figure-panel h2 {
  display: flex;
  align-items: baseline;
  gap: 0.6rem;
}
.figure-panel__number {
  font-family: var(--mono);
  font-size: 0.875rem;
  padding: 0.05rem 0.45rem;
  border-radius: var(--radius-small);
  background: var(--accent-soft);
  color: var(--accent);
}
.figure-panel__image {
  display: block;
  cursor: zoom-in;
}
.figure-panel__image img {
  display: block;
  width: auto;
  max-width: 100%;
  max-height: calc(100vh - 12rem);
  height: auto;
  margin: 0 auto;
  background: #fff;
  border-radius: var(--radius-small);
}
.grid {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  gap: var(--gap);
  margin-top: var(--gap);
  align-items: start;
}
.grid .panel + .panel {
  margin-top: 0;
}
.figure {
  display: block;
  width: 100%;
  height: auto;
  background: #fff;
  border-radius: var(--radius-small);
  margin-bottom: 0.5rem;
}
.links {
  list-style: none;
  margin: 0 0 0.75rem;
  padding: 0;
  display: grid;
  gap: 0.35rem;
}
.fig-link {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.4rem 0.6rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-small);
  color: var(--text-primary);
  text-decoration: none;
  font-size: 0.875rem;
}
.fig-link:hover {
  border-color: var(--accent);
  background: var(--accent-soft);
}
.fig-link--active {
  border-color: var(--accent);
}
.fig-link__number {
  flex: none;
  min-width: 3.6rem;
  font-family: var(--mono);
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--accent);
}
@media (max-width: 1100px) {
  .grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
