#!/usr/bin/env bash
# Launch Stellar Ops fullscreen (kiosk). Exit with Alt+F4.
# Usage: ./run.sh [query]   e.g. ./run.sh "lat=48.21&lon=16.37&name=VIENNA&mode=busy"
#
# Starts the local helper (Python 3; psutil optional) and opens the display through it at
# http://127.0.0.1:47827/. The helper exits by itself ~3 minutes after the display closes.
# Without Python, or with NO_HELPER=1, the display opens as a local file (no ENGINEERING telemetry).
DIR="$(cd "$(dirname "$0")" && pwd)"
PORT=47827
HELPER_URL="http://127.0.0.1:$PORT/"

HELPER="$DIR/helper/stellar_helper.py"

URL="file://$DIR/index.html"
if [ -z "${NO_HELPER:-}" ] && command -v python3 >/dev/null 2>&1; then
  # --check: 0 = this user's helper answers (verified with its per-user key), 3 = something else
  # answers on the port (an older helper or another program), 1 = nothing answers.
  python3 "$HELPER" --check --port "$PORT" >/dev/null 2>&1; state=$?
  if [ "$state" -eq 1 ]; then
    nohup python3 "$HELPER" --port "$PORT" --idle-exit 180 >/dev/null 2>&1 &
    python3 "$HELPER" --check --wait 10 --port "$PORT" >/dev/null 2>&1; state=$?
  fi
  if [ "$state" -eq 0 ]; then
    URL="$HELPER_URL"
  elif [ "$state" -eq 3 ]; then
    echo "Port $PORT is in use by another program or an older Stellar Ops helper. Stop it and run this again;" >&2
    echo "opening the display as a local file for now." >&2
  else
    echo "The local helper did not start; opening the display as a local file." >&2
  fi
fi
URL="$URL${1:+?$1}"

PROFILE="${XDG_CACHE_HOME:-$HOME/.cache}/stellar-ops-browser"
for b in chromium chromium-browser google-chrome google-chrome-stable brave-browser microsoft-edge; do
  if command -v "$b" >/dev/null 2>&1; then
    exec "$b" --kiosk --user-data-dir="$PROFILE" --no-first-run --noerrdialogs --disable-translate \
      --disable-session-crashed-bubble --autoplay-policy=no-user-gesture-required "$URL"
  fi
done
if command -v firefox >/dev/null 2>&1; then exec firefox --kiosk "$URL"; fi
echo "No supported browser found (Chromium/Chrome/Edge/Brave/Firefox)." >&2; exit 1
