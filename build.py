# Builds index.html: one page with the app and device models inlined; three.js r160 from jsDelivr.
import re, pathlib
root = pathlib.Path(__file__).parent
html = (root / 'src/app.html').read_text()
dev = (root / 'src/devices.js').read_text().replace('export const ', 'const ').replace('export function ', 'function ')
app = (root / 'src/app.js').read_text()
imp = '''<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/"}}</script>'''
js = f'{imp}\n<script type="module">\n// ---- devices.js ----\n{dev}\n// ---- app.js ----\n{app}\n</script>'
out = html.replace('<!--SCRIPTS-->', js)
(root / 'index.html').write_text(out)
print('index.html', len(out), 'bytes')
