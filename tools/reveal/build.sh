#!/bin/sh
# Собрать WASM-модуль расшифровки в src/reveal. В репозиторий он не попадает.
# Нужны Rust, цель wasm32-unknown-unknown и wasm-bindgen:
#   rustup target add wasm32-unknown-unknown
#   cargo install wasm-bindgen-cli --version 0.2.129
set -e
cd "$(dirname "$0")"
BINDGEN="${WASM_BINDGEN:-wasm-bindgen}"
command -v "$BINDGEN" >/dev/null || { echo "нет wasm-bindgen, см. начало build.sh" >&2; exit 1; }
# Без этого в файл попадают пути с именем пользователя того, кто собирал.
export RUSTFLAGS="$RUSTFLAGS --remap-path-prefix=$HOME=~"
cargo build --release --target wasm32-unknown-unknown
"$BINDGEN" --target web --out-dir ../../src/reveal target/wasm32-unknown-unknown/release/reveal.wasm
