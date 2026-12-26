#!/bin/zsh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DMR_BASE="${DMR_BASE:-http://localhost:12434/engines/v1}"
LH_URL="${LH_URL:-http://localhost:3000}"
WAIT_FOR_LH="${WAIT_FOR_LH:-0}"

probe_models() {
  python3 - "$DMR_BASE" <<'PY'
import json, sys, urllib.error, urllib.request

base = sys.argv[1].rstrip("/")
url = f"{base}/models"
try:
    with urllib.request.urlopen(url, timeout=3) as response:
        body = json.loads(response.read().decode("utf-8"))
except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, OSError) as error:
    print(f"Docker Model Runner is unavailable at {url}: {error}", file=sys.stderr)
    sys.exit(2)

rows = body.get("data") if isinstance(body, dict) else body
if not isinstance(rows, list):
    print(f"Docker Model Runner returned an unrecognized model list from {url}", file=sys.stderr)
    sys.exit(2)

ids = []
for row in rows:
    if isinstance(row, dict) and isinstance(row.get("id"), str) and row["id"].strip():
        ids.append(row["id"].strip())
    elif isinstance(row, str) and row.strip():
        ids.append(row.strip())

for model_id in ids:
    print(model_id)
PY
}

print_models() {
  local models="$1"
  if [[ -z "$models" ]]; then
    return
  fi
  echo "Available Docker Model Runner models:"
  while IFS= read -r model_id; do
    [[ -n "$model_id" ]] && echo "  $model_id"
  done <<< "$models"
}

lh_ready() {
  curl -sf -m 2 -o /dev/null "$LH_URL"
}

wait_for_lh() {
  local i
  for i in {1..90}; do
    if lh_ready; then
      return 0
    fi
    sleep 1
  done
  return 1
}

connect_custom_provider() {
  python3 - "$LH_URL" "$DMR_BASE" <<'PY'
import json, os, sys, urllib.error, urllib.request

lh_url = sys.argv[1].rstrip("/")
base_url = sys.argv[2].rstrip("/")
endpoint = f"{lh_url}/api/custom-provider"
headers = {
    "Origin": lh_url,
    "content-type": "application/json",
}
secret = os.environ.get("LH_DESKTOP_API_SECRET", "").strip()
if secret:
    headers["x-learnharness-desktop"] = secret

def request(method, extra_headers=None, body=None):
    req_headers = dict(headers)
    if extra_headers:
        req_headers.update(extra_headers)
    data = None if body is None else json.dumps(body).encode("utf-8")
    req = urllib.request.Request(endpoint, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            payload = response.read().decode("utf-8")
            return response.status, dict(response.headers), json.loads(payload) if payload else {}
    except urllib.error.HTTPError as error:
        payload = error.read().decode("utf-8")
        try:
            parsed = json.loads(payload) if payload else {}
        except json.JSONDecodeError:
            parsed = {"error": payload or error.reason}
        return error.code, dict(error.headers), parsed

status, response_headers, current = request("GET")
if status != 200:
    print(f"LearnHarness custom provider status failed ({status}): {current.get('error', current)}", file=sys.stderr)
    sys.exit(3)

etag = response_headers.get("ETag") or response_headers.get("etag")
if not etag:
    print("LearnHarness custom provider status did not return an etag.", file=sys.stderr)
    sys.exit(3)

status, _, result = request(
    "POST",
    extra_headers={"if-match": etag},
    body={"baseUrl": base_url, "authMode": "keyless", "reuseKey": False, "manualModels": ""},
)
if status == 403:
    print("LearnHarness desktop mode blocked the connect request. Open Settings → Providers → Custom endpoint, use Keyless with http://localhost:12434/engines/v1, and click Connect.")
    sys.exit(4)
if status != 200:
    print(f"LearnHarness custom provider connect failed ({status}): {result.get('error', result)}", file=sys.stderr)
    sys.exit(3)

models = result.get("models") or []
ids = [row.get("id") for row in models if isinstance(row, dict) and row.get("id")]
print("Connected Docker Model Runner as a keyless custom endpoint.")
for model_id in ids:
    print(f"  {model_id}")

# Docker's /models list omits context and output limits. LearnHarness then
# falls back to 8192/4096, and a long teaching prompt leaves room for only
# one output token. Pin the runtime slot size after connect.
import re, subprocess

def runtime_context():
    try:
        logs = subprocess.check_output(["docker", "model", "logs"], text=True, stderr=subprocess.STDOUT, timeout=20)
    except (subprocess.CalledProcessError, FileNotFoundError, subprocess.TimeoutExpired):
        logs = ""
    matches = re.findall(r"n_ctx_slot = (\d+)", logs)
    if matches:
        return int(matches[-1])
    return 32768

context = runtime_context()
max_tokens = 8192
status, response_headers, current = request("GET")
etag = (response_headers.get("ETag") or response_headers.get("etag")) if status == 200 else None
if not etag:
    print("Connected, but LearnHarness did not return an etag for context pins.", file=sys.stderr)
    sys.exit(3)
overrides = {model_id: {"context": context, "maxTokens": max_tokens} for model_id in ids}
status, _, pinned = request(
    "PATCH",
    extra_headers={"if-match": etag},
    body={"overrides": overrides},
)
if status != 200:
    print(f"Connected, but context pins failed ({status}): {pinned.get('error', pinned)}", file=sys.stderr)
    sys.exit(3)
print(f"Pinned Docker model context to {context} and maximum output to {max_tokens}.")
PY
}

models=""
probe_status=0
models="$(probe_models)" || probe_status=$?

if [[ "$probe_status" -ne 0 ]]; then
  echo "Skipping Docker Model Runner connect; LearnHarness is unchanged."
  exit 0
fi

if [[ -z "$models" ]]; then
  echo "Docker Model Runner has no pulled models. Skipping connect; LearnHarness is unchanged."
  exit 0
fi

print_models "$models"

if ! lh_ready; then
  if [[ "$WAIT_FOR_LH" == "1" ]]; then
    echo "Waiting for LearnHarness at $LH_URL before connecting Docker models."
    if ! wait_for_lh; then
      echo "LearnHarness did not become ready. Rerun this script after it starts, or connect in Settings → Providers → Custom endpoint."
      exit 0
    fi
  else
    echo "LearnHarness is not running at $LH_URL. Start it, then rerun this script or connect in Settings → Providers → Custom endpoint."
    exit 0
  fi
fi

connect_status=0
connect_custom_provider || connect_status=$?
if [[ "$connect_status" -eq 0 ]]; then
  exit 0
fi
if [[ "$connect_status" -eq 4 ]]; then
  exit 0
fi

echo "Docker models were found, but LearnHarness was left unchanged."
exit 0
