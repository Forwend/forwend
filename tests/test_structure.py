"""structure-check names each broken rule, and the commit-msg hook refuses an AI credit."""
import importlib.util
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('structure', ROOT / 'scripts/check-structure.py')
structure = importlib.util.module_from_spec(spec)
spec.loader.exec_module(structure)

M = 'github.com/x/apps/backend/'
TREE = {
    'apps/backend/go.mod': 'module github.com/x/apps/backend\n',
    'apps/backend/internal/httpapi/linkapi/routes.go': f'package linkapi\nimport (\n\t"{M}internal/httpapi/jobapi"\n)\n',
    'apps/backend/internal/invoice/create.go': f'package invoice\nimport "{M}internal/httpapi/httpio"\nvar _ = os.Getenv("X")\n',
    'apps/backend/internal/database/pool.go': f'package database\nimport "{M}internal/ledger"\nfunc init() {{}}\n',
    'apps/backend/internal/helpers/x.go': 'package helpers\n',
    'apps/web/src/features/links/link.ts': '',
    'apps/web/src/features/links/widgets/a.ts': '',
    'apps/web/src/features/links/lib/LinkForm.tsx': 'export const A: React.FC = () => null;\n',
    'apps/web/src/features/links/components/form.tsx': 'interface IProps {}\nconst c = "#fff"; <button />',
    'apps/web/src/features/links/api/links-api.ts': 'import { makeStore } from "@/store/store";\n',
    'apps/web/src/features/links/hooks/links.test.ts': '',
    'apps/web/src/features/links/hooks/use-links.ts': 'import { x } from "@/screens/landing/x";\n',
    'apps/web/src/shared/lib/x.ts': 'import { y } from "@/features/links/lib/y";\nimport type { Z } from "@/features/z";\n',
    'apps/web/src/shared/api/extra.ts': 'createApi({})\nawait fetch("/v1")\n',
    'packages/ui-web/src/components/display/label.tsx': '<p className="uppercase">Next →</p>',
    'NOTES.md': '',
    'apps/web/.env': '',
}
RULES = [
    ('linkapi/routes.go', 'never another module'),
    ('invoice/create.go', 'never import httpapi or cmd'),
    ('invoice/create.go', 'only internal/config reads'),
    ('database/pool.go', 'never imports a domain'),
    ('database/pool.go', 'no init()'),
    ('helpers/x.go', 'named for what it owns'),
    ('links/link.ts', 'no files at a feature'),
    ('widgets/a.ts', 'is not a kind folder'),
    ('LinkForm.tsx', 'kebab-case'),
    ('LinkForm.tsx', 'nothing else is .tsx'),
    ('LinkForm.tsx', 'not React.FC'),
    ('components/form.tsx', 'no I prefix'),
    ('components/form.tsx', 'design tokens'),
    ('components/form.tsx', 'kit has none'),
    ('links-api.ts', 'never import the store instance'),
    ('links.test.ts', 'tests/ folder'),
    ('use-links.ts', 'features never import screens'),
    ('shared/lib/x.ts', 'never import features or screens (@/features/links/lib/y)'),
    ('extra.ts', 'one createApi'),
    ('extra.ts', 'never a direct fetch'),
    ('display/label.tsx', 'no tracked-uppercase'),
    ('NOTES.md', 'docs go in docs/'),
    ('apps/web/.env', 'secrets stay in ignored files'),
]


class StructureCheckTest(unittest.TestCase):
    def test_names_each_broken_rule_once(self):
        errors = structure.check(list(TREE), TREE.__getitem__)
        for path, rule in RULES:
            self.assertEqual(sum(path in e and rule in e for e in errors), 1, (path, rule, errors))
        self.assertEqual(len(errors), len(RULES), errors)

    def test_commit_msg_hook_refuses_an_ai_credit(self):
        def hook(message):
            with tempfile.NamedTemporaryFile('w', suffix='.txt') as f:
                f.write(message)
                f.flush()
                return subprocess.run(['sh', str(ROOT / '.husky/commit-msg'), f.name], capture_output=True).returncode
        self.assertEqual(hook('feat: x\n\nVectors generated with forge.\n'), 0)
        self.assertEqual(hook('feat: x\n\nCo-Authored-By: Claude Opus <noreply@anthropic.com>\n'), 1)
        self.assertEqual(hook('feat: x\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n'), 1)


if __name__ == '__main__':
    unittest.main()
