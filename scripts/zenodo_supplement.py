"""Prepare the Zenodo supplement of the SPT manuscript from an SPT results folder.

The supplement is a new version of the Zenodo record
https://doi.org/10.5281/zenodo.10933165 (all versions). The script writes, into
``--output``:

* ``spt_results.zip``: the offline report and every analysis, figure, video,
  manuscript and image-analysis output (``results/`` without the regenerable
  numerical caches and without ``meshes/``),
* ``spt_meshes.zip``: the reconstructed lobule and mixed-sector histories
  (``results/meshes/``),
* ``spt_simulations_sixth.zip`` and ``spt_convergence_sixth.zip``: the
  simulated sixths of the lobule (XDMF/HDF5 histories, NetCDF point and cell
  data, color limits) and the FEBio model template,
* ``README.md``: the description of the supplement, uploaded with the archives,
* ``metadata.json``: the Zenodo deposition metadata (not uploaded as a file),
* ``SHA256SUMS``: checksums of the uploaded files.

Every archive stores its files below one top folder named after the results
date, so extracting all archives into the same directory restores the folder
layout that the offline report links expect. Run it with any Python 3.11+::

    python3 scripts/zenodo_supplement.py \\
        --root /data/koeniglab/spt/2026-11-24 \\
        --output /datam2/workspaces/spt-zenodo-2026-11-24

Upload the result with ``scripts/zenodo_upload.py``.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import zipfile
from dataclasses import dataclass
from pathlib import Path

CONCEPT_DOI = "10.5281/zenodo.10933165"
PREPRINT_DOI = "10.1101/2024.03.26.586870"
APP_URL = "https://matthiaskoenig.github.io/spt-app/"
POROUS_MEDIA_DOI = "10.5281/zenodo.8335487"
POROUS_MEDIA_URL = "https://github.com/matthiaskoenig/porous_media"
SPT_MODEL_URL = "https://github.com/matthiaskoenig/spt-model"
TITLE = (
    "SPT results - Simulation of zonation-function relationships in the liver "
    "using coupled multiscale models: Application to drug-induced liver injury"
)
AUTHORS = (
    "Steffen Gerhäusser, Michelle Elias, Ahmed Ghallab, Lena Lambers, Luis Mandl, "
    "Julian Franquinet, Sonia Villegas, Uta Dahmen, Tim Ricken, Matthias König"
)
CREATORS = [
    {
        "name": "König, Matthias",
        "affiliation": (
            "Humboldt-University Berlin, Institute for Theoretical Biology, Berlin"
        ),
        "orcid": "0000-0003-1725-179X",
    },
    {
        "name": "Gerhäusser, Steffen",
        "affiliation": (
            "Institute of Structural Mechanics and Dynamics in Aerospace Engineering, "
            "Faculty of Aerospace Engineering and Geodesy, University of Stuttgart"
        ),
        "orcid": "0000-0002-0577-7711",
    },
]
FUNDING = (
    "Matthias König is supported by the German Research Foundation (DFG) within the "
    "Research Unit Programme FOR 5151 QuaLiPerF (Quantifying Liver Perfusion-Function "
    "Relationship in Complex Resection - A Systems Medicine Approach), grant number "
    "436883643, and by grant number 465194077 (Priority Programme SPP 2311, "
    "Subproject SimLivA)."
)
# Regenerable numerical caches of the pipeline; the report previews stay.
EXCLUDED_CACHES = ("cells", "analysis", "plots")
# Already compressed formats are stored, everything else deflated.
STORED_SUFFIXES = {".mp4", ".gif", ".png", ".jpg", ".jpeg", ".webp", ".zip", ".gz"}


@dataclass(frozen=True)
class Archive:
    name: str
    title: str
    description: str
    folders: tuple[str, ...]


ARCHIVES = (
    Archive(
        "spt_results.zip",
        "Report, analysis and figures",
        "Offline report (`results/index.html`), run catalogue, quantitative "
        "analysis, geometry figures and videos, manuscript figures, model "
        "prediction on the APAP mouse liver sections and pipeline logs",
        ("results",),
    ),
    Archive(
        "spt_meshes.zip",
        "Reconstructed lobules",
        "Homogeneous lobules reconstructed from the simulated sixths and "
        "mixed-sector lobules (`results/meshes/`, XDMF/HDF5)",
        ("results/meshes",),
    ),
    Archive(
        "spt_simulations_sixth.zip",
        "Simulations",
        "56 simulations of one sixth of the lobule: 7 protein zonation patterns "
        "by 8 substrate inflows (`simulations_sixth/xdmf/`) and the FEBio model "
        "template (`simulations_sixth/material/`)",
        ("simulations_sixth",),
    ),
    Archive(
        "spt_convergence_sixth.zip",
        "Mesh convergence",
        "The same simulation on six meshes (`convergence_sixth/xdmf/`)",
        ("convergence_sixth",),
    ),
)


def log(message: str) -> None:
    print(message, file=sys.stderr, flush=True)


def included(relative: Path, archive: Archive) -> bool:
    """Whether a file below the results root belongs to ``archive``."""
    parts = relative.parts
    if relative.name == ".lock":
        return False
    if archive.name == "spt_results.zip":
        if parts[:2] == ("results", "meshes"):
            return False
        if parts[:2] == ("results", "cache") and len(parts) > 2:
            return parts[2] not in EXCLUDED_CACHES
    return True


def collect(root: Path, archive: Archive) -> list[Path]:
    files: list[Path] = []
    for folder in archive.folders:
        base = root / folder
        if not base.is_dir():
            raise FileNotFoundError(f"{base} is missing")
        files += [
            path
            for path in sorted(base.rglob("*"))
            if path.is_file() and included(path.relative_to(root), archive)
        ]
    if not files:
        raise ValueError(f"No files for {archive.name}")
    return files


def write_archive(root: Path, prefix: str, files: list[Path], target: Path) -> dict:
    """Zip ``files`` below ``prefix/`` and verify every entry by its CRC."""
    partial = target.with_suffix(".zip.partial")
    size = 0
    with zipfile.ZipFile(partial, "w", allowZip64=True) as archive:
        for index, path in enumerate(files, 1):
            stored = path.suffix.lower() in STORED_SUFFIXES
            archive.write(
                path,
                f"{prefix}/{path.relative_to(root).as_posix()}",
                compress_type=zipfile.ZIP_STORED if stored else zipfile.ZIP_DEFLATED,
                compresslevel=None if stored else 1,
            )
            size += path.stat().st_size
            if index % 200 == 0:
                log(f"  {target.name}: {index}/{len(files)} files")
    with zipfile.ZipFile(partial) as archive:
        broken = archive.testzip()
        if broken:
            raise ValueError(f"{target.name}: corrupt entry {broken}")
    partial.replace(target)
    return {"files": len(files), "content_bytes": size}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 22), b""):
            digest.update(block)
    return digest.hexdigest()


def human(size: float) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if size < 1000:
            return f"{size:.1f} {unit}" if unit != "B" else f"{size:.0f} B"
        size /= 1000
    return f"{size:.1f} TB"


def catalog_counts(root: Path) -> dict[str, int]:
    """Number of runs per study in the run catalogue."""
    counts: dict[str, int] = {}
    lines = (root / "results" / "catalog" / "runs.tsv").read_text(encoding="utf-8")
    rows = lines.splitlines()
    header = rows[0].split("\t")
    study = header.index("study")
    for row in rows[1:]:
        if row.strip():
            key = row.split("\t")[study]
            counts[key] = counts.get(key, 0) + 1
    return counts


def readme(
    version: str, prefix: str, archives: list[dict], counts: dict[str, int]
) -> str:
    table = "\n".join(
        f"| `{item['name']}` | {human(item['bytes'])} | {item['files']} "
        f"| {item['description']} |"
        for item in archives
    )
    studies = ", ".join(
        f"`{study}` ({count} runs)" for study, count in sorted(counts.items())
    )
    return f"""# SPT simulation results

