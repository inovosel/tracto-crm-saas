"""Exercise two disposable CRM projects using the per-instance Compose launcher."""
import argparse
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
LAUNCHER = ROOT / 'scripts' / 'compose-instance.sh'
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


def compose(project, directory, postgres, *args, check=True):
    options = ['--source-data']
    if postgres:
        options.append('--postgres')
    return subprocess.run(
        ['bash', str(LAUNCHER), project, str(directory), *options, *args],
        cwd=ROOT, env={**os.environ, 'PORT': '1'}, check=check,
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


def save_marker(base, cookie, name):
    original = snapshot(base, cookie)
    marker = json.dumps([{'text': f'{name} isolation fixture'}])
    original['state']['tracto_demo_activities'] = marker
    status, _, _ = request(base, STATE, method='PUT',
                           headers={'Cookie': cookie, 'Origin': base, 'Content-Type': 'application/json'},
                           data=json.dumps({'state': original['state'], 'revision': original['revision']}).encode())
    assert status == 200, status
    return marker


def main():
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
            for project in projects:
                compose(*project, 'up', '-d', '--force-recreate', '--wait', '--wait-timeout', '60', 'crm')
            assert snapshot(alpha, alpha_cookie)['state']['tracto_demo_activities'] == alpha_marker
            assert snapshot(beta, beta_cookie)['state']['tracto_demo_activities'] == beta_marker
            print('PASS separate credentials, sessions, reference files and persistent state', flush=True)
        finally:
            for project in projects:
                compose(*project, 'down', '-v', '--rmi', 'local', '--timeout', '2', check=False)


if __name__ == '__main__':
    main()
