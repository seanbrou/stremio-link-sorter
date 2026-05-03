#!/bin/bash
# Start StreamSorter with OpenCode Go API key
source /root/.hermes/.env 2>/dev/null
export OPENCODE_GO_BASE_URL="${OPENCODE_GO_BASE_URL:-https://opencode.ai/zen/go/v1}"
cd /tmp/stremio-link-sorter
exec node .next/standalone/server.js
