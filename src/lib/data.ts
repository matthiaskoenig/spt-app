import { shallowRef, watchEffect, type ShallowRef } from 'vue'

import type { Cohort, Differences, Manifest, RunData } from './types'

const cache = new Map<string, Promise<unknown>>()

/** URL of a file of the data bundle, relative to the deployed app. */
export function dataUrl(path: string): string {
  return `${import.meta.env.BASE_URL}data/${path}`
}

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(dataUrl(path))
  if (!response.ok) {
    throw new Error(`Could not load ${path}: ${response.status} ${response.statusText}`)
  }
  return (await response.json()) as T
}

/** Load a JSON file of the bundle once per session. */
export function loadJson<T>(path: string): Promise<T> {
  let entry = cache.get(path)
  if (!entry) {
    entry = fetchJson<T>(path)
    entry.catch(() => cache.delete(path))
    cache.set(path, entry)
  }
  return entry as Promise<T>
}

export const loadManifest = () => loadJson<Manifest>('manifest.json')
export const loadCohort = () => loadJson<Cohort>('simulations/cohort.json')
export const loadDifferences = () => loadJson<Differences>('convergence/differences.json')
export const loadSimulation = (id: string) => loadJson<RunData>(`simulations/runs/${id}.json`)
export const loadConvergenceRun = (id: string) => loadJson<RunData>(`convergence/runs/${id}.json`)

export interface AsyncState<T> {
  data: ShallowRef<T | undefined>
  error: ShallowRef<Error | undefined>
  loading: ShallowRef<boolean>
}

/**
 * Reactive loader: reruns when reactive dependencies of ``load`` change and
 * ignores results of superseded requests.
 */
export function useAsync<T>(load: () => Promise<T> | undefined): AsyncState<T> {
  const data = shallowRef<T>()
  const error = shallowRef<Error>()
  const loading = shallowRef(false)
  let request = 0
  watchEffect(() => {
    const current = ++request
    const promise = load()
    if (!promise) {
      data.value = undefined
      loading.value = false
      return
    }
    loading.value = true
    error.value = undefined
    promise.then(
      (value) => {
        if (current !== request) return
        data.value = value
        loading.value = false
      },
      (reason: unknown) => {
        if (current !== request) return
        error.value = reason instanceof Error ? reason : new Error(String(reason))
        loading.value = false
      },
    )
  })
  return { data, error, loading }
}
