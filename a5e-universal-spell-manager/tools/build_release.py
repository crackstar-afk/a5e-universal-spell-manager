#!/usr/bin/env python3
"""Build a self-contained Foundry release without publishing or modifying source."""
import argparse
import json
import os
from pathlib import Path
import re
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PACKAGE_FILES = (
    "register.js",
    "scripts/engine.mjs",
    "scripts/manager.mjs",
    "scripts/manager.css",
    "README.md",
    "LICENSE",
    "CHANGELOG.md",
)
REPOSITORY_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9_.-]+")
VERSION_RE = re.compile(r"(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repository", default=os.environ.get("GITHUB_REPOSITORY"),
                        help="Actual GitHub OWNER/REPO (defaults to GITHUB_REPOSITORY)")
    parser.add_argument("--output", type=Path, default=ROOT / "dist")
    args = parser.parse_args()
    repo = args.repository or ""
    if not REPOSITORY_RE.fullmatch(repo) or repo.lower() == "your-username/your-repository":
        parser.error("Provide your actual GitHub repository as OWNER/REPO")
    manifest = json.loads((ROOT / "module.json").read_text(encoding="utf-8"))
    module_id = manifest.get("id")
    if module_id != "a5e-universal-spell-manager":
        parser.error("Unexpected module ID; review packaging when changing the ID for an independent fork")
    version = manifest.get("version", "")
    if not isinstance(version, str) or not VERSION_RE.fullmatch(version):
        parser.error("module.json version must be a normal X.Y.Z version")
    tag = f"v{version}"
    base = f"https://github.com/{repo}"
    manifest.update({
        "url": base,
        "manifest": f"{base}/releases/latest/download/module.json",
        "download": f"{base}/releases/download/{tag}/module.zip",
        "bugs": f"{base}/issues",
        "license": "LICENSE",
        "readme": "README.md",
        "changelog": "CHANGELOG.md",
    })

    # Match the version's changelog entry; do not package accidental source files.
    changes = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
    entry = re.search(
        rf"^## {re.escape(version)}(?:[ \t]+[^\n]*)?\n(.*?)(?=^## |\Z)",
        changes, re.MULTILINE | re.DOTALL,
    )
    if not entry or not entry.group(1).strip():
        parser.error(f"CHANGELOG.md needs a non-empty '## {version}' entry")
    files = {}
    for name in PACKAGE_FILES:
        path = ROOT / name
        if not path.is_file():
            parser.error(f"Missing release file: {name}")
        files[name] = path.read_bytes()

    for path in manifest.get("esmodules", []) + manifest.get("styles", []):
        if path not in files:
            parser.error(f"Manifest runtime file not in release allowlist: {path}")
    for path in (manifest["license"], manifest["readme"], manifest["changelog"]):
        if path not in files:
            parser.error(f"Manifest document not in release allowlist: {path}")

    manifest_bytes = (json.dumps(manifest, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
    output = args.output.resolve()
    if output == ROOT:
        parser.error("Output must be a separate directory, not the repository root")
    output.mkdir(parents=True, exist_ok=True)
    (output / "module.json").write_bytes(manifest_bytes)

    # A single named top-level module folder permits ordinary manual extraction.
    archive = output / "module.zip"
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        z.writestr(f"{module_id}/module.json", manifest_bytes)
        for name, data in files.items():
            z.writestr(f"{module_id}/{name}", data)
    with zipfile.ZipFile(archive) as z:
        assert z.testzip() is None
        assert set(z.namelist()) == {f"{module_id}/{n}" for n in ("module.json", *files)}
        assert z.read(f"{module_id}/module.json") == (output / "module.json").read_bytes()

    notes = f"""# A5E Universal Spell Manager {tag} — Experimental

Early community playtest release for Foundry VTT 14 and Level Up: Advanced 5E. Free and open source (MIT). Back up your world and test with a duplicate actor before relying on this in an ongoing campaign.

## Installation

Copy this stable manifest URL into Foundry's Install Module dialog:

```text
{manifest['manifest']}
```

For the manifest asset associated with this particular version:
`{base}/releases/download/{tag}/module.json`

For manual installation, extract the attached `module.zip` into `Data/modules`. Enable A5E Universal Spell Manager in your A5E world, then select Spell Manager from an owned caster's sheet header.

## What's included

{entry.group(1).strip()}

Please report issues via {manifest['bugs']} with your exact Foundry build, A5E system version, casting mode, reproduction steps and a redacted console error if relevant. See the [README]({base}) for limitations and documentation.
"""
    (output / "release-notes.md").write_text(notes, encoding="utf-8")
    print(f"Built {tag} for {repo}:")
    print(f"  {output / 'module.json'}")
    print(f"  {archive}")
    print(f"  {output / 'release-notes.md'}")
    print(f"  Stable manifest: {manifest['manifest']}")


if __name__ == "__main__":
    main()
