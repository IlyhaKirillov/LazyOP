# Сборка dist\LazyOP.exe. Запуск из корня проекта:  powershell -ExecutionPolicy Bypass -File build.ps1
# Пакеты для сборки ставятся в отдельное окружение .build-venv и в сам проект не попадают.

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$py = ".\.build-venv\Scripts\python.exe"
if (-not (Test-Path $py)) {
    Write-Host "Создаю окружение для сборки .build-venv"
    py -m venv .build-venv
}
# Версии зафиксированы: с ними сборка проверена.
& $py -m pip install --disable-pip-version-check -q "pywebview==6.2.1" "pyinstaller==6.22.3" "pillow==13.0.0"
if ($LASTEXITCODE -ne 0) { throw "pip install завершился с ошибкой" }

# Тесты парсера перед сборкой
& $py -m unittest discover -s tests
if ($LASTEXITCODE -ne 0) { throw "тесты не прошли, exe не собран" }

# Иконка exe (делается tools\make_assets.py ico <вариант>)
$iconArgs = @()
if (Test-Path lazyop\static\img\app.ico) { $iconArgs = @("--icon", "lazyop\static\img\app.ico") }

& $py -m PyInstaller --noconfirm --clean --onefile --windowed `
    --name LazyOP @iconArgs `
    --add-data "lazyop\static;lazyop\static" --add-data "CHANGELOG.md;." `
    --distpath dist --workpath build `
    run_desktop.py
if ($LASTEXITCODE -ne 0) { throw "PyInstaller завершился с ошибкой" }

# Промежуточные файлы сборки не нужны
Remove-Item -Recurse -Force build, LazyOP.spec -ErrorAction SilentlyContinue

$exe = Get-Item dist\LazyOP.exe
Write-Host ("Готово: {0} ({1:N1} МБ)" -f $exe.FullName, ($exe.Length / 1MB))

# Архив для Linux: код программы и скрипт установки, Linux для сборки не нужен
& $py tools\make_linux.py
if ($LASTEXITCODE -ne 0) { throw "архив для Linux не собран" }

# Установщик для коллег (нужен Inno Setup 6: https://jrsoftware.org/isinfo.php)
$version = ([regex]::Match((Get-Content lazyop\__init__.py -Raw), 'APP_VERSION\s*=\s*"([^"]+)"')).Groups[1].Value
$iscc = @("$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe",
          "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
          "$env:ProgramFiles\Inno Setup 6\ISCC.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($iscc) {
    & $iscc /Q "/DAppVersion=$version" installer\LazyOP.iss
    if ($LASTEXITCODE -ne 0) { throw "Inno Setup завершился с ошибкой" }
    $setup = Get-Item "dist\LazyOP-Setup-$version.exe"
    Write-Host ("Установщик: {0} ({1:N1} МБ)" -f $setup.FullName, ($setup.Length / 1MB))
} else {
    Write-Host "Inno Setup 6 не найден: установщик не собран, есть только dist\LazyOP.exe"
}