Results of the study *Simulation of zonation-function relationships in the liver
using coupled multiscale models: Application to drug-induced liver injury*
({AUTHORS}).

- Preprint: [doi:{PREPRINT_DOI}](https://doi.org/{PREPRINT_DOI})
- This dataset, all versions: [doi:{CONCEPT_DOI}](https://doi.org/{CONCEPT_DOI})
- Interactive results: [{APP_URL}]({APP_URL})
- Simulation and analysis code: [porous_media]({POROUS_MEDIA_URL})
  ([doi:{POROUS_MEDIA_DOI}](https://doi.org/{POROUS_MEDIA_DOI}))
- SPT model (SBML): [{SPT_MODEL_URL}]({SPT_MODEL_URL})

Version `{version}`: simulations and analysis of the revised manuscript.

## Content

| File | Size | Files | Content |
| --- | --- | --- | --- |
{table}

Every archive holds its files below `{prefix}/`. Extract all archives into the
same directory to restore the complete layout; the offline report
`{prefix}/results/index.html` links to the meshes, videos and figures with
relative paths. `SHA256SUMS` lists the SHA-256 checksums of the other files.

```
{prefix}/
  results/              report, catalogue, analysis, figures, manuscript, image analysis
    index.html          offline report of every figure, table and record
    README.md           guide to the results folders
    analysis/           time courses and spatial profiles of the homogeneous lobules
    catalog/runs.tsv    run catalogue with simulation conditions
    figures/            geometry time courses (PNG, MP4) and final-state overviews
    image_analysis/     model prediction of necrosis on the APAP mouse liver sections
    manuscript/         manuscript figures with captions and provenance
    meshes/             reconstructed lobules (spt_meshes.zip)
    cache/previews/     report previews
    logs/               pipeline, processing, analysis and plotting reports
  simulations_sixth/    simulated sixths of the 56 zonation-pattern and dose runs
  convergence_sixth/    simulated sixths of the mesh convergence study
```

Studies in the run catalogue: {studies}. `simulations_*` are the
zonation-pattern and dose simulations (protein zonation patterns A-G by
substrate inflows D1-D8), `convergence_*` the mesh convergence runs. `*_sixth`
is the simulated sixth of a lobule, `*_lobulus` the reconstructed homogeneous
lobule and `*_combinations` six different sixths assembled for visual
comparison.

Each simulation history is an XDMF file with its HDF5 data and NetCDF files of
the point and cell (Gauss point) data, readable with ParaView, xarray or
h5py. Paths in the catalogue and provenance files are absolute paths of the
original pipeline run; their results date folder corresponds to `{prefix}/`.

The numerical caches of the pipeline (`results/cache/cells`, `analysis`,
`plots`) are not included: the porous_media pipeline regenerates them from the
simulations.

## License

The data, figures and videos are licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The FEBio model
template and scripts in `simulations_sixth/material/` are licensed under
[LGPLv3](https://opensource.org/license/lgpl-3-0).

## Funding

{FUNDING}

© 2023-2026 Steffen Gerhäusser and Matthias König
"""


def metadata(version: str, archives: list[dict]) -> dict:
    items = "".join(
        f"<li><code>{item['name']}</code>: {item['description_html']}</li>"
        for item in archives
    )
    description = (
        "<p>Results of the study <em>Simulation of zonation-function relationships "
        "in the liver using coupled multiscale models: Application to drug-induced "
        f"liver injury</em> ({AUTHORS}): simulations of a multiscale liver lobule "
        "model that couples a porous media (PDE) model of the lobule with cellular "
        "SPT models (ODE, SBML) of substrate metabolism, toxic compound formation "
        "and necrosis, for seven protein zonation patterns and eight substrate "
        "inflows, a mesh convergence study, the model prediction of necrosis on "
        "whole-slide images of mouse livers after APAP, and the figures and videos "
        "of the manuscript.</p>"
        f"<ul>{items}</ul>"
        "<p>Extract all archives into the same directory and open "
        "<code>results/index.html</code> for the offline report. The results can "
        f'be explored interactively at <a href="{APP_URL}">{APP_URL}</a>. '
        f'Simulation and analysis code: <a href="{POROUS_MEDIA_URL}">porous_media</a>; '
        f'SPT model: <a href="{SPT_MODEL_URL}">spt-model</a>.</p>'
        f"<p>Version {version}: simulations and analysis of the revised "
        "manuscript.</p>"
    )
    return {
        "upload_type": "dataset",
        "title": TITLE,
        "creators": CREATORS,
        "description": description,
        "access_right": "open",
        "license": "cc-by-4.0",
        "version": version,
        "keywords": [
            "liver",
            "zonation",
            "multiscale modeling",
            "porous media",
            "SBML",
            "FEBio",
            "drug-induced liver injury",
            "necrosis",
            "acetaminophen",
            "SPT model",
        ],
        "related_identifiers": [
            {
                "identifier": PREPRINT_DOI,
                "relation": "isSupplementTo",
                "resource_type": "publication-preprint",
                "scheme": "doi",
            },
            {
                "identifier": POROUS_MEDIA_DOI,
                "relation": "isCompiledBy",
                "resource_type": "software",
                "scheme": "doi",
            },
            {
                "identifier": SPT_MODEL_URL,
                "relation": "references",
                "resource_type": "software",
                "scheme": "url",
            },
            {
                "identifier": APP_URL,
                "relation": "isSourceOf",
                "resource_type": "software",
                "scheme": "url",
            },
        ],
        "references": [
            f"{AUTHORS}. Simulation of zonation-function relationships in the liver "
            "using coupled multiscale models: Application to drug-induced liver "
            f"injury. bioRxiv 2024.03.26.586870 (preprint). doi:{PREPRINT_DOI}"
        ],
        "notes": FUNDING,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--root",
        type=Path,
        required=True,
        help="Results date folder: results/, simulations_sixth/, convergence_sixth/",
    )
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument(
        "--only", nargs="*", default=None, help="Rebuild only these archives"
    )
    args = parser.parse_args(argv)

    root: Path = args.root.resolve()
    version = root.name
    prefix = f"spt_{version}"
    args.output.mkdir(parents=True, exist_ok=True)
    summary_path = args.output / "archives.json"
    summary = (
        json.loads(summary_path.read_text(encoding="utf-8"))
        if summary_path.exists()
        else {}
    )
    for archive in ARCHIVES:
        target = args.output / archive.name
        if args.only is not None and archive.name not in args.only:
            if archive.name not in summary or not target.exists():
                raise FileNotFoundError(f"{target} is missing; build it first")
            continue
        files = collect(root, archive)
        log(f"{archive.name}: {len(files)} files")
        info = write_archive(root, prefix, files, target)
        summary[archive.name] = {**info, "bytes": target.stat().st_size}
        summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    archives = [
        {
            "name": archive.name,
            "description": archive.description,
            "description_html": archive.description.replace("`", ""),
            **summary[archive.name],
        }
        for archive in ARCHIVES
    ]
    (args.output / "README.md").write_text(
        readme(version, prefix, archives, catalog_counts(root)), encoding="utf-8"
    )
    (args.output / "metadata.json").write_text(
        json.dumps(
            {"metadata": metadata(version, archives)}, indent=2, ensure_ascii=False
        )
        + "\n",
        encoding="utf-8",
    )
    uploads = ["README.md", *(archive.name for archive in ARCHIVES)]
    # SHA256SUMS is uploaded too and lists every other uploaded file.
    sums = "".join(f"{sha256(args.output / name)}  {name}\n" for name in uploads)
    (args.output / "SHA256SUMS").write_text(sums, encoding="utf-8")
    log(f"wrote {args.output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
