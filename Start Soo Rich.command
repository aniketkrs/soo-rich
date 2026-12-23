#!/bin/zsh
set -eu
unsetopt BG_NICE
cd "${0:A:h}"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/Library/pnpm:$PATH"
export NEXT_TELEMETRY_DISABLED=1 OLLAMA_NO_CLOUD=1 OLLAMA_HOST=127.0.0.1:11434
export TZ=Asia/Kolkata
url="http://127.0.0.1:3417"
if curl --noproxy '*' -fsS "$url/api/metrics" 2>/dev/null | grep -q 'seedLeads'; then
  open "$url"
  exit 0
fi
if [[ ! -x node_modules/.bin/next ]]; then
  pnpm install --offline --frozen-lockfile
fi
if [[ ! -f .next/BUILD_ID || -n "$(find src public next.config.ts -newer .next/BUILD_ID -print -quit 2>/dev/null)" ]]; then
  pnpm build
fi
mkdir -p data
model_pid=""
web_pid=""
cleanup() {
  if [[ -n "$web_pid" ]]; then kill "$web_pid" 2>/dev/null || true; fi
  if [[ -n "$model_pid" ]]; then kill "$model_pid" 2>/dev/null || true; fi
}
trap cleanup EXIT
trap 'exit 0' INT TERM
if [[ "${LOCAL_AI:-on}" != off ]] && command -v ollama >/dev/null && ! curl --noproxy '*' -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
  ollama serve > data/ollama.log 2>&1 &
  model_pid=$!
fi
echo "Starting Soo Rich locally. Keep this window open. Press Control-C to stop."
node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3417 &
web_pid=$!
for n in {1..60}; do
  if ! kill -0 "$web_pid" 2>/dev/null; then echo "The local server could not start."; exit 1; fi
  if curl --noproxy '*' -fsS "$url/api/metrics" 2>/dev/null | grep -q 'seedLeads'; then
    open "$url"
    break
  fi
  sleep 1
done
wait "$web_pid"
