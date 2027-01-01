# logo com o nome em contorno: fica igual em qualquer lugar, sem depender da fonte instalada (precisa de fonttools e brotli)
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
import pathlib, re
R = pathlib.Path(__file__).resolve().parent.parent
f = instantiateVariableFont(TTFont(R / 'src/fonts/gabarito.woff2'), {'wght': 700}); g = f.getGlyphSet(); cm = f.getBestCmap(); x = 0; out = []
for i, ch in enumerate('PsiCuidar'):
    n = cm[ord(ch)]; p = SVGPathPen(g, lambda v: f'{v:.0f}'); g[n].draw(p)
    out.append(f'<path transform="translate({x:.0f} 0)" fill="{"#7B68B5" if i < 3 else "#2F3F8F"}" d="{p.getCommands()}"/>'); x += g[n].width
s = 74 / f['head'].unitsPerEm; W = 132 + x * s + 4
inner = re.search(r'<svg[^>]*>(.*)</svg>', (R / 'brand/icon.svg').read_text(), re.S).group(1)
(R / 'brand/logo.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W:.0f} 120" width="{W*.5:.0f}" height="60">{inner}<g transform="translate(132 84) scale({s:.5f} -{s:.5f})">{"".join(out)}</g></svg>')
