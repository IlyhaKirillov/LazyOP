#!/usr/bin/env bash
# Установка LazyOP в Linux для текущего пользователя. Запуск из распакованной папки: bash install.sh
# Повторный запуск из архива новой версии обновляет программу, токен и настройки остаются.
set -u

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="${HOME:?}/.local/share/LazyOP"
APP="$ROOT/app"
VENV="$ROOT/venv"
DATA="$ROOT/data"
BIN="$HOME/.local/bin"
MENU="$HOME/.local/share/applications"

say()  { printf '\n\033[1;33m%s\033[0m\n' "$*"; }
warn() { printf '\033[1;31m%s\033[0m\n' "$*"; }
die()  { echo; warn "Установка остановлена: $*"; exit 1; }

[ "$(id -u)" -ne 0 ] || die "запустите без sudo, просто: bash install.sh"
[ -f "$HERE/run_linux.py" ] && [ -d "$HERE/lazyop" ] || die "рядом нет файлов программы. Сначала распакуйте архив целиком."
VERSION="$(sed -n 's/^APP_VERSION *= *"\([^"]*\)".*/\1/p' "$HERE/lazyop/__init__.py")"
say "Устанавливаю LazyOP $VERSION"

# ---------- 1. системные пакеты ----------
say "Шаг 1 из 3. Системные пакеты"
echo "Если появится строка с просьбой ввести пароль ([sudo] password / пароль), введите пароль от компьютера"
echo "и нажмите Enter. Пока вы печатаете, на экране ничего не видно, так и должно быть."
echo
if command -v apt-get >/dev/null; then
  sudo apt-get update || warn "Список пакетов обновился не полностью, продолжаю."
  sudo apt-get install -y python3 python3-venv python3-gi python3-gi-cairo gir1.2-gtk-3.0 gir1.2-webkit2-4.1
elif command -v dnf >/dev/null; then
  sudo dnf install -y python3 python3-gobject gtk3 webkit2gtk4.1
elif command -v pacman >/dev/null; then
  sudo pacman -S --needed --noconfirm python python-gobject gtk3 webkit2gtk-4.1
else
  false
fi || warn "Не все системные пакеты поставились. Продолжаю: без них LazyOP откроется в браузере."

command -v python3 >/dev/null || die "не найден Python 3."
python3 -c 'import sys; sys.exit(sys.version_info < (3, 10))' ||
  die "нужен Python 3.10 или новее (Ubuntu 22.04 и новее), а здесь $(python3 -V 2>&1)."

# ---------- 2. программа ----------
say "Шаг 2 из 3. Программа"
mkdir -p "$ROOT" "$BIN" "$MENU" || die "не удалось создать папки в $HOME/.local"
mkdir -p "$DATA" && chmod 700 "$DATA" || die "не удалось создать папку настроек $DATA"
rm -rf "${ROOT:?}/app.new"
mkdir "$ROOT/app.new" &&
  cp -R "$HERE/lazyop" "$HERE/run_linux.py" "$HERE/CHANGELOG.md" "$HERE/uninstall.sh" "$ROOT/app.new/" ||
  die "не удалось скопировать файлы программы"
rm -rf "${ROOT:?}/app"
mv "$ROOT/app.new" "$APP" || die "не удалось заменить файлы программы"

# Своё окно — пакет pywebview в отдельной папке, системный Python не трогаем
PY="$VENV/bin/python"
if ! "$PY" -c 'import webview' 2>/dev/null; then
  rm -rf "${ROOT:?}/venv"
  python3 -m venv --system-site-packages "$VENV" &&
    "$PY" -m pip install --disable-pip-version-check --quiet "pywebview==6.2.1" ||
    warn "Пакет для окна не поставился (нет интернета?). LazyOP откроется в браузере."
fi
[ -x "$PY" ] || PY="$(command -v python3)"

# ---------- 3. команда и значок ----------
say "Шаг 3 из 3. Значок в меню приложений"
cat > "$BIN/lazyop" <<RUN || die "не удалось создать команду $BIN/lazyop"
#!/usr/bin/env bash
# Создан установщиком LazyOP
export LAZYOP_HOME="$DATA"
[ -t 1 ] || exec >"$DATA/lazyop.log" 2>&1
exec "$PY" "$APP/run_linux.py" "\$@"
RUN
chmod 755 "$BIN/lazyop"
cat > "$MENU/lazyop.desktop" <<DESK || die "не удалось создать значок"
[Desktop Entry]
Type=Application
Name=LazyOP
Comment=Задачи OpenProject
Exec="$BIN/lazyop"
Icon=$APP/lazyop/static/img/app.png
Terminal=false
Categories=Office;ProjectManagement;
StartupWMClass=lazyop
DESK
command -v update-desktop-database >/dev/null && update-desktop-database "$MENU" 2>/dev/null

say "Готово! LazyOP $VERSION установлен."
echo "Откройте меню приложений (клавиша Win), наберите LazyOP и нажмите на значок."
echo "Если LazyOP был открыт во время установки, закройте его и откройте снова."
echo "Удалить программу: bash \"$APP/uninstall.sh\""
