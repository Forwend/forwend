#!/usr/bin/env python3
"""Fail on the placement, naming and import rules a script can check. Each message states its rule."""
from pathlib import Path
import re
import subprocess
import sys

# Raw <button>, <input>, <select> and <textarea>: only where the @forwend/ui-web kit has no such control.
# Add a kit component instead the second time one of these is needed.
RAW_CONTROLS = {
    'apps/web/src/features/agents/components/agent-networks.tsx',
    'apps/web/src/features/agents/components/agent-payments.tsx',
    'apps/web/src/features/onboarding/components/ready-step.tsx',  # action cards styled as its link cards
    'apps/web/src/features/onboarding/components/setup-guide.tsx',  # the title row that opens the guide
    'apps/web/src/features/pay/components/crosschain-picker.tsx',  # chain rows and the phone's Back row
    'apps/web/src/features/payments/components/payment-detail.tsx',  # tooltip trigger with a 44px hit area
    'apps/web/src/features/profiles/components/developer-mode-badge.tsx',
    'apps/web/src/features/receive/components/receive-sheet.tsx',  # tooltip trigger with a 44px hit area
    'apps/web/src/features/stores/components/store-form.tsx',  # the browser's color picker
    'apps/web/src/features/stores/components/store-logo.tsx',  # hidden file input behind Upload logo
    'apps/web/src/features/transactions/components/records-value.tsx',  # tooltip trigger with a 44px hit area
    'apps/web/src/features/transactions/components/transaction-phone-row.tsx',
    'apps/web/src/features/analytics/components/breakdown-card.tsx',  # a row that opens another profile
    'apps/web/src/features/analytics/components/phone-breakdown.tsx',  # a row that opens another profile
    'apps/web/src/features/balances/components/balances-list.tsx',  # a whole row that opens on phones
    'apps/web/src/features/invoices/components/invoice-history.tsx',  # a whole head that opens on phones
    'apps/web/src/features/stores/components/project-id.tsx',  # tooltip trigger with a 44px hit area
    'apps/web/src/shared/components/fold.tsx',  # a whole row that opens what is under it
    'apps/web/src/screens/app-shell/app-header.tsx',  # search triggers that look like a field
    'apps/web/src/screens/app-shell/command-menu.tsx',  # ARIA combobox inside its own dialog
    'apps/web/src/screens/app-shell/phone-tab-bar.tsx',  # More tab and the More sheet's profile card
    'apps/web/src/screens/docs/docs-search.tsx',  # ARIA combobox inside its own dialog
    'apps/web/src/screens/kit-directions/dawn-path-comp.tsx',
    'apps/web/src/screens/kit-directions/dusk-ledger-comp.tsx',
    'apps/web/src/screens/kit-directions/halftone-horizon-comp.tsx',
    'apps/web/src/screens/kit-directions/image-comp.tsx',
    'apps/web/src/screens/landing/faq.tsx',  # experiment: Sandstone landing
    'apps/web/src/screens/landing/feature-list.tsx',  # experiment: Sandstone landing
    'apps/web/src/screens/landing/site-nav.tsx',  # experiment: Sandstone landing
    'apps/web/src/screens/settings/settings-screen.tsx',  # dialog trigger styled as a settings row
    'apps/web/src/screens/wallet/wallet-screen.tsx',  # dialog trigger styled as a settings row
    'apps/web/src/shared/components/list-filters.tsx',  # each chip is a hidden radio inside its label
}
# Raw hex colors: a merchant's own colors, chain and token brand colors, and art. Everything else uses design tokens.
RAW_HEX = {
    'apps/web/src/features/stores/constants/stores.ts',
    'apps/web/src/features/stores/constants/stores-copy.ts',
    'apps/web/src/features/stores/components/store-form.tsx',
    'apps/web/src/shared/config/brand-colors.ts',
    'apps/web/src/shared/constants/art-colors.ts',
    'apps/web/src/screens/kit-directions/constants/comp.ts',
    'apps/web/src/screens/kit-directions/constants/image-directions.ts',
    'apps/web/src/screens/kit-directions/halftone-ridge.tsx',
    'apps/web/src/screens/kit-directions/dusk-landscape.tsx',
    'packages/ui-web/src/icons/brand-data.ts',
}
# Requests go through RTK Query; the /embed frame policy and the docs page's sample code are the exceptions.
FETCH_OK = {'apps/web/src/proxy.ts', 'apps/web/src/screens/docs/constants/docs-examples.ts'}
KINDS = {'api', 'schemas', 'types', 'constants', 'lib', 'hooks', 'components', 'store'}
SHARED_KINDS = KINDS | {'config', 'assets', 'examples'}
BANNED_PACKAGES = {'util', 'common', 'misc', 'types', 'interfaces', 'api', 'helpers', 'models', 'base'}
ROOT_DOCS = {'AGENTS.md', 'CLAUDE.md', 'README.md', 'PLAN.md'}
WEB = 'apps/web/src/'
UI = 'packages/ui-web/src/'
BACKEND = 'apps/backend/'
API_MODULE = re.compile(r'internal/httpapi/\w+api')
KEBAB = re.compile(r'[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9-]+)*\.tsx?')
TS_IMPORT = re.compile(r'^\s*(?:import|export)\s+(type\s+)?(?:[^;]*?\s+from\s+)?["\']([^"\']+)["\']', re.M | re.S)
TEST_FILE = re.compile(r'(\.(test|spec)\.[cm]?[jt]sx?|_test\.go|\.t\.sol|_test\.py)$|(^|/)test_[^/]*\.py$')
TEST_PLACES = re.compile(r'apps/web/e2e/.*\.spec\.ts|apps/backend/.*_test\.go|packages/contracts/test/.*\.t\.sol')
HEX = re.compile(r'#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b')


