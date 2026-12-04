"""docs-check finds a duplicate or misplaced decision wherever the checkout lives."""
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def fixture(repo, project):
    (repo / 'scripts').mkdir(parents=True)
    shutil.copy(ROOT / 'scripts/check-docs.py', repo / 'scripts')
    files = {
        'AGENTS.md': '',
        'PLAN.md': '',
        'docs/PROJECT.md': project,
        'docs/config.json': '{"checks": []}',
        'docs/tasks.json': '{"tasks": []}',
        'docs/staging.md': '# Staging\n\n## Environment\n\n## End\n',
        'infra/docker-compose.yml': '',
    }
    for name, text in files.items():
        (repo / name).parent.mkdir(parents=True, exist_ok=True)
        (repo / name).write_text(text)


class DocsCheckTest(unittest.TestCase):
    def test_reports_duplicate_and_misplaced_decisions_in_a_checkout_under_a_runs_folder(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / 'runs' / 'repo'
            fixture(repo, '## Requirements\n\n| D-2 | Misplaced. | Why. |\n\n## Decisions\n\n'
                          '| D-1 | One. | Why. |\n| D-1 | Again. | Why. |\n')
            out = subprocess.run(['python3', 'scripts/check-docs.py'], cwd=repo, capture_output=True, text=True)
            self.assertIn('duplicate D-1', out.stdout)
            self.assertIn('PROJECT.md:3: a D- row belongs under ## Decisions', out.stdout)
            self.assertEqual(out.returncode, 1)


if __name__ == '__main__':
    unittest.main()
