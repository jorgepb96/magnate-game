#!/usr/bin/env python3
"""Reúne en una carpeta todo lo que sirve la app: python3 android-tv/recursos.py DESTINO"""
import hashlib, json, os, re, shutil, sys
out = sys.argv[1]; NM = 'node_modules/'
def put(src, dst):
    dst = os.path.join(out, dst); os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copyfile(src, dst)
shutil.rmtree(out, ignore_errors=True)
for d, to in (('public', ''), ('src/engine', 'engine'), ('android-tv/web', 'server')):
    for f in sorted(os.listdir(d)): put(f'{d}/{f}', os.path.join(to, f))
for f in ('rooms.js', 'protocol.js'): put(f'src/server/{f}', f'server/{f}')
for f in ('three.module.js', 'three.core.js'): put(f'{NM}three/build/{f}', f'vendor/{f}')
put(NM + '@fontsource/bungee/files/bungee-latin-400-normal.woff2', 'fonts/bungee.woff2')
put(NM + '@fontsource-variable/sofia-sans-condensed/files/sofia-sans-condensed-latin-wght-normal.woff2', 'fonts/sofia.woff2')
# El generador de QR es CommonJS: se empaqueta en un solo módulo
mods = {}
def add(path):
    if path in mods: return
    code = open(path, encoding='utf-8').read(); mods[path] = None
    def fix(m):
        r = m.group(1)
        t = os.path.normpath(os.path.join(os.path.dirname(path), r)) if r.startswith('.') else NM + r
        if os.path.isdir(t): t += '/' + json.load(open(t + '/package.json')).get('main', 'index.js')
        t = os.path.normpath(t if t.endswith('.js') else t + '.js'); add(t); return f"require('{t}')"
    mods[path] = re.sub(r"require\('([^']+)'\)", fix, code)
CORE, TAG = NM + 'qrcode/lib/core/qrcode.js', NM + 'qrcode/lib/renderer/svg-tag.js'
add(CORE); add(TAG)
with open(os.path.join(out, 'server/qr.js'), 'w', encoding='utf-8') as f:
    f.write('// Generado por recursos.py a partir de qrcode y dijkstrajs (MIT)\nconst M = {\n')
    for k, v in mods.items(): f.write(f"'{k}'(module, exports, require) {{\n{v}\n}},\n")
    f.write("};\nconst done = {};\nfunction need(k) { if (!done[k]) { done[k] = { exports: {} }; M[k](done[k], done[k].exports, need); } return done[k].exports; }\n")
    f.write(f"export const svg = (text, o) => need('{TAG}').render(need('{CORE}').create(text, o), o);\n")
h = hashlib.sha1()
for root, dirs, files in os.walk(out):
    dirs.sort()
    for f in sorted(files): h.update(open(os.path.join(root, f), 'rb').read())
open(os.path.join(out, 'version.txt'), 'w').write(h.hexdigest()[:10])
