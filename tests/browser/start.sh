#!/usr/bin/env bash
# Start the stand-ins (Claude, Grok, the weather, R2, Overpass) and the dev server, for the browser tests.
# Run from the repo root: bash tests/browser/start.sh. The dev server answers on http://127.0.0.1:8080.
set -u
cd "$(dirname "$0")/../.."
RUN=tests/browser/.run
mkdir -p "$RUN/sc"
cp -n tests/browser/fixtures/fake-google-user.json "$RUN/" 2>/dev/null || true
pkill -f "vite dev" 2>/dev/null; sleep 1
start() { pgrep -f "$1" >/dev/null || (setsid nohup node "tests/browser/$1.mjs" >"$RUN/$1.log" 2>&1 < /dev/null &); }
start claude-mock
start meteo-mock
start xai-mock
start r2-mock-run
start nps-mock
start gphotos-mock
start giphy-mock
VITE_HUNT_TOWN_FIRST=0 VITE_HUNT_HOLLOW_CREEK=0 XAI_API_KEY=test-xai XAI_URL=http://127.0.0.1:8095/v1 \
ADMIN_EMAILS=econ-boss@test.dev LINK_PREVIEW_LOCAL=1 \
NPS_API_KEY=test-nps NPS_API_URL=http://127.0.0.1:8094/api/v1 \
GIPHY_API_KEY=test-giphy GIPHY_API_URL=http://127.0.0.1:8091 \
GOOGLE_PHOTOS_CLIENT_ID=test-gp GOOGLE_PHOTOS_CLIENT_SECRET=test-gp-secret GOOGLE_PHOTOS_AUTH_URL=http://127.0.0.1:8093/o/oauth2/auth \
GOOGLE_PHOTOS_TOKEN_URL=http://127.0.0.1:8093/token GOOGLE_PHOTOS_PICKER_URL=http://127.0.0.1:8093/v1 \
ANTHROPIC_API_KEY=test-key ANTHROPIC_URL=http://127.0.0.1:8096/v1/messages \
OPEN_METEO_URL=http://127.0.0.1:8097/ OVERPASS_URL=http://127.0.0.1:8099/ LRCLIB_URL=http://127.0.0.1:8092 \
R2_ENDPOINT=http://127.0.0.1:8098 R2_ACCESS_KEY_ID=k R2_SECRET_ACCESS_KEY=s R2_BUCKET=atlas \
BETTER_AUTH_SECRET=devsecretdevsecretdevsecretdevsecret \
SG_KEEP_CARDS=${SG_KEEP_CARDS:-} setsid nohup npm run dev >"$RUN/dev.log" 2>&1 < /dev/null &
for i in $(seq 1 90); do curl -s -o /dev/null http://127.0.0.1:8080/ && break; sleep 1; done
curl -s -o /dev/null -w "dev server: %{http_code}\n" http://127.0.0.1:8080/
