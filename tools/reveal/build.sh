#!/bin/sh
# Пересобрать WASM-модуль расшифровки. Результат лежит в репозитории, судьям Rust не нужен.
set -e
cd "$(dirname "$0")"
BINDGEN="${WASM_BINDGEN:-../../../.tools/bin/wasm-bindgen}" # cargo install wasm-bindgen-cli --version 0.2.129
# Без этого в файл попадают пути с именем пользователя того, кто собирал.
export RUSTFLAGS="$RUSTFLAGS --remap-path-prefix=$HOME=~"
cargo build --release --target wasm32-unknown-unknown
"$BINDGEN" --target web --out-dir ../../src/reveal target/wasm32-unknown-unknown/release/reveal.wasm
