<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { dataUrl } from '@/lib/data'
import { formatHours } from '@/lib/format'
import { frameAt, playbackPosition } from '@/lib/series'
import type { MediaAssets } from '@/lib/types'

/**
 * Video of a rendered simulation history with frame-accurate controls. Emits
 * the simulation time of the frame on screen, so charts can follow playback.
 */
const props = withDefaults(
  defineProps<{
    media: MediaAssets
    label: string
    autoplay?: boolean
    /** Largest height of the video (CSS length); the player narrows to keep its aspect. */
    maxHeight?: string
  }>(),
  {
    autoplay: true,
    maxHeight: undefined,
  },
)
const emit = defineEmits<{ time: [seconds: number] }>()

const video = ref<HTMLVideoElement>()
const container = ref<HTMLDivElement>()
const playing = ref(false)
const frame = ref(0)
const rate = ref(1)
const failed = ref(false)
const frames = computed(() => props.media.frame_times.length)
const simTime = computed(() => props.media.frame_times[frame.value] ?? 0)
const endTime = computed(() => props.media.frame_times[frames.value - 1] ?? 0)
const src = computed(() => dataUrl(props.media.video))
let callback = 0
let animation = 0

function update(mediaTime?: number): void {
  const element = video.value
  if (!element) return
  const position = mediaTime ?? element.currentTime
  const next = frameAt(props.media.frame_times, props.media.fps, position)
  if (next !== frame.value) {
    frame.value = next
  }
  emit('time', simTime.value)
}

function track(): void {
  const element = video.value as
    | (HTMLVideoElement & {
        requestVideoFrameCallback?: (
          cb: (now: number, metadata: { mediaTime: number }) => void,
        ) => number
        cancelVideoFrameCallback?: (id: number) => void
      })
    | undefined
  if (!element) return
  untrack()
  if (element.requestVideoFrameCallback) {
    // The presented frame's own timestamp keeps charts on the frame on screen.
    const step = (_now: number, metadata: { mediaTime: number }) => {
      update(metadata.mediaTime)
      callback = element.requestVideoFrameCallback!(step)
    }
    callback = element.requestVideoFrameCallback(step)
  } else {
    const step = () => {
      update()
      if (!element.paused) animation = requestAnimationFrame(step)
    }
    animation = requestAnimationFrame(step)
  }
}

function untrack(): void {
  const element = video.value as
    (HTMLVideoElement & { cancelVideoFrameCallback?: (id: number) => void }) | undefined
  if (callback && element?.cancelVideoFrameCallback) element.cancelVideoFrameCallback(callback)
  cancelAnimationFrame(animation)
  callback = 0
}

async function toggle(): Promise<void> {
  const element = video.value
  if (!element) return
  if (element.paused) {
    try {
      await element.play()
    } catch {
      playing.value = false
    }
  } else {
    element.pause()
  }
}

function showFrame(index: number): void {
  const element = video.value
  if (!element) return
  const clamped = Math.min(Math.max(index, 0), frames.value - 1)
  element.pause()
  element.currentTime = (clamped + 0.5) / props.media.fps
  frame.value = clamped
  emit('time', simTime.value)
}

/** Show the frame nearest to simulation time ``seconds``. */
function seek(seconds: number): void {
  const element = video.value
  if (!element) return
  element.currentTime = playbackPosition(props.media.frame_times, props.media.fps, seconds)
  update()
}

function onKey(event: KeyboardEvent): void {
  if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) return
  if (event.key === ' ' || event.key === 'k') {
    event.preventDefault()
    void toggle()
  } else if (event.key === 'ArrowRight' || event.key === '.') {
    event.preventDefault()
    showFrame(frame.value + 1)
  } else if (event.key === 'ArrowLeft' || event.key === ',') {
    event.preventDefault()
    showFrame(frame.value - 1)
  }
}

function fullscreen(): void {
  const element = container.value
  if (!element) return
  if (document.fullscreenElement) void document.exitFullscreen()
  else void element.requestFullscreen?.()
}

watch(rate, (value) => {
  if (video.value) video.value.playbackRate = value
})

watch(src, () => {
  failed.value = false
  frame.value = 0
})

onMounted(() => {
  const element = video.value
  if (!element) return
  element.addEventListener('play', () => {
    playing.value = true
    track()
  })
  element.addEventListener('pause', () => {
    playing.value = false
    untrack()
    update()
  })
  element.addEventListener('emptied', () => {
    // A new source is loading: stop following the old one.
    playing.value = false
    untrack()
  })
  element.addEventListener('seeked', () => update())
  element.addEventListener('loadeddata', () => {
    element.playbackRate = rate.value
    update()
  })
})

onBeforeUnmount(untrack)

defineExpose({ seek })
</script>