def go_imports(text):
    found = []
    text = re.sub(r'//[^\n]*', '', text)
    for block, single in re.findall(r'^import\s*(?:\((.*?)\)|([^\n]*))', text, re.M | re.S):
        found += re.findall(r'"([^"]+)"', block or single)
    return found


def check(paths, read):
    errors = []

    def fail(path, rule):
        errors.append(f'{path}: {rule}')

    module = re.search(r'^module (\S+)', read(BACKEND + 'go.mod'), re.M)[1] + '/'
    for path in sorted(paths):
        name = path.rsplit('/', 1)[-1]
        if '/' not in path and name.endswith('.md') and name not in ROOT_DOCS:
            fail(path, 'docs go in docs/; only AGENTS.md, CLAUDE.md, README.md and PLAN.md sit at the root')
        if (name.startswith('.env') and name != '.env.example') or name == '.npmrc':
            fail(path, 'secrets stay in ignored files; commit only the .example')
        if path.startswith(BACKEND) and path.endswith('.go') and not path.endswith('_test.go'):
            check_go(path, read(path), module, fail)
        if path.startswith((WEB, UI)):
            check_web(path, read, fail)
        if TEST_FILE.search(path) and not TEST_PLACES.fullmatch(path):
            fail(path, 'tests are e2e only (docs/workflow.md#which-tests-to-keep): browser tests in apps/web/e2e/; '
                       'only apps/backend and packages/contracts/test keep their own tests')
    owners = [p for p in paths if p.startswith(WEB) and p.endswith('.ts')
              and 'createApi(' in read(p)]
    for path in owners:
        if path != WEB + 'shared/api/api-slice.ts':
            fail(path, 'one createApi, in shared/api/api-slice.ts; features add endpoints with injectEndpoints')
    return errors


def check_go(path, text, module, fail):
    package = path[len(BACKEND):].rsplit('/', 1)[0]
    declared = re.search(r'^package (\w+)', text, re.M)
    if declared and declared[1] not in ('main', package.rsplit('/', 1)[-1]):
        fail(path, f'the package name is the folder name ({package.rsplit("/", 1)[-1]})')
    if package.startswith('internal/') and package.rsplit('/', 1)[-1] in BANNED_PACKAGES:
        fail(path, 'a package is named for what it owns, never ' + ', '.join(sorted(BANNED_PACKAGES)))
    if re.search(r'\bos\.(Getenv|LookupEnv|Environ)\(', text) and not package.startswith('internal/config'):
        fail(path, 'only internal/config reads environment variables; pass values through constructors')
    if re.search(r'^func init\(\)', text, re.M):
        fail(path, 'no init() side effects; a database driver registers through a blank import')
    for imported in go_imports(text):
        if not imported.startswith(module):
            continue
        target = imported[len(module):]
        if API_MODULE.fullmatch(package) and API_MODULE.fullmatch(target) and target != package:
            fail(path, f'an API module imports mid, httpio, paymentio and its domains, never another module ({target})')
        if package.startswith('internal/') and not package.startswith('internal/httpapi') \
                and target.startswith(('internal/httpapi', 'cmd/')):
            fail(path, f'domain and integration packages never import httpapi or cmd ({target})')
        if package.startswith('internal/database') and target.startswith('internal/') \
                and not target.startswith(('internal/database', 'internal/config')):
            fail(path, f'database infrastructure never imports a domain ({target})')


