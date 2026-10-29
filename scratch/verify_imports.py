import os, re

missing = []
for root, _, files in os.walk('src'):
    for f in files:
        if f.endswith('.ts') or f.endswith('.tsx'):
            full_path = os.path.join(root, f)
            with open(full_path, 'r', encoding='utf-8') as fh:
                content = fh.read()
            for line in content.splitlines():
                m = re.search(r'from [\'"](\.[^\'"]+)[\'"]', line)
                if m:
                    rel_import = m.group(1)
                    dir_path = os.path.dirname(full_path)
                    resolved = os.path.normpath(os.path.join(dir_path, rel_import))
                    candidates = [
                        resolved,
                        resolved + '.ts',
                        resolved + '.tsx',
                        resolved + '.js',
                        os.path.join(resolved, 'index.ts'),
                        os.path.join(resolved, 'index.tsx'),
                        os.path.join(resolved, 'index.js')
                    ]
                    if not any(os.path.exists(c) for c in candidates):
                        missing.append((full_path, line.strip(), rel_import))

print(f"Total unresolved local imports: {len(missing)}")
for p, l, r in missing:
    print(f"  {p}: {l} -> {r}")
