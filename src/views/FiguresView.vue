<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { dataUrl } from '@/lib/data'
import { useManifest } from '@/lib/store'
import type { ManuscriptFigure } from '@/lib/types'

const manifest = useManifest()
const route = useRoute()
const router = useRouter()
const figures = manifest.figures
const groups = [
  { title: 'Main figures', items: figures.filter((figure) => !figure.supplementary) },
  { title: 'Supplementary figures', items: figures.filter((figure) => figure.supplementary) },
]

const current = computed(() => figures.find((figure) => figure.id === route.params.id))
const index = computed(() => (current.value ? figures.indexOf(current.value) : -1))
const zoomed = ref(false)
const dialog = ref<HTMLDivElement>()

/** Captions carry only bold markup; everything else is escaped text. */
function caption(text: string): string {
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return escaped.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
}

function label(figure: ManuscriptFigure): string {
  return `Figure ${figure.number}`
}

function open(figure: ManuscriptFigure): void {
  void router.push({ name: 'figures', params: { id: figure.id } })
}

/** Back to where the figure was opened from (gallery or another page), else the gallery. */
function close(): void {
  const state = window.history.state as { back?: string | null } | null
  if (state?.back) router.back()
  else void router.push({ name: 'figures' })
}

function step(offset: number): void {
  const next = figures[(index.value + offset + figures.length) % figures.length]
  if (next) void router.replace({ name: 'figures', params: { id: next.id } })
}

function onKey(event: KeyboardEvent): void {
  if (!current.value) return
  if (event.key === 'Escape') close()
  else if (event.key === 'ArrowRight') step(1)
  else if (event.key === 'ArrowLeft') step(-1)
}

watch(current, async (value) => {
  zoomed.value = false
  document.body.style.overflow = value ? 'hidden' : ''
  if (value) {
    await nextTick()
    dialog.value?.focus()
  }
})

onMounted(() => {
  window.addEventListener('keydown', onKey)
  if (current.value) document.body.style.overflow = 'hidden'
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  document.body.style.overflow = ''
})
</script>

<template>
  <div class="page">
    <h1>Manuscript figures</h1>
    <p class="page__intro">
      Figures of the revised manuscript with their captions. Open a figure to read it at full
      resolution; click the image to zoom.
    </p>
    <section v-for="group in groups" :key="group.title" class="group">
      <h2>{{ group.title }}</h2>
      <div class="gallery">
        <button
          v-for="figure in group.items"
          :key="figure.id"
          type="button"
          class="thumb"
          @click="open(figure)"
        >
          <span class="thumb__image">
            <img
              :src="dataUrl(figure.thumbnail)"
              :alt="''"
              :width="figure.size[0]"
              :height="figure.size[1]"
              loading="lazy"
            />
          </span>
          <span class="thumb__text">
            <strong>{{ label(figure) }}</strong>
            <span class="muted">{{ figure.title }}</span>
          </span>
        </button>
      </div>
    </section>

    <div
      v-if="current"
      ref="dialog"
      class="viewer"
      role="dialog"
      aria-modal="true"
      :aria-label="`${label(current)}: ${current.title}`"
      tabindex="-1"
    >
      <div class="viewer__bar">
        <strong>{{ label(current) }}.</strong>
        <span class="viewer__title">{{ current.title }}</span>
        <span class="viewer__actions">
          <button type="button" class="button" aria-label="Previous figure" @click="step(-1)">
            ←
          </button>
          <button type="button" class="button" aria-label="Next figure" @click="step(1)">→</button>
          <button type="button" class="button" @click="zoomed = !zoomed">
            {{ zoomed ? 'Fit' : 'Zoom' }}
          </button>
          <a class="button" :href="dataUrl(current.image)" download>Download</a>
          <button type="button" class="button" aria-label="Close" @click="close">Close</button>
        </span>
      </div>
      <div class="viewer__body">
        <div class="viewer__canvas" :class="{ 'viewer__canvas--zoomed': zoomed }">
          <img
            :src="dataUrl(current.image)"
            :width="current.size[0]"
            :height="current.size[1]"
            :alt="`${label(current)}: ${current.title}`"
            @click="zoomed = !zoomed"
          />
        </div>
        <!-- eslint-disable-next-line vue/no-v-html -- escaped, bold-only caption -->
        <p class="viewer__caption" v-html="caption(current.caption)"></p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.group + .group {
  margin-top: 2rem;
}
.gallery {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
  gap: 1rem;
}
.thumb {
  display: flex;
  flex-direction: column;
  text-align: left;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  padding: 0;
  cursor: pointer;
  overflow: hidden;
  box-shadow: var(--shadow);
}
.thumb:hover {
  border-color: var(--accent);
}
.thumb__image {
  position: relative;
  display: block;
  aspect-ratio: 4 / 3;
  overflow: hidden;
  background: #ffffff;
  border-bottom: 1px solid var(--border);
}
.thumb__image img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}
.thumb__text {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.6rem 0.8rem 0.8rem;
  font-size: 0.875rem;
}
.viewer {
  position: fixed;
  inset: 0;
  z-index: 20;
  background: var(--page);
  display: flex;
  flex-direction: column;
  outline: none;
}
.viewer__bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.6rem 1rem;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
}
.viewer__title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.viewer__actions {
  display: flex;
  gap: 0.35rem;
}
.viewer__body {
  flex: 1;
  overflow: auto;
  padding: 1rem clamp(1rem, 3vw, 2rem) 2rem;
}
.viewer__canvas {
  background: #ffffff;
  border-radius: var(--radius-small);
  max-width: 1400px;
  margin: 0 auto;
}
.viewer__canvas img {
  display: block;
  width: 100%;
  height: auto;
  max-height: calc(100vh - 9rem);
  object-fit: contain;
  cursor: zoom-in;
}
.viewer__canvas--zoomed {
  max-width: none;
  overflow: auto;
}
.viewer__canvas--zoomed img {
  width: auto;
  max-width: none;
  max-height: none;
  cursor: zoom-out;
}
.viewer__caption {
  max-width: 90ch;
  margin: 1rem auto 0;
  color: var(--text-secondary);
  font-size: 0.9375rem;
}
@media (max-width: 720px) {
  .viewer__title {
    display: none;
  }
}
</style>
