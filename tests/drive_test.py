"""Drive.java against a fake Drive server: python3 tests/drive_test.py"""
import json, re, subprocess, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent.parent
files = {}

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, code, body):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code); self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)
    def handle_one(self):
        u = urlparse(self.path); q = parse_qs(u.query)
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        if self.headers["Authorization"] != "Bearer tok": return self.send(401, {"error": {"message": "bad"}})
        method = self.headers.get("X-HTTP-Method-Override") or self.command
        if method == "GET" and u.path == "/drive/v3/files":
            s = q["q"][0]; name = re.search(r"name='([^']*)'", s); parent = re.search(r"'([^']*)' in parents", s)
            out = [{"id": i, "name": f["name"]} for i, f in files.items() if not f["trashed"]
                   and (not name or f["name"] == name[1]) and (not parent or f["parent"] == parent[1])]
            return self.send(200, {"files": sorted(out, key=lambda f: f["name"], reverse=True)})
        if method == "GET": return self.send(200, files[u.path.split("/")[-1]]["data"])
        if method == "PATCH":
            f = files[u.path.split("/")[-1]]
            if u.path.startswith("/upload/"): f["data"] = body
            else: f["trashed"] = json.loads(body)["trashed"]
            return self.send(200, {})
        meta, data = body, b""
        if u.path.startswith("/upload/"):
            edge = b"--" + self.headers["Content-Type"].split("boundary=")[1].encode()
            parts = body.split(edge)
            meta, data = [p.split(b"\r\n\r\n", 1)[1][:-2] for p in parts[1:3]]
        m = json.loads(meta); i = f"id{len(files)}"
        files[i] = {"name": m["name"], "parent": (m.get("parents") or [""])[0], "data": data, "trashed": False}
        self.send(200, {"id": i})
    do_GET = do_POST = handle_one

server = ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=server.serve_forever, daemon=True).start()
cp = "/usr/share/java/com.android.json.jar"
with tempfile.TemporaryDirectory() as out:
    src = ROOT / "src/by/finance/app"
    subprocess.run(["javac", "-encoding", "utf-8", "-cp", cp, "-d", out, src / "Drive.java", src / "Io.java", ROOT / "tests/jvm/DriveTest.java"], check=True, capture_output=True)
    r = subprocess.run(["java", "-Dhttp.proxyHost=", "-cp", f"{out}:{cp}", "by.finance.app.DriveTest", f"http://127.0.0.1:{server.server_port}"], capture_output=True, text=True)
print(r.stdout)
assert r.stdout.split("\n")[:3] == ["2 three", "1 Talers-2026-12-13.json", "unauthorized"], r.stderr
assert sum(f["name"] == "Talers" for f in files.values()) == 1
print("drive: ok")