<template>
  <div
    ref="container"
    class="player"
    tabindex="-1"
    :style="
      maxHeight
        ? { maxWidth: `calc(${maxHeight} * ${media.video_size[0] / media.video_size[1]})` }
        : undefined
    "
    @keydown="onKey"
  >
    <div
      class="player__frame"
      :style="{ aspectRatio: `${media.video_size[0]} / ${media.video_size[1]}` }"
    >
      <video
        ref="video"
        :src="src"
        :aria-label="label"
        :autoplay="autoplay"
        muted
        loop
        playsinline
        preload="auto"
        @click="toggle"
        @error="failed = true"
      ></video>
      <p v-if="failed" class="player__error">The video could not be loaded.</p>
    </div>
    <div class="player__controls">
      <button
        type="button"
        class="player__button"
        :aria-label="playing ? 'Pause' : 'Play'"
        :title="playing ? 'Pause (space)' : 'Play (space)'"
        @click="toggle"
      >
        <svg v-if="playing" viewBox="0 0 16 16" aria-hidden="true">
          <rect x="3" y="2.5" width="3.5" height="11" rx="1" />
          <rect x="9.5" y="2.5" width="3.5" height="11" rx="1" />
        </svg>
        <svg v-else viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 2.6v10.8a.6.6 0 0 0 .9.5l8.6-5.4a.6.6 0 0 0 0-1L4.9 2.1a.6.6 0 0 0-.9.5z" />
        </svg>
      </button>
      <button
        type="button"
        class="player__button"
        aria-label="Previous frame"
        title="Previous frame (←)"
        @click="showFrame(frame - 1)"
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <rect x="2.5" y="3" width="2" height="10" rx="0.8" />
          <path d="M13 3.6v8.8a.6.6 0 0 1-.9.5L5.7 8.5a.6.6 0 0 1 0-1l6.4-4.4a.6.6 0 0 1 .9.5z" />
        </svg>
      </button>
      <button
        type="button"
        class="player__button"
        aria-label="Next frame"
        title="Next frame (→)"
        @click="showFrame(frame + 1)"
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <rect x="11.5" y="3" width="2" height="10" rx="0.8" />
          <path d="M3 3.6v8.8a.6.6 0 0 0 .9.5l6.4-4.4a.6.6 0 0 0 0-1L3.9 3.1a.6.6 0 0 0-.9.5z" />
        </svg>
      </button>
      <input
        class="player__scrub"
        name="frame"
        type="range"
        min="0"
        :max="frames - 1"
        :value="frame"
        aria-label="Simulation time"
        :aria-valuetext="formatHours(simTime)"
        @input="showFrame(Number(($event.target as HTMLInputElement).value))"
      />
      <span class="player__time" aria-live="off">
        <strong>{{ formatHours(simTime) }}</strong>
        <span class="muted"> / {{ formatHours(endTime, 0) }}</span>
      </span>
      <label class="field-label">
        <span class="visually-hidden">Playback speed</span>
        <select v-model.number="rate" name="playback-speed" title="Playback speed">
          <option :value="0.25">0.25×</option>
          <option :value="0.5">0.5×</option>
          <option :value="1">1×</option>
          <option :value="2">2×</option>
        </select>
      </label>
      <button
        type="button"
        class="player__button"
        aria-label="Full screen"
        title="Full screen"
        @click="fullscreen"
      >
        <svg
          viewBox="0 0 16 16"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
        >
          <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
        </svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
.player {
  margin: 0 auto;
  background: #ffffff;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  overflow: hidden;
  outline: none;
}
.player:fullscreen {
  max-width: none !important;
  display: flex;
  flex-direction: column;
  justify-content: center;
  border-radius: 0;
}
.player__frame {
  position: relative;
  width: 100%;
  background: #ffffff;
}
.player:fullscreen .player__frame {
  flex: 1;
  aspect-ratio: auto !important;
}
video {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  cursor: pointer;
}
.player__error {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: #5f6368;
}
.player__controls {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.75rem;
  border-top: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-primary);
}
.player__button {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border-radius: var(--radius-small);
  border: 1px solid var(--border-strong);
  background: var(--surface);
  cursor: pointer;
  flex: none;
}
.player__button:hover {
  background: var(--surface-2);
}
.player__button svg {
  width: 14px;
  height: 14px;
  fill: currentColor;
}
.player__scrub {
  flex: 1;
  min-width: 6rem;
  accent-color: var(--accent);
}
.player__time {
  font-variant-numeric: tabular-nums;
  font-size: 0.875rem;
  min-width: 7.5rem;
  text-align: right;
}
@media (max-width: 720px) {
  .player__controls {
    flex-wrap: wrap;
    gap: 0.35rem;
    padding: 0.5rem;
  }
  .player__scrub {
    order: -1;
    flex-basis: 100%;
  }
  .player__time {
    flex: 1;
    min-width: 0;
  }
}
</style>
