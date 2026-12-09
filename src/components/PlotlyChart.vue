<script setup lang="ts">
import type { Config, Data, Layout, PlotlyHTMLElement, PlotMouseEvent } from 'plotly.js'
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'

import { plotConfig } from '@/lib/plot'

const props = defineProps<{
  data: Data[]
  layout: Partial<Layout>
  config?: Partial<Config>
  /** Accessible description of what the chart shows. */
  label: string
  height?: number
}>()

const emit = defineEmits<{
  click: [event: PlotMouseEvent]
}>()

const element = ref<HTMLDivElement>()
const failed = ref<string>()
type PlotlyModule = typeof import('plotly.js')
const plotly = shallowRef<PlotlyModule>()
let observer: ResizeObserver | undefined
let frame = 0

async function draw(): Promise<void> {
  const target = element.value
  const module = plotly.value
  if (!target || !module) return
  await module.react(
    target,
    props.data,
    { ...props.layout, height: props.height ?? props.layout.height, autosize: true },
    { ...plotConfig, ...props.config },
  )
}

onMounted(async () => {
  try {
    plotly.value = (await import('plotly.js-dist-min')).default as unknown as PlotlyModule
  } catch (error) {
    failed.value = error instanceof Error ? error.message : String(error)
    return
  }
  await draw()
  const target = element.value as PlotlyHTMLElement | undefined
  target?.on('plotly_click', (event) => emit('click', event))
  observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      if (element.value && plotly.value) plotly.value.Plots.resize(element.value)
    })
  })
  if (element.value) observer.observe(element.value)
})

watch(
  () => [props.data, props.layout, props.height],
  () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => void draw())
  },
)

onBeforeUnmount(() => {
  observer?.disconnect()
  cancelAnimationFrame(frame)
  if (element.value && plotly.value) plotly.value.purge(element.value)
})
</script>

<template>
  <figure class="chart" :aria-label="label">
    <div
      ref="element"
      class="chart__plot"
      role="img"
      :aria-label="label"
      :style="{ minHeight: `${height ?? layout.height ?? 320}px` }"
    ></div>
    <p v-if="failed" class="chart__error">Chart could not be loaded: {{ failed }}</p>
  </figure>
</template>

<style scoped>
.chart {
  margin: 0;
  min-width: 0;
}
.chart__plot {
  width: 100%;
}
.chart__error {
  color: var(--text-secondary);
  font-size: 0.875rem;
}
</style>
