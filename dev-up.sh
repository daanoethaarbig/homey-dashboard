#!/usr/bin/env bash
# Start Homey Dashboard lokaal.
#
#   ./dev-up.sh            ontwikkelmodus: backend + frontend met hot reload, je echte Homey uit .env
#   ./dev-up.sh --mock     ontwikkelmodus tegen een nep-Homey (tools/mock-homey.mjs), geen .env nodig
#   ./dev-up.sh --docker   de productie-container bouwen en draaien, precies zoals op de server
#
# Ontwikkelmodus: http://localhost:5173   Docker: http://localhost:8080   Stoppen: Ctrl+C
# Werkt in Git Bash (Windows), Linux en macOS.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"
ROOT="$(pwd)"

MODE=dev
USE_MOCK=0
for arg in "$@"; do
  case "$arg" in
    --mock)    USE_MOCK=1 ;;
    --docker)  MODE=docker ;;
    -h|--help) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *)         echo "Onbekende optie: $arg (zie ./dev-up.sh --help)" >&2; exit 1 ;;
  esac
done

BACKEND_PORT=5080
FRONTEND_PORT=5173
MOCK_PORT=4860
MOCK_GO2RTC_PORT=1985   # not 1984, so it never clashes with a real go2rtc on this machine

info() { printf '\033[1;33m▶ %s\033[0m\n' "$*"; }
ok()   { printf '\033[1;32m✔ %s\033[0m\n' "$*"; }
fail() { printf '\033[1;31m✖ %s\033[0m\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || fail "$1 niet gevonden. $2"; }

# .NET on Windows does not understand /c/Users/... paths from Git Bash.
native_path() { if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else printf '%s' "$1"; fi; }

# Is something already listening on this port?
port_busy() { curl -s -o /dev/null --max-time 1 "http://localhost:$1" 2>/dev/null; }

load_env() {
  [[ -f .env ]] || fail ".env ontbreekt. Kopieer .env.example naar .env en vul hem in (of gebruik --mock)."
  set -a
  # shellcheck disable=SC1090
  source <(sed 's/\r$//' .env)   # strip Windows line endings
  set +a
  [[ -n "${HOMEY_BASE_URL:-}" ]] || fail "HOMEY_BASE_URL is leeg in .env"
  [[ -n "${HOMEY_API_KEY:-}" && "$HOMEY_API_KEY" != paste-* ]] || fail "HOMEY_API_KEY is niet ingevuld in .env"
}

# ---------------------------------------------------------------- docker
if [[ $MODE == docker ]]; then
  [[ $USE_MOCK == 0 ]] || fail "--mock werkt alleen in ontwikkelmodus, niet met --docker."
  need docker "Installeer Docker Desktop."
  docker info >/dev/null 2>&1 || fail "Docker draait niet. Start Docker Desktop en probeer het opnieuw."
  load_env
  info "Container bouwen en starten → http://localhost:8080   (Ctrl+C stopt)"
  exec docker compose up --build
fi

# ---------------------------------------------------------------- dev: checks
need node "Installeer Node.js 24 of nieuwer: https://nodejs.org"
need npm  "Installeer Node.js 24 of nieuwer: https://nodejs.org"
need curl "Installeer curl."
need dotnet "Installeer de .NET 10 SDK (Windows: winget install Microsoft.DotNet.SDK.10), of start met ./dev-up.sh --docker"
dotnet --list-sdks 2>/dev/null | grep -q '^10\.' \
  || fail "De .NET 10 SDK ontbreekt (gevonden: $(dotnet --list-sdks | cut -d' ' -f1 | tr '\n' ' ')). Windows: winget install Microsoft.DotNet.SDK.10"

for p in $BACKEND_PORT $FRONTEND_PORT; do
  ! port_busy "$p" || fail "Poort $p is al in gebruik. Draait de app al ergens (of docker compose)?"
done

# ---------------------------------------------------------------- dev: cleanup on exit
PIDS=()
stop_process() {
  local pid=$1
  # Git Bash: kill the whole native process tree (dotnet watch starts the app as a child process).
  if [[ -r /proc/$pid/winpid ]] && command -v taskkill >/dev/null 2>&1; then
    taskkill //F //T //PID "$(cat "/proc/$pid/winpid")" >/dev/null 2>&1 || true
  fi
  kill "$pid" 2>/dev/null || true
}
cleanup() {
  trap - EXIT INT TERM
  echo
  info "Stoppen…"
  for pid in "${PIDS[@]}"; do stop_process "$pid"; done
  wait 2>/dev/null || true
  ok "Gestopt."
}
trap cleanup EXIT
trap 'exit 130' INT TERM

mkdir -p data

# ---------------------------------------------------------------- dev: Homey (real or mock)
if [[ $USE_MOCK == 1 ]]; then
  ! port_busy "$MOCK_PORT" || fail "Poort $MOCK_PORT (nep-Homey) is al in gebruik."
  ! port_busy "$MOCK_GO2RTC_PORT" || fail "Poort $MOCK_GO2RTC_PORT (nep-go2rtc) is al in gebruik."
  info "Nep-Homey (poort $MOCK_PORT) en nep-go2rtc (poort $MOCK_GO2RTC_PORT) starten (log: data/mock-homey.log)"
  MOCK_PORT=$MOCK_PORT MOCK_GO2RTC_PORT=$MOCK_GO2RTC_PORT node tools/mock-homey.mjs > data/mock-homey.log 2>&1 &
  PIDS+=($!)
  HOMEY_BASE_URL="http://localhost:$MOCK_PORT"
  HOMEY_API_KEY="test-key"
  GO2RTC_URL="http://localhost:$MOCK_GO2RTC_PORT"
  DB_FILE="dev-mock.db"
  EDITOR_PIN=""
  # New mock database: fill it with sample homes and pages once the backend runs.
  [[ -f "data/$DB_FILE" ]] && SEED_MOCK=0 || SEED_MOCK=1
else
  load_env
  DB_FILE="dev.db"
  if curl -s -o /dev/null --max-time 3 -H "Authorization: Bearer $HOMEY_API_KEY" "$HOMEY_BASE_URL/api/manager/zones/zone"; then
    ok "Homey bereikbaar op $HOMEY_BASE_URL"
  else
    printf '\033[1;31m! Homey niet bereikbaar op %s. De app start wel, maar toont "Homey niet bereikbaar".\033[0m\n' "$HOMEY_BASE_URL"
  fi
  if [[ -n "${GO2RTC_URL:-}" ]]; then
    if curl -s -o /dev/null --max-time 3 "${GO2RTC_URL%/}/api/streams"; then ok "go2rtc bereikbaar op $GO2RTC_URL"
    else printf '\033[1;31m! go2rtc niet bereikbaar op %s. Camera-tegels blijven zwart.\033[0m\n' "$GO2RTC_URL"; fi
  fi
fi

# ---------------------------------------------------------------- dev: frontend dependencies
if [[ ! -d frontend/node_modules || frontend/package-lock.json -nt frontend/node_modules/.package-lock.json ]]; then
  info "Frontend-pakketten installeren…"
  (cd frontend && npm install --no-audit --no-fund)
fi

# ---------------------------------------------------------------- dev: backend
export Homey__BaseUrl="$HOMEY_BASE_URL"
export Homey__ApiKey="$HOMEY_API_KEY"
export Homey__PollIntervalSeconds="${POLL_SECONDS:-2}"
export Editor__Pin="${EDITOR_PIN:-}"
export Go2rtc__BaseUrl="${GO2RTC_URL:-}"
export Google__ClientId="${GOOGLE_CLIENT_ID:-}"
export Google__ClientSecret="${GOOGLE_CLIENT_SECRET:-}"
export Google__RedirectUri="${GOOGLE_REDIRECT_URI:-}"
export Microsoft__ClientId="${MICROSOFT_CLIENT_ID:-}"
export Microsoft__ClientSecret="${MICROSOFT_CLIENT_SECRET:-}"
export Microsoft__RedirectUri="${MICROSOFT_REDIRECT_URI:-}"
export Spotify__ClientId="${SPOTIFY_CLIENT_ID:-}"
export Spotify__ClientSecret="${SPOTIFY_CLIENT_SECRET:-}"
# Dev: Spotify's redirect must reach Vite on this pc. Add this URI to the Spotify app as well.
export Spotify__RedirectUri="${SPOTIFY_DEV_REDIRECT_URI:-http://127.0.0.1:$FRONTEND_PORT/api/spotify/callback}"
export Photos__Path="$(native_path "$ROOT/photos")"
export ConnectionStrings__Default="Data Source=$(native_path "$ROOT/data")/$DB_FILE"
export ASPNETCORE_URLS="http://localhost:$BACKEND_PORT"
export ASPNETCORE_ENVIRONMENT=Development
export DOTNET_WATCH_RESTART_ON_RUDE_EDIT=1
export DOTNET_NOLOGO=1
export DOTNET_CLI_TELEMETRY_OPTOUT=1

info "Backend starten met hot reload (de eerste keer bouwen duurt even)…"
dotnet watch --project backend/HomeyDash.Api --non-interactive \
  > >(sed -u 's/^/[api] /') 2>&1 &
API_PID=$!
PIDS+=("$API_PID")

for _ in $(seq 1 240); do
  curl -s -o /dev/null --max-time 1 "http://localhost:$BACKEND_PORT/healthz" && break
  kill -0 "$API_PID" 2>/dev/null || fail "De backend is gestopt; zie de [api]-regels hierboven."
  sleep 1
done
curl -s -o /dev/null --max-time 1 "http://localhost:$BACKEND_PORT/healthz" || fail "De backend start niet binnen 4 minuten."
ok "Backend draait op http://localhost:$BACKEND_PORT (Swagger: /swagger)"

if [[ $USE_MOCK == 1 && ${SEED_MOCK:-0} == 1 ]]; then
  info "Voorbeeld-homes en -pagina's laden (opnieuw: node tools/mock-seed.mjs)"
  node tools/mock-seed.mjs "http://localhost:$BACKEND_PORT" || printf '\033[1;31m! Voorbeelddata laden mislukt; de app start leeg.\033[0m\n'
fi

# ---------------------------------------------------------------- dev: frontend
# Runs in the background too, so Ctrl+C (or closing the terminal) always reaches the cleanup above.
(cd frontend && exec node node_modules/vite/bin/vite.js --port "$FRONTEND_PORT" --strictPort --clearScreen false) \
  > >(sed -u 's/^/[web] /') 2>&1 &
WEB_PID=$!
PIDS+=("$WEB_PID")

for _ in $(seq 1 60); do
  curl -s -o /dev/null --max-time 1 "http://localhost:$FRONTEND_PORT" && break
  kill -0 "$WEB_PID" 2>/dev/null || fail "De frontend is gestopt; zie de [web]-regels hierboven."
  sleep 1
done

echo
ok "Dashboard: http://localhost:$FRONTEND_PORT   $([[ $USE_MOCK == 1 ]] && echo '(nep-Homey)')"
echo "   Op je telefoon of tablet: http://<IP-van-deze-pc>:$FRONTEND_PORT"
echo "   Stoppen met Ctrl+C"
echo

# Stay alive until one of the two stops (or Ctrl+C).
while kill -0 "$API_PID" 2>/dev/null && kill -0 "$WEB_PID" 2>/dev/null; do sleep 1; done
fail "Een van de processen is gestopt; zie de regels hierboven."
