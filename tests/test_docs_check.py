"""docs-check: duplicate or misplaced decisions anywhere a checkout lives, and the files citing an edited requirement."""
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
    def test_lists_unchanged_files_that_cite_an_edited_requirement(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp)
            fixture(repo, '## Requirements\n\n| R-1 | Old. | Given. | manual | |\n')
            (repo / 'api.yaml').write_text('description: R-1. The old way.\n')
            (repo / 'other.md').write_text('Not cited.\n')
            for args in (['init', '-q'], ['add', '.'], ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x']):
                subprocess.run(['git', *args], cwd=repo, check=True)
            (repo / 'docs/PROJECT.md').write_text('## Requirements\n\n| R-1 | New. | Given. | manual | |\n')
            out = subprocess.run(['python3', 'scripts/check-docs.py'], cwd=repo, capture_output=True, text=True)
            self.assertIn('note: R-1 changed; check these unchanged files that cite it: api.yaml\n', out.stdout)
            self.assertEqual(out.returncode, 0)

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
