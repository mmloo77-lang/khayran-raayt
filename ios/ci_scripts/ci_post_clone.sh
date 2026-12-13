#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
exec python3 scripts/prepare_ios_cloud.py
