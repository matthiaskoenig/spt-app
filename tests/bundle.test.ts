import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import type { Cohort, Differences, Manifest, MediaAssets, RunData } from '@/lib/types'

/** Integrity of the committed data bundle that the static app serves. */
const root = join(import.meta.dirname, '..', 'public', 'data')
const read = <T>(path: string): T => JSON.parse(readFileSync(join(root, path), 'utf-8')) as T
const manifest = read<Manifest>('manifest.json')

function expectFile(path: string): void {
  const full = join(root, path)
  expect(existsSync(full), path).toBe(true)
  expect(statSync(full).size, path).toBeGreaterThan(0)
}

function expectMedia(media: MediaAssets, tend: number): void {
  expectFile(media.video)
  expectFile(media.image)
  expect(media.fps).toBe(12)
  expect(media.frame_times).toHaveLength(200)
  expect(media.frame_times[0]).toBe(0)
  expect(media.frame_times[199]).toBeCloseTo(tend, 0)
  for (let i = 1; i < media.frame_times.length; i++) {
    expect(media.frame_times[i]).toBeGreaterThan(media.frame_times[i - 1] as number)
  }
}

describe('data bundle', () => {
  it('holds 7 zonation patterns by 8 doses', () => {
    const { patterns, doses, runs } = manifest.simulations
    expect(patterns.map((p) => p.letter)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G'])
    expect(doses.map((d) => d.label)).toEqual(['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8'])
    expect(runs).toHaveLength(56)
    const conditions = new Set(runs.map((run) => `${run.pattern}:${run.dose}`))
    expect(conditions.size).toBe(56)
    for (const run of runs) {
      expect(run.id).toBe(`sim${String(run.pattern * 8 + run.dose + 1).padStart(3, '0')}`)
    }
  })

  it('has media, time courses and profiles for every simulation', () => {
    const cohort = read<Cohort>('simulations/cohort.json')
    for (const run of manifest.simulations.runs) {
      expectMedia(run.media, run.tend_s)
      const data = read<RunData>(`simulations/runs/${run.id}.json`)
      expect(data.id).toBe(run.id)
      const time = data.timecourse.time
      expect(time[time.length - 1]).toBeCloseTo(run.tend_s, 0)
      for (const field of manifest.fields) {
        expect(data.timecourse.fields[field.id].mean).toHaveLength(time.length)
        const profile = data.profiles.fields[field.id]
        expect(profile.mean).toHaveLength(data.profiles.times.length)
        expect(profile.mean[0]).toHaveLength(manifest.settings.profile_bins)
      }
      expect(cohort.runs[run.id]?.time[0]).toBe(0)
      expect(run.final.rr_necrosis).toBeGreaterThanOrEqual(0)
      expect(run.final.rr_necrosis).toBeLessThanOrEqual(1)
    }
  })

  it('has every pattern combination video', () => {
    expect(manifest.simulations.combinations).toHaveLength(8)
    for (const item of manifest.simulations.combinations) expectMedia(item.media, 86400)
  })

  it('orders convergence meshes coarse to fine with a valid reference', () => {
    const { runs, reference_run } = manifest.convergence
    expect(runs).toHaveLength(6)
    const cells = runs.map((run) => run.num_cells_sixth)
    expect([...cells].sort((a, b) => a - b)).toEqual(cells)
    expect(runs[runs.length - 1]?.id).toBe(reference_run)
    const differences = read<Differences>('convergence/differences.json')
    expect(differences.reference_run).toBe(reference_run)
    for (const run of runs) {
      expectMedia(run.media, run.tend_s)
      expect(read<RunData>(`convergence/runs/${run.id}.json`).id).toBe(run.id)
      expect(differences.means[run.id]).toBeDefined()
    }
    for (const figure of manifest.convergence.analysis_figures) expectFile(figure.image)
  })

  it('has every manuscript figure with a caption', () => {
    const numbers = manifest.figures.map((figure) => figure.number)
    expect(numbers.slice(0, 7)).toEqual(['1', '2', '3', '4', '5', '6', '7'])
    for (const figure of manifest.figures) {
      expectFile(figure.image)
      expectFile(figure.thumbnail)
      expect(figure.title.length).toBeGreaterThan(5)
      expect(figure.caption).not.toMatch(/\\[a-z]+/)
    }
  })

  it('has the model prediction on the liver sections of every dose', () => {
    const { videos, time_course, overview_figure, mapping_figure } = manifest.sections
    expect(videos[0]?.dose_mg).toBeNull()
    const doses = videos.slice(1).map((video) => video.dose_mg)
    expect(doses).toEqual([0, 89, 158, 281, 375, 500])
    const figureIds = new Set(manifest.figures.map((figure) => figure.id))
    expect(figureIds.has(overview_figure as string)).toBe(true)
    expect(figureIds.has(mapping_figure as string)).toBe(true)
    for (const video of videos) {
      expectFile(video.media.video)
      expectFile(video.media.image)
      expect(figureIds.has(video.figure as string), video.id).toBe(true)
      const times = video.media.frame_times
      expect(times[0]).toBe(0)
      expect(times[times.length - 1]).toBe(86400)
      for (let i = 1; i < times.length; i++) {
        expect(times[i]).toBeGreaterThanOrEqual(times[i - 1] as number)
      }
    }
    expectFile(time_course.image)
  })
})
