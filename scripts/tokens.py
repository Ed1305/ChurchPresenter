# Regenerate src/renderer/src/styles/tokens.css from replica/design/tokens.json
import json
t=json.load(open('replica/design/tokens.json'))
L=['/* Generated from replica/design/tokens.json. Edit the JSON, not this file. */',':root {']
for k,v in t['color'].items(): L.append(f'  --c-{k}: {v};')
L.append(f"  --font-sans: {t['font']['sans']};"); L.append(f"  --font-mono: {t['font']['mono']};")
for k,v in t['type'].items():
    L.append(f"  --fs-{k}: {v['size']}px; --lh-{k}: {v['line']}px; --fw-{k}: {v['weight']};")
for i,v in enumerate(t['space']): L.append(f'  --space-{i}: {v}px;')
for k,v in t['radius'].items(): L.append(f'  --radius-{k}: {v}px;')
for k,v in t['shadow'].items(): L.append(f'  --shadow-{k}: {v};')
for k,v in t['motion'].items(): L.append(f'  --motion-{k}: {v};')
for k,v in t['layout'].items(): L.append(f'  --{k}: {v}px;')
L.append('  --focus-ring: 0 0 0 2px var(--c-focus);')
L.append('}')
open('src/renderer/src/styles/tokens.css','w').write('\n'.join(L)+'\n')
