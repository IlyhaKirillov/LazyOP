"""Точка входа для сборки LazyOP.exe (PyInstaller не умеет запускать пакет через -m)."""

from lazyop.desktop import main

if __name__ == "__main__":
    main()
