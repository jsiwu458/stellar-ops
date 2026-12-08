#!/usr/bin/env bash
# Runs the automated tests: JavaScript with Node's built-in runner (Node 18+) and the Python helper
# with unittest (Python 3.8+). No packages to install; tests needing psutil adapt if it is missing.
# Browser-level checks (screens, layout) are separate and need Playwright; see CONTRIBUTING.md.
set -u
cd "$(dirname "$0")"
status=0
echo "== JavaScript: astronomy engine, ISS passes, shared helpers"
node --test tests/js/*.test.js || status=1
echo
echo "== Python: local helper"
python3 -m unittest discover -s tests/python || status=1
echo
if [ "$status" -eq 0 ]; then echo "ALL TESTS PASSED"; else echo "TESTS FAILED"; fi
exit "$status"
