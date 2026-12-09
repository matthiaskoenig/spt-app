"""Upload the prepared SPT supplement as a new version draft on Zenodo.

Creates a new version of the record (default: the 2026-11-24 SPT results,
https://doi.org/10.5281/zenodo.25024162), removes the files carried over from
the previous version, uploads ``README.md``, ``SHA256SUMS`` and the archives
written by ``scripts/zenodo_supplement.py`` and sets the metadata from
``metadata.json``. The draft is left unpublished: review it on Zenodo and
publish it there.

Needs a personal access token with the ``deposit:write`` and
``deposit:actions`` scopes in ``ZENODO_TOKEN``::

    ZENODO_TOKEN=... python3 scripts/zenodo_upload.py \\
        --supplement /datam2/workspaces/spt-zenodo-2026-11-24

Use ``--dry-run`` to check the files and metadata without contacting Zenodo.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

RECORD = 25024162
API = {"zenodo": "https://zenodo.org/api", "sandbox": "https://sandbox.zenodo.org/api"}


def log(message: str) -> None:
    print(message, file=sys.stderr, flush=True)


def request(
    method: str,
    url: str,
    token: str,
    *,
    payload: dict | None = None,
    path: Path | None = None,
) -> dict | None:
    """Call the Zenodo API and return the decoded JSON answer, if any."""
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    data = None
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    handle = None
    if path is not None:
        handle = path.open("rb")
        data = handle  # streamed, not read into memory
        headers["Content-Type"] = "application/octet-stream"
        headers["Content-Length"] = str(path.stat().st_size)
    try:
        call = urllib.request.Request(url, data=data, method=method, headers=headers)
        with urllib.request.urlopen(call, timeout=3600) as response:
            body = response.read()
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")
        raise SystemExit(f"{method} {url} failed: {error.code} {detail}") from error
    finally:
        if handle is not None:
            handle.close()
    return json.loads(body) if body else None


def md5(path: Path) -> str:
    digest = hashlib.md5()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 22), b""):
            digest.update(block)
    return digest.hexdigest()


def uploads(supplement: Path) -> list[Path]:
    """README, checksums and archives named in SHA256SUMS, all present."""
    sums = supplement / "SHA256SUMS"
    names = [line.split()[1] for line in sums.read_text().splitlines() if line.strip()]
    files = [supplement / name for name in names] + [sums]
    missing = [path.name for path in files if not path.is_file()]
    if missing:
        raise SystemExit(f"Missing files in {supplement}: {', '.join(missing)}")
    return files


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--supplement", type=Path, required=True)
    parser.add_argument("--record", type=int, default=RECORD)
    parser.add_argument("--server", choices=sorted(API), default="zenodo")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)

    files = uploads(args.supplement)
    metadata = json.loads((args.supplement / "metadata.json").read_text("utf-8"))
    metadata = metadata["metadata"]
    metadata.setdefault("publication_date", date.today().isoformat())
    for path in files:
        log(f"  {path.name}: {path.stat().st_size / 1e9:.2f} GB")
    log(f"metadata: {metadata['title']} (version {metadata['version']})")
    if args.dry_run:
        log("dry run: nothing uploaded")
        return 0

    token = os.environ.get("ZENODO_TOKEN")
    if not token:
        raise SystemExit("Set ZENODO_TOKEN to a Zenodo personal access token")
    api = API[args.server]

    answer = request(
        "POST", f"{api}/deposit/depositions/{args.record}/actions/newversion", token
    )
    draft_url = answer["links"]["latest_draft"]
    draft = request("GET", draft_url, token)
    log(f"draft {draft['id']}: {draft['links']['html']}")

    for item in draft.get("files", []):
        log(f"remove previous file {item['filename']}")
        request("DELETE", f"{draft_url}/files/{item['id']}", token)

    bucket = draft["links"]["bucket"]
    for path in files:
        log(f"upload {path.name}")
        stored = request(
            "PUT", f"{bucket}/{urllib.parse.quote(path.name)}", token, path=path
        )
        checksum = (stored or {}).get("checksum", "")
        if checksum and checksum != f"md5:{md5(path)}":
            raise SystemExit(f"{path.name}: checksum mismatch ({checksum})")

    request("PUT", draft_url, token, payload={"metadata": metadata})
    log(f"draft ready, review and publish: {draft['links']['html']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
