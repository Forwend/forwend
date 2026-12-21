#!/usr/bin/env python3
"""Project harness: one task queue, recorded verification, pull-request delivery, and a short resume view.

Installed by harness-bootstrap. Standard library only, Python 3.8+.
Start every session with `python3 scripts/harness.py status`; `-h` lists commands.
Agents do not need to read this file: `status`, `show ID` and `COMMAND -h` print what the loop needs.
"""
import argparse
import fcntl
import fnmatch
import hashlib
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import verification

TASKS = 'docs/tasks'  # one file per task, so two branches never edit the same record
ARCHIVE = 'docs/archive'
CONFIG = 'docs/config.json'
PROJECT = 'docs/PROJECT.md'  # requirement and decision rows, one per line: `| R-1 | ...`
RUNS = 'docs/runs'
LOCK = 'docs/.harness.lock'
STATES = ('not_started', 'active', 'blocked', 'verified', 'passing', 'dropped')
TYPES = ('feat', 'fix', 'refactor', 'perf', 'docs', 'test', 'build', 'ci', 'chore')
BOOKKEEPING = (TASKS + '/', LOCK, RUNS + '/', 'docs/install.json')  # never fingerprinted, never blocks `done`
SKIP_DIRS = {'.git', 'node_modules', '__pycache__', '.venv', 'venv', '.next', 'dist', 'build', 'target', 'coverage'}
TAIL_LINES = 30
TASK_ID = re.compile(r'F\d{3,}')
TASK_BRANCH = re.compile(rf'(?:{"|".join(TYPES)})/(f\d{{3,}})-.+')
DOCS_ONLY = ('*.md', ARCHIVE + '/*.json')  # prose and task records: code checks have nothing new to test
EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'  # git's empty tree, the base for repos without commits
DEBUG_LEFTOVER = re.compile(r'console\.log\(|\bdebugger\b|breakpoint\(\)|pdb\.set_trace\(|binding\.pry|\bdbg!\(|\b(TODO|FIXME|XXX)\b')
HOOKS = ('pre-commit', 'pre-push')
HOOK_SCRIPT = '''#!/bin/sh
# harness-bootstrap hook: git runs this file; the check itself is `harness.py hook {name}`
[ -f scripts/harness.py ] || exit 0
exec python3 scripts/harness.py hook {name}
'''


def is_path_rule(rule):
    """A must-not-change entry that names files (no spaces; contains / * or .) instead of a behavior."""
    return bool(re.fullmatch(r'\S+', rule)) and any(mark in rule for mark in '/*.')


def changed_since(root, base):
    """Paths changed since commit `base` (committed, staged, unstaged, or untracked); None without git."""
    # --no-renames lists a renamed file's old path too, so `git mv x.py notes.md` is not a docs-only change
    tracked = git(root, 'diff', '--name-only', '--no-renames', base or EMPTY_TREE)
    untracked = git(root, 'ls-files', '--others', '--exclude-standard')
    if tracked is None or untracked is None:
        return None
    return sorted({name for name in (tracked + untracked).splitlines() if name and not name.startswith(BOOKKEEPING)})


def docs_only(paths):
    """True when there are changed paths and each is prose or an archived task record."""
    return bool(paths) and all(any(fnmatch.fnmatch(name, rule) for rule in DOCS_ONLY) for name in paths)


def added_lines(root):
    """(path, line number, text) for lines added since the last commit, untracked files included; None without git."""
    if git(root, 'rev-parse', '--is-inside-work-tree') is None:
        return None
    found, path, line_number = [], None, 0
    diff = git(root, 'diff', 'HEAD', '--unified=0', '--no-color', '--no-ext-diff')
    for line in (diff or '').splitlines():
        if line.startswith('+++ '):
            path = line[6:] if line.startswith('+++ b/') else None
        elif line.startswith('@@'):
            match = re.search(r'\+(\d+)', line)
            line_number = int(match.group(1)) if match else 0
        elif line.startswith('+') and path:
            found.append((path, line_number, line[1:]))
            line_number += 1
    listing = git(root, 'ls-files', '--others', '--exclude-standard') if diff is not None \
        else git(root, 'ls-files', '--cached', '--others', '--exclude-standard')
    for name in (listing or '').splitlines():
        try:
            if (root / name).stat().st_size > 200_000:
                continue
            text = (root / name).read_text(encoding='utf-8')
        except (OSError, UnicodeDecodeError):
            continue
        found.extend((name, index, content) for index, content in enumerate(text.splitlines(), 1))
    return found


def debug_leftovers(root):
    lines = added_lines(root)
    if lines is None:
        return None
    runner = Path(__file__).resolve()
    return [f'{name}:{line_number}: {shorten(text.strip(), 70)}' for name, line_number, text in lines
            if not name.startswith(BOOKKEEPING) and not name.endswith(('.md', '.txt'))
            and (root / name).resolve() != runner and DEBUG_LEFTOVER.search(text)
            and not (name.startswith('scripts/') and 'console.log(' in text)]


def uncommitted(root):
    status = git(root, 'status', '--porcelain', '--untracked-files=all')
    if status is None:
        return None
    return [line[3:] for line in status.splitlines() if not line[3:].strip('"').startswith(BOOKKEEPING)]


class Refused(Exception):
    """The command cannot proceed. code 1: refused or failed; code 2: invalid input or state."""

    def __init__(self, message, code=1):
        super().__init__(message)
        self.code = code


def now():
    return datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def read_json(path):
    try:
        return json.loads(path.read_text(encoding='utf-8'))
    except FileNotFoundError:
        raise Refused(f'missing {path}; install the harness first', 2)
    except (ValueError, UnicodeDecodeError) as error:
        raise Refused(f'{path} is not valid JSON: {error}', 2)


def write_json(path, data):
    temporary = path.with_name(path.name + '.tmp')
    temporary.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    os.replace(temporary, path)


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':')).encode()).hexdigest()[:16]


def task_hash(task, version=3):
    keys = ('behavior', 'acceptance', 'verification')
    if version >= 3:
        keys += ('keep', 'dependsOn', 'refs', 'review', 'spec', 'plan')
    return digest({key: task.get(key) for key in keys})


def finished_at(task):
    """Orders two copies of one record: the later delivery or reopening is the newer copy. Unfinished work has ''."""
    return max((task.get('evidence') or {}).get('doneAt') or '', task.get('reopenedAt') or '')


def number(task):
    task_id = str(task.get('id', ''))
    return int(task_id[1:]) if TASK_ID.fullmatch(task_id) else 10 ** 9


def git(root, *args):
    try:
        result = subprocess.run(['git', *args], cwd=root, capture_output=True, text=True, timeout=30)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return result.stdout if result.returncode == 0 else None


def git_or_refuse(root, *args):
    try:
        result = subprocess.run(['git', *args], cwd=root, capture_output=True, text=True, timeout=300)
    except (OSError, subprocess.TimeoutExpired) as error:
        raise Refused(f'git {" ".join(args)} failed: {error}')
    if result.returncode != 0:
        raise Refused(f'git {" ".join(args)} failed: {(result.stderr or result.stdout).strip()[-400:]}')
    return result.stdout


def gh(root, *args):
    try:
        return subprocess.run(['gh', *args], cwd=root, capture_output=True, text=True, timeout=300,
                              env=dict(os.environ, GH_PROMPT_DISABLED='1'))
    except (OSError, subprocess.TimeoutExpired) as error:
        return subprocess.CompletedProcess(['gh', *args], 127, '', str(error))


def current_branch(root):
    return (git(root, 'branch', '--show-current') or '').strip()


def pid_alive(pid):
    if not isinstance(pid, int) or pid <= 0:
        return False
    try:
        os.kill(pid, 0)
    except PermissionError:
        return True
    except OSError:
        return False
    return True


