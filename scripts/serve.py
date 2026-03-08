#!/usr/bin/env python3
"""
Simple HTTP server that ensures correct MIME types for JS modules
Usage: python serve.py [PORT]
"""
from http.server import SimpleHTTPRequestHandler, HTTPServer
import argparse


class ModuleRequestHandler(SimpleHTTPRequestHandler):
    # Ensure .js/.mjs are served with application/javascript
    extensions_map = SimpleHTTPRequestHandler.extensions_map.copy()
    extensions_map.update({
        '.js': 'application/javascript',
        '.mjs': 'application/javascript',
        '.wasm': 'application/wasm',
        '.json': 'application/json',
    })


def run(port: int):
    addr = ('', port)
    server = HTTPServer(addr, ModuleRequestHandler)
    host = 'localhost'
    print(f"Serving HTTP on {host}:{port} — open http://{host}:{port}/web/index.html")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nShutting down')
        server.server_close()


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('port', nargs='?', type=int, default=8000)
    args = p.parse_args()
    run(args.port)
