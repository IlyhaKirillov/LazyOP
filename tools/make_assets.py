"""Генерация картинок для LazyOP из исходников стиля BRT (папка style/).

Запуск (нужен Pillow, он стоит в .build-venv):
    .build-venv\\Scripts\\python.exe tools\\make_assets.py logo
    .build-venv\\Scripts\\python.exe tools\\make_assets.py icons      # варианты иконки -> icons/
    .build-venv\\Scripts\\python.exe tools\\make_assets.py ico A      # выбранный вариант -> lazyop/static/img/app.ico

Исходники не меняются: шаблон .potx открывается как zip только на чтение.
"""

import io
import sys
import zipfile
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
STYLE = ROOT / "style"
IMG_OUT = ROOT / "lazyop" / "static" / "img"
ICONS_OUT = ROOT / "icons"

# Цвета, снятые с фонов шаблона презентаций BRT
BRT_ORANGE = (245, 168, 54)
BRT_BLUE = (24, 99, 159)
BRT_BLUE_LIGHT = (66, 145, 208)

# Фото для иконки: style/icon.png (1763x1763), кадрирован пользователем.
# Сверху у него 111 px серой панели программы — отрезаем, берём квадрат по центру.
# Кадр: (файл, (left, top, right, bottom)).
CROPS = {
    "face": (STYLE / "icon.png", (55, 111, 1707, 1763)),
}


def potx_image(name: str) -> Image.Image:
    potx = next(STYLE.glob("*.potx"))
    with zipfile.ZipFile(potx) as z:
        return Image.open(io.BytesIO(z.read(f"ppt/media/{name}"))).convert("RGB")


def make_logo():
    """Оранжевый логотип brt с прозрачным фоном (из титульного слайда)."""
    src = potx_image("image2.jpg")             # 4096x2304, логотип слева сверху
    box = src.crop((420, 70, 1020, 370))
    # Альфа = насколько пиксель «оранжевее» белого: по синему каналу (у оранжевого он низкий).
    r, g, b = box.split()
    alpha = ImageChops.invert(b).point(lambda v: min(255, int(v * 255 / (255 - BRT_ORANGE[2]))))
    logo = Image.new("RGBA", box.size, BRT_ORANGE + (255,))
    logo.putalpha(alpha)
    logo = logo.crop(logo.getbbox())
    IMG_OUT.mkdir(parents=True, exist_ok=True)
    out = IMG_OUT / "brt-logo.png"
    logo.save(out)
    print("logo:", out, logo.size)


def _mix(t: float):
    """Цвет на отрезке синий (0) -> голубой (0.35) -> оранжевый (1)."""
    t = max(0.0, min(1.0, t))
    if t < 0.35:
        c0, c1, k = BRT_BLUE, BRT_BLUE_LIGHT, t / 0.35
    else:
        c0, c1, k = BRT_BLUE_LIGHT, BRT_ORANGE, (t - 0.35) / 0.65
    return tuple(int(c0[i] + (c1[i] - c0[i]) * k) for i in range(3))


def gradient(size: int, kind: str = "linear") -> Image.Image:
    """linear: синий слева сверху -> оранжевый справа снизу.
    conic: по кругу синий -> оранжевый -> синий (плавно, без шва)."""
    import math
    grad = Image.new("RGB", (size, size))
    px = grad.load()
    c = (size - 1) / 2
    for y in range(size):
        for x in range(size):
            if kind == "conic":
                ang = math.atan2(y - c, x - c)              # -pi..pi
                # синий сверху, по обеим сторонам плавно в оранжевый снизу
                t = (1 + math.cos(ang - math.radians(90))) / 2
            else:
                t = (x + y) / (2 * (size - 1))
            px[x, y] = _mix(t)
    return grad


def shape_mask(size: int, shape: str, inset: int = 0) -> Image.Image:
    m = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(m)
    box = (inset, inset, size - 1 - inset, size - 1 - inset)
    if shape == "circle":
        d.ellipse(box, fill=255)
    else:
        d.rounded_rectangle(box, radius=int((size - 2 * inset) * 0.22), fill=255)
    return m


