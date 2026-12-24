#!/usr/bin/env bash
set -euo pipefail; cd "$(dirname "$0")/.."
npx vite build --logLevel error --ssr testes/unidade.ts --outDir node_modules/.testes --emptyOutDir
node --test-reporter=spec node_modules/.testes/unidade.js | grep -vE "^(✔|ℹ (suites|cancelled|skipped|todo|duration))"; exit "${PIPESTATUS[0]}"
