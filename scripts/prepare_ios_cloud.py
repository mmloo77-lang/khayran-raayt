#!/usr/bin/env python3
"""Prepare this app's Xcode Cloud build without handling signing secrets."""
import json
import os
from pathlib import Path
import re
import sys
import tempfile
from urllib.request import Request, HTTPRedirectHandler, build_opener

ROOT = Path(__file__).resolve().parents[1]
IDENTITY = json.loads((ROOT / 'ios/app-identity.json').read_text())

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        return None

def hostname(value):
    if not isinstance(value, str) or len(value) > 253:
        raise ValueError('APP_BACKEND_HOST must be a public HTTPS hostname, without a URL scheme or path.')
    value = value.strip().lower()
    labels = value.split('.')
    if len(labels) < 2 or any(not re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?', label) for label in labels):
        raise ValueError('APP_BACKEND_HOST must be a hostname only, without spaces, a port, a scheme or a path.')
    if not re.fullmatch(r'[a-z]{2,63}', labels[-1]) or labels[-1] in {'local', 'localhost', 'invalid', 'test', 'example'}:
        raise ValueError('APP_BACKEND_HOST must identify the public tester backend, not a local or placeholder address.')
    return value

def settings(environment):
    if environment.get('CI_XCODE_CLOUD') != 'TRUE':
        raise ValueError('Run this setup inside Xcode Cloud; no local signing credentials are accepted.')
    if environment.get('CI_BUNDLE_ID') != IDENTITY['bundleId']:
        raise ValueError('The Xcode Cloud product must use this repository\'s registered bundle identifier.')
    team = environment.get('CI_TEAM_ID', '')
    if not re.fullmatch(r'[A-Z0-9]{10}', team):
        raise ValueError('Xcode Cloud did not supply a valid Apple development team.')
    number = environment.get('CI_BUILD_NUMBER', '')
    if not re.fullmatch(r'[1-9][0-9]{0,8}', number):
        raise ValueError('Xcode Cloud must supply a positive build number. Set its next build above the latest TestFlight build.')
    host = hostname(environment.get('APP_BACKEND_HOST', ''))
    return team, number, host

def fetch_json(url):
    opener = build_opener(NoRedirect())
    with opener.open(Request(url, headers={'Accept': 'application/json'}), timeout=15) as response:
        if response.status != 200 or not response.headers.get('Content-Type', '').startswith('application/json'):
            raise ValueError('The tester backend must return HTTP 200 JSON without redirecting to another host.')
        raw = response.read(16385)
        if len(raw) > 16384:
            raise ValueError('Unexpectedly large backend readiness response.')
        return json.loads(raw)

def prepare(environment, destination=None, fetch=fetch_json):
    team, number, host = settings(environment)
    expected = {'app': IDENTITY['backendId'], 'bundleId': IDENTITY['bundleId'], 'status': 'ok'}
    if fetch('https://' + host + '/api/health') != expected:
        raise ValueError('The configured backend is not the healthy backend for this app.')
    if fetch('https://' + host + '/api/account') != {'account': None}:
        raise ValueError('The unauthenticated account endpoint is not ready for testers.')
    destination = Path(destination) if destination else ROOT / 'ios/Build.generated.xcconfig'
    contents = ('// Generated for this Xcode Cloud build. Contains no signing secrets.\n'
                'DEVELOPMENT_TEAM = ' + team + '\n'
                'APP_BACKEND_HOST = ' + host + '\n'
                'CURRENT_PROJECT_VERSION = ' + number + '\n')
    temporary = None
    try:
        with tempfile.NamedTemporaryFile('w', encoding='utf-8', dir=destination.parent, delete=False) as handle:
            temporary = Path(handle.name)
            handle.write(contents)
        temporary.replace(destination)
    finally:
        if temporary and temporary.exists():
            temporary.unlink()
    return {'bundleId': IDENTITY['bundleId'], 'appleId': IDENTITY['appleId'], 'build': number, 'backendReady': True}

if __name__ == '__main__':
    try:
        print('Khayran build readiness: ' + json.dumps(prepare(os.environ)))
    except Exception as error:
        print('Build preparation stopped: ' + str(error), file=sys.stderr)
        sys.exit(1)
