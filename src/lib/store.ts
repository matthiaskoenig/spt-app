import { shallowRef } from 'vue'

import type { FieldId, FieldInfo, Manifest, Pattern, SimulationRun } from './types'

/** The bundle manifest; set by App.vue before any route renders. */
export const manifestRef = shallowRef<Manifest>()

export function useManifest(): Manifest {
  const manifest = manifestRef.value
  if (!manifest) throw new Error('Manifest is not loaded')
  return manifest
}

export function fieldInfo(manifest: Manifest, id: FieldId): FieldInfo {
  const field = manifest.fields.find((item) => item.id === id)
  if (!field) throw new Error(`Unknown field ${id}`)
  return field
}

export function simulationRun(manifest: Manifest, id: string): SimulationRun | undefined {
  return manifest.simulations.runs.find((run) => run.id === id)
}

export function runFor(manifest: Manifest, pattern: number, dose: number): SimulationRun {
  const run = manifest.simulations.runs.find(
    (item) => item.pattern === pattern && item.dose === dose,
  )
  if (!run) throw new Error(`No run for pattern ${pattern}, dose ${dose}`)
  return run
}

export function patternOf(manifest: Manifest, key: number): Pattern {
  const pattern = manifest.simulations.patterns.find((item) => item.key === key)
  if (!pattern) throw new Error(`Unknown pattern ${key}`)
  return pattern
}

export function isFieldId(manifest: Manifest, value: unknown): value is FieldId {
  return typeof value === 'string' && manifest.fields.some((field) => field.id === value)
}
