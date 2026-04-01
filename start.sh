#!/usr/bin/env bash
# Start Folymarket
# Usage: ./start.sh [port]

PORT=${1:-3000}
cd "$(dirname "$0")"
echo "Starting Folymarket on http://localhost:$PORT"
PORT=$PORT ~/.bun/bin/bun src/index.ts
