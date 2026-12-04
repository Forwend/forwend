#!/usr/bin/env python3
"""Check navigation, canonical decision IDs, cited IDs, check names, staging variables and sentence length in agent instructions."""
import json
from pathlib import Path
import re
import subprocess
import sys

root = Path(__file__).resolve().parent.parent
files = [root / 'AGENTS.md', root / 'PLAN.md', *root.glob('apps/*/AGENTS.md'),
         *root.glob('packages/*/AGENTS.md'), *root.glob('docs/**/*.md')]
errors = []
ids = {}
project = (root / 'docs/PROJECT.md').read_text().splitlines()
defined = {m[1] for line in project if (m := re.match(r'\| ([RDQA]-\d+) \|', line))}
checks = {check['id'] for check in json.loads((root / 'docs/config.json').read_text())['checks']}
CITED = re.compile(r'\b[RDQA]-\d+\b')
for path in files:
    if 'runs' in path.relative_to(root).parts:
        continue
    for number, line in enumerate(path.read_text().splitlines(), 1):
        for target in re.findall(r'\[[^\]]*\]\(([^)]+)\)', line):
            target = target.split('#')[0]
            if target and '://' not in target and not target.startswith('mailto:') and not (path.parent / target).exists():
                errors.append(f'{path.relative_to(root)}:{number}: missing {target}')
        match = re.match(r'\| (D-\d+) \|', line)
        if match:
            ident = match[1]
            if ident in ids:
                errors.append(f'{path.relative_to(root)}:{number}: duplicate {ident} (already in {ids[ident]})')
            if path != root / 'docs/PROJECT.md':
                errors.append(f'{path.relative_to(root)}:{number}: decisions belong in docs/PROJECT.md')
            ids[ident] = str(path.relative_to(root))
        for ident in CITED.findall(line):
            if ident not in defined:
                errors.append(f'{path.relative_to(root)}:{number}: {ident} is not defined in docs/PROJECT.md')
for task in json.loads((root / 'docs/tasks.json').read_text())['tasks']:
    for ident in task.get('refs') or []:
        if CITED.fullmatch(ident) and ident not in defined:
            errors.append(f'docs/tasks.json: {task["id"]} refs {ident}, which docs/PROJECT.md does not define')
SECTIONS = {'R': '## Requirements', 'D': '## Decisions', 'A': '## Assumptions', 'Q': '## Open questions'}
section = None
for number, line in enumerate(project, 1):
    section = line.strip() if line.startswith('## ') else section
    if (row := re.match(r'\| ([RDQA])-\d+ \|', line)) and section != SECTIONS[row[1]]:
        errors.append(f'docs/PROJECT.md:{number}: a {row[1]}- row belongs under {SECTIONS[row[1]]}')
    if re.match(r'\| R-\d+ \|', line):
        named = re.sub(r'\([^)]*\)', '', line.split(' | ')[3]).split('manual')[0]  # notes in (), free text after manual
        for name in named.split(','):
            if name.strip() and name.strip() not in checks:
                errors.append(f'docs/PROJECT.md:{number}: check {name.strip()!r} is not in docs/config.json')
# Dokploy passes only what the Compose file names, so a staging variable missing there never reaches its service.
environment = (root / 'docs/staging.md').read_text().split('\n## Environment\n', 1)[1].split('\n## ', 1)[0]
documented = {name for row in environment.splitlines() if row.startswith('| `')
              for name in re.findall(r'`([A-Z][A-Z0-9_]+)`', row.split('|')[1])}
composed = set(re.findall(r'\$\{([A-Z][A-Z0-9_]+)', (root / 'infra/docker-compose.yml').read_text()))
for name in sorted(documented - composed):
    errors.append(f'docs/staging.md: {name} is in the Environment table, but infra/docker-compose.yml never reads it')
for name in sorted(composed - documented):
    errors.append(f'infra/docker-compose.yml: {name} is missing from the Environment table in docs/staging.md')
# D-84 in the files every agent reads: prose sentences of at most 25 words (tables and code blocks excluded).
instructions = [root / 'AGENTS.md', *root.glob('apps/*/AGENTS.md'), *root.glob('packages/*/AGENTS.md'),
                *root.glob('docs/*/rules.md'), *root.glob('docs/web/structure.md')]
for path in instructions:
    text = re.sub(r'```.*?```', '', path.read_text(), flags=re.S)
    item = []
    for line in text.splitlines() + ['']:
        starts = not line.strip() or line.lstrip().startswith(('|', '#')) or re.match(r'\s*([-*]|\d+\.)\s', line)
        if starts:
            for sentence in re.split(r'(?<=[.!?:;])\s+(?=[A-Z`(\[])', ' '.join(item)):
                if len(sentence.split()) > 25:
                    errors.append(f'{path.relative_to(root)}: over 25 words (D-84): {sentence[:60]}...')
            item = [] if not line.strip() or line.lstrip().startswith(('|', '#')) else [re.sub(r'^\s*([-*]|\d+\.)\s+', '', line)]
        else:
            item.append(line.strip())
# An edited requirement may still be stated the old way where it is cited: list those files, without failing.
git = lambda *args: subprocess.run(['git', *args], cwd=root, capture_output=True, text=True).stdout
edited = {m[1] for line in git('diff', 'HEAD', '--', 'docs/PROJECT.md').splitlines()
          if (m := re.match(r'[-+]\| (R-\d+) \|', line))}
touched = set(git('diff', 'HEAD', '--name-only').split()) | set(git('ls-files', '--others', '--exclude-standard').split())
for ident in sorted(edited):
    cited = [p for p in git('ls-files').split() if p not in touched and p != 'docs/tasks.json'
             and not p.startswith(('docs/archive/', 'docs/runs/')) and (root / p).is_file()
             and not (root / p).is_symlink()
             and re.search(rf'\b{ident}\b', (root / p).read_text(errors='ignore'))]
    if cited:
        print(f'note: {ident} changed; check these unchanged files that cite it: {", ".join(cited)}')
for error in errors:
    print(error)
print(f'docs-check: {len(errors)} errors')
sys.exit(bool(errors))
