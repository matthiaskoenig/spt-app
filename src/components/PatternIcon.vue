<script setup lang="ts">
import { computed } from 'vue'

import type { Values } from '@/lib/types'

/** Initial protein profile, periportal (left) to perivenous (right), as a small line icon. */
const props = withDefaults(
  defineProps<{ profile: Values; max: number; size?: number; color?: string }>(),
  { size: 28, color: 'currentColor' },
)

const path = computed(() => {
  const values = props.profile
  const pad = 3
  const span = props.size - 2 * pad
  const points = values
    .map((value, index) =>
      value === null
        ? null
        : [
            pad + (span * index) / Math.max(values.length - 1, 1),
            props.size - pad - (span * Math.min(value, props.max)) / (props.max || 1),
          ],
    )
    .filter((point): point is number[] => point !== null)
  return points
    .map(([x, y], index) => `${index ? 'L' : 'M'}${x?.toFixed(1)},${y?.toFixed(1)}`)
    .join(' ')
})
</script>

<template>
  <svg
    class="pattern-icon"
    :width="size"
    :height="size"
    :viewBox="`0 0 ${size} ${size}`"
    aria-hidden="true"
  >
    <rect x="0.5" y="0.5" :width="size - 1" :height="size - 1" rx="3" class="pattern-icon__frame" />
    <path :d="path" fill="none" :stroke="color" stroke-width="1.75" stroke-linejoin="round" />
  </svg>
</template>

<style scoped>
.pattern-icon {
  flex: none;
  display: block;
}
.pattern-icon__frame {
  fill: var(--surface);
  stroke: var(--border-strong);
}
</style>
