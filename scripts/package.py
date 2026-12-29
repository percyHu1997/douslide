"""Build a reproducible MV3 upload from the manifest's local assets."""
import argparse
import hashlib
import json
import shutil
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

parser = argparse.ArgumentParser(description=__doc__)
mode = parser.add_mutually_exclusive_group()
mode.add_argument("--sync-site", action="store_true", help="Copy the verified build to docs")
mode.add_argument("--check-site", action="store_true", help="Check the Pages ZIP against source")
args = parser.parse_args()

root = Path(__file__).resolve().parents[1]
src = root / "extension"
manifest = json.loads((src / "manifest.json").read_text(encoding="utf-8"))
files = {"manifest.json", manifest["background"]["service_worker"], *manifest["icons"].values()}
for group in manifest["content_scripts"]:
    files.update(group["js"])
    files.update(group.get("css", []))
out = root / "dist" / f'douslide-{manifest["version"]}.zip'
out.parent.mkdir(exist_ok=True)
with ZipFile(out, "w") as archive:
    for name in sorted(files):
        info = ZipInfo(name)
        info.external_attr = 0o100644 << 16
        archive.writestr(info, (src / name).read_bytes(), compress_type=ZIP_DEFLATED)


def check_package(package):
    # Different zlib versions can produce different bytes for identical files.
    with ZipFile(package) as archive:
        if sorted(archive.namelist()) != sorted(files):
            raise SystemExit(f"{package} file list differs from manifest")
        for name in sorted(files):
            if archive.read(name) != (src / name).read_bytes():
                raise SystemExit(f"{package} is out of date: {name}")


check_package(out)
site = root / "docs" / "douslide.zip"
if args.sync_site:
    shutil.copyfile(out, site)
if args.check_site or args.sync_site:
    check_package(site)
    metadata = site.with_name("downloads.json")
    downloads = {
        "version": manifest["version"],
        "sha256": {
            file.name: hashlib.sha256(file.read_bytes()).hexdigest()
            for file in (site, site.with_name("douslide.user.js"))
        },
    }
    if args.sync_site:
        metadata.write_text(json.dumps(downloads, indent=2) + "\n", encoding="utf-8")
    if json.loads(metadata.read_text(encoding="utf-8")) != downloads:
        raise SystemExit("Download metadata is out of date. Run package.py --sync-site.")
print(out)
