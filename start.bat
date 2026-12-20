@echo off
rem Запуск LazyOP в обычном браузере (без сборки exe). При первом запуске откроется страница настройки токена.
cd /d "%~dp0"
py -m lazyop.server
pause
