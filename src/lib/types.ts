/** Data bundle written by scripts/import_results.py (public/data). */

export type FieldId = 'rr_(S_ext)' | 'rr_(P_ext)' | 'rr_protein' | 'rr_(T)' | 'rr_necrosis'

export interface FieldInfo {
  id: FieldId
  key: string
  label: string
  description: string
  unit: string
}

export interface MediaAssets {
  video: string
  image: string
  video_size: [number, number]
  image_size: [number, number]
  fps: number
  /** Simulation time in seconds of every video frame. */
  frame_times: number[]
  /** Color limits of the rendered maps. */
  ranges: Partial<Record<FieldId, [number, number]>>
  title: string | null
  sector_labels: string[]
}

export interface Endpoints {
  /** Volume-weighted lobule means at the actual end of the history. */
  final: Record<FieldId, number>
  /** Largest volume-weighted lobule mean over the history. */
  peak: Record<FieldId, number>
  /** First native time with a necrotic fraction of at least the onset threshold. */
  necrosis_onset_s: number | null
}

export interface SimulationRun extends Endpoints {
  id: string
  pattern: number
  dose: number
  boundary_flow: number | null
  num_cells_sixth: number
  num_cells_lobule: number
  tend_s: number
  complete: boolean
  media: MediaAssets
}

export interface Pattern {
  key: number
  letter: string
  source_name: string
  label: string
  /** Initial volume-weighted protein profile, periportal to perivenous. */
  protein_profile: (number | null)[]
}

export interface Dose {
  key: number
  label: string
  inflow: number
  inflow_unit: string
}

export interface Combination {
  id: string
  dose?: number
  media: MediaAssets
}

export interface ConvergenceRun extends Endpoints {
  id: string
  mesh: string
  num_cells_sixth: number
  num_cells_lobule: number
  tend_s: number
  complete: boolean
  media: MediaAssets
}

export interface ManuscriptFigure {
  id: string
  number: string
  supplementary: boolean
  title: string
  caption: string
  image: string
  thumbnail: string
  size: [number, number]
}

export interface Manifest {
  version: number
  generated: string
  manuscript: { title: string; authors: string[]; abstract: string }
  fields: FieldInfo[]
  settings: {
    necrosis_onset: number
    cohort_step_s: number
    profile_step_s: number
    profile_bins: number
  }
  simulations: {
    patterns: Pattern[]
    doses: Dose[]
    runs: SimulationRun[]
    combinations: Combination[]
  }
  convergence: {
    condition: { pattern: number; dose: number }
    runs: ConvergenceRun[]
    combinations: Combination[]
    reference_run: string
    analysis_figures: { id: string; title: string; image: string; size: [number, number] }[]
  }
  figures: ManuscriptFigure[]
  sections: Sections
  provenance: Provenance
}

export interface Provenance {
  results: string
  catalog_sha256: string
  analysis_generations: Record<string, string>
  manuscript_revision: string | null
  porous_media_revision: string | null
}

/** Model prediction of necrosis mapped onto the APAP mouse liver sections. */
export interface SectionVideo {
  id: string
  label: string
  /** APAP dose in mg/kg; null for the video of all doses. */
  dose_mg: number | null
  /** Animal whose section is shown. */
  animal: string | null
  /** Manuscript figure with the same section(s). */
  figure: string | null
  media: MediaAssets
}

export interface Sections {
  videos: SectionVideo[]
  time_course: { image: string; size: [number, number] }
  overview_figure: string | null
  mapping_figure: string | null
}

export type Values = (number | null)[]

export interface Series {
  mean: Values
  std: Values
}

export interface Timecourse {
  time: number[]
  fields: Record<FieldId, Series>
}

export interface ProfileStatistics {
  mean: Values[]
  std: Values[]
  minimum: Values[]
  maximum: Values[]
}

export interface Profiles {
  times: number[]
  position: number[]
  bin_left: number[]
  bin_right: number[]
  fields: Record<FieldId, ProfileStatistics>
  cell_count: number[][]
}

export interface RunData {
  id: string
  timecourse: Timecourse
  profiles: Profiles
}

export interface Cohort {
  step_s: number
  runs: Record<string, Timecourse>
}

export interface Differences {
  reference_run: string
  means: Record<string, Record<FieldId, { time: number[]; absolute: Values; relative: Values }>>
  profiles: Record<string, Record<FieldId, { time: number[]; rmse: number[]; coverage: number[] }>>
}
