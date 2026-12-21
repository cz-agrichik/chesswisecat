"""tools/subset-font.py — the site's font (M PLUS Rounded 1c, Google Fonts, OFL without a Reserved Font Name) for the
Android app: the weights the site uses (400, 500, 700, 800, 900), cut to the app's alphabets — Latin (Uzbek ʻ too),
Cyrillic (Kazakh too), punctuation, arrows and the like — so each file is small instead of ~3.4 MB of Japanese.
    pip install fonttools
    python tools/subset-font.py <folder with MPLUSRounded1c_400Regular.ttf …>
→ android/app/src/main/res/font/mplus_rounded_{400,500,700,800,900}.ttf (and the licence: assets/licenses/OFL-MPLUSRounded1c.txt
by hand from the font's OFL.txt). The TTF files: Google Fonts, or the npm package @expo-google-fonts/m-plus-rounded-1c."""
import os, sys
from fontTools import subset

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'android', 'app', 'src', 'main', 'res', 'font')
WEIGHTS = {400: 'Regular', 500: 'Medium', 700: 'Bold', 800: 'ExtraBold', 900: 'Black'}
# the app's languages are ru, kk, uz (docs/ANDROID.md): Latin with Latin-1 and Extended-A (Uzbek oʻ gʻ: ʻ — U+02BB),
# Cyrillic with the Kazakh letters, punctuation, №, arrows; anything else (a name typed in another script, emoji) —
# Android's fallback fonts, letter by letter
UNICODES = ('U+0000-017F,U+0218-021B,U+02B0-02FF,U+0300-036F,U+0400-04FF,U+2000-206F,U+20A0-20BF,U+2116,U+2122,'
            'U+2190-2193,U+2212,U+2605,U+2713')

def main(src):
    for w, name in WEIGHTS.items():
        f = os.path.join(src, f'MPLUSRounded1c_{w}{name}.ttf')
        if not os.path.exists(f):
            f = os.path.join(src, f'{w}{name}', f'MPLUSRounded1c_{w}{name}.ttf')   # the npm package's layout
        out = os.path.join(OUT, f'mplus_rounded_{w}.ttf')
        subset.main([f, f'--unicodes={UNICODES}', '--layout-features=*', '--no-hinting', f'--output-file={out}'])
        print(f'{os.path.relpath(out, ROOT)}: {os.path.getsize(out) // 1024} KB')

if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '.')
