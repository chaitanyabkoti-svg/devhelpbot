import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from ai import get_config
from bot import reply_to

ROOT = Path(__file__).parent
STATIC_FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/script.js": ("script.js", "application/javascript; charset=utf-8"),
    "/assets/antarctica.avif": ("assets/antarctica.avif", "image/avif"),
    "/assets/penguin.png": ("assets/penguin.png", "image/png"),
}
MAX_BODY_BYTES = 16 * 1024


class BotHandler(BaseHTTPRequestHandler):
    def _send_json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlparse(self.path).path

        if path == "/favicon.ico":
            self.send_response(204)
            self.end_headers()
            return

        if path == "/api/status":
            api_key, model = get_config()
            self._send_json(200, {"ai_configured": bool(api_key), "model": model})
            return

        # Strict allowlist: never expose .env, .py files, or dotfiles
        if path in STATIC_FILES:
            filename, content_type = STATIC_FILES[path]
            file_path = ROOT / filename
            try:
                content = file_path.read_bytes()
            except OSError:
                self.send_error(404, "File not found")
                return
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(content)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(content)
            return

        self.send_error(404, "Not found")

    def do_POST(self):
        path = urlparse(self.path).path
        if path != "/api/chat":
            self._send_json(404, {"error": "Not found"})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"error": "Invalid Content-Length"})
            return

        if length <= 0 or length > MAX_BODY_BYTES:
            self._send_json(400, {"error": "Request body size invalid"})
            return

        try:
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            self._send_json(400, {"error": "Invalid JSON"})
            return

        message = str(data.get("message", ""))
        raw_history = data.get("history")
        history = raw_history if isinstance(raw_history, list) else []

        result = reply_to(message, history=history)
        self._send_json(200, result)

    def log_message(self, fmt, *args):
        print(f"[server] {self.address_string()} - {fmt % args}")


def main():
    port = int(os.environ.get("PORT", "8000"))
    server = ThreadingHTTPServer(("127.0.0.1", port), BotHandler)
    api_key, model = get_config()
    ai_state = f"Gemini AI ready ({model})" if api_key else "waiting for GEMINI_API_KEY in .env"
    print(f"Developer Help Bot running at http://127.0.0.1:{port} - {ai_state}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping server.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
