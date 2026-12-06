#!/bin/bash
# Simple HTTP server for Strumming Machine.
# Sends "no-store" so the browser always loads the latest files.

PORT=8232

echo "Starting Strumming Machine on http://localhost:$PORT"
echo "Press Ctrl+C to stop"

if ! command -v python3 &> /dev/null; then
    echo "Error: python3 not found. Please install Python 3 to run the server."
    exit 1
fi

python3 - "$PORT" <<'PY'
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

class NoCacheHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

port = int(sys.argv[1])
ThreadingHTTPServer(('', port), NoCacheHandler).serve_forever()
PY
