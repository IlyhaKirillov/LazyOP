"""Архив для Linux: dist/LazyOP-<версия>-linux.tar.gz. Собирается и в Windows, вызывает build.ps1.

Переводы строк в скриптах — LF, права на запуск проставляются явно: в Windows их нет.
"""

import gzip
import io
import re
import sys
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEXT = {".py", ".sh", ".txt", ".md", ".html", ".css", ".js", ".svg"}


def version():
    return re.search(r'APP_VERSION\s*=\s*"([^"]+)"', (ROOT / "lazyop/__init__.py").read_text(encoding="utf-8")).group(1)


def sources():
    """Пары (имя в архиве, файл). Только нужное программе: ни config.json, ни данных, ни кэша Python."""
    yield "run_linux.py", ROOT / "run_linux.py"
    yield "CHANGELOG.md", ROOT / "CHANGELOG.md"
    for n in ("install.sh", "uninstall.sh", "УСТАНОВКА.txt"):
        yield n, ROOT / "installer/linux" / n
    for f in sorted((ROOT / "lazyop").rglob("*")):
        rel = f.relative_to(ROOT)
        if f.is_file() and "__pycache__" not in rel.parts and (f.suffix == ".py" or "static" in rel.parts):
            yield rel.as_posix(), f


def build(out_dir):
    ver = version()
    top, out = f"LazyOP-{ver}-linux", Path(out_dir) / f"LazyOP-{ver}-linux.tar.gz"
    out.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(out, "wb") as gz, tarfile.open(fileobj=gz, mode="w", format=tarfile.PAX_FORMAT) as tar:
        for name, path in sources():
            data = path.read_bytes()
            if path.suffix in TEXT:
                data = data.replace(b"\r\n", b"\n")
            if path.name == "УСТАНОВКА.txt":
                data = data.replace(b"@VERSION@", ver.encode())
                (out.parent / f"Установка LazyOP {ver} в Linux.txt").write_bytes(data)   # читать до распаковки
            info = tarfile.TarInfo(f"{top}/{name}")
            info.size, info.mtime = len(data), int(path.stat().st_mtime)
            info.mode = 0o755 if path.suffix == ".sh" else 0o644
            tar.addfile(info, io.BytesIO(data))
    return out


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    f = build(sys.argv[1] if len(sys.argv) > 1 else ROOT / "dist")
    print(f"Архив для Linux: {f} ({f.stat().st_size / 1048576:.1f} МБ)")
