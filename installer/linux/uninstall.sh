#!/usr/bin/env bash
# Удаление LazyOP. Про токен и настройки спрашивает отдельно.
set -u
ROOT="${HOME:?}/.local/share/LazyOP"

printf 'Удалить LazyOP? [д/Н] '
read -r a
case "$a" in д|Д|да|Да|y|Y|yes) ;; *) echo "Ничего не удалено."; exit 0 ;; esac
rm -f "$HOME/.local/bin/lazyop" "$HOME/.local/share/applications/lazyop.desktop"
rm -rf "${ROOT:?}/app" "${ROOT:?}/venv"

printf 'Удалить и токен с настройками? [д/Н] '
read -r a
case "$a" in
  д|Д|да|Да|y|Y|yes) rm -rf "${ROOT:?}/data"; rmdir "$ROOT" 2>/dev/null; echo "LazyOP удалён полностью." ;;
  *) echo "LazyOP удалён. Настройки остались в $ROOT/data" ;;
esac
