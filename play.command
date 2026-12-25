#!/bin/sh
# Start Project Johnson on a Mac by double-clicking
cd "$(dirname "$0")" || exit 1
if ! python3 --version >/dev/null 2>&1; then
    echo "Project Johnson needs Python 3. Get it from https://www.python.org/downloads/ and start this again."
    exit 1
fi
exec python3 serve.py "$@"