class Lock:
    """Single writer for the task records. The OS holds the lock until the command ends, even if it dies."""

    def __init__(self, folder, name=LOCK):
        self.path = folder / name

    def __enter__(self):
        self.handle = os.open(self.path, os.O_CREAT | os.O_RDWR)
        try:
            fcntl.flock(self.handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            owner = os.read(self.handle, 32).decode(errors='replace').strip() or 'unknown'
            os.close(self.handle)
            raise Refused(f'another harness command (pid {owner}) is writing; retry when it ends')
        os.ftruncate(self.handle, 0)
        os.write(self.handle, str(os.getpid()).encode())
        return self

    def __exit__(self, *exc):
        os.close(self.handle)


class State:
    def __init__(self, root):
        self.root = root
        self.waiting_room = waiting_room(root)
        records = {}
        for folder in (self.waiting_room, root / TASKS):
            for path in folder.glob('F*.json'):
                task = read_json(path)
                if not isinstance(task, dict) or task.get('id') != path.stem or not TASK_ID.fullmatch(path.stem):
                    raise Refused(f'{path}: expected the record of {path.stem}', 2)
                # the working tree wins, unless the waiting room has the closed record of a task that is unfinished here
                if path.stem not in records or finished_at(task) >= finished_at(records[path.stem]):
                    records[path.stem] = task
        self.tasks = sorted(records.values(), key=number)
        self.loaded = {task['id']: json.dumps(task) for task in self.tasks}
        path = root / CONFIG
        self.config = read_json(path) if path.exists() else {'schemaVersion': 2, 'checks': []}
        if not isinstance(self.config, dict) or self.config.get('schemaVersion') not in (1, 2):
            raise Refused(f'{CONFIG}: missing or unsupported schemaVersion', 2)
        if not isinstance(self.config.get('checks'), list):
            raise Refused(f'{CONFIG}: checks must be a list', 2)
        self._files_hash = None
        self._base_records = {}
        self._elsewhere = None

    def archived_ids(self):
        return {path.stem for path in (self.root / ARCHIVE).glob('F*.json') if TASK_ID.fullmatch(path.stem)}

    def archived(self, task_id):
        if not TASK_ID.fullmatch(str(task_id)):
            return None
        path = self.root / ARCHIVE / f'{task_id}.json'
        if not path.exists():
            return None
        task = read_json(path)
        if not isinstance(task, dict) or task.get('id') != task_id or task.get('state') not in ('passing', 'dropped'):
            raise Refused(f'{path}: expected a completed record for {task_id}', 2)
        return task

    def task(self, task_id, include_archived=False):
        for task in self.tasks:
            if task.get('id') == task_id:
                return task
        if include_archived:
            archived = self.archived(task_id)
            if archived:
                return archived
        self.refuse_elsewhere(task_id)
        raise Refused(f'no task {task_id}', 2)

    def checks(self):
        checks = {}
        for check in self.config['checks']:
            if not isinstance(check, dict) or not isinstance(check.get('id'), str) \
                    or not re.fullmatch(r'[a-z][a-z0-9-]*', check['id']) \
                    or not isinstance(check.get('argv'), list) or not check['argv'] \
                    or not all(isinstance(arg, str) and arg for arg in check['argv']):
                raise Refused(f'{CONFIG}: every check needs a valid id and nonempty argv', 2)
            if check['id'] in checks:
                raise Refused(f'{CONFIG}: duplicate check {check["id"]}', 2)
            for key in ('cwd', 'package'):
                path = check.get(key, '.')
                if not isinstance(path, str) or Path(path).is_absolute() \
                        or not (self.root / path).resolve().is_relative_to(self.root.resolve()):
                    raise Refused(f'{CONFIG}: {check["id"]} {key} must stay inside the repository', 2)
            checks[check['id']] = check
        return checks

    def with_state(self, *states):
        return sorted((task for task in self.tasks if task.get('state') in states), key=number)

    def in_progress(self):
        """This branch's unfinished work. The base branch can hold the record of a task that was merged before `done`."""
        here = current_branch(self.root)
        return [task for task in self.with_state('active', 'verified') if task.get('branch') in (None, here)]

    def satisfied(self, dependency):
        task = next((task for task in self.tasks if task.get('id') == dependency), None) or self.archived(dependency)
        if not task or task.get('state') != 'passing':  # merged after this branch was made, or archived in another worktree
            return self.base_state(delivery(self)['base'], dependency) == 'passing'
        return not stale_reason(self, task) and not unmerged(self, task)

    def known(self, task_id):
        return any(task['id'] == task_id for task in self.tasks) or task_id in self.archived_ids() \
            or task_id in self.elsewhere() or self.base_state(delivery(self)['base'], task_id) is not None

    def ready(self):
        base = delivery(self)['base']
        return [task for task in self.with_state('not_started')
                if task['id'] not in self.elsewhere() and self.base_state(base, task['id']) != 'passing'
                and all(self.satisfied(dep) for dep in task.get('dependsOn') or [])]

    def record_at(self, revision, task_id):
        text = git(self.root, 'show', f'{revision}:{TASKS}/{task_id}.json')
        try:
            return json.loads(text) if text else None
        except ValueError:
            return None

    def base_record(self, base, task_id):
        """The task's last record on origin's base branch as of the last fetch, also when `archive` removed it since."""
        if (base, task_id) not in self._base_records:
            ref = f'refs/remotes/origin/{base}'
            record = self.record_at(ref, task_id)
            if record is None:
                removed = (git(self.root, 'log', '-1', '--format=%h', ref, '--', f'{TASKS}/{task_id}.json') or '').strip()
                record = self.record_at(f'{removed}^', task_id) if removed else None
            self._base_records[base, task_id] = record
        return self._base_records[base, task_id]

    def base_state(self, base, task_id):
        return (self.base_record(base, task_id) or {}).get('state')

    def delivered(self, task):
        """The base branch has this delivery or a later one. An earlier one of a reopened task does not count."""
        return holds(self.base_record((task.get('delivery') or {}).get('base') or 'main', task['id']), task)

    def forget_base(self):
        self._base_records, self._elsewhere = {}, None

    def elsewhere(self):
        """{task id: (branch, its record there or None, its worktree or '')} for tasks whose work is on another branch."""
        if self._elsewhere is None:
            self._elsewhere = {}
            if delivery(self)['mode'] != 'pr':
                return self._elsewhere
            here, known = current_branch(self.root), {task['id']: task for task in self.tasks}
            refs = git(self.root, 'for-each-ref', '--format=%(refname:lstrip=2) %(worktreepath)', 'refs/heads', 'refs/remotes/origin')
            for line in (refs or '').splitlines():
                ref, _, worktree = line.partition(' ')
                name = ref[len('origin/'):] if ref.startswith('origin/') else ref
                match = TASK_BRANCH.fullmatch(name)
                task_id = match and match.group(1).upper()
                if not match or name == here or task_id in self._elsewhere:
                    continue
                task, record = known.get(task_id) or self.archived(task_id) or {}, self.record_at(ref, task_id)
                finished = task.get('state') in ('passing', 'dropped')  # then only a reopened task has work on a branch
                if task.get('branch') != here and (not finished or finished_at(record or {}) > finished_at(task)):
                    self._elsewhere[task_id] = (name, record, worktree)
        return self._elsewhere

    def refuse_elsewhere(self, task_id):
        if task_id in self.elsewhere():
            branch = self.elsewhere()[task_id][0]
            raise Refused(f'{task_id} is on {branch}: `git switch {branch}` first')

    def file_digests(self):
        configured = self.config.get('fingerprintPaths')
        listed = None if configured else git(self.root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard')
        if listed is not None:
            names = [name for name in listed.split('\0') if name]
        else:
            names = walk(self.root, configured or ['.'])
        digests = {}
        for name in sorted(set(names)):
            path = self.root / name
            if name.startswith(BOOKKEEPING + (ARCHIVE + '/',)) or SKIP_DIRS.intersection(Path(name).parts):
                continue
            if path.is_file():
                try:
                    digests[name] = hashlib.sha256(path.read_bytes()).hexdigest()
                except OSError:
                    digests[name] = 'unreadable'
        return digests

    def files_hash(self):
        if self._files_hash is None:
            self._files_hash = digest(self.file_digests())
        return self._files_hash

    def save(self):
        """Write only what this command changed: a record of another branch must not travel to this one."""
        for task in self.tasks:
            text = json.dumps(task)
            if self.loaded.get(task['id']) == text:
                continue
            path, waiting = (folder / f'{task["id"]}.json' for folder in (self.root / TASKS, self.waiting_room))
            queued = not task.get('branch') and task.get('state') in ('not_started', 'blocked', 'dropped') and not path.exists()
            if queued or closed_by_owner(task):
                self.waiting_room.mkdir(exist_ok=True)
                write_json(waiting, task)
            else:
                waiting.unlink(missing_ok=True)
            if not queued:
                path.parent.mkdir(exist_ok=True)
                write_json(path, task)
            self.loaded[task['id']] = text
        for task_id in self.loaded.keys() - {task['id'] for task in self.tasks}:
            for folder in (self.root / TASKS, self.waiting_room):
                (folder / f'{task_id}.json').unlink(missing_ok=True)
            del self.loaded[task_id]


def holds(record, task):
    return (record or {}).get('state') == 'passing' and finished_at(record) >= finished_at(task)


def waiting_room(root):
    """The shared git folder: a new task waits there until `start`, and a closed record until the base branch has it.
    Every worktree sees it, and `git add -A` cannot take a queued task into the branch of another one."""
    shared = (git(root, 'rev-parse', '--path-format=absolute', '--git-common-dir') or '').strip()
    return Path(shared) / 'harness-queue' if shared else root / TASKS


def walk(root, entries):
    names = []
    for entry in entries:
        base = root / entry
        if base.is_file():
            names.append(Path(entry).as_posix())
        for directory, subdirs, files in os.walk(base):
            subdirs[:] = [name for name in subdirs if name not in SKIP_DIRS]
            names.extend((Path(directory) / name).relative_to(root).as_posix() for name in files)
    return names


def stale_reason(state, task):
    """Why recorded evidence no longer supports the task's state, or None."""
    evidence = task.get('evidence') or {}
    if task.get('state') == 'passing':
        if evidence.get('version') in (2, 3) and evidence.get('taskHash') != task_hash(task, evidence['version']):
            return 'definition changed after done'
        return None
    if task.get('state') != 'verified':
        return None
    if evidence.get('version') != 3:
        return 'evidence predates this harness version'
    if evidence.get('taskHash') != task_hash(task):
        return 'definition changed after verify'
    if evidence.get('filesHash') != state.files_hash():
        return 'files changed after verify'
    return None


def find_cycle(tasks):
    graph = {task.get('id'): list(task.get('dependsOn') or []) for task in tasks}
    visiting, finished = [], set()

    def visit(node):
        if node in finished or node not in graph:
            return None
        if node in visiting:
            return visiting[visiting.index(node):] + [node]
        visiting.append(node)
        for dependency in graph[node]:
            cycle = visit(dependency)
            if cycle:
                return cycle
        visiting.pop()
        finished.add(node)
        return None

    for node in graph:
        cycle = visit(node)
        if cycle:
            return cycle
    return None


def problems(state):
    found = []
    checks = state.checks()
    check_ids = set()
    for check in state.config.get('checks') or []:
        argv = check.get('argv') if isinstance(check, dict) else None
        if not isinstance(check, dict) or not check.get('id') or not isinstance(argv, list) or not argv \
                or not all(isinstance(part, str) for part in argv):
            found.append(f'{CONFIG}: each check needs an "id" and a non-empty "argv" list of strings')
        elif check['id'] in check_ids:
            found.append(f'{CONFIG}: duplicate check {check["id"]}')
        else:
            check_ids.add(check['id'])
    policy = state.config.get('verification')
    if policy is not None:
        if not isinstance(policy, dict) or not all(isinstance(policy.get(k), list) for k in ('always', 'fallback', 'rules')):
            found.append(f'{CONFIG}: verification needs always, fallback and rules lists')
        else:
            names = policy['always'] + policy['fallback']
            for rule in policy['rules']:
                if not isinstance(rule, dict) or not isinstance(rule.get('paths'), list) or not rule['paths'] or not isinstance(rule.get('checks'), list):
                    found.append(f'{CONFIG}: each verification rule needs paths and checks lists')
                else:
                    names += rule['checks']
            if any(not isinstance(name, str) or name not in checks for name in names):
                found.append(f'{CONFIG}: verification names an unknown check')
    for check in state.config.get('checks') or []:
        if isinstance(check, dict):
            for key in ('inputs', 'localInputs'):
                if key in check and (not isinstance(check[key], list) or not all(isinstance(p, str) and not Path(p).is_absolute() and '..' not in Path(p).parts for p in check[key])):
                    found.append(f'{CONFIG}: {check.get("id")} has invalid {key}')
    for entry in state.config.get('fingerprintPaths') or []:
        target = (state.root / entry).resolve()
        if target != state.root and state.root not in target.parents:
            found.append(f'{CONFIG}: fingerprint path {entry!r} is outside the repository')
        elif not target.exists():
            found.append(f'{CONFIG}: fingerprint path {entry!r} does not exist')
    for task in state.tasks:
        task_id = task['id']
        if task.get('state') not in STATES:
            found.append(f'{task_id}: unknown state {task.get("state")!r}')
        if not task.get('behavior'):
            found.append(f'{task_id}: behavior is empty')
        for check_id in task.get('verification') or []:
            if check_id not in checks:
                found.append(f'{task_id}: check {check_id!r} is not defined in {CONFIG}')
        if task.get('state') == 'blocked' and not task.get('blockedReason'):
            found.append(f'{task_id}: blocked without a reason')
    for task in state.tasks:
        if task in state.in_progress() and stale_reason(state, task):
            found.append(f'{task.get("id")}: {stale_reason(state, task)}; verify again')
        for dependency in task.get('dependsOn') or []:
            if not state.known(dependency):
                found.append(f'{task.get("id")}: depends on unknown task {dependency}')
    in_progress = state.in_progress()
    if len(in_progress) > 1:
        found.append('more than one task in progress (active or verified): ' + ', '.join(t['id'] for t in in_progress))
    cycle = find_cycle(state.tasks)
    if cycle:
        found.append('dependency cycle: ' + ' -> '.join(cycle))
    return found


def run_order(state, task):
    """Explicit task checks plus changed-path checks, in registry order."""
    return verification.select(state.config, changed_since(state.root, task.get('baseCommit')),
                               task.get('verification') or [])


def tail(path):
    try:
        lines = path.read_text(encoding='utf-8', errors='replace').rstrip().splitlines()
    except OSError:
        return '(log unreadable)'
    return '\n'.join(lines[-TAIL_LINES:])


def run_check(root, check, log_path):
    started = time.monotonic()

    def result(outcome, code):
        return {'id': check['id'], 'outcome': outcome, 'exit': code,
                'seconds': round(time.monotonic() - started, 1), 'log': log_path.relative_to(root).as_posix()}

    with open(log_path, 'wb') as log:
        log.write(('$ ' + ' '.join(check['argv']) + '\n').encode())
        log.flush()
        if check.get('package') is not None:
            manifest = root / check['package'] / 'package.json'
            try:
                scripts = json.loads(manifest.read_text()).get('scripts', {})
            except (OSError, ValueError):
                scripts = {}
            if not scripts.get(check.get('script')):
                log.write(f'missing script {check.get("script")} in {manifest.relative_to(root)}\n'.encode())
                return result('missing-command', 127)
        try:
            process = subprocess.Popen(check['argv'], cwd=root / check.get('cwd', '.'), stdout=log,
                                       stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, start_new_session=True)
        except OSError as error:
            log.write(f'cannot start: {error}\n'.encode())
            return result('missing-command', 127)
        RUNNING.add(process)
        try:
            code = process.wait(timeout=check.get('timeoutSeconds', 900))
        except subprocess.TimeoutExpired:
            stop(process)
            return result('timeout', 124)
        except BaseException:
            stop(process)
            raise
        finally:
            RUNNING.discard(process)
    if code == 0:
        # Only a failure's log is ever read; a passed one would only pile up in docs/runs.
        log_path.unlink(missing_ok=True)
        return {**result('passed', 0), 'log': ''}
    return result('failed', code)


# Checks running in any lane, so an interrupted harness can stop them all.
RUNNING = set()


def stop_running():
    for process in list(RUNNING):
        stop(process)


def stop(process):
    try:
        if hasattr(os, 'killpg'):
            os.killpg(process.pid, signal.SIGKILL)
        else:
            process.kill()
    except OSError:
        pass
    process.wait()


def evidence_line(task):
    evidence = task.get('evidence') or {}
    status, when = evidence.get('status'), evidence.get('at', '?')
    if not status:
        return 'no verify yet'
    if status == 'merged':
        return f'merged by the owner at {when}' + (f'; checks without a pass: {", ".join(evidence["notPassed"])}'
                                                   if evidence.get('notPassed') else '')
    if status == 'running':
        return f'verify running since {when}' if pid_alive(evidence.get('pid')) else f'verify interrupted at {when}'
    failed = [check for check in evidence.get('checks') or [] if check.get('outcome', 'passed') != 'passed']
    if status == 'failed' and failed:
        return f'verify failed at {when}: ' + '; '.join(
            f'{check.get("id")} {check.get("outcome")} (log {check.get("log")})' for check in failed)
    return f'verify {status} at {when}'


def shorten(text, width=90):
    text = ' '.join(str(text).split())
    return text if len(text) <= width else text[:width - 3] + '...'


def delivery(state):
    """How finished work reaches the base branch: 'pr' (branch, pull request, merge) needs an origin remote."""
    config = state.config.get('delivery')
    config = config if isinstance(config, dict) else {}
    root = state.root
    remote_head = (git(root, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD') or '').strip()
    base = config.get('base') or config.get('defaultBranch') or (remote_head.split('/', 1)[1] if '/' in remote_head else 'main')
    wanted = config.get('mode') or ('local' if config.get('requirePR') is False else 'pr')
    require_remote_checks = config.get('requireRemoteChecks', True)
    if not isinstance(require_remote_checks, bool):
        raise Refused(f'{CONFIG}: delivery.requireRemoteChecks must be a boolean', 2)
    has_origin = git(root, 'remote', 'get-url', 'origin') is not None
    return {'mode': wanted, 'wanted': wanted, 'hasOrigin': has_origin, 'base': base,
            'requireRemoteChecks': require_remote_checks,
            'merge': config.get('merge') if config.get('merge') in ('squash', 'merge', 'rebase') else 'squash',
            # one `done` call waits this long, below the 2-minute command limit common in agent tools
            'wait': float(config.get('checksWaitSeconds', 90)),
            'poll': float(os.environ.get('HARNESS_POLL_SECONDS', '10')),
            'register': float(os.environ.get('HARNESS_CHECKS_REGISTER_SECONDS', '60'))}


def unmerged(state, task):
    """A passing task whose delivery has not reached origin's base branch yet (as of the last fetch)."""
    info = task.get('delivery') or {}
    if task.get('state') != 'passing' or info.get('mode') != 'pr':
        return False
    # archive takes only merged work, and docs/archive may never reach origin
    return any(other is task for other in state.tasks) and not state.delivered(task)


def closed_by_owner(task):
    return task.get('state') == 'passing' and (task.get('delivery') or {}).get('mode') == 'merged'


STOP_WORDS = frozenset({'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'to', 'of', 'in', 'on', 'for', 'with',
                        'and', 'or', 'gets', 'get', 'has', 'have', 'that', 'this', 'it', 'its', 's'})


def branch_name(task):
    words = re.findall(r'[a-z0-9]+', str(task.get('behavior') or '').lower())
    slug = '-'.join(words)
    if len(slug) > 32:
        words = [word for word in words if word not in STOP_WORDS] or words
        slug = words[0][:32]
        for word in words[1:3]:
            if len(slug) + 1 + len(word) > 32:
                break
            slug += f'-{word}'
    return f'{task.get("type") or "feat"}/{str(task.get("id")).lower()}-{slug or "task"}'


def record_text(path):
    return path.read_text(encoding='utf-8') if path.exists() else None


def take_records(root):
    """Take the uncommitted task records out of the working tree, so that a branch switch cannot stop on them.
    Returns {path: (committed text, uncommitted text)}; None means that there is no file."""
    listed = git(root, 'status', '--porcelain', '-z', '--no-renames', '--untracked-files=all', '--', TASKS) or ''
    texts = {root / line[3:]: record_text(root / line[3:]) for line in listed.split('\0') if line}
    for path in texts:
        path.unlink(missing_ok=True)
    if texts:
        git(root, 'restore', '--source=HEAD', '--staged', '--worktree', '--', TASKS)
    return {path: (record_text(path), text) for path, text in texts.items()}


def put_records(taken):
    for path, (before, text) in taken.items():
        if record_text(path) not in (before, text):
            print(f'note: this branch has another version of {path.name}; it is kept, and your change to it is not carried over')
        elif text is None:
            path.unlink(missing_ok=True)
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding='utf-8')


def ensure_hooks(root):
    """Make git run `hook pre-commit` and `hook pre-push`: in .husky/ when husky runs the hooks (those files are
    committed, so every clone that installs dependencies gets them), else in this clone's .git/hooks. Returns notes."""
    custom = (git(root, 'config', '--get', 'core.hooksPath') or '').strip()
    husky = custom.startswith('.husky')
    if custom and not husky:
        return [f'note: git hooks come from {custom}; add `python3 scripts/harness.py hook pre-commit` and '
                f'`... hook pre-push` to that setup']
    location = '.husky' if husky else (git(root, 'rev-parse', '--git-path', 'hooks') or '').strip()
    if not location:
        return []
    directory = Path(location) if Path(location).is_absolute() else root / location
    notes = []
    for name in HOOKS:
        hook, line = directory / name, f'python3 scripts/harness.py hook {name}'
        text = hook.read_text(encoding='utf-8', errors='replace') if hook.exists() else ''
        if line in text:
            continue
        if husky and text:
            lines = text.rstrip('\n').split('\n')
            # the push check goes first so it reads the pushed refs; after a shebang line, if there is one
            at = (1 if lines[0].startswith('#!') else 0) if name == 'pre-push' else len(lines)
            text = '\n'.join(lines[:at] + [line] + lines[at:]) + '\n'
        elif husky:
            text = f'#!/bin/sh\n{line}\n'
        elif text and 'harness-bootstrap' not in text:
            notes.append(f'note: kept the existing {name} hook in {location}; add `{line}` to it')
            continue
        else:
            text = HOOK_SCRIPT.format(name=name)
        directory.mkdir(parents=True, exist_ok=True)
        hook.write_text(text, encoding='utf-8')
        hook.chmod(0o755)
    return notes


def prepare_branch(state, task, settings, fresh):
    """Put the working tree on the task's branch, cut from origin's base."""
    root, base = state.root, settings['base']
    dirty = uncommitted(root)
    if dirty:
        raise Refused(f'uncommitted changes: {", ".join(dirty[:5])}; commit them on their own task branch, stash, '
                      f'or discard them before switching to {task["id"]}')
    fetched = git(root, 'fetch', '--quiet', 'origin', base) is not None
    state.forget_base()
    if task.get('state') == 'not_started' and state.base_state(base, task['id']) == 'passing':
        raise Refused(f'{task["id"]} is already merged; this branch is older than origin/{base}')
    here = current_branch(root)
    for other in state.tasks:
        record, home = f'{TASKS}/{other["id"]}.json', other.get('branch')
        if other is not task and home not in (None, base) and git(root, 'status', '--porcelain', '--', record) \
                and (other.get('state') in ('active', 'blocked', 'verified') or unmerged(state, other)):
            raise Refused(f'commit {record} on {home} first: the state of {other["id"]} stays with its branch')
    notes = []
    remote = (git(root, 'rev-parse', '--verify', '--quiet', f'refs/remotes/origin/{base}') or '').strip()
    if not remote:
        raise Refused(f'origin has no {base} branch yet: commit the harness on {base} and push it once with '
                      f'`HARNESS_BASE_PUSH=1 git push -u origin {base}`, the only direct push; then `start` again')
    if git(root, 'cat-file', '-e', f'refs/remotes/origin/{base}:{CONFIG}') is None:
        raise Refused(f'origin/{base} has no {CONFIG}: merge the harness into {base} through its own pull request first')
    if not fetched:
        notes.append(f'note: could not fetch origin; branching from the last fetched {base}')
    name = task.get('branch')
    local = bool(name) and git(root, 'rev-parse', '--verify', '--quiet', f'refs/heads/{name}') is not None
    remote_branch = bool(name) and git(root, 'rev-parse', '--verify', '--quiet', f'refs/remotes/origin/{name}') is not None
    if not fresh and name and name != base and (local or remote_branch):
        command = ['switch', name] if local else ['switch', '-c', name, '--track', f'origin/{name}']
    else:
        stem = name = branch_name(task)
        counter = 2
        while git(root, 'rev-parse', '--verify', '--quiet', f'refs/heads/{name}') is not None or \
                git(root, 'rev-parse', '--verify', '--quiet', f'refs/remotes/origin/{name}') is not None:
            name, counter = f'{stem}-{counter}', counter + 1
        command = ['switch', '-c', name, f'origin/{base}']
    unpushed = (git(root, 'rev-list', '--count', f'origin/{base}..{base}') or '0').strip()
    if unpushed not in ('', '0'):
        notes.append(f'note: local {base} has {unpushed} commits that are not on origin; they are not part of this branch')
    if here != name:
        taken = take_records(root)
        try:
            git_or_refuse(root, *command)
        finally:
            put_records(taken)
        path = root / TASKS / f'{task["id"]}.json'
        if path.exists() and not closed_by_owner(task):  # this branch may have a newer record than the one left behind
            current = read_json(path)
            task.clear()
            task.update(current)
    for other in filter(closed_by_owner, state.tasks):  # its record reaches the base branch with this task's pull request
        if state.delivered(other):
            (state.waiting_room / f'{other["id"]}.json').unlink(missing_ok=True)
        elif other is not task:
            (root / TASKS).mkdir(exist_ok=True)
            write_json(root / TASKS / f'{other["id"]}.json', other)
    task['branch'] = name
    task.pop('initial', None)  # written by earlier runners
    # the fork point, so a reused branch is not blamed for what changed on the base branch since
    task['baseCommit'] = (git(root, 'merge-base', 'HEAD', f'refs/remotes/origin/{base}') or remote).strip()
    return notes + [f'branch: {name}']


def next_step(state, found):
    if found:
        return 'fix the problems above (`validate` lists them)'
    active = [task for task in state.in_progress() if task['state'] == 'active']
    if active:
        task = active[0]
        evidence = task.get('evidence') or {}
        if evidence.get('status') == 'running':
            if pid_alive(evidence.get('pid')):
                return f'wait for `verify {task["id"]}` to finish, then `status`'
            return f'`verify {task["id"]}` again; the last run was interrupted'
        if evidence.get('status') == 'failed':
            return f'fix the failing check, then `verify {task["id"]}`'
        return f'read `show {task["id"]}`, implement it, then `verify {task["id"]}`'
    verified = state.in_progress()
    if verified:
        task = verified[0]
        reason = stale_reason(state, task)
        if reason:
            return f'`verify {task["id"]}` again ({reason})'
        if needs_review(state, task) and not review_passed(state, task):
            return (f'get an independent review: a reviewer with fresh context reads `show {task["id"]}` and `git diff`, '
                    f'then records `review {task["id"]} --pass|--fail --summary "..."`')
        return f'commit, then `done {task["id"]} --proof ...`'
    records = [record or {} for _, record, _ in state.elsewhere().values()]
    for branch, record, worktree in state.elsewhere().values():
        if (record or {}).get('state') in ('active', 'verified') and not worktree:
            return f'`git switch {branch}`, then `status` there'
    ready = state.ready()
    waiting = [task for task in state.with_state('passing') if unmerged(state, task)] \
        + [record for record in records if record.get('state') == 'passing' and not state.delivered(record)]
    if waiting and not ready:
        return waiting_line(waiting[0])
    if ready:
        task = ready[0]
        if not task.get('acceptance') or not task.get('verification'):
            return f'give {task["id"]} acceptance criteria and checks (`edit`), then `start {task["id"]}`'
        return f'`start {task["id"]}`'
    if state.with_state('blocked'):
        return 'every remaining task is blocked or waiting; resolve a blocker or add work'
    if state.with_state('not_started'):
        return 'remaining tasks wait on dependencies that are not passing; see `list`'
    return 'the queue is empty: add the next task or stop'


def waiting_line(task):
    then = 'closes it after the owner merges the pull request' if task.get('ownerMerges') \
        else 'checks the pull request and merges it'
    return f'waiting for merge: {task["id"]} on {task["branch"]}; on that branch, `done {task["id"]}` {then}'


def cmd_status(root, args):
    state = State(root)
    found = problems(state)
    here = None
    if git(root, 'rev-parse', '--is-inside-work-tree') is None:
        print('git: not a repository')
    else:
        here = current_branch(root) or 'detached'
        head = (git(root, 'rev-parse', '--short', 'HEAD') or '').strip() or 'no commits'
        changed = (git(root, 'status', '--porcelain') or '').splitlines()
        print(f'git: {here} @ {head}, ' + (f'{len(changed)} uncommitted paths' if changed else 'clean'))
        settings = delivery(state)
        if settings['mode'] == 'pr':
            gate = 'local and GitHub checks' if settings['requireRemoteChecks'] else 'local checks and any reported GitHub checks'
            print(f'delivery: pull requests into {settings["base"]}; `done` merges after {gate} pass')
            for task_id, (branch, record, worktree) in sorted(state.elsewhere().items()):
                if (record or {}).get('state') != 'passing':
                    print(f'on another branch: {task_id} on {branch}' + (f', open in {worktree}' if worktree else ''))
                elif not state.delivered(record):
                    print(waiting_line(record))
            for task in state.with_state('active', 'verified'):
                if task not in state.in_progress() and task['id'] not in state.elsewhere():
                    print(f'{task["state"]}: {task["id"]} on {task["branch"]}, which is gone; '
                          f'`done {task["id"]}` closes it if the owner merged its pull request')
        elif settings['wanted'] == 'pr':
            print('delivery: local until a GitHub remote named origin exists')
    for task in state.in_progress():
        print(f'{task["state"]}: {task["id"]} {shorten(task.get("behavior"))}')
        if task.get('branch'):
            print(f'  branch: {task["branch"]}')
        reason = stale_reason(state, task)
        print('  last: ' + evidence_line(task) + (f' [stale: {reason}]' if reason else ''))
        if needs_review(state, task):
            review = (task.get('evidence') or {}).get('review')
            print('  review: ' + (f'{review.get("result")} by {review.get("by")} at {review.get("at")}: {shorten(review.get("summary"), 240)}'
                                 if review else 'required, not done yet'))
        if (task.get('failedVerifies') or 0) >= 2:
            print(f'  failed verifies in a row: {task["failedVerifies"]}')
    for task in state.with_state('passing'):
        if unmerged(state, task):
            print(waiting_line(task))
    ready = state.ready()
    if ready:
        print('ready: ' + '; '.join(f'{task["id"]} {shorten(task.get("behavior"), 60)}' for task in ready[:3])
              + (f' (+{len(ready) - 3} more)' if len(ready) > 3 else ''))
    waiting = [(task['id'], [dep for dep in task.get('dependsOn') or [] if not state.satisfied(dep)])
               for task in state.with_state('not_started') if task['id'] not in state.elsewhere()]
    waiting = [f'{task_id} on ' + ', '.join(deps) for task_id, deps in waiting if deps]
    if waiting:
        print('waiting: ' + '; '.join(waiting[:3]) + (f' (+{len(waiting) - 3} more)' if len(waiting) > 3 else ''))
    for task in state.with_state('blocked'):
        print(f'blocked: {task["id"]} {task.get("blockedReason")}')
    dropped = {task['id'] for task in state.with_state('dropped')}
    for task in state.with_state('not_started', 'blocked'):
        gone = [dep for dep in task.get('dependsOn') or []
                if dep in dropped or (state.archived(dep) or {}).get('state') == 'dropped']
        if gone:
            print(f'attention: {task["id"]} depends on dropped {", ".join(gone)}; `edit {task["id"]} --after ...`')
    for task in state.with_state('passing'):
        reason = stale_reason(state, task)
        if reason:
            print(f'attention: {task["id"]} passing but {reason}; `reopen {task["id"]}` or restore the definition')
    for legacy in ('docs/handoff.json', 'docs/SESSION_HANDOFF.md', 'docs/PLAN.md'):
        if (root / legacy).exists():
            print(f'attention: legacy {legacy}; move what is still true into task notes or docs/PROJECT.md, then delete it')
    for problem in found:
        print(f'problem: {problem}')
    counts = {name: len(state.with_state(name)) for name in STATES}
    print('tasks: ' + ', '.join(f'{count} {name.replace("_", " ")}' for name, count in counts.items() if count) if state.tasks else 'tasks: none')
    print('next: ' + next_step(state, found))
    return 0


def cmd_list(root, args):
    state = State(root)
    hidden = {}
    archived = [state.archived(task_id) for task_id in state.archived_ids()] if args.all else []
    for task in sorted(state.tasks + archived, key=number):
        if task.get('state') in ('passing', 'dropped') and not args.all:
            hidden[task['state']] = hidden.get(task['state'], 0) + 1
            continue
        waits = [dep for dep in task.get('dependsOn') or [] if not state.satisfied(dep)]
        extra = f' [waits on {", ".join(waits)}]' if waits and task.get('state') == 'not_started' else ''
        if task.get('state') == 'blocked':
            extra = f' [{task.get("blockedReason")}]'
        refs = f' ({", ".join(task["refs"])})' if task.get('refs') else ''
        if task in archived:
            extra += ' [archived]'
        print(f'{task.get("id")} {task.get("state", "?"):<11} {shorten(task.get("behavior"), 80)}{refs}{extra}')
    if hidden:
        print('(' + ', '.join(f'{count} {name}' for name, count in hidden.items()) + ' hidden; `list --all` shows them)')
    if not state.tasks and not archived:
        print('no tasks')
    return 0


def cmd_show(root, args):
    state = State(root)
    task = state.task(args.id, include_archived=True)
    checks = state.checks()
    print(f'{task["id"]} [{task.get("state")}] {task.get("type") or "feat"}: {task.get("behavior")}')
    if task not in state.tasks:
        print(f'archived: {ARCHIVE}/{task["id"]}.json')
    for key, label in (('dependsOn', 'depends on'), ('refs', 'refs')):
        if task.get(key):
            print(f'{label}: ' + ', '.join(task[key]))
    if task.get('refs'):
        try:
            rows = {line.split(' | ', 1)[0][2:]: line for line in (root / PROJECT).read_text(encoding='utf-8').splitlines()
                    if line.startswith('| ') and ' | ' in line}
        except OSError:
            rows = {}
        for ref in task['refs']:
            if ref in rows:
                print(rows[ref])
    if not task.get('refs') and task.get('state') not in ('passing', 'dropped'):
        print(f'refs: none; add the relevant requirement or decision with `edit {task["id"]} --ref ID` before implementation')
    if task.get('keep'):
        print('must not change: ' + '; '.join(task['keep']))
    for key in ('branch', 'spec', 'plan', 'blockedReason', 'baseCommit'):
        if task.get(key):
            print(f'{key}: {task[key]}')
    review = (task.get('evidence') or {}).get('review')
    # A finished task's base commit is old, so whether it "changed code" is only asked of work in progress.
    if review or task.get('review') or (task.get('state') in ('active', 'verified') and needs_review(state, task)):
        print('review: ' + (f'{review.get("result")} by {review.get("by")} at {review.get("at")}: {review.get("summary")}'
                            if review else 'required, not done yet'))
    for index, item in enumerate(task.get('acceptance') or [], 1):
        print(f'accept {index}: {item}')
    for check_id in run_order(state, task):
        argv = checks.get(check_id, {}).get('argv')
        own = '' if check_id in (task.get('verification') or []) else ' (selected for these changes)'
        print(f'check {check_id}: ' + (' '.join(argv) if argv else 'MISSING') + own)
    evidence = task.get('evidence') or {}
    print('last: ' + evidence_line(task))
    if args.history:
        for check in evidence.get('checks') or []:
            print(f'  {check.get("id")}: {check.get("outcome")} exit {check.get("exit")} {check.get("seconds")}s {check.get("log")}'.rstrip())
    if evidence.get('changedDuringRun'):
        print('  checks changed files: ' + ', '.join(evidence['changedDuringRun']))
    if evidence.get('commit'):
        print(f'  done at commit {evidence["commit"]}')
    if unmerged(state, task):
        print(f'delivery: waiting for merge of {task["delivery"].get("branch")}')
    reason = stale_reason(state, task)
    if reason:
        print(f'stale: {reason}')
    notes = task.get('notes') or []
    for note in notes if args.history else notes[-3:]:
        print(f'note: {note if args.history else shorten(note, 240)}')
    if not args.history and (evidence.get('checks') or len(notes) > 3 or any(len(note) > 240 for note in notes[-3:])):
        print(f'history: `show {task["id"]} --history` shows complete notes and check results')
    return 0


def clear_or(values):
    return [] if values == ['none'] else values


def check_references(state, task_id, checks=None, deps=None):
    known = state.checks()
    unknown = [check for check in checks or [] if check not in known]
    if unknown:
        raise Refused(f'unknown check {", ".join(unknown)}; defined in {CONFIG}: {", ".join(known) or "none yet"}', 2)
    missing = [dep for dep in deps or [] if dep == task_id or not state.known(dep)]
    if missing:
        raise Refused(f'invalid dependency {", ".join(missing)}', 2)


def cmd_add(root, args):
    room = waiting_room(root)
    room.mkdir(exist_ok=True)
    with Lock(root), Lock(room, 'lock'):  # two worktrees must not take the same number
        state = State(root)
        check_references(state, None, args.check, args.after)
        # docs/archive is local, so the numbers used before come from the git history of every branch too,
        # and from `last` for a task that was dropped before it had a branch
        last = room / 'last'
        history = git(root, 'log', '--all', '--format=', '--name-only', '--', TASKS) or ''
        used = {task['id'] for task in state.tasks} | state.archived_ids() | set(state.elsewhere()) \
            | set(re.findall(r'F\d{3,}(?=\.json)', history)) | ({last.read_text()} if last.exists() else set())
        next_id = max((number({'id': task_id}) for task_id in used), default=0) + 1
        task = {'id': f'F{next_id:03d}', 'type': args.type, 'behavior': args.behavior, 'acceptance': args.accept,
                'dependsOn': args.after, 'state': 'not_started', 'verification': args.check,
                'refs': args.ref, 'keep': args.keep, 'review': args.review, 'notes': [],
                'blockedReason': None, 'evidence': None}
        state.tasks.append(task)
        state.save()
        last.write_text(task['id'])
    print(f'added {task["id"]}: {args.behavior}')
    if not args.accept or not args.check:
        print(f'before starting: `edit {task["id"]} --accept ... --check ...`')
    return 0


def cmd_edit(root, args):
    with Lock(root):
        state = State(root)
        task = state.task(args.id)
        state.refuse_elsewhere(args.id)
        before = task_hash(task)
        if args.behavior is not None:
            task['behavior'] = args.behavior
        if args.type is not None:
            task['type'] = args.type
        if args.accept:
            task['acceptance'] = args.accept
        if args.check:
            check_references(state, task['id'], checks=clear_or(args.check))
            task['verification'] = clear_or(args.check)
        if args.after:
            check_references(state, task['id'], deps=clear_or(args.after))
            task['dependsOn'] = clear_or(args.after)
        if args.ref:
            task['refs'] = clear_or(args.ref)
        if args.keep:
            task['keep'] = clear_or(args.keep)
        if args.review is not None:
            task['review'] = args.review == 'on'
        cycle = find_cycle(state.tasks)
        if cycle:
            raise Refused('dependency cycle: ' + ' -> '.join(cycle), 2)
        state.save()
    print(f'updated {task["id"]}')
    if task_hash(task) != before and task.get('state') == 'verified':
        print(f'its verification no longer matches the definition: `verify {task["id"]}` again')
    if task_hash(task) != before and task.get('state') == 'passing':
        print(f'it is passing under the old definition: `reopen {task["id"]} --reason ...` if code must change')
    return 0


def transition(root, task_id, change, restore_archived=False):
    with Lock(root):
        state = State(root)
        task = state.task(task_id, include_archived=restore_archived)
        archived = task not in state.tasks
        state.refuse_elsewhere(task_id)
        message = change(state, task)
        if archived:
            state.tasks.append(task)
        state.save()
        if archived:
            (root / ARCHIVE / f'{task_id}.json').unlink()
    print(message)
    return 0


def head_commit(root):
    """The commit work starts from; must-not-change paths are compared against it."""
    return (git(root, 'rev-parse', 'HEAD') or '').strip() or None


def begin_work(state, task, fresh):
    """Switch to the task's branch (pull-request delivery) or record the starting commit, then check the git hooks."""
    settings = delivery(state)
    if settings['mode'] == 'pr':
        notes = prepare_branch(state, task, settings, fresh)
    else:
        notes, task['baseCommit'] = [], head_commit(state.root)
    if git(state.root, 'rev-parse', '--is-inside-work-tree') is not None:
        notes += ensure_hooks(state.root)
    return notes


def cmd_start(root, args):
    def change(state, task):
        if task.get('state') not in ('not_started', 'blocked'):
            hint = f' (use `reopen {task["id"]}`)' if task.get('state') in ('verified', 'passing') else ''
            raise Refused(f'{task["id"]} is {task.get("state")}{hint}')
        busy = state.in_progress()
        if busy:
            raise Refused(f'{busy[0]["id"]} is {busy[0]["state"]}; finish it (`verify`, commit, `done`) or `block` it first')
        waiting = [dep for dep in task.get('dependsOn') or [] if not state.satisfied(dep)]
        if waiting:
            raise Refused(f'{task["id"]} waits on {", ".join(waiting)}, which must be passing first')
        if not task.get('acceptance') or not task.get('verification'):
            raise Refused(f'{task["id"]} needs acceptance criteria and at least one check: `edit {task["id"]} --accept ... --check ...`')
        notes = begin_work(state, task, fresh=False)
        task['state'], task['blockedReason'] = 'active', None
        return '\n'.join([f'started {task["id"]}: {task.get("behavior")}', *notes,
                          f'next: implement it, then `verify {task["id"]}`'])
    return transition(root, args.id, change)


def cmd_block(root, args):
    def change(state, task):
        if task.get('state') not in ('not_started', 'active'):
            raise Refused(f'{task["id"]} is {task.get("state")}; only not_started or active tasks can be blocked')
        task['state'], task['blockedReason'] = 'blocked', args.reason
        task.setdefault('notes', []).append(f'{now()[:10]} blocked: {args.reason}')
        return f'blocked {task["id"]}: {args.reason}'
    return transition(root, args.id, change)


def cmd_reopen(root, args):
    def change(state, task):
        if task.get('state') not in ('verified', 'passing'):
            raise Refused(f'{task["id"]} is {task.get("state")}; reopen applies to verified or passing tasks')
        busy = [other for other in state.in_progress() if other is not task]
        if busy:
            raise Refused(f'{busy[0]["id"]} is {busy[0]["state"]}; finish or block it first')
        notes = begin_work(state, task, fresh=task.get('state') == 'passing' and not unmerged(state, task))
        task['state'], task['reopenedAt'] = 'active', now()
        task.pop('delivery', None)
        task.setdefault('notes', []).append(f'{now()[:10]} reopened: {args.reason}')
        return '\n'.join([f'reopened {task["id"]}', *notes,
                          f'next: change what the reason requires, then `verify {task["id"]}`'])
    return transition(root, args.id, change, restore_archived=True)


def cmd_note(root, args):
    def change(state, task):
        task.setdefault('notes', []).append(f'{now()[:10]} {args.text}')
        return f'noted on {task["id"]}'
    return transition(root, args.id, change)


def require_task_branch(state, task, settings):
    """In pull-request delivery, work on the task's own branch, never on the base branch."""
    if settings['mode'] != 'pr':
        return
    here, expected = current_branch(state.root), task.get('branch')
    if expected and here != expected:
        raise Refused(f'{task["id"]} is built on {expected}, but you are on {here or "a detached HEAD"}: `git switch {expected}`')
    if not expected and here == settings['base']:
        raise Refused(f'{task["id"]} has no task branch and you are on {settings["base"]}: '
                      f'`git switch -c {branch_name(task)}`, then run the command again')
    task['branch'] = expected or here


def cmd_verify(root, args):
    with Lock(root):
        state = State(root)
        task = state.task(args.id)
        others = [other['id'] for other in state.in_progress() if other is not task]
        if task.get('state') not in ('active', 'verified') or others:
            raise Refused(f'{task["id"]} is {task.get("state")}; verify runs on the task in progress'
                          + (f' ({", ".join(others)} is in progress)' if others else ' (`start` it first)'))
        if not task.get('acceptance') or not task.get('verification'):
            raise Refused(f'{task["id"]} needs acceptance criteria and its own checks: `edit {task["id"]} --accept ... --check ...`')
        require_task_branch(state, task, delivery(state))
        checks = state.checks()
        order = run_order(state, task)
        missing = [check_id for check_id in order if check_id not in checks]
        if missing:
            raise Refused(f'checks not defined in {CONFIG}: {", ".join(missing)}', 2)
        proof = parse_proof(args.proof, task, order)
        previous = task.get('evidence') or {}
        if previous.get('status') == 'running' and pid_alive(previous.get('pid')):
            raise Refused(f'verify of {task["id"]} is already running (pid {previous["pid"]})')
        started, definition = now(), task_hash(task)
        task['evidence'] = {'version': 3, 'status': 'running', 'at': started, 'pid': os.getpid()}
        state.save()
    runs = root / RUNS
    runs.mkdir(parents=True, exist_ok=True)
    stamp = started.replace('-', '').replace(':', '')
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))  # lets run_check stop the check's process group
    before = state.file_digests()
    results = verification.run(root, checks, order,
        lambda check: run_check(root, check, runs / f'{task["id"]}-{stamp}-{check["id"]}.log'),
        before, changed_since(root, task.get('baseCommit')), getattr(args, 'fresh', False), state.file_digests,
        stop_running)
    path_rules = [rule for rule in task.get('keep') or [] if is_path_rule(rule)]
    if path_rules:
        touched = changed_since(root, task.get('baseCommit'))
        if touched is None:
            print('must-not-change paths were not checked: this is not a git repository')
        else:
            hits = [f'{name} (matches {rule})' for name in touched for rule in path_rules if fnmatch.fnmatch(name, rule)]
            keep_log = runs / f'{task["id"]}-{stamp}-keep.log'
            if hits:
                keep_log.write_text(''.join(f'changed a must-not-change path: {hit}\n' for hit in hits),
                                    encoding='utf-8')
            results.append({'id': 'keep', 'outcome': 'failed' if hits else 'passed', 'exit': 1 if hits else 0,
                            'seconds': 0.0, 'log': keep_log.relative_to(root).as_posix() if hits else ''})
    after = state.file_digests()
    changed = sorted(name for name in set(before) | set(after) if before.get(name) != after.get(name))
    passed = not changed and len(results) >= len(order) and all(result['outcome'] == 'passed' for result in results)
    with Lock(root):
        state = State(root)
        task = state.task(args.id)
        if (task.get('evidence') or {}).get('at') != started or task.get('state') not in ('active', 'verified'):
            raise Refused(f'{task["id"]} changed while its checks ran (now {task.get("state")}); '
                          f'this result was not recorded, logs are in {RUNS}/')
        if task_hash(task) != definition:
            passed = False
        task['evidence'] = {'version': 3, 'status': 'passed' if passed else 'failed', 'at': started,
                            'checks': results, 'taskHash': definition, 'filesHash': digest(after), 'proof': proof}
        if changed:
            task['evidence']['changedDuringRun'] = changed[:20]
        task['state'] = 'verified' if passed else 'active'
        task['failedVerifies'] = 0 if passed else int(task.get('failedVerifies') or 0) + 1
        state.save()
    seconds = sum(result['seconds'] for result in results)
    if passed:
        print(f'verify {task["id"]}: passed ({len(results)} checks, {seconds:.1f}s)')
    else:
        print(f'verify {task["id"]}: FAILED')
    for result in results:
        print(f'  {result["id"]}: {result["outcome"]} exit {result["exit"]} {result["seconds"]}s {result["log"]}'.rstrip())
    if changed:
        print('verification rejected: inputs changed during checks: ' + ', '.join(changed[:5]))
    for result in [result for result in results if result['outcome'] != 'passed'][:2]:
        print(f'--- last {TAIL_LINES} lines of {result["log"]} ---\n{tail(root / result["log"])}')
    if not passed and task['failedVerifies'] >= 3:
        print(f'{task["failedVerifies"]} failed verifies in a row: if you have no new idea, '
              f'`note {task["id"]} "what you tried"` and `block {task["id"]} --reason "..."`')
    print(f'next: commit, then `done {task["id"]}`' if passed else f'next: fix the cause, then `verify {task["id"]}`')
    return 0 if passed else 1


def parse_proof(items, task, checks=None):
    proof = {}
    if checks is None:
        checks = [check['id'] for check in (task.get('evidence') or {}).get('checks', [])
                  if check.get('outcome') == 'passed']
    for item in items:
        index, separator, text = item.partition('=')
        if not separator or not index.strip().isdigit() or not text.strip():
            raise Refused(f'--proof takes "N=check-id: evidence", got {item!r}', 2)
        if not 1 <= int(index) <= len(task.get('acceptance') or []):
            raise Refused(f'unknown acceptance criterion {index}', 2)
        if text.strip().split(':', 1)[0] not in checks:
            raise Refused(f'proof must name a selected passing check: {text.strip()!r}', 2)
        proof[index.strip()] = text.strip()
    missing = [str(n) for n in range(1, len(task.get('acceptance') or []) + 1) if str(n) not in proof]
    if missing:
        raise Refused(f'name what proves each acceptance criterion: add --proof for {", ".join(missing)} '
                      f'(`show {task["id"]}` lists them)')
    return proof


def code_changes(root, *revisions):
    """Changed files without the runner's own records, or None when git cannot compare."""
    names = git(root, 'diff', '--name-only', '--no-renames', *revisions)
    return None if names is None else [name for name in names.splitlines() if not name.startswith(BOOKKEEPING)]


def owner_merged(root, task, base):
    """The merged pull request of a task, or None. Refuses when the local branch has work that is not in it."""
    branch = task['branch']
    pr = pull_request(root, branch, base, task.get('baseCommit'))
    if pr is None or pr.get('state') != 'MERGED':
        return None
    head = pr['headRefOid']
    if git(root, 'cat-file', '-e', head) is None:
        git_or_refuse(root, 'fetch', '--quiet', 'origin', f'refs/pull/{pr["number"]}/head')
    if git(root, 'rev-parse', '--verify', '--quiet', f'refs/heads/{branch}') is not None:
        # `...` ignores commits the owner added on GitHub; `..` accepts an amended commit with the same content
        extra = code_changes(root, f'{head}...refs/heads/{branch}')
        if extra and code_changes(root, f'{head}..refs/heads/{branch}'):
            raise Refused(f'{pr["url"]} is merged, but {branch} has work that is not in it: {", ".join(extra[:5])}. '
                          'Ask the user what to do with it')
        if current_branch(root) != branch:
            raise Refused(f'{pr["url"]} is merged: `git switch {branch}`, then `done {task["id"]}` again')
    return pr


def close_merged(state, task, pr, base):
    """Record what the owner merged and the checks that never passed on it."""
    root, head, evidence = state.root, pr['headRefOid'], task.get('evidence') or {}
    # a recorded pass counts only when the files it ran on are the files that were merged
    proven = evidence.get('filesHash') == state.files_hash() and not evidence.get('changedDuringRun') \
        and code_changes(root, head, 'HEAD') == []
    passed = {check.get('id') for check in evidence.get('checks') or [] if check.get('outcome') == 'passed'} if proven else set()
    selected = verification.select(state.config, code_changes(root, f'{task["baseCommit"]}...{head}'), task.get('verification') or [])
    missing = [name for name in selected if name not in passed]
    task['state'], task['blockedReason'] = 'passing', None
    task['delivery'] = {'mode': 'merged', 'branch': task['branch'], 'base': base, 'url': pr['url']}
    task['evidence'] = dict(evidence, version=3, status='merged', at=now(), doneAt=now(), taskHash=task_hash(task), notPassed=missing)
    task.setdefault('notes', []).append(f'{now()[:10]} the owner merged {pr["url"]}')
    state.save()
    print(f'the owner merged {pr["url"]}')
    if missing:
        print(f'checks without a pass: {", ".join(missing)}; run `check {" ".join(missing)}`')
    print(f'{TASKS}/{task["id"]}.json goes with the next pull request')


def cmd_done(root, args):
    resumed = merged = False
    with Lock(root):
        state = State(root)
        task = state.task(args.id, include_archived=True)
        state.refuse_elsewhere(task['id'])
        settings = delivery(state)
        info = task.get('delivery') or {}
        if args.merge is not None:  # kept in the record, so that a later `done` or `reopen` cannot forget it
            task['ownerMerges'] = not args.merge
            state.save()
        pr = None
        if settings['mode'] == 'pr' and task.get('branch') and task in state.tasks \
                and (task.get('state') in ('active', 'blocked', 'verified') or info.get('mode') == 'pr'):
            git(root, 'fetch', '--quiet', 'origin')
            state.forget_base()
            pr = owner_merged(root, task, settings['base'])
            if pr and (task['state'] != 'passing' or unmerged(state, task)):
                here, pending = current_branch(root), uncommitted(root)
                if pending and here == task['branch']:
                    raise Refused(f'{pr["url"]} is merged, but these files are uncommitted: {", ".join(pending[:5])}. '
                                  'Ask the user what to do with them')
                close_merged(state, task, pr, settings['base'])
                if here != task['branch']:  # its branch is gone, so there is nothing to clean up
                    return 0
                return finish_merge(root, task['id'], task['branch'], settings['base'], None, pr['headRefOid'])
        if settings['mode'] == 'pr' and task.get('state') == 'passing' and info.get('mode'):
            merged, resumed = not unmerged(state, task), True
            if not merged:
                reason = stale_reason(state, task)
                if (task.get('evidence') or {}).get('version') != 3 or reason:
                    raise Refused(f'{task["id"]} needs fresh verification before delivery: '
                                  f'{reason or "old evidence version"}; reopen, verify and review again')
            done_at = (task.get('evidence') or {}).get('commit')
            later = code_changes(root, done_at, f'refs/heads/{info.get("branch")}') if done_at else None
            if later and not merged:
                raise Refused(f'{task["id"]} changed after done ({", ".join(later[:5])}): `reopen {task["id"]} --reason "..."`, '
                              f'then verify, commit and `done {task["id"]} --proof ...`')
        else:
            if task.get('state') != 'verified':
                raise Refused(f'{task["id"]} is {task.get("state")}; `verify {task["id"]}` must pass first')
            proof = parse_proof(args.proof or [f'{key}={value}' for key, value in
                                (task.get('evidence') or {}).get('proof', {}).items()], task)
            reason = stale_reason(state, task)
            if reason:
                raise Refused(f'{task["id"]} evidence is stale ({reason}); run `verify {task["id"]}` again')
            if needs_review(state, task) and not review_passed(state, task):
                raise Refused(f'{task["id"]} needs an independent review of the current files: a reviewer with fresh context '
                              f'reads `show {task["id"]}` and `git diff`, then records `review {task["id"]} --pass|--fail --summary "..."`')
            commit = None
            pending = uncommitted(root)
            if pending is not None:
                if pending:
                    raise Refused('commit the verified change first; uncommitted: ' + ', '.join(pending[:5])
                                  + (' ...' if len(pending) > 5 else ''))
                commit = (git(root, 'rev-parse', '--short', 'HEAD') or '').strip() or None
            if settings['mode'] == 'pr':
                require_task_branch(state, task, settings)
                if task['branch'] == settings['base']:
                    raise Refused(f'{task["id"]} is on {settings["base"]}, which changes only through pull requests: '
                                  f'`git switch -c {branch_name(task)}`, then `done {task["id"]}` again')
                task['delivery'] = {'mode': 'pr', 'branch': task['branch'], 'base': settings['base']}
            task['state'] = 'passing'
            task['evidence'].update({'commit': commit, 'doneAt': now(), 'proof': proof})
            state.save()
            if settings['mode'] != 'pr':
                ready = state.ready()
                print(f'{task["id"]} passing' + (f' at {commit}' if commit else ''))
                print('next: ' + (f'`start {ready[0]["id"]}`' if ready else '`status`')
                      + f'; commit {TASKS} with your next change')
                return 0
    if merged:
        base = info.get('base') or settings['base']
        if pr is None or current_branch(root) != info['branch']:  # without the pull request, the branch may hold more
            print(f'{args.id} is already merged into {base}')
            return 0
        return finish_merge(root, args.id, info['branch'], base, None, pr['headRefOid'])
    return deliver(root, args.id, settings, resumed)


def task_commits(root, base, branch):
    """(subject, body) of the commits the pull request delivers, oldest first, without the runner's own."""
    log = git(root, 'log', '--no-merges', '--reverse', '--format=%s%x1f%b%x1e',
              f'refs/remotes/origin/{base}..refs/heads/{branch}') or ''
    commits = [entry.strip('\n').split('\x1f', 1) for entry in log.split('\x1e') if entry.strip()]
    return [(subject, body.strip()) for subject, body in commits
            if not re.fullmatch(r'chore: record \S+ delivery', subject)]


def pr_title(task, commits):
    title = commits[0][0] if commits else f'{task.get("type") or "feat"}: {task.get("behavior") or task["id"]}'
    return shorten(title, 72)


def pr_body(task, commits, head):
    """Summary from the commit bodies, then a short test plan; proof and review notes stay in the task record."""
    summary = '\n\n'.join(body for _, body in commits if body) or shorten(task.get('behavior') or '', 200)
    lines = ['## Summary', '', summary]
    if len(commits) > 1:
        lines += ['', '## Changes', ''] + [f'- {subject}' for subject, _ in commits]
    checks = (task.get('evidence') or {}).get('checks') or []
    passed = [check.get('id') for check in checks if check.get('outcome') == 'passed']
    if checks:
        lines += ['', '## Test plan', '']
        if passed:
            lines.append(f'- [x] `{"`, `".join(passed)}` passed (`{head[:7]}`)')
        lines += [f'- [ ] {check.get("id")} ({check.get("outcome")})' for check in checks
                  if check.get('outcome') != 'passed']
    return '\n'.join(lines) + '\n'


def pull_request(root, branch, base, since=None):
    """The branch's pull request into `base`, or None. One merged before `since` belongs to an earlier branch of that name."""
    shown = gh(root, 'pr', 'view', branch, '--json', 'number,url,state,headRefOid,baseRefName,mergeCommit')
    if shown.returncode != 0:
        return None
    try:
        pr = json.loads(shown.stdout)
    except ValueError:
        return None
    merge = (pr.get('mergeCommit') or {}).get('oid')
    old = merge and since and git(root, 'merge-base', '--is-ancestor', merge, since) is not None
    return None if old or pr.get('baseRefName') != base else pr


def wait_for_checks(root, number_, settings):
    """Return a check outcome; 'not-required' means no remote checks under an explicit local-verification policy."""
    started = time.monotonic()
    workflows = root / '.github/workflows'
    expect_checks = workflows.is_dir() and any('pull_request' in path.read_text(encoding='utf-8', errors='replace')
                                               for path in workflows.glob('*.y*ml'))
    while True:
        result = gh(root, 'pr', 'checks', str(number_), '--json', 'name,bucket,link')
        elapsed = time.monotonic() - started
        try:
            checks = json.loads(result.stdout)
        except ValueError:
            if 'no checks reported' not in result.stderr:  # not logged in, network, rate limit: never read as "no checks"
                return 'error', (result.stderr or result.stdout).strip()[-400:]
            checks = []
        if not checks:
            if settings.get('requireRemoteChecks', True) is False:
                return 'not-required', []
            if expect_checks and elapsed < min(settings['register'], settings['wait']):
                time.sleep(settings['poll'])
                continue
            return 'pending', [{'name': 'CI checks have not been reported'}]
        failed = [check for check in checks if check.get('bucket') in ('fail', 'cancel')]
        pending = [check for check in checks if check.get('bucket') == 'pending']
        if failed:
            return 'fail', failed
        if not pending and all(check.get('bucket') == 'pass' for check in checks):
            return 'pass', checks
        if not pending:
            return 'fail', checks
        if elapsed >= settings['wait']:
            return 'pending', pending
        time.sleep(settings['poll'])


def deliver(root, task_id, settings, resumed):
    """Push the task branch, open its pull request, wait for the checks, and merge the verified commit unless the owner does that."""
    task = State(root).task(task_id)
    info = task['delivery']
    branch, base = info['branch'], info.get('base') or settings['base']
    try:
        if current_branch(root) == branch and git(root, 'status', '--porcelain', '--', TASKS):
            git_or_refuse(root, 'add', '--all', TASKS)
            git_or_refuse(root, 'commit', '--quiet', '-m', f'chore: record {task_id} delivery', '--', TASKS)
        git_or_refuse(root, 'push', '--quiet', '-u', 'origin', f'{branch}:{branch}')
    except Refused as error:
        print(f'{task_id} is passing locally but not delivered: {error}')
        print(f'next: fix the push problem, then `done {task_id}` again')
        return 1
    head = (git(root, 'rev-parse', f'refs/heads/{branch}') or '').strip()
    if not shutil.which('gh'):
        print(f'{task_id} is pushed to {branch}, but the GitHub CLI (gh) is not installed: '
              f'install it, run `gh auth login`, then `done {task_id}` again')
        return 1
    pr = pull_request(root, branch, base, task.get('baseCommit'))
    if resumed and pr is not None and pr.get('state') == 'CLOSED':
        print(f'{pr["url"]} was closed without merging. Ask the user why, then `reopen {task_id} --reason "..."` '
              f'to change the work (and `drop` it after reopening if it is not wanted)')
        return 1
    if pr is None or pr.get('state') == 'CLOSED':
        body = root / RUNS / f'{task_id}-pull-request.md'
        body.parent.mkdir(parents=True, exist_ok=True)
        commits = task_commits(root, base, branch)
        body.write_text(pr_body(task, commits, head), encoding='utf-8')
        created = gh(root, 'pr', 'create', '--base', base, '--head', branch, '--title', pr_title(task, commits),
                     '--body-file', str(body))
        if created.returncode != 0:
            print(f'could not open a pull request: {(created.stderr or created.stdout).strip()[-400:]}')
            print(f'next: fix that (for example `gh auth login`), then `done {task_id}` again')
            return 1
        pr = pull_request(root, branch, base)
        if pr is None:
            print(f'opened a pull request for {branch}, but could not read it back; run `done {task_id}` again')
            return 1
    print(f'pull request: {pr["url"]}')
    if pr.get('state') != 'MERGED':
        outcome, checks = wait_for_checks(root, pr['number'], settings)
        if outcome == 'error':
            print(f'could not read the checks: {checks}')
            print(f'next: fix that (for example `gh auth login`), then `done {task_id}` again')
            return 1
        if outcome == 'fail':
            names = ', '.join(f'{check.get("name")} ({check.get("link")})' for check in checks)
            with Lock(root):
                state = State(root)
                failed = state.task(task_id)
                failed['state'] = 'active'
                failed.setdefault('notes', []).append(f'{now()[:10]} checks failed on {pr["url"]}: {names}')
                state.save()
            print(f'checks failed: {names}')
            print(f'{task_id} is active again. next: read the failure (the link, or `gh run view RUN_ID --log-failed`), fix it, commit, '
                  f'`verify {task_id}`, then `done {task_id} --proof ...`')
            return 1
        if outcome == 'pending':
            print('checks are still running: ' + ', '.join(check.get('name', '?') for check in checks))
            print(f'next: `done {task_id}` again to wait for them')
            return 1
        if outcome == 'not-required':
            print(f'GitHub checks: not required for {base}; delivery uses the recorded local verification')
        else:
            print('checks: ' + ', '.join(f'{check.get("name")} {check.get("bucket")}' for check in checks))
        if task.get('ownerMerges'):
            ready = State(root).ready()
            print(waiting_line(task))
            print('next: tell the user' + (f', then `start {ready[0]["id"]}`' if ready else ''))
            return 0
        attempt = gh(root, 'pr', 'merge', str(pr['number']), f'--{settings["merge"]}', '--delete-branch',
                     '--match-head-commit', head)
        # the exit code is not the answer: a merge queue exits 0 without merging, and gh can fail after merging
        pr = pull_request(root, str(pr['number']), base) or pr
        if pr.get('state') != 'MERGED':
            detail = (attempt.stderr or attempt.stdout).strip()[-400:] or 'GitHub accepted the merge request'
            print(f'{task_id} is not merged yet: {detail}')
            print(f'next: a required approval needs the user; a conflict needs `git merge origin/{base}`, `reopen {task_id}`, '
                  f'verify and `done`; a merge queue or new checks need `done {task_id}` again later')
            return 1
    return finish_merge(root, task_id, branch, base, pr['url'], pr['headRefOid'])


def finish_merge(root, task_id, branch, base, url, head):
    """Switch to the updated base branch and delete the task branch; uncommitted queue changes are kept."""
    taken = take_records(root)
    if current_branch(root) == branch:  # records committed after the last push exist on this branch only
        for name in (git(root, 'diff', '--name-only', '--no-renames', f'{head}...HEAD', '--', TASKS) or '').splitlines():
            _, text = taken.get(root / name, (None, record_text(root / name)))
            taken[root / name] = (git(root, 'show', f'{head}:{name}'), text)
    try:
        if current_branch(root) != base and git(root, 'switch', base) is None:
            git(root, 'switch', '-c', base, f'origin/{base}')
        pulled = git(root, 'pull', '--ff-only', '--quiet', 'origin', base)
    finally:
        put_records(taken)
    if current_branch(root) != branch:
        git(root, 'branch', '-D', branch)
        git(root, 'branch', '-D', '-r', f'origin/{branch}')
    print(f'{task_id} merged into {base}' + (f': {url}' if url else ''))
    if current_branch(root) != base:
        print(f'note: could not switch to {base}; run `git switch {base}` and `git pull --ff-only origin {base}`')
    elif pulled is None:
        print(f'note: could not fast-forward local {base}; run `git pull --ff-only origin {base}`')
    ready = State(root).ready()
    print('next: ' + (f'`start {ready[0]["id"]}`' if ready else '`status`'))
    return 0


def cmd_archive(root, args):
    with Lock(root):
        state = State(root)
        selected = [state.task(task_id) for task_id in dict.fromkeys(args.ids)] if args.ids \
            else state.with_state('passing', 'dropped')
        bases = {(task.get('delivery') or {}).get('base') or 'main' for task in selected
                 if task.get('state') == 'passing' and task.get('delivery')}
        if bases and delivery(state)['mode'] == 'pr':
            git_or_refuse(root, 'fetch', '--quiet', 'origin', *sorted(bases))
            state.forget_base()
        completed = []
        for task in selected:
            if task.get('state') not in ('passing', 'dropped'):
                raise Refused(f'{task["id"]} is unfinished; only completed or dropped tasks can be archived')
            # an older branch that removed the record would conflict with the base branch, so its fork point must have it
            base = (task.get('delivery') or {}).get('base') or 'main'
            fork = (git(root, 'merge-base', 'HEAD', f'refs/remotes/origin/{base}') or '').strip()
            if task.get('state') == 'passing' and task.get('delivery') \
                    and (task['id'] in state.elsewhere() or not holds(state.record_at(fork, task['id']), task)):
                if args.ids:
                    raise Refused(f'{task["id"]} is not confirmed merged in this branch; finish delivery, and archive on a newer branch')
                continue
            reason = stale_reason(state, task)
            if reason:
                raise Refused(f'{task["id"]}: {reason}; resolve it before archiving')
            path = root / ARCHIVE / f'{task["id"]}.json'
            if path.exists() and read_json(path) != task:
                raise Refused(f'{path} already contains a different record; nothing was archived')
            completed.append(task)
        if completed:
            (root / ARCHIVE).mkdir(parents=True, exist_ok=True)
            for task in completed:
                path = root / ARCHIVE / f'{task["id"]}.json'
                if not path.exists():
                    write_json(path, task)
            state.tasks[:] = [task for task in state.tasks if task not in completed]
            state.save()
    print(f'archived {len(completed)} tasks in {ARCHIVE}; {len(state.tasks)} tasks remain in the queue')
    return 0


def cmd_validate(root, args):
    found = problems(State(root))
    for problem in found:
        print(problem)
    print('ok' if not found else f'{len(found)} problem(s)')
    return 1 if found else 0


def cmd_plan(root, args):
    state = State(root)
    task = state.task(args.id) if args.id else None
    paths = args.paths if args.paths is not None else changed_since(root, task.get('baseCommit') if task else 'HEAD')
    names = verification.select(state.config, paths, task.get('verification', []) if task else [])
    print('Changed paths: ' + ', '.join(paths or ['unknown or none']))
    print('Checks: ' + ', '.join(names))
    return 0


def cmd_check(root, args):
    """Run the shared check registry without changing task state (also used by CI)."""
    state = State(root)
    checks = state.checks()
    selected = args.ids or ([check['id'] for check in checks.values() if check.get('required') or check.get('ci')]
                            if args.ci else verification.select(state.config, changed_since(root, 'HEAD')))
    unknown = [name for name in selected if name not in checks]
    if args.lane and not unknown:
        selected = [name for name in selected if verification.lane(checks[name]) == args.lane]
    if unknown or not selected:
        raise Refused('unknown or empty check selection: ' + ', '.join(unknown), 2)
    runs = root / RUNS
    runs.mkdir(parents=True, exist_ok=True)
    stamp = now().replace('-', '').replace(':', '')
    results = verification.run(root, checks, selected,
        lambda check: run_check(root, check, runs / f'check-{stamp}-{check["id"]}.log'),
        state.file_digests(), changed_since(root, 'HEAD'), args.ci or getattr(args, 'fresh', False), state.file_digests,
        stop_running)
    for result in results:
        print(f'{result["id"]}: {result["outcome"]}' + (f' ({result["log"]})' if result['log'] else ''))
        if result['outcome'] != 'passed':
            print(tail(root / result['log']))
    return 0 if all(result['outcome'] == 'passed' for result in results) else 1


def cmd_drop(root, args):
    def change(state, task):
        if task.get('state') in ('passing', 'dropped'):
            raise Refused(f'{task["id"]} is {task.get("state")}; drop applies to unfinished tasks')
        task['state'], task['blockedReason'] = 'dropped', None
        task.setdefault('notes', []).append(f'{now()[:10]} dropped: {args.reason}')
        waiting = [other['id'] for other in state.tasks if task['id'] in (other.get('dependsOn') or [])
                   and other.get('state') not in ('passing', 'dropped')]
        return f'dropped {task["id"]}' + (f'\nstill depending on it: {", ".join(waiting)} (`edit ID --after ...`)' if waiting else '')
    return transition(root, args.id, change)


def needs_review(state, task):
    """A task asked for review, or it changed more than docs: code never merges on its author's word alone."""
    if task.get('review'):
        return True
    paths = changed_since(state.root, task.get('baseCommit'))
    if paths is None:  # a git repository whose diff failed (such as a missing base commit) cannot prove docs-only
        return git(state.root, 'rev-parse', '--is-inside-work-tree') is not None
    return not docs_only(paths)


def review_passed(state, task):
    review = (task.get('evidence') or {}).get('review') or {}
    return review.get('result') == 'pass' and review.get('filesHash') == state.files_hash()


def cmd_review(root, args):
    if args.result is None:
        raise Refused('give --pass or --fail', 2)

    def change(state, task):
        if task.get('state') != 'verified':
            raise Refused(f'{task["id"]} is {task.get("state")}; review a task after `verify {task["id"]}` passes')
        reason = stale_reason(state, task)
        if reason:
            raise Refused(f'{task["id"]} evidence is stale ({reason}); `verify {task["id"]}` again before the review')
        task['evidence']['review'] = {'result': args.result, 'by': args.by, 'summary': args.summary,
                                      'at': now(), 'filesHash': state.files_hash()}
        task.setdefault('notes', []).append(f'{now()[:10]} review {args.result} by {args.by}: {args.summary}')
        if args.result == 'fail':
            task['state'] = 'active'
            return f'review failed for {task["id"]}; it is active again\nnext: fix the findings, then `verify {task["id"]}`'
        return f'review passed for {task["id"]}\nnext: commit, then `done {task["id"]} --proof ...`'
    return transition(root, args.id, change)


def cmd_wrapup(root, args):
    state = State(root)
    in_progress = state.in_progress()
    if in_progress and not args.note:
        raise Refused(f'{in_progress[0]["id"]} is {in_progress[0]["state"]}: add --note "what is done, what is next" '
                      'so the next session can continue', 2)
    found = problems(state)
    for task in in_progress:
        reason = stale_reason(state, task)
        if task.get('state') != 'verified' or reason:
            found.append(f'{task["id"]}: {reason or "verification not passed"}; run verify')
    leftovers = debug_leftovers(root)
    found += [f'debug leftover {hit}' for hit in (leftovers or [])[:10]]
    pending = uncommitted(root) or []
    if pending and not args.note:
        found.append(f'{len(pending)} uncommitted paths and no --note explaining them')
    settings = delivery(state)
    if settings['mode'] == 'pr' and pending and current_branch(root) == settings['base']:
        found.append(f'uncommitted changes on {settings["base"]}, which changes only through pull requests; move them to a task')
    with Lock(root):
        state = State(root)
        for task in state.in_progress():
            task.setdefault('notes', []).append(f'{now()[:10]} {args.note}')
        state.save()
    (root / RUNS).mkdir(parents=True, exist_ok=True)
    write_json(root / RUNS / 'wrapup.json', {'at': now(), 'clean': not found, 'problems': found[:10], 'note': args.note})
    if leftovers is None:
        print('debug leftovers were not checked: this is not a git repository')
    if pending:
        print('uncommitted: ' + ', '.join(pending[:5]) + (' ...' if len(pending) > 5 else ''))
    for problem in found:
        print(f'problem: {problem}')
    print('wrapup: clean' if not found else f'wrapup: not clean ({len(found)} problems); fix them or leave them for the next session')
    return 0 if not found else 1


def cmd_hook(root, args):
    """Git runs `pre-commit` and `pre-push` through the hooks that `start` installs; `install` sets them up by hand."""
    if args.name == 'install':
        if git(root, 'rev-parse', '--is-inside-work-tree') is None:
            raise Refused('not a git repository')
        for note in ensure_hooks(root):
            print(note)
        print('hooks: pre-commit runs the checks marked "precommit"; pre-push blocks pushes to the base branch')
        return 0
    state = State(root)
    if args.name == 'pre-push':
        settings = delivery(state)
        if settings['mode'] != 'pr' or os.environ.get('HARNESS_BASE_PUSH') == '1':
            return 0
        for line in sys.stdin:  # one line per ref: <local ref> <local sha> <remote ref> <remote sha>
            fields = line.split()
            if len(fields) == 4 and fields[2] == f'refs/heads/{settings["base"]}':
                print(f'Blocked by the harness: {settings["base"]} changes only through pull requests. '
                      'Finish the task with: python3 scripts/harness.py done ID', file=sys.stderr)
                return 1
        return 0
    runs = root / RUNS
    runs.mkdir(parents=True, exist_ok=True)
    stamp = now().replace('-', '').replace(':', '')
    staged = (git(root, 'diff', '--cached', '--name-only', '--no-renames') or '').splitlines()
    paths = [name for name in staged if name and not name.startswith(BOOKKEEPING)]
    unstaged = git(root, 'diff', '--name-only')
    if unstaged is None or any(not p.startswith(BOOKKEEPING) for p in unstaged.splitlines()):
        raise Refused('stage the complete change before verification and commit; unstaged files cannot prove the index')
    selected = [name for name in verification.select(state.config, paths)
                if state.checks()[name].get('precommit')]
    results = verification.run(root, state.checks(), selected,
        lambda check: run_check(root, check, runs / f'precommit-{stamp}-{check["id"]}.log'),
        state.file_digests(), paths, snapshot=state.file_digests, stop=stop_running)
    failed = [result for result in results if result['outcome'] != 'passed']
    for result in failed:
        print(f'pre-commit: {result["id"]} {result["outcome"]} (exit {result["exit"]}), log {result["log"]}\n'
              + tail(root / result['log']), file=sys.stderr)
    if failed:
        print('fix it and commit again; never skip this hook with --no-verify', file=sys.stderr)
    return 1 if failed else 0


def parser():
    top = argparse.ArgumentParser(prog='harness.py', description=__doc__.splitlines()[0])
    top.add_argument('--root', type=Path, default=Path(__file__).resolve().parent.parent,
                     help='repository root (default: the parent of this script\'s folder)')
    sub = top.add_subparsers(dest='command', metavar='COMMAND')
    sub.required = True

    def command(name, handler, help_text, *arguments):
        item = sub.add_parser(name, help=help_text, description=help_text)
        for flags, options in arguments:
            item.add_argument(*flags, **options)
        item.set_defaults(handler=handler)

    task_id = (['id'], {'help': 'task id, e.g. F001'})
    many = {'action': 'append', 'default': []}
    keep_help = 'what must not change while the task is built: a path glob such as public/* or a behavior (repeat)'
    type_help = 'kind of change; names the branch'
    command('status', cmd_status, 'where things stand and the next step; start every session here')
    command('list', cmd_list, 'one line per open task', (['--all'], {'action': 'store_true', 'help': 'include passing and dropped tasks'}))
    command('show', cmd_show, 'task instructions, verification summary and recent notes', task_id,
            (['--history'], {'action': 'store_true', 'help': 'include complete notes and per-check results'}))
    command('archive', cmd_archive, 'move completed and dropped tasks to docs/archive; retain unfinished and unmerged work',
            (['ids'], {'nargs': '*', 'help': 'task ids; omit to archive all completed tasks'}))
    command('add', cmd_add, 'queue a task',
            (['behavior'], {'help': 'observable outcome, one sentence'}),
            (['--type'], {'choices': TYPES, 'default': 'feat', 'help': type_help}),
            (['--accept'], dict(many, help='acceptance criterion (repeat)')),
            (['--check'], dict(many, help='check id from docs/config.json (repeat)')),
            (['--after'], dict(many, help='task id this depends on (repeat)')),
            (['--ref'], dict(many, help='related id in docs, e.g. R-2 or A-1 (repeat)')),
            (['--keep'], dict(many, help=keep_help)),
            (['--review'], {'action': 'store_true', 'help': 'require an independent review before done'}))
    command('edit', cmd_edit, 'change a task; each list option replaces the list ("none" clears it)', task_id,
            (['--behavior'], {}), (['--type'], {'choices': TYPES, 'help': type_help}),
            (['--accept'], dict(many)), (['--check'], dict(many)),
            (['--after'], dict(many)), (['--ref'], dict(many)), (['--keep'], dict(many, help=keep_help)),
            (['--review'], {'choices': ['on', 'off'], 'help': 'require an independent review before done'}))
    command('review', cmd_review, 'record an independent review of a verified task', task_id,
            (['--pass'], {'dest': 'result', 'action': 'store_const', 'const': 'pass'}),
            (['--fail'], {'dest': 'result', 'action': 'store_const', 'const': 'fail'}),
            (['--summary'], {'required': True, 'help': 'findings, with evidence'}),
            (['--by'], {'default': 'reviewer', 'help': 'who reviewed, e.g. subagent or a name'}))
    command('wrapup', cmd_wrapup, 'report verification, debug leftovers and uncommitted work without running tests',
            (['--note'], {'help': 'what is done and what is next; required while a task is in progress'}))
    command('start', cmd_start, 'make a ready task active on its own branch (one task in progress at a time)', task_id)
    command('verify', cmd_verify, 'run relevant checks and record evidence for each acceptance criterion', task_id,
            (['--fresh'], {'action': 'store_true', 'help': 'rerun even matching successful checks'}),
            (['--proof'], dict(many, help='N=check-id: evidence (one per acceptance criterion)')))
    command('done', cmd_done, 'finish a verified, committed task: push, pull request, checks, merge', task_id,
            (['--proof'], dict(many, help='N=test or check that proves acceptance criterion N (one per criterion)')),
            (['--merge'], {'action': argparse.BooleanOptionalAction,
                           'help': '--no-merge leaves the open pull request to the owner, --merge takes that back'}))
    command('block', cmd_block, 'stop a task that cannot proceed', task_id, (['--reason'], {'required': True}))
    command('drop', cmd_drop, 'remove an unfinished task from the plan, keeping its record', task_id,
            (['--reason'], {'required': True}))
    command('reopen', cmd_reopen, 'return a verified or passing task to active', task_id, (['--reason'], {'required': True}))
    command('note', cmd_note, 'append a short dated note: decision, finding, or next step', task_id, (['text'], {}))
    command('validate', cmd_validate, 'check docs/tasks and docs/config.json for structural problems')
    command('plan', cmd_plan, 'show selected checks without executing them',
            (['id'], {'nargs': '?'}), (['--paths'], {'nargs': '+'}))
    command('check', cmd_check, 'run named checks, or the required checks; does not change task state',
            (['ids'], {'nargs': '*'}), (['--fresh'], {'action': 'store_true'}), (['--ci'], {'action': 'store_true', 'help': 'include CI-only checks'}),
            (['--lane'], {'help': 'only the selected checks of this lane (a CI job runs one lane)'}))
    command('hook', cmd_hook, 'git hooks: pre-commit runs the checks marked "precommit", pre-push blocks pushes to the '
            'base branch; `hook install` sets them up (`start` does it too)', (['name'], {'choices': ('install',) + HOOKS}))
    return top


def main(argv=None):
    args = parser().parse_args(argv)
    root = args.root.resolve()
    try:
        return args.handler(root, args)
    except Refused as error:
        print(f'error: {error}', file=sys.stderr)
        return error.code


if __name__ == '__main__':
    # SIGTERM would end Python without unwinding, leaving a running check's process group behind.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    sys.exit(main())