def make_icon(crop: str, shape: str, grad: str = "linear", ring: float = 0.075, size: int = 512) -> Image.Image:
    """Фото в круге/скруглённом квадрате с градиентной рамкой."""
    ss = size * 2                                   # рисуем вдвое крупнее для гладких краёв
    src, box = CROPS[crop]
    photo = Image.open(src).convert("RGB").crop(box).resize((ss, ss), Image.LANCZOS)
    inset = int(ss * ring)
    frame = gradient(ss, grad)
    canvas = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    canvas.paste(frame, (0, 0), shape_mask(ss, shape))
    # тонкий тёмный зазор между рамкой и фото
    gap = shape_mask(ss, shape, inset)
    canvas.paste((12, 18, 28), (0, 0), gap)
    canvas.paste(photo, (0, 0), shape_mask(ss, shape, inset + int(ss * 0.012)))
    return canvas.resize((size, size), Image.LANCZOS)


VARIANTS = {
    # ключ: (кадр, форма, градиент, подпись)
    "A": ("face", "circle", "linear", "круг, переход по диагонали"),
    "B": ("face", "rounded", "linear", "квадрат, переход по диагонали"),
    "C": ("face", "circle", "conic", "круг, синий сверху, оранжевый снизу"),
    "D": ("face", "rounded", "conic", "квадрат, синий сверху, оранжевый снизу"),
}


def make_icons():
    from PIL import ImageFont
    ICONS_OUT.mkdir(exist_ok=True)
    font = ImageFont.truetype("segoeui.ttf", 18)
    cols, cell = 2, 440
    rows = (len(VARIANTS) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell + 30, rows * 400 + 20), (24, 28, 36))
    d = ImageDraw.Draw(sheet)
    for i, (key, (crop, shape, grad, label)) in enumerate(VARIANTS.items()):
        icon = make_icon(crop, shape, grad)
        icon.save(ICONS_OUT / f"icon_{key}.png")
        x, y = 15 + (i % cols) * cell, 15 + (i // cols) * 400
        big = icon.resize((256, 256), Image.LANCZOS)
        sheet.paste(big, (x + 30, y), big)
        d.text((x + 30, y + 266), f"{key}: {label}", fill=(230, 230, 230), font=font)
        # как будет выглядеть мелко: 48, 32 и 16 px (ярлык, панель задач, заголовок окна)
        for j, s in enumerate((48, 32, 16)):
            small = icon.resize((s, s), Image.LANCZOS)
            sheet.paste(small, (x + 40 + j * 80, y + 310 + (48 - s) // 2), small)
    sheet.save(ICONS_OUT / "icon_variants.png")
    print("icons:", ICONS_OUT)


def make_ico(key: str):
    crop, shape, grad, _ = VARIANTS[key]
    icon = make_icon(crop, shape, grad, size=256)
    IMG_OUT.mkdir(parents=True, exist_ok=True)
    icon.save(IMG_OUT / "app.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    icon.resize((64, 64), Image.LANCZOS).save(IMG_OUT / "app.png")
    print("ico:", IMG_OUT / "app.ico")
    # Картинка в правом верхнем углу установщика Inno Setup (BMP, белый фон шапки мастера)
    for size, name in ((55, "wizard-small.bmp"), (110, "wizard-small-2x.bmp")):
        bmp = Image.new("RGB", (size, size), (255, 255, 255))
        small = icon.resize((size, size), Image.LANCZOS)
        bmp.paste(small, (0, 0), small)
        bmp.save(ROOT / "installer" / name)
    print("wizard images:", ROOT / "installer")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "logo":
        make_logo()
    elif cmd == "icons":
        make_icons()
    elif cmd == "ico" and len(sys.argv) > 2:
        make_ico(sys.argv[2].upper())
    else:
        print(__doc__)
