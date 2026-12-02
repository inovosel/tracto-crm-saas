"""Exercise two disposable CRM projects using the per-instance Compose launcher."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import socket
import sqlite3
import stat
import subprocess
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
LAUNCHER = ROOT / 'scripts' / 'compose-instance.sh'
PG_BACKUP = ROOT / 'scripts' / 'postgres-backup.sh'
SCHEDULED_BACKUP = ROOT / 'scripts' / 'backup-instance.sh'
CHECK_BACKUP = ROOT / 'scripts' / 'check-backup.sh'
RESTORE = ROOT / 'scripts' / 'restore-instance.sh'
STATE = '/api/crm/state'


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


HTTP = urllib.request.build_opener(NoRedirect())


def available_ports():
    with socket.socket() as first, socket.socket() as second:
        first.bind(('127.0.0.1', 0))
        second.bind(('127.0.0.1', 0))
        return [first.getsockname()[1], second.getsockname()[1]]


def request(base, path, *, method='GET', data=None, headers=None):
    req = urllib.request.Request(base + path, data=data, method=method, headers=headers or {})
    try:
        response = HTTP.open(req, timeout=10)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        return response.status, response.headers, response.read()


def login(base, name, expected):
    status, headers, _ = request(base, '/login', method='POST', headers={'Origin': base},
                                 data=urllib.parse.urlencode({
                                     'email': f'{name}@example.test',
                                     'password': f'isolation-test-{name}-password',
                                 }).encode())
    assert status == expected, (name, status, expected)
    return headers.get('Set-Cookie', '').split(';', 1)[0]


def compose(project, directory, postgres, *args, check=True, capture_output=False):
    options = ['--source-data']
    if postgres:
        options.append('--postgres')
    return subprocess.run(
        ['bash', str(LAUNCHER), project, str(directory), *options, *args],
        cwd=ROOT, env={**os.environ, 'PORT': '1'}, check=check, capture_output=capture_output, text=True,
    )


def prepare(directory, name, port):
    reference = directory / 'instance-data'
    reference.mkdir(parents=True)
    for asset in ROOT.joinpath('public').glob('crm-prospect-*.json'):
        reference.joinpath(asset.name).write_text(asset.read_text())
    reference.joinpath('crm-distributors-europe.json').write_text('[]')
    reference.joinpath('tabidoo-data.js').write_text(f'window.TRACTO_TABIDOO=null; // {name} test fixture')
    base = f'http://127.0.0.1:{port}'
    directory.joinpath('.env').write_text(
        f'ADMIN_EMAIL={name}@example.test\nADMIN_PASSWORD=isolation-test-{name}-password\n'
        f'PORT={port}\nAPP_URL={base}\n'
        f'POSTGRES_PASSWORD=isolation-app-{name}\nPOSTGRES_ADMIN_PASSWORD=isolation-db-admin-{name}\n')

    return base


def snapshot(base, cookie):
    status, _, body = request(base, STATE, headers={'Cookie': cookie})
    assert status == 200, status
    return json.loads(body)

def verify_readiness(base, ready=True):
    status, headers, body = request(base, '/healthz')
    assert status == (200 if ready else 503), (status, ready)
    assert headers['Cache-Control'] == 'private, no-store'
    assert json.loads(body) == {'status': 'ok' if ready else 'unavailable'}


def save_marker(base, cookie, name):
    original = snapshot(base, cookie)
    marker = json.dumps([{'text': f'{name} isolation fixture'}])
    original['state']['tracto_demo_activities'] = marker
    status, _, _ = request(base, STATE, method='PUT',
                           headers={'Cookie': cookie, 'Origin': base, 'Content-Type': 'application/json'},
                           data=json.dumps({'state': original['state'], 'revision': original['revision']}).encode())
    assert status == 200, status
    return marker


def scheduled_backup(project, directory):
    name, config, postgres = project
    directory.mkdir(exist_ok=True)
    arguments = [str(SCHEDULED_BACKUP), name, str(config), str(directory)]
    if postgres:
        arguments.append('--postgres')
    result = subprocess.run(arguments, check=True, text=True, stdout=subprocess.PIPE)
    backup_dir = Path(result.stdout.strip())
    assert backup_dir.parent == directory.resolve(), backup_dir
    assert stat.S_IMODE(backup_dir.stat().st_mode) == 0o700
    filename = 'crm.dump' if postgres else 'crm.sqlite'
    archive = backup_dir / filename
    assert stat.S_IMODE(archive.stat().st_mode) == 0o600
    checksum = hashlib.sha256(archive.read_bytes()).hexdigest()
    manifest = backup_dir / 'SHA256SUMS'
    assert stat.S_IMODE(manifest.stat().st_mode) == 0o600
    assert manifest.read_text() == f'{checksum}  {filename}\n'
    check = [str(CHECK_BACKUP), name, str(directory), '60']
    if postgres:
        check.append('--postgres')
    checked = subprocess.run(check, check=True, text=True, capture_output=True)
    verified = Path(checked.stdout.strip())
    assert verified.parent == directory.resolve() and (verified / filename).is_file()
    return archive


def restore(project, archive, check=True):
    name, config, postgres = project
    arguments = [str(RESTORE), name, str(config), str(archive.parent)]
    if postgres:
        arguments.append('--postgres')
    return subprocess.run(arguments, check=check, capture_output=not check, text=True)


def verify_scheduled_sqlite(source, base, cookie, expected, temporary, suffix):
    directory = temporary / 'scheduled sqlite backups'
    first = scheduled_backup(source, directory)
    second = scheduled_backup(source, directory)
    assert first != second and first.is_file()
    with sqlite3.connect(second) as database:
        assert database.execute('PRAGMA integrity_check').fetchone() == ('ok',)
        assert database.execute('SELECT count(*) FROM sessions').fetchone() == (0,)
        state = database.execute('SELECT state FROM snapshot WHERE id=1').fetchone()[0]
        assert json.loads(state)['tracto_demo_activities'] == expected
    published = set(directory.iterdir())
    failed = subprocess.run([str(SCHEDULED_BACKUP), source[0],
                             str(temporary / 'missing config'), str(directory)],
                            capture_output=True, text=True)
    assert failed.returncode != 0 and not failed.stdout
    assert set(directory.iterdir()) == published

    target = (f'test-{suffix}-sqlite-restore', temporary / 'sqlite restore config', False)
    restored_base = prepare(target[1], 'restore', available_ports()[0])
    expected_state = snapshot(base, cookie)
    try:
        corrupt = temporary / 'corrupt sqlite backup'
        corrupt.mkdir()
        corrupt_archive = corrupt / second.name
        corrupt_archive.write_bytes(second.read_bytes() + b'corruption')
        (corrupt / 'SHA256SUMS').write_bytes((second.parent / 'SHA256SUMS').read_bytes())
        missing_config = (target[0], temporary / 'missing config', False)
        refusal = restore(missing_config, corrupt_archive, check=False)
        assert refusal.returncode != 0 and 'SHA-256' in refusal.stderr, refusal.stderr

        compose(*target, 'build', 'crm')
        restore(target, second)
        compose(*target, 'up', '-d', '--wait', '--wait-timeout', '60', 'crm')
        assert request(restored_base, STATE, headers={'Cookie': cookie})[0] == 401
        restored_cookie = login(restored_base, 'alpha', 303)
        assert snapshot(restored_base, restored_cookie) == expected_state
        saved = save_marker(restored_base, restored_cookie, 'after restore')
        assert restore(target, second, check=False).returncode != 0
        assert snapshot(restored_base, restored_cookie)['state']['tracto_demo_activities'] == saved
        print('PASS SQLite restores intact backups and rejects corrupted copies and occupied targets', flush=True)
    finally:
        compose(*target, 'down', '-v', '--rmi', 'local', '--timeout', '2', check=False)


def verify_postgres_restore(source, base, cookie, temporary, suffix):
    auth = {'Cookie': cookie, 'Origin': base, 'Content-Type': 'application/json'}
    status, _, body = request(base, '/api/admin/sellers', method='POST', headers=auth,
                               data=json.dumps({'name': 'Backup seller', 'email': 'backup-seller@example.test',
                                                'password': 'synthetic-restore-password', 'salesProfileId': '2'}).encode())
    assert status == 201, status
    seller = json.loads(body)['seller']
    assert request(base, '/api/crm/exports', method='POST', headers=auth)[0] == 200
    reports = [{'kind': 'orders', 'format': 'csv', 'rowCount': 3},
               {'kind': 'catalog', 'format': 'xlsx', 'rowCount': 12}]
    for report in reports:
        assert request(base, '/api/crm/exports/report', method='POST', headers=auth,
                       data=json.dumps(report).encode())[0] == 204

    def exports(origin, session):
        status, _, body = request(origin, '/api/admin/crm-exports', headers={'Cookie': session})
        assert status == 200, status
        return json.loads(body)['exports']

    def import_history(origin, session):
        status, _, body = request(origin, '/api/admin/crm-imports', headers={'Cookie': session})
        assert status == 200, status
        return json.loads(body)['imports']

    previous = snapshot(base, cookie)
    catalog = json.dumps([{'id': 102, 'sku': 'SYNTHETIC-COMPOSE'}])
    batch = {'kind': 'catalog', 'added': 1, 'updated': 0}
    payload = {'revision': previous['revision'], 'state': {**previous['state'], 'tracto_crm_products_v1': catalog},
               'imports': [batch]}
    assert request(base, STATE, method='PUT', headers=auth, data=json.dumps(payload).encode())[0] == 200
    expected_state = snapshot(base, cookie)
    expected_exports = exports(base, cookie)
    expected_imports = import_history(base, cookie)
    access_status, _, access_body = request(base, '/api/admin/account-activity', headers={'Cookie': cookie})
    assert access_status == 200
    expected_activity = json.loads(access_body)['activity']
    assert any(entry['action'] == 'login' for entry in expected_activity)
    assert len(expected_imports) == 1
    assert expected_imports[0]['revision'] == expected_state['revision']
    assert all(expected_imports[0][key] == value for key, value in batch.items())
    for report in reports:
        assert any(all(entry.get(key) == value for key, value in report.items()) for entry in expected_exports)
    archive = scheduled_backup(source, temporary / 'scheduled postgres backups')
    assert PG_BACKUP.is_file(), 'PostgreSQL backup launcher is missing'

    def backup(action, project, path, check=True):
        name, directory, _ = project
        return subprocess.run([str(PG_BACKUP), action, name, str(directory), str(path)], check=check)

    assert backup('create', source, archive, check=False).returncode != 0
    assert snapshot(base, cookie) == expected_state

    target = (f'test-{suffix}-restore', temporary / 'restore config', True)
    restored_base = prepare(target[1], 'restore', available_ports()[0])
    try:
        compose(*target, 'up', '-d', '--wait', '--wait-timeout', '60', 'postgres')
        invalid = temporary / 'invalid.dump'
        invalid.write_text('invalid archive')
        assert backup('restore', target, invalid, check=False).returncode != 0
        restore(target, archive)
        compose(*target, 'up', '-d', '--build', '--wait', '--wait-timeout', '60', 'crm')
        assert request(restored_base, STATE, headers={'Cookie': cookie})[0] == 401
        restored_cookie = login(restored_base, 'beta', 303)
        assert snapshot(restored_base, restored_cookie) == expected_state
        assert exports(restored_base, restored_cookie) == expected_exports
        assert import_history(restored_base, restored_cookie) == expected_imports
        activity_status, _, activity_body = request(restored_base, '/api/admin/account-activity',
                                                    headers={'Cookie': restored_cookie})
        assert activity_status == 200
        assert all(entry in json.loads(activity_body)['activity'] for entry in expected_activity)
        status, _, body = request(restored_base, '/api/admin/sellers', headers={'Cookie': restored_cookie})
        assert status == 200 and seller in json.loads(body)['sellers']
        assert restore(target, archive, check=False).returncode != 0
        assert snapshot(restored_base, restored_cookie) == expected_state
        print('PASS PostgreSQL live backup and restore preserve state, accounts and audit without old sessions', flush=True)
    finally:
        compose(*target, 'down', '-v', '--rmi', 'local', '--timeout', '2', check=False)


def main():
    assert SCHEDULED_BACKUP.is_file(), 'Scheduled backup launcher is missing'
    assert RESTORE.is_file(), 'Scheduled restore launcher is missing'
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--postgres-beta', action='store_true')
    postgres_beta = parser.parse_args().postgres_beta
    suffix = uuid4().hex[:12]
    with tempfile.TemporaryDirectory(prefix='tracto-isolation-') as tmp:
        ports = available_ports()
        names = ['alpha', 'beta']
        projects = [(f'test-{suffix}-{name}', Path(tmp) / f'{name} config', postgres)
                    for name, postgres in zip(names, [False, postgres_beta])]
        bases = [prepare(directory, name, port) for (_, directory, _), name, port in zip(projects, names, ports)]
        try:
            for project in projects:
                compose(*project, 'up', '-d', '--build', '--wait', '--wait-timeout', '60')
            alpha, beta = bases
            verify_readiness(alpha)
            verify_readiness(beta)
            alpha_cookie = login(alpha, 'alpha', 303)
            beta_cookie = login(beta, 'beta', 303)
            login(alpha, 'beta', 401)
            login(beta, 'alpha', 401)
            assert request(beta, STATE, headers={'Cookie': alpha_cookie})[0] == 401
            assert request(alpha, STATE, headers={'Cookie': beta_cookie})[0] == 401
            for base, name, cookie in zip(bases, names, [alpha_cookie, beta_cookie]):
                status, _, source = request(base, '/tabidoo-data.js', headers={'Cookie': cookie})
                assert status == 200 and f'{name} test fixture'.encode() in source
            before_beta = snapshot(beta, beta_cookie)
            alpha_marker = save_marker(alpha, alpha_cookie, 'alpha')
            assert snapshot(beta, beta_cookie) == before_beta
            beta_marker = save_marker(beta, beta_cookie, 'beta')
            if postgres_beta:
                compose(*projects[1], 'stop', '--timeout', '2', 'postgres')
                assert request(beta, '/login')[0] == 200
                verify_readiness(beta, ready=False)
                verify_readiness(alpha)
                compose(*projects[1], 'up', '-d', '--wait', '--wait-timeout', '60', 'postgres')
                verify_readiness(beta)
                assert snapshot(beta, beta_cookie)['state']['tracto_demo_activities'] == beta_marker
                print('PASS PostgreSQL outage changes readiness and restores it without data loss', flush=True)
            invalid_sqlite_directory = compose(
                *projects[0], 'exec', '-T', '-e', 'DATA_DIR=/tmp/tracto-outside-volume', 'crm',
                'node', '--input-type=module', '-e',
                "import { openStorage } from './storage.mjs';"
                "await openStorage({adminEmail:'probe@example.test',adminPassword:'disposable-test-password'});",
                check=False, capture_output=True,
            )
            assert invalid_sqlite_directory.returncode != 0
            assert 'trajni SQLite volumen' in invalid_sqlite_directory.stderr, invalid_sqlite_directory.stderr
            print('PASS Docker SQLite rejects a database path outside its persistent volume', flush=True)
            for project in projects:
                compose(*project, 'up', '-d', '--force-recreate', '--wait', '--wait-timeout', '60', 'crm')
            assert snapshot(alpha, alpha_cookie)['state']['tracto_demo_activities'] == alpha_marker
            assert snapshot(beta, beta_cookie)['state']['tracto_demo_activities'] == beta_marker
            print('PASS separate credentials, sessions, reference files and persistent state', flush=True)
            verify_scheduled_sqlite(projects[0], alpha, alpha_cookie, alpha_marker, Path(tmp), suffix)
            if postgres_beta:
                verify_postgres_restore(projects[1], beta, beta_cookie, Path(tmp), suffix)
        finally:
            for project in projects:
                compose(*project, 'down', '-v', '--rmi', 'local', '--timeout', '2', check=False)


if __name__ == '__main__':
    main()
