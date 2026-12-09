"""Build the static data bundle of the SPT web app from the SPT analysis results.

The web app is a static site: everything it shows is prepared here once and
committed under ``public/data``. The script reads

* the porous_media SPT results directory (run catalogue, quantitative analysis,
  per-cell caches, the active generation of every artifact and, under
  ``image_analysis/analysis``, the model prediction mapped onto the APAP mouse
  liver sections),
* the output root of ``research.spt.plot_geometry`` with the rendered videos and
  time-course figures (``--media``), and
* the manuscript sources for the final figures and their captions.

Spatial profiles are computed with the definitions of the upstream analysis
(``research.spt.analysis_data``): cell values and volumes are interpolated at
the requested times before volume-weighted binning over the normalized
periportal (0) to perivenous (1) position. Run it with the research environment
of a porous_media checkout, for example::

    PYTHONPATH=../porous_media ../porous_media/.venv/bin/python \\
        scripts/import_results.py \\
        --results /data/koeniglab/spt/2026-11-24/results \\
        --media /datam2/tmp/spt-app-media \\
        --manuscript ../manuscript/SPT_2024_Elsevier

All outputs are written to a staging directory that replaces ``public/data``
only after every file was produced.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import re
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import xarray as xr

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public" / "data"

FIELDS = [
    {
        "id": "rr_(S_ext)",
        "key": "substrate",
        "label": "Substrate S",
        "description": "Substrate S in plasma",
        "unit": "mM",
    },
    {
        "id": "rr_(P_ext)",
        "key": "product",
        "label": "Product P",
        "description": "Product P in plasma",
        "unit": "mM",
    },
    {
        "id": "rr_protein",
        "key": "protein",
        "label": "Protein",
        "description": "Relative protein amount (zonation pattern)",
        "unit": "-",
    },
    {
        "id": "rr_(T)",
        "key": "toxic",
        "label": "Toxic compound T",
        "description": "Intracellular toxic compound T",
        "unit": "mM",
    },
    {
        "id": "rr_necrosis",
        "key": "necrosis",
        "label": "Necrosis",
        "description": "Necrotic tissue fraction (0: alive, 1: dead)",
        "unit": "fraction",
    },
]
FIELD_IDS = [field["id"] for field in FIELDS]
POSITION = "rr_position"
VOLUME = "element_volume_point_TPM"

# Manuscript order and labels; the catalogue keys stay the identity.
PATTERNS = [
    (0, "A", "constant", "Constant"),
    (1, "B", "linear increase", "Linear increase"),
    (2, "C", "sharp pericentral", "Sharp perivenous"),
    (3, "D", "linear decrease", "Linear decrease"),
    (4, "E", "sharp periportal", "Sharp periportal"),
    (5, "F", "random", "Random"),
    (6, "G", "cyp2e1", "CYP2E1"),
]
# Substrate concentration prescribed at the periportal inflow, in mM, for the
# doses D1 to D8. The FEBio template sets it as the effective concentration of
# the solute (PrescribedEffectiveConcentration1); the catalogue records the
# values without a unit, and the lobule mean of S stays just below them.
DOSE_INFLOW_MM = [0.01, 0.05, 0.1, 0.2, 0.4, 0.6, 0.8, 1.0]
NECROSIS_ONSET = 0.01
COHORT_STEP_S = 600.0
PROFILE_STEP_S = 3600.0
PROFILE_BINS = 20
IMAGE_WIDTH = 1600
FIGURE_WIDTH = 3200
THUMB_WIDTH = 640
# Model prediction mapped onto the mouse liver sections (image_analysis):
# one frame every 10 simulated minutes up to 24 h, then the last frame is held.
SECTION_STEP_S = 600.0
SECTION_END_S = 86400.0
SECTION_VIDEO = re.compile(r"SPT_video_(?P<dose>\d{3})mg_(?P<animal>m\d+)\.mp4")


@dataclass(frozen=True)
class Run:
    """One run of the catalogue with its condition and history extent."""

    study: str
    run_id: str
    num_cells: int
    tend_s: float
    expected_s: float
    complete: bool
    pattern_key: int | None
    dose_key: int | None
    boundary_flow: float | None


def log(message: str) -> None:
    """Print progress without buffering."""
    print(message, flush=True)


def sha256(path: Path) -> str:
    """Hash a file in chunks."""
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def active_generation(artifact: Path) -> Path:
    """Resolve the generation named by an artifact manifest."""
    manifest = json.loads((artifact / "manifest.json").read_text(encoding="utf-8"))
    generation = artifact / manifest["generation"]
    if not generation.is_dir():
        raise FileNotFoundError(f"Active generation missing: {generation}")
    return generation


def round_sig(values: np.ndarray | list[float], digits: int = 6) -> list:
    """Round to significant digits for compact JSON, keeping missing values."""
    result = []
    for value in np.asarray(values, dtype=float).tolist():
        if not math.isfinite(value):
            result.append(None)
        elif value == 0:
            result.append(0)
        else:
            result.append(float(f"{value:.{digits}g}"))
    return result


def write_json(path: Path, data: object) -> None:
    """Write compact JSON with a trailing newline."""
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, separators=(",", ":"), ensure_ascii=False)
    path.write_text(text + "\n", encoding="utf-8")


def run_ffmpeg(*args: str) -> None:
    """Run FFmpeg quietly and fail loudly."""
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", *args], check=True, stdin=subprocess.DEVNULL
    )


def convert_image(source: Path, target: Path, width: int) -> dict:
    """Store a figure as high-quality WebP no wider than ``width`` pixels."""
    target.parent.mkdir(parents=True, exist_ok=True)
    run_ffmpeg(
        "-i",
        str(source),
        "-vf",
        f"scale='min({width},iw)':-2:flags=lanczos",
        "-c:v",
        "libwebp",
        "-quality",
        "90",
        "-compression_level",
        "6",
        str(target),
    )
    return probe(target)


def convert_video(source: Path, target: Path) -> dict:
    """Copy the H.264 stream and move the index to the front for streaming."""
    info = probe(source)
    if info["codec"] != "h264" or info["pix_fmt"] != "yuv420p":
        raise ValueError(f"Unexpected video encoding {info} in {source}")
    target.parent.mkdir(parents=True, exist_ok=True)
    run_ffmpeg("-i", str(source), "-c", "copy", "-movflags", "+faststart", str(target))
    return probe(target)


def probe(path: Path) -> dict:
    """Read stream properties of an image or video."""
    output = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-count_packets",
            "-show_entries",
            "stream=codec_name,width,height,pix_fmt,nb_read_packets,r_frame_rate",
            "-of",
            "json",
            str(path),
        ],
        check=True,
        capture_output=True,
        text=True,
    ).stdout
    stream = json.loads(output)["streams"][0]
    return {
        "codec": stream["codec_name"],
        "width": int(stream["width"]),
        "height": int(stream["height"]),
        "pix_fmt": stream.get("pix_fmt"),
        "frames": int(stream.get("nb_read_packets", 1)),
        "rate": stream.get("r_frame_rate"),
    }


def optional_number(row: dict[str, str], name: str) -> float | None:
    """Numeric catalogue value, or None for an empty cell."""
    return float(row[name]) if row[name] else None


def read_catalog(results: Path) -> list[Run]:
    """Read the run catalogue and validate the simulation and convergence cohorts."""
    runs = []
    with (results / "catalog" / "runs.tsv").open(encoding="utf-8") as handle:
        for row in csv.DictReader(handle, delimiter="\t"):
            pattern = optional_number(row, "pattern_key")
            dose = optional_number(row, "boundary_flow_key")
            runs.append(
                Run(
                    study=row["study"],
                    run_id=row["run_id"],
                    num_cells=int(row["num_cells"]),
                    tend_s=float(row["tend_s"]),
                    expected_s=float(row["expected_duration_s"] or 86400.0),
                    complete=row["complete"] == "True"
                    or (not row["complete"] and float(row["tend_s"]) >= 86400.0),
                    pattern_key=None if pattern is None else int(pattern),
                    dose_key=None if dose is None else int(dose),
                    boundary_flow=optional_number(row, "boundary_flow"),
                )
            )
    simulations = [run for run in runs if run.study == "simulations_sixth"]
    conditions = {(run.pattern_key, run.dose_key) for run in simulations}
    expected = {(pattern[0], dose) for pattern in PATTERNS for dose in range(8)}
    if len(simulations) != 56 or conditions != expected:
        raise ValueError("Catalogue must hold 7 patterns x 8 doses")
    for run in simulations:
        expected_id = f"sim{run.pattern_key * 8 + run.dose_key + 1:03d}"
        if run.run_id != expected_id:
            raise ValueError(f"{run.run_id} does not match its condition")
    return runs


def lobule_cells(results: Path, study: str, run_id: str) -> Path:
    """Active per-cell cache of a reconstructed lobule history."""
    return active_generation(results / "cache" / "cells" / study / run_id) / "cells.nc"


def native_timecourse(results: Path, study: str, run_id: str) -> xr.Dataset:
    """Native volume-weighted lobule summary of one run."""
    generation = active_generation(results / "cache" / "cells" / study / run_id)
    return xr.load_dataset(generation / "summary.nc")


def profile_times(tend: float) -> list[float]:
    """Hourly profile times within the history, always including its end."""
    times = list(np.arange(0.0, tend + 1e-6, PROFILE_STEP_S))
    if tend - times[-1] > 1.0:
        times.append(tend)
    return [float(time) for time in times]


def spatial_profiles(cells_path: Path, times: list[float]) -> dict:
    """Volume-weighted spatial profiles with the upstream analysis definitions."""
    from research.spt.analysis_data import CellSampler, spatial_profile

    with xr.open_dataset(cells_path) as cells:
        sampler = CellSampler(cells, (*FIELD_IDS, POSITION, VOLUME))
        frames = [
            spatial_profile(sampler.sample(time), tuple(FIELD_IDS), PROFILE_BINS)
            for time in times
        ]
    first = frames[0]
    data: dict = {
        "times": round_sig(times, 8),
        "position": round_sig(first.position.values, 6),
        "bin_left": round_sig(first.bin_left.values, 6),
        "bin_right": round_sig(first.bin_right.values, 6),
        "fields": {},
    }
    for field in FIELD_IDS:
        data["fields"][field] = {
            statistic: [
                round_sig(frame[statistic].sel(field=field).values, 5)
                for frame in frames
            ]
            for statistic in ("mean", "std", "minimum", "maximum")
        }
    data["cell_count"] = [
        frame.cell_count.values.astype(int).tolist() for frame in frames
    ]
    return data


def timecourse_payload(summary: xr.Dataset) -> dict:
    """Native lobule means and SDs of all fields."""
    return {
        "time": round_sig(summary.time.values, 8),
        "fields": {
            field: {
                "mean": round_sig(summary[f"{field}_mean"].values, 6),
                "std": round_sig(summary[f"{field}_std"].values, 6),
            }
            for field in FIELD_IDS
        },
    }


def resample(summary: xr.Dataset, step: float) -> dict:
    """Resample native means and SDs to a regular grid, keeping the true end."""
    time = summary.time.values.astype(float)
    grid = np.arange(0.0, time[-1] + 1e-6, step)
    if time[-1] - grid[-1] > 1.0:
        grid = np.append(grid, time[-1])
    return {
        "time": round_sig(grid, 8),
        "fields": {
            field: {
                statistic: round_sig(
                    np.interp(grid, time, summary[f"{field}_{statistic}"].values), 5
                )
                for statistic in ("mean", "std")
            }
            for field in FIELD_IDS
        },
    }


def endpoints(summary: xr.Dataset) -> dict:
    """Readouts at the actual end of a history and necrosis onset."""
    time = summary.time.values.astype(float)
    necrosis = summary["rr_necrosis_mean"].values
    above = np.flatnonzero(necrosis >= NECROSIS_ONSET)
    return {
        "final": {
            field: round_sig([summary[f"{field}_mean"].values[-1]], 6)[0]
            for field in FIELD_IDS
        },
        "peak": {
            field: round_sig([np.nanmax(summary[f"{field}_mean"].values)], 6)[0]
            for field in FIELD_IDS
        },
        "necrosis_onset_s": None if not len(above) else float(time[above[0]]),
    }


def media_generation(media: Path, family: str, study: str, run_id: str) -> Path:
    """Active rendered generation of one history."""
    return active_generation(media / family / "figures" / "runs" / study / run_id)


def import_media(source: Path, target_dir: Path, name: str, out: Path) -> dict:
    """Convert video and snapshot figure of one rendered history."""
    provenance = json.loads((source / "provenance.json").read_text(encoding="utf-8"))
    video = convert_video(source / "timecourse.mp4", target_dir / f"{name}.mp4")
    image = convert_image(
        source / "timecourse.png", target_dir / f"{name}.webp", IMAGE_WIDTH
    )
    times = provenance["options"]["video_times"]
    if video["frames"] != len(times):
        raise ValueError(f"{name}: {video['frames']} frames for {len(times)} times")
    return {
        "video": str((target_dir / f"{name}.mp4").relative_to(out)),
        "image": str((target_dir / f"{name}.webp").relative_to(out)),
        "video_size": [video["width"], video["height"]],
        "image_size": [image["width"], image["height"]],
        "fps": int(video["rate"].split("/")[0]) // int(video["rate"].split("/")[1]),
        "frame_times": round_sig(times, 8),
        "ranges": {
            field: round_sig(values, 6)
            for field, values in provenance["ranges"].items()
            if field in FIELD_IDS
        },
        "title": provenance.get("title"),
        "sector_labels": provenance.get("sector_labels", []),
        "source_sha256": sha256(source / "timecourse.mp4"),
    }


# ----------------------------------------------------------------- sections


def section_frame_times(frames: int) -> list[float]:
    """Simulated time of every frame of a section video."""
    steps = int(SECTION_END_S / SECTION_STEP_S)
    if frames <= steps:
        raise ValueError(f"Section video with {frames} frames does not reach 24 h")
    return [min(index * SECTION_STEP_S, SECTION_END_S) for index in range(frames)]


def import_section_video(source: Path, name: str, title: str, out: Path) -> dict:
    """Convert one section video and keep its last frame (24 h) as poster."""
    target = out / "media" / "sections"
    video = convert_video(source, target / f"{name}.mp4")
    target.mkdir(parents=True, exist_ok=True)
    run_ffmpeg(
        "-sseof",
        "-0.5",
        "-i",
        str(source),
        "-frames:v",
        "1",
        "-vf",
        f"scale='min({IMAGE_WIDTH},iw)':-2:flags=lanczos",
        "-c:v",
        "libwebp",
        "-quality",
        "90",
        str(target / f"{name}.webp"),
    )
    image = probe(target / f"{name}.webp")
    return {
        "video": f"media/sections/{name}.mp4",
        "image": f"media/sections/{name}.webp",
        "video_size": [video["width"], video["height"]],
        "image_size": [image["width"], image["height"]],
        "fps": int(video["rate"].split("/")[0]) // int(video["rate"].split("/")[1]),
        "frame_times": section_frame_times(video["frames"]),
        "ranges": {},
        "title": title,
        "sector_labels": [],
        "source_sha256": sha256(source),
    }


def import_sections(results: Path, figures: list[dict], out: Path) -> dict:
    """Model prediction of necrosis on the APAP mouse liver sections."""
    source = results / "image_analysis" / "analysis"
    by_id = {figure["id"]: figure for figure in figures}

    def figure_id(suffix: str) -> str | None:
        return next((key for key in by_id if key.endswith(suffix)), None)

    videos = [
        {
            "id": "all",
            "label": "All doses",
            "dose_mg": None,
            "animal": None,
            "figure": figure_id("_necrosis_simulation"),
            "media": import_section_video(
                source / "SPT_video_all_doses.mp4",
                "all-doses",
                "Model prediction on the sections of all doses",
                out,
            ),
        }
    ]
    for path in sorted(source.glob("SPT_video_*mg_*.mp4")):
        match = SECTION_VIDEO.fullmatch(path.name)
        if not match:
            raise ValueError(f"Unexpected section video {path.name}")
        dose = int(match["dose"])
        animal = match["animal"]
        log(f"section video {dose} mg/kg {animal}")
        videos.append(
            {
                "id": f"{dose:03d}mg",
                "label": f"{dose} mg/kg",
                "dose_mg": dose,
                "animal": animal,
                "figure": figure_id(f"_necrosis_{dose:03d}mg"),
                "media": import_section_video(
                    path,
                    f"{dose:03d}mg-{animal}",
                    f"Model prediction on the section of {animal} at {dose} mg/kg",
                    out,
                ),
            }
        )
    image = convert_image(
        source / "SPT_time_course.png",
        out / "media" / "sections" / "time-course.webp",
        FIGURE_WIDTH,
    )
    return {
        "videos": videos,
        "time_course": {
            "image": "media/sections/time-course.webp",
            "size": [image["width"], image["height"]],
        },
        "overview_figure": figure_id("_necrosis_simulation"),
        "mapping_figure": figure_id("_dose_mapping"),
    }


# ---------------------------------------------------------------- manuscript


def braced(text: str, start: int) -> tuple[str, int]:
    """Return the balanced ``{...}`` group starting at ``start``."""
    if text[start] != "{":
        raise ValueError("Expected an opening brace")
    depth = 0
    for index in range(start, len(text)):
        if text[index] == "{" and text[index - 1] != "\\":
            depth += 1
        elif text[index] == "}" and text[index - 1] != "\\":
            depth -= 1
            if depth == 0:
                return text[start + 1 : index], index + 1
    raise ValueError("Unbalanced braces")


LATEX_REPLACEMENTS = [
    (r"\pm", "±"),
    (r"^\circ", "°"),
    (r"\mu", "µ"),
    (r"\cdot", "·"),
    (r"\&", "&"),
    (r"\%", "%"),
    (r"\,", " "),
    ("~", " "),
    ("--", "-"),
]


def latex_to_markdown(text: str, labels: dict[str, str]) -> str:
    """Convert a figure caption to plain Markdown with bold and references."""
    text = re.sub(r"(?<!\\)%.*", "", text)
    text = re.sub(r"\\(footnotesize|small|centering|noindent)\b\s*", "", text)
    text = re.sub(
        r"Fig(?:s)?\.~?\\ref\{([^}]+)\}",
        lambda match: f"Fig. {labels.get(match.group(1), '?')}",
        text,
    )
    text = re.sub(
        r"\\ref\{([^}]+)\}", lambda match: labels.get(match.group(1), "?"), text
    )
    text = re.sub(r"\\cite\{[^}]*\}", "", text)
    while "\\textbf{" in text:
        start = text.index("\\textbf{")
        content, end = braced(text, start + len("\\textbf"))
        text = f"{text[:start]}**{content.strip()}**{text[end:]}"
    for source, target in LATEX_REPLACEMENTS:
        text = text.replace(source, target)
    text = re.sub(r"\\mathbf\{([^}]*)\}", r"\1", text)
    text = re.sub(r"\$([^$]*)\$", lambda match: match.group(1), text)
    text = re.sub(r"\^\{([^}]*)\}", r"^\1", text)
    text = re.sub(r"_\{([^}]*)\}", r"_\1", text)
    text = text.replace("{", "").replace("}", "")
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def manuscript_figures(manuscript: Path) -> list[dict]:
    """Read every figure, its number and caption from the manuscript source."""
    tex = (manuscript / "spt_manuscript.tex").read_text(encoding="utf-8")
    tex = "\n".join(
        line for line in tex.splitlines() if not line.lstrip().startswith("%")
    )
    supplement = tex.index("\\appendix")
    found = []
    for match in re.finditer(r"\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}", tex):
        path = match.group(1)
        after = tex[match.end() :]
        caption_match = re.search(r"\\caption(?:of\{figure\})?(?:\[[^\]]*\])?", after)
        if caption_match is None:
            raise ValueError(f"No caption after {path}")
        caption, rest = braced(after, caption_match.end())
        label = re.search(r"\\label\{([^}]+)\}", after[caption_match.end() :])
        found.append(
            {
                "path": path,
                "caption": caption,
                "label": label.group(1) if label else None,
                "supplementary": match.start() > supplement,
            }
        )
    labels = {}
    main = supp = 0
    for figure in found:
        if figure["supplementary"]:
            supp += 1
            figure["number"] = f"S{supp}"
        else:
            main += 1
            figure["number"] = str(main)
        if figure["label"]:
            labels[figure["label"]] = figure["number"]
    for figure in found:
        markdown = latex_to_markdown(figure["caption"], labels)
        title_match = re.match(r"\*\*(.+?)\*\*\s*(.*)", markdown)
        title = title_match.group(1) if title_match else ""
        title = re.sub(r"\s*\(figure on the previous page\)", "", title)
        figure["title"] = title.rstrip(".")
        figure["text"] = title_match.group(2) if title_match else markdown
    return found


def manuscript_metadata(manuscript: Path) -> dict:
    """Title, authors and abstract of the manuscript."""
    tex = (manuscript / "spt_manuscript.tex").read_text(encoding="utf-8")
    title = re.search(r"^\\title\{(.+)\}\s*$", tex, re.M).group(1)
    authors = []
    for match in re.finditer(r"^\\author(?:\[[^\]]*\])?(?=\{)", tex, re.M):
        name, _ = braced(tex, match.end())
        authors.append(re.sub(r"\\corref\{[^}]*\}", "", name).strip())
    abstract = tex[tex.index("\\begin{abstract}") : tex.index("\\end{abstract}")]
    abstract = "\n".join(
        line for line in abstract.splitlines()[1:] if not line.lstrip().startswith("%")
    )
    return {
        "title": title,
        "authors": authors,
        "abstract": latex_to_markdown(abstract, {}),
    }


# ---------------------------------------------------------------- studies


def import_simulations(results: Path, media: Path, runs: list[Run], out: Path) -> dict:
    """Simulation cohort: 7 zonation patterns by 8 substrate doses."""
    study = "simulations_lobulus"
    simulations = sorted(
        (run for run in runs if run.study == "simulations_sixth"),
        key=lambda run: run.run_id,
    )
    cohort = {}
    entries = []
    protein_profiles: dict[int, list] = {}
    for run in simulations:
        log(f"simulation {run.run_id}")
        summary = native_timecourse(results, study, run.run_id)
        tend = float(summary.time.values[-1])
        if abs(tend - run.tend_s) > 1.0:
            raise ValueError(
                f"{run.run_id}: summary ends at {tend}, catalogue {run.tend_s}"
            )
        profiles = spatial_profiles(
            lobule_cells(results, study, run.run_id), profile_times(tend)
        )
        write_json(
            out / "simulations" / "runs" / f"{run.run_id}.json",
            {
                "id": run.run_id,
                "timecourse": timecourse_payload(summary),
                "profiles": profiles,
            },
        )
        cohort[run.run_id] = resample(summary, COHORT_STEP_S)
        if run.pattern_key not in protein_profiles:
            protein_profiles[run.pattern_key] = profiles["fields"]["rr_protein"][
                "mean"
            ][0]
        assets = import_media(
            media_generation(media, "simulations", study, run.run_id),
            out / "media" / "simulations",
            run.run_id,
            out,
        )
        entries.append(
            {
                "id": run.run_id,
                "pattern": run.pattern_key,
                "dose": run.dose_key,
                "boundary_flow": run.boundary_flow,
                "num_cells_sixth": run.num_cells,
                "num_cells_lobule": 6 * run.num_cells,
                "tend_s": tend,
                "complete": run.complete,
                **endpoints(summary),
                "media": assets,
            }
        )
    write_json(
        out / "simulations" / "cohort.json", {"step_s": COHORT_STEP_S, "runs": cohort}
    )

    combinations = []
    root = media / "simulations" / "figures" / "runs" / "simulations_combinations"
    for directory in sorted(root.glob("dose_*")):
        log(f"combination {directory.name}")
        assets = import_media(
            active_generation(directory),
            out / "media" / "combinations",
            directory.name,
            out,
        )
        combinations.append(
            {
                "id": directory.name,
                "dose": int(directory.name.split("_")[1]) - 1,
                "media": assets,
            }
        )
    patterns = [
        {
            "key": key,
            "letter": letter,
            "source_name": source,
            "label": label,
            "protein_profile": protein_profiles[key],
        }
        for key, letter, source, label in PATTERNS
    ]
    doses = [
        {"key": key, "label": f"D{key + 1}", "inflow": inflow, "inflow_unit": "mM"}
        for key, inflow in enumerate(DOSE_INFLOW_MM)
    ]
    return {
        "patterns": patterns,
        "doses": doses,
        "runs": entries,
        "combinations": combinations,
    }


def import_convergence(results: Path, media: Path, runs: list[Run], out: Path) -> dict:
    """Mesh convergence: six resolutions of the sharp perivenous pattern at D5."""
    study = "convergence_lobulus"
    meshes = sorted(
        (run for run in runs if run.study == "convergence_sixth"),
        key=lambda run: run.num_cells,
    )
    entries = []
    for run in meshes:
        log(f"convergence {run.run_id}")
        summary = native_timecourse(results, study, run.run_id)
        tend = float(summary.time.values[-1])
        profiles = spatial_profiles(
            lobule_cells(results, study, run.run_id), profile_times(tend)
        )
        write_json(
            out / "convergence" / "runs" / f"{run.run_id}.json",
            {
                "id": run.run_id,
                "timecourse": timecourse_payload(summary),
                "profiles": profiles,
            },
        )
        assets = import_media(
            media_generation(media, "convergence", study, run.run_id),
            out / "media" / "convergence",
            run.run_id,
            out,
        )
        entries.append(
            {
                "id": run.run_id,
                "mesh": run.run_id.rsplit("_", 1)[1],
                "num_cells_sixth": run.num_cells,
                "num_cells_lobule": 6 * run.num_cells,
                "tend_s": tend,
                "complete": tend >= 86400.0 - 1.0,
                **endpoints(summary),
                "media": assets,
            }
        )
    analysis = active_generation(results / "analysis" / study)

    def table(name: str) -> list[dict]:
        with (analysis / name).open(encoding="utf-8") as handle:
            return list(csv.DictReader(handle, delimiter="\t"))

    means = table("convergence-means.tsv")
    reference = {row["reference_run"] for row in means}
    if len(reference) != 1:
        raise ValueError("Convergence differences need one reference run")
    differences: dict = {}
    for row in means:
        item = differences.setdefault(row["run"], {}).setdefault(
            row["field"], {"time": [], "absolute": [], "relative": []}
        )
        item["time"].append(float(row["time"]))
        item["absolute"].append(float(row["absolute_difference"]))
        item["relative"].append(
            float(row["relative_difference"]) if row["relative_difference"] else None
        )
    profile_errors: dict = {}
    for row in table("convergence-profiles.tsv"):
        item = profile_errors.setdefault(row["run"], {}).setdefault(
            row["field"], {"time": [], "rmse": [], "coverage": []}
        )
        item["time"].append(float(row["time"]))
        item["rmse"].append(float(row["profile_rmse"]))
        item["coverage"].append(float(row["reference_volume_coverage"]))
    for run_entry in differences.values():
        for item in run_entry.values():
            for key in ("absolute", "relative"):
                item[key] = round_sig(
                    [math.nan if value is None else value for value in item[key]], 6
                )
    write_json(
        out / "convergence" / "differences.json",
        {
            "reference_run": reference.pop(),
            "means": differences,
            "profiles": profile_errors,
        },
    )
    mixed_root = media / "convergence" / "figures" / "runs" / "convergence_combinations"
    mixed = []
    for directory in sorted(mixed_root.glob("*")):
        log(f"convergence combination {directory.name}")
        mixed.append(
            {
                "id": directory.name,
                "media": import_media(
                    active_generation(directory),
                    out / "media" / "convergence",
                    directory.name,
                    out,
                ),
            }
        )
    analysis_figures = []
    for name, title in (
        ("timecourses", "Native lobule time courses"),
        ("convergence-errors", "Differences from the finest mesh"),
        ("endpoints", "Readouts by mesh resolution"),
    ):
        image = convert_image(
            analysis / f"{name}.png",
            out / "media" / "convergence" / f"{name}.webp",
            FIGURE_WIDTH,
        )
        analysis_figures.append(
            {
                "id": name,
                "title": title,
                "image": f"media/convergence/{name}.webp",
                "size": [image["width"], image["height"]],
            }
        )
    return {
        # Sharp perivenous (pattern 2) at D6: the convergence run on the standard
        # mesh (12500, 1680 elements per sixth) reproduces sim022 to six digits.
        "condition": {"pattern": 2, "dose": 5},
        "runs": entries,
        "combinations": mixed,
        "reference_run": json.loads(
            (out / "convergence" / "differences.json").read_text(encoding="utf-8")
        )["reference_run"],
        "analysis_figures": analysis_figures,
    }


def import_figures(manuscript: Path, out: Path) -> list[dict]:
    """Convert the manuscript figures and keep their captions."""
    figures = []
    for figure in manuscript_figures(manuscript):
        source = manuscript / figure["path"]
        name = Path(figure["path"]).stem
        log(f"figure {figure['number']} {name}")
        image = convert_image(source, out / "figures" / f"{name}.webp", FIGURE_WIDTH)
        convert_image(source, out / "figures" / f"{name}.thumb.webp", THUMB_WIDTH)
        figures.append(
            {
                "id": name,
                "number": figure["number"],
                "supplementary": figure["supplementary"],
                "title": figure["title"],
                "caption": figure["text"],
                "image": f"figures/{name}.webp",
                "thumbnail": f"figures/{name}.thumb.webp",
                "size": [image["width"], image["height"]],
            }
        )
    return figures


def git_revision(path: Path) -> str | None:
    """Commit of a checkout, if it is one."""
    try:
        return subprocess.run(
            ["git", "-C", str(path), "rev-parse", "HEAD"],
            check=True,
            capture_output=True,
            text=True,
        ).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return None


def main(argv: list[str] | None = None) -> int:
    """Build ``public/data`` from the analysis results and rendered media."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--results", type=Path, required=True)
    parser.add_argument(
        "--media",
        type=Path,
        required=True,
        help="Parent of the plot_geometry output roots simulations/ and convergence/",
    )
    parser.add_argument("--manuscript", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args(argv)

    runs = read_catalog(args.results)
    staging = Path(tempfile.mkdtemp(prefix="spt-app-data.", dir=args.output.parent))
    try:
        simulations = import_simulations(args.results, args.media, runs, staging)
        convergence = import_convergence(args.results, args.media, runs, staging)
        figures = import_figures(args.manuscript, staging)
        sections = import_sections(args.results, figures, staging)
        manifest = {
            "version": 1,
            "generated": datetime.now(UTC).isoformat(timespec="seconds"),
            "manuscript": manuscript_metadata(args.manuscript),
            "fields": FIELDS,
            "settings": {
                "necrosis_onset": NECROSIS_ONSET,
                "cohort_step_s": COHORT_STEP_S,
                "profile_step_s": PROFILE_STEP_S,
                "profile_bins": PROFILE_BINS,
            },
            "simulations": simulations,
            "convergence": convergence,
            "figures": figures,
            "sections": sections,
            "provenance": {
                "results": args.results.name
                if args.results.name != "results"
                else args.results.parent.name,
                "catalog_sha256": sha256(args.results / "catalog" / "runs.tsv"),
                "analysis_generations": {
                    study: active_generation(args.results / "analysis" / study).name
                    for study in ("simulations_lobulus", "convergence_lobulus")
                },
                "manuscript_revision": git_revision(args.manuscript),
                "porous_media_revision": git_revision(
                    Path(sys.modules["research"].__file__).parents[1]
                )
                if "research" in sys.modules
                else None,
            },
        }
        write_json(staging / "manifest.json", manifest)
        if args.output.exists():
            shutil.rmtree(args.output)
        staging.rename(args.output)
    except BaseException:
        shutil.rmtree(staging, ignore_errors=True)
        raise
    log(f"wrote {args.output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
