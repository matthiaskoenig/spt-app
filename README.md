![spt-app logo](https://github.com/matthiaskoenig/spt-app/raw/main/docs/images/spt-app.png)

# spt-app: interactive results of the SPT liver model

This project provides the interactive results of the SPT model at
[https://matthiaskoenig.github.io/spt-app/](https://matthiaskoenig.github.io/spt-app/).

Simulation of zonation-function relationships in the liver using coupled multiscale models: Application to drug-induced liver injury
Steffen Gerhäusser, Michelle Elias, Ahmed Ghallab, Lena Lambers, Luis Mandl, Julian Franquinet, Sonia Villegas, Uta Dahmen, Tim Ricken, Matthias König
bioRxiv 2024.03.26.586870; doi: [10.1101/2024.03.26.586870](https://doi.org/10.1101/2024.03.26.586870)

The bundled results are the SPT results of 2026-11-24 archived on Zenodo:
[doi:10.5281/zenodo.25024162](https://doi.org/10.5281/zenodo.25024162)
(all versions: [doi:10.5281/zenodo.10933165](https://doi.org/10.5281/zenodo.10933165)).

The app is a static Vue 3 single-page application hosted on GitHub Pages. It
needs no server: all results are bundled under `public/data`.

- **Overview**: key figures, necrosis after 24 h for all 7 zonation patterns and
  8 doses and a per-pattern summary.
- **Simulations**: any of the 56 simulations as a lobule video with
  frame-accurate controls. Lobule time courses and periportal-perivenous profiles
  follow the video time; clicking a time course moves the video there.
- **Patterns & doses**: time courses of all doses per pattern, dose responses at
  any time point and side-by-side videos of all patterns per dose.
- **Convergence**: the six mesh resolutions with videos, time courses,
  differences from the finest mesh and spatial profiles.
- **Liver sections**: the model prediction of necrosis on the APAP mouse liver
  sections over 24 h, for one animal per dose and all doses side by side.
- **Figures**: all main and supplementary manuscript figures with captions.

## Run locally

Requires Node.js 22 or newer.

```bash
npm ci
npm run dev       # development server
npm run build     # static site in dist/
npm run preview   # serve the built site
```

`npm run check` runs ESLint, Prettier, vue-tsc and the Vitest suite, including
integrity checks of the bundled data. Pushes to `main` are built and deployed to
GitHub Pages by the CI workflow.

See [development and data updates](docs/development.md) for refreshing the data
bundle from the SPT analysis.

## License
- Source Code: [MIT](https://opensource.org/license/MIT)
- Documentation: [CC BY-SA 4.0](http://creativecommons.org/licenses/by-sa/4.0/)

## Funding
Matthias König is supported by the German Research Foundation (DFG) within the Research Unit Programme FOR 5151
"QuaLiPerF (Quantifying Liver Perfusion-Function Relationship in Complex Resection -
A Systems Medicine Approach)" by grant number 436883643 and by grant number
465194077 (Priority Programme SPP 2311, Subproject SimLivA).

© 2024-2026 Matthias König
