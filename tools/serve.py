#!/usr/bin/env python3
"""Servidor local sin caché para el Simulador UNAL Bogotá.

  python3 tools/serve.py            # primer puerto libre desde 8000
  python3 tools/serve.py 8123       # puerto pedido (si está ocupado, el siguiente libre)
  SERVE_ROOT=dist python3 tools/serve.py   # sirve otra carpeta (relativa a la raíz del repo), p. ej. el build

Sirve la raíz del repo, con Cache-Control: no-store, Content-Length (para la barra de progreso)
y el tipo MIME correcto para .js/.mjs/.json. Imprime la URL en la primera línea.
"""
import functools
import http.server
import os
import socket
import socketserver
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if os.environ.get('SERVE_ROOT'):
    ROOT = os.path.join(ROOT, os.environ['SERVE_ROOT'])


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
        '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary',
    }

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def log_message(self, fmt, *args):
        if os.environ.get('SERVE_QUIET'):
            return
        super().log_message(fmt, *args)


def free_port(start):
    for p in range(start, start + 100):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(('127.0.0.1', p))
                return p
            except OSError:
                continue
    raise SystemExit('sin puertos libres desde %d' % start)


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main():
    start = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    port = free_port(start)
    handler = functools.partial(NoCacheHandler, directory=ROOT)
    with Server(('127.0.0.1', port), handler) as httpd:
        print('http://127.0.0.1:%d/' % port, flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
