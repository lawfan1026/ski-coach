#!/usr/bin/env bash
# Builds the engine for the browser (web/public/core.wasm). Needs Zig: pip install ziglang
set -euo pipefail
cd "$(dirname "$0")"
PY="${PYTHON:-python3}"
mkdir -p web/public
"$PY" -m ziglang c++ -target wasm32-wasi -mexec-model=reactor -std=c++20 -O3 -fno-exceptions -fno-rtti -DNDEBUG \
  -s -Wl,--strip-all -Wl,-z,stack-size=1048576 -Icore/include core/src/*.cpp -o web/public/core.wasm
ls -l web/public/core.wasm
