"""Build a reproducible MV3 upload from the manifest's local assets."""
import json
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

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
with ZipFile(out) as archive:
    assert archive.testzip() is None
    assert set(archive.namelist()) == files
print(out)
