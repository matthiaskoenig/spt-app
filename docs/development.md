# Development and data updates

## Application

The app is a Vue 3 + TypeScript single-page application built with Vite. It uses
hash routing and a relative base path, so the built `dist/` folder works on
GitHub Pages and from any static file server. Charts use Plotly, loaded on
demand.

```bash
npm ci
npm run dev           # http://localhost:5173
npm run check         # lint, format check, type check, tests
npm run build         # type check and build dist/
```

| Path | Contents |
| --- | --- |
| `src/views/` | One view per route: overview, simulations, patterns & doses, convergence, liver sections, figures |
| `src/components/` | Video player, Plotly wrapper, pattern-dose matrix, pattern icon |
| `src/lib/` | Data loading, types of the data bundle, chart builders, palette, formatting |
| `tests/` | Unit tests and integrity tests of `public/data` |
| `scripts/import_results.py` | Builds `public/data` from the SPT analysis |
| `public/data/` | The committed data bundle served by the app |

### Colors

Zonation patterns A-G use categorical slots 1-7 of the validated reference
palette; doses are an 8-step ordinal ramp of the pattern hue (light to dark on
the light theme, dark to light on the dark theme). Mesh resolutions use an
ordinal blue ramp from coarse to fine; heatmap cells use the blue sequential
ramp. `tests/palette.test.ts` checks monotone lightness steps of all ramps.
Videos keep the color maps and cohort-wide color limits of the upstream
renderer.

## Data bundle

`public/data` holds everything the app shows:

| File | Contents |
| --- | --- |
| `manifest.json` | Manuscript metadata, readouts, patterns, doses, every run with endpoints and media, convergence meshes, liver section videos, figures with captions, provenance |
| `simulations/runs/simNNN.json` | Native lobule means and SDs, hourly spatial profiles |
| `simulations/cohort.json` | All 56 time courses resampled every 10 min |
| `convergence/runs/*.json` | As above for each mesh |
| `convergence/differences.json` | Differences of lobule means and profile RMSE from the finest mesh |
| `media/` | H.264 videos (200 frames, 12 fps, fast start) and WebP snapshot figures; `media/sections/` holds the liver section videos (one frame per 10 simulated minutes, last frame held) with their 24 h frames |
| `figures/` | Manuscript figures as WebP |

Lobule means and SDs are volume weighted, from the per-run numeric cache of the
analysis. Spatial profiles use the upstream analysis definitions
(`research.spt.analysis_data`): cell values and volumes are interpolated at
hourly times before volume-weighted binning over the normalized position
(0 periportal, 1 perivenous) in 20 bins. Necrosis is stored as a fraction and
displayed in percent.

### Refresh the data

The refresh needs a porous_media checkout with its research environment, the
completed SPT analysis, the manuscript sources and FFmpeg.

1. Render videos and time-course figures of every history into a temporary
   folder. Rendering one study at a time shares the color limits across its
   runs. From the porous_media checkout:

   ```bash
   for study in simulations convergence; do
     for geometry in lobulus combined; do
       PYTHONDONTWRITEBYTECODE=1 MPLBACKEND=Agg \
         .venv/bin/python -m research.spt.plot_geometry \
         --input-root /data/koeniglab/spt/2026-11-24 \
         --data-root /data/koeniglab/spt/2026-11-24/results \
         --output-root /datam2/tmp/spt-app-media/$study \
         --study $study --geometry $geometry \
         --formats png --no-overviews \
         --video-frames 200 --fps 12 --dpi 125 --workers 6
     done
   done
   ```

   This reads the existing histories and writes only to the output folder.

2. Build the bundle. From the spt-app checkout:

   ```bash
   PYTHONPATH=../porous_media ../porous_media/.venv/bin/python \
     scripts/import_results.py \
     --results /data/koeniglab/spt/2026-11-24/results \
     --media /datam2/tmp/spt-app-media \
     --manuscript <manuscript>/SPT_2024_Elsevier
   ```

   The importer validates the 7 x 8 simulation cohort, resolves the active
   generation of every artifact, checks frame counts against the rendered frame
   times and writes into a staging folder that replaces `public/data` only when
   everything succeeded. Figure numbers and captions are read from
   `spt_manuscript.tex`. The liver section videos and the time course figure
   come from `image_analysis/analysis` of the results folder.

3. Run `npm run check`, look at the app with `npm run dev` and commit
   `public/data` together with any code changes.

## Zenodo supplement

The simulation results of the manuscript are archived on Zenodo
([doi:10.5281/zenodo.10933165](https://doi.org/10.5281/zenodo.10933165), all
versions; the results of 2026-11-24 are
[doi:10.5281/zenodo.25024162](https://doi.org/10.5281/zenodo.25024162)). `scripts/zenodo_supplement.py` packs a results date folder
(`results/`, `simulations_sixth/`, `convergence_sixth/`) into four ZIP archives
with a common top folder, writes the dataset `README.md`, the deposition
metadata `metadata.json` and `SHA256SUMS`, and verifies every archive:

```bash
python3 scripts/zenodo_supplement.py \
  --root /data/koeniglab/spt/2026-11-24 \
  --output /datam2/workspaces/spt-zenodo-2026-11-24
```

The regenerable pipeline caches (`results/cache/cells`, `analysis`, `plots`)
are left out; the report previews are kept. `scripts/zenodo_upload.py` creates
a new version draft of the record, replaces its files and sets the metadata;
it never publishes. Review the draft on Zenodo and publish it there:

```bash
python3 scripts/zenodo_upload.py --supplement /datam2/workspaces/spt-zenodo-2026-11-24 --dry-run
ZENODO_TOKEN=... python3 scripts/zenodo_upload.py --supplement /datam2/workspaces/spt-zenodo-2026-11-24
```