def check_web(path, read, fail):
    name = path.rsplit('/', 1)[-1]
    inner = path[len(WEB):] if path.startswith(WEB) else None
    if name.endswith(('.ts', '.tsx')) and not KEBAB.fullmatch(name):
        fail(path, 'TS and TSX file names are kebab-case')
    if inner and inner.startswith(('features/', 'shared/')):
        parts = inner.split('/')
        top = 2 if parts[0] == 'features' else 1
        kinds = KINDS if parts[0] == 'features' else SHARED_KINDS
        if len(parts) == top + 1:
            fail(path, 'no files at a feature or shared root, only its kind folders')
        elif parts[top] not in kinds:
            fail(path, f'{parts[top]}/ is not a kind folder: ' + ', '.join(sorted(kinds)))
        elif name.endswith('.tsx') and parts[top] != 'components':
            fail(path, 'React components go in components/, and nothing else is .tsx')
        elif parts[top] == 'components' and not name.endswith(('.tsx', '.css')):
            fail(path, 'components/ holds React components only')
    if not name.endswith(('.ts', '.tsx', '.css')):
        return
    text = read(path)
    # A short all-digit match right after a word ("Invoice #1042") is a number, not a color.
    colors = [m for m in HEX.finditer(text) if len(m[0]) > 5 or re.search('[a-fA-F]', m[0]) or name.endswith('.css')
              or not re.search(r'[A-Za-z] $', text[max(0, m.start() - 2):m.start()])]
    if colors and path not in RAW_HEX:
        fail(path, 'colors come from design tokens, not raw hex')
    if name.endswith('.css'):
        return
    direct_fetch = re.search(r'(^|[^.\w]|\b(?:window|globalThis|self)\.)fetch\(', text, re.M)
    if inner and path not in FETCH_OK and direct_fetch:
        fail(path, 'requests go through RTK Query endpoints, never a direct fetch')
    if name.endswith('.tsx') and re.search(r'\buppercase\b|tracking-wide|[→←↑↓]', text):
        fail(path, 'no tracked-uppercase eyebrow labels and no arrow glyphs in UI text')
    if re.search(r'\bReact\.FC\b|:\s*FC<', text):
        fail(path, 'a component is a function declaration with typed props, not React.FC')
    if re.search(r'\binterface I[A-Z][a-z]', text):
        fail(path, 'no I prefix on interfaces')
    if inner and name.endswith('.tsx') and path not in RAW_CONTROLS \
            and re.search(r'<(button|input|select|textarea)\b', text):
        fail(path, 'use the @forwend/ui-web control; a raw one only where the kit has none (RAW_CONTROLS)')
    for type_only, target in TS_IMPORT.findall(text):
        if type_only:
            continue
        if (path.startswith(UI) or inner.startswith('shared/')) and target.startswith(('@/features/', '@/screens/')):
            fail(path, f'shared code and UI packages never import features or screens ({target})')
        if inner and inner.startswith('features/') and target.startswith('@/screens/'):
            fail(path, f'features never import screens ({target})')
        if '/api/' in path and target == '@/store/store':
            fail(path, 'API definitions never import the store instance; a type-only import is fine')


def main():
    root = Path(__file__).resolve().parent.parent
    listed = subprocess.run(['git', 'ls-files', '-co', '--exclude-standard'], cwd=root, capture_output=True,
                            text=True, check=True).stdout.splitlines()
    paths = [p for p in listed if (root / p).is_file()]
    errors = check(paths, lambda p: (root / p).read_text(errors='replace'))
    for error in errors:
        print(error)
    print(f'structure-check: {len(errors)} errors')
    return bool(errors)


if __name__ == '__main__':
    sys.exit(main())
