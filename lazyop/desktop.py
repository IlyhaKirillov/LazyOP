"""LazyOP в собственном окне (без браузера). Используется для сборки exe.

Локальный сервер работает в фоновом потоке, окно pywebview (движок Edge WebView2,
встроен в Windows 11) показывает тот же интерфейс. Закрыли окно — программа завершилась.
"""

import os
import sys
import threading

import webview

from .server import STATIC, UPDATER, app_dir, start_server


def main():
    server, url, _cfg = start_server()
    threading.Thread(target=server.serve_forever, daemon=True).start()

    # Ссылки на задачи (target=_blank) открываем в обычном браузере.
    webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True
    window = webview.create_window("LazyOP", url, width=1180, height=800, min_size=(720, 520))
    # Обновление одной кнопкой: LazyOP закрывает себя сам, дальше работает установщик и открывает новую версию
    # с ключом --updated (или прежнюю с --update-failed).
    def close():
        threading.Timer(8, os._exit, (0,)).start()   # окно не закрылось само — выходим принудительно
        window.destroy()
    UPDATER.quit = close
    if "--updated" in sys.argv:
        UPDATER.after = {"state": "updated"}
    elif "--update-failed" in sys.argv:
        UPDATER.after = {"state": "failed", "log": str(UPDATER.folder / "install.log")}
    UPDATER.watch()
    # private_mode=False и своя папка: чтобы черновик и выбранный проект сохранялись между запусками.
    icon = STATIC / "img" / ("app.ico" if sys.platform == "win32" else "app.png")   # иконка в заголовке окна и на панели задач
    webview.start(private_mode=False, storage_path=str(app_dir() / "lazyop_data"),
                  icon=str(icon) if icon.exists() else None)
    server.shutdown()


if __name__ == "__main__":
    main()
