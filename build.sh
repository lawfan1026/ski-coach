#!/usr/bin/env bash
# Builds the engine for the browser (web/src/core.generated.ts). Needs Zig: pip install ziglang
set -euo pipefail
cd "$(dirname "$0")"
PY="${PYTHON:-python3}"
WASM="$(mktemp -d)/core.wasm"
"$PY" -m ziglang c++ -target wasm32-wasi -mexec-model=reactor -std=c++20 -O3 -fno-exceptions -fno-rtti -DNDEBUG \
  -s -Wl,--strip-all -Wl,-z,stack-size=1048576 -Icore/include core/src/*.cpp -o "$WASM"
{ echo "// Built from core/ by build.sh. Do not edit."; printf 'export default "'; base64 -w0 "$WASM"; echo '";'; } > web/src/core.generated.ts
ls -l web/src/core.generated.ts
