#!/usr/bin/env python3
"""Локальная генерация нейтральной КДПВ 780x440 для статьи v2 (без бренда)."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).parent / "zamer-vidimosti-v-neyrosetyah-v2-cover-780x440.png"
SANS = "/System/Library/Fonts/Supplemental/Arial.ttf"
BLACK = "/System/Library/Fonts/Supplemental/Arial Black.ttf"


def f(path: str, size: int):
    return ImageFont.truetype(path, size)


im = Image.new("RGB", (780, 440), "#faf8f5")
d = ImageDraw.Draw(im)
d.rectangle([540, 0, 779, 439], fill="#ea580c")
d.rectangle([32, 292, 540, 295], fill="#ea580c")

d.text((32, 44), "ИССЛЕДОВАНИЕ / GEO", font=f(SANS, 21), fill="#18181b")
d.text((30, 118), "ПОДМЕНА", font=f(BLACK, 62), fill="#18181b")
d.text((30, 186), "СУЩНОСТИ", font=f(BLACK, 62), fill="#18181b")
d.text((32, 330), "15 прогонов · 0 ссылок · 6 чужих доменов", font=f(SANS, 22), fill="#52525b")

d.text((660, 105), "0", font=f(BLACK, 150), fill="#ffffff", anchor="mm")
d.text((660, 252), "ССЫЛОК", font=f(SANS, 18), fill="#ffffff", anchor="mm")
d.text((660, 279), "ИЗ 15", font=f(SANS, 18), fill="#ffffff", anchor="mm")

im.save(OUT)
print(OUT, im.size)
