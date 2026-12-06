#!/usr/bin/env python3
"""Draws the BroDrive app icons and splash images for the rider and captain apps.

Run from apps/:  python3 tools/brand_assets.py
Needs Pillow (pip install pillow). Re-run after changing colours below.

Rider:   mint tile, ink glyph   (matches brodrive.in)
Captain: ink tile, mint glyph   (dark, so drivers can tell the two apps apart)
"""
import json, os
from PIL import Image, ImageDraw

INK, MINT, BLOOM = (6, 42, 40), (94, 234, 212), (226, 54, 122)
APPS = {"rider": {"tile": MINT, "glyph": INK}, "captain": {"tile": INK, "glyph": MINT}}
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SS = 4  # supersampling


def glyph(d, s, ox, oy, colour):
    """The 'b' mark in a 100-unit box: stem, ring and a bloom dot. s = pixels per unit."""
    u = lambda v: v * s
    d.rounded_rectangle([ox + u(26), oy + u(18), ox + u(39), oy + u(80)], radius=u(6.5), fill=colour)
    cx, cy, r, w = ox + u(54), oy + u(58), u(17), u(12.5)
    d.ellipse([cx - r - w / 2, cy - r - w / 2, cx + r + w / 2, cy + r + w / 2], fill=colour)
    d.ellipse([cx - r + w / 2, cy - r + w / 2, cx + r - w / 2, cy + r - w / 2], fill=None)
    return cx, cy, r, w


def draw(size, tile, fg, rounded=False, transparent=False, scale=1.0):
    big = size * SS
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0) if (rounded or transparent) else tile + (255,))
    d = ImageDraw.Draw(img)
    if rounded:
        d.rounded_rectangle([0, 0, big - 1, big - 1], radius=big * 0.28, fill=tile)
    s = big / 100 * scale
    off = (big - 100 * s) / 2
    cx, cy, r, w = glyph(d, s, off, off, fg)
    # punch the ring hole with the background, then the dot
    hole = r - w / 2
    hole_fill = (0, 0, 0, 0) if transparent else tile + (255,)
    d.ellipse([cx - hole, cy - hole, cx + hole, cy + hole], fill=hole_fill)
    d.ellipse([cx - 6 * s, cy - 6 * s, cx + 6 * s, cy + 6 * s], fill=BLOOM)
    return img.resize((size, size), Image.LANCZOS)


def save(img, path, rgb=False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    (img.convert("RGB") if rgb else img).save(path, optimize=True)


def hexcol(c):
    return "#%02X%02X%02X" % c


for app, c in APPS.items():
    root = os.path.join(HERE, "mobile", app)
    tile, fg = c["tile"], c["glyph"]
    # Android: legacy round-square icon, adaptive icon (foreground + colour), splash
    res = os.path.join(root, "android/app/src/main/res")
    for dpi, px in {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}.items():
        save(draw(px, tile, fg, rounded=True), f"{res}/mipmap-{dpi}/ic_launcher.png")
        fpx = px * 108 // 48
        save(draw(fpx, tile, fg, transparent=True, scale=0.78), f"{res}/mipmap-{dpi}/ic_launcher_foreground.png")
        save(draw(px * 2, tile, fg, transparent=True, scale=1.0), f"{res}/drawable-{dpi}/splash_mark.png")
    os.makedirs(f"{res}/mipmap-anydpi-v26", exist_ok=True)
    open(f"{res}/mipmap-anydpi-v26/ic_launcher.xml", "w").write(
        '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '    <background android:drawable="@color/brand_tile"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n'
        '    <monochrome android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n')
    os.makedirs(f"{res}/values", exist_ok=True)
    open(f"{res}/values/colors.xml", "w").write(
        f'<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="brand_tile">{hexcol(tile)}</color>\n</resources>\n')
    splash = ('<?xml version="1.0" encoding="utf-8"?>\n<!-- Launch screen: brand colour with the mark in the middle (made by tools/brand_assets.py) -->\n'
              '<layer-list xmlns:android="http://schemas.android.com/apk/res/android">\n    <item android:drawable="@color/brand_tile" />\n'
              '    <item><bitmap android:gravity="center" android:src="@drawable/splash_mark" /></item>\n</layer-list>\n')
    for folder in ("drawable", "drawable-v21"):
        open(f"{res}/{folder}/launch_background.xml", "w").write(splash)
    os.makedirs(f"{res}/values-v31", exist_ok=True)
    open(f"{res}/values-v31/styles.xml", "w").write(
        '<?xml version="1.0" encoding="utf-8"?>\n<!-- Android 12+ system splash: brand colour and the adaptive icon -->\n<resources>\n'
        '    <style name="LaunchTheme" parent="@android:style/Theme.Light.NoTitleBar">\n'
        '        <item name="android:windowSplashScreenBackground">@color/brand_tile</item>\n'
        '        <item name="android:windowSplashScreenAnimatedIcon">@mipmap/ic_launcher_foreground</item>\n'
        '        <item name="android:windowSplashScreenIconBackgroundColor">@color/brand_tile</item>\n'
        '    </style>\n    <style name="NormalTheme" parent="@android:style/Theme.Light.NoTitleBar">\n'
        '        <item name="android:windowBackground">?android:colorBackground</item>\n    </style>\n</resources>\n')

    # iOS: square, no transparency (App Store rejects alpha); iOS rounds the corners itself
    ios = os.path.join(root, "ios/Runner/Assets.xcassets")
    meta = json.load(open(f"{ios}/AppIcon.appiconset/Contents.json"))
    for im in meta["images"]:
        pt = float(im["size"].split("x")[0]); px = round(pt * int(im["scale"][0]))
        save(draw(px, tile, fg), f"{ios}/AppIcon.appiconset/{im['filename']}", rgb=True)
    for name, k in (("LaunchImage.png", 1), ("LaunchImage@2x.png", 2), ("LaunchImage@3x.png", 3)):
        save(draw(120 * k, tile, fg, transparent=True), f"{ios}/LaunchImage.imageset/{name}")
    sb = f"{root}/ios/Runner/Base.lproj/LaunchScreen.storyboard"
    s = open(sb).read()
    r, g, b = (v / 255 for v in tile)
    import re
    s = re.sub(r'<color key="backgroundColor" red="[^"]*" green="[^"]*" blue="[^"]*"',
               f'<color key="backgroundColor" red="{r:.4f}" green="{g:.4f}" blue="{b:.4f}"', s)
    open(sb, "w").write(s)

    # Web (test builds / PWA)
    web = os.path.join(root, "web")
    save(draw(32, tile, fg, rounded=True), f"{web}/favicon.png")
    for px in (192, 512):
        save(draw(px, tile, fg, rounded=True), f"{web}/icons/Icon-{px}.png")
        save(draw(px, tile, fg, scale=0.8), f"{web}/icons/Icon-maskable-{px}.png", rgb=True)
    print(app, "done")
