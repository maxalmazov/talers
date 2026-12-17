"""Drive.java and Staging.java against a fake Google Drive (and ReminderQueue.java): python3 tests/drive_test.py

The fake pages its listings (pageSize, nextPageToken), reports size and md5Checksum like Drive,
and can be told to fail listings or to report a wrong checksum (POST /__control).
"""
import hashlib, json, re, subprocess, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent.parent
files, control, lock = {}, {"fail_list": False, "bad_md5": False}, threading.Lock()


def meta(i):
    f = files[i]
    return {"id": i, "name": f["name"], "size": str(len(f["data"])),
            "md5Checksum": "0" * 32 if control["bad_md5"] else hashlib.md5(f["data"]).hexdigest()}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def send(self, code, body):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code); self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)

    def handle_one(self):
        u = urlparse(self.path); q = parse_qs(u.query)
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        if u.path == "/__control":
            if body: control.update(json.loads(body))
            if q.get("reset"): files.clear()
            return self.send(200, {"files": [dict(meta(i), trashed=f["trashed"], data=f["data"].decode("latin-1"))
                                             for i, f in sorted(files.items())]})
        if self.headers["Authorization"] != "Bearer tok": return self.send(401, {"error": {"message": "bad"}})
        method = self.headers.get("X-HTTP-Method-Override") or self.command
        with lock:
            if method == "GET" and u.path == "/drive/v3/files":
                if control["fail_list"] and "in parents" in q["q"][0] and "name=" not in q["q"][0]:
                    return self.send(500, {"error": {"message": "listing failed"}})
                s = q["q"][0]; name = re.search(r"name='([^']*)'", s); parent = re.search(r"'([^']*)' in parents", s)
                out = [meta(i) for i, f in files.items() if not f["trashed"]
                       and (not name or f["name"] == name[1]) and (not parent or f["parent"] == parent[1])]
                out.sort(key=lambda f: f["name"], reverse=True)
                size, start = int(q.get("pageSize", ["100"])[0]), int(q.get("pageToken", ["0"])[0])
                page = {"files": out[start:start + size]}
                if start + size < len(out): page["nextPageToken"] = str(start + size)
                return self.send(200, page)
            if method == "GET": return self.send(200, files[u.path.split("/")[-1]]["data"])
            if method == "PATCH":
                i = u.path.split("/")[-1]; f = files[i]
                if u.path.startswith("/upload/"): f["data"] = body
                else: f["trashed"] = json.loads(body)["trashed"]
                return self.send(200, meta(i))
            meta_, data = body, b""
            if u.path.startswith("/upload/"):
                edge = b"--" + self.headers["Content-Type"].split("boundary=")[1].encode()
                parts = body.split(edge)
                meta_, data = [p.split(b"\r\n\r\n", 1)[1][:-2] for p in parts[1:3]]
            m = json.loads(meta_); i = f"id{len(files):05d}"
            files[i] = {"name": m["name"], "parent": (m.get("parents") or [""])[0], "data": data, "trashed": False}
            self.send(200, meta(i))
    do_GET = do_POST = handle_one


server = ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}"
cp = "/usr/share/java/com.android.json.jar"
with tempfile.TemporaryDirectory() as out:
    src = ROOT / "src/by/finance/app"
    subprocess.run(["javac", "-encoding", "utf-8", "-cp", cp, "-d", out, src / "Drive.java", src / "Io.java", src / "Staging.java",
                    src / "ReminderQueue.java", ROOT / "tests/jvm/DriveTest.java", ROOT / "tests/jvm/StagingTest.java",
                    ROOT / "tests/jvm/ReminderTest.java"], check=True)
    run = lambda cls: subprocess.run(["java", "-Dhttp.proxyHost=", "-cp", f"{out}:{cp}", "by.finance.app." + cls, base],
                                     capture_output=True, text=True)
    r = run("ReminderTest")
    print(r.stdout, r.stderr[-2000:])
    assert r.returncode == 0 and r.stdout.strip().startswith("reminders: ok")
    r = run("DriveTest")
    print(r.stdout)
    assert r.stdout.split("\n")[:3] == ["2 three", "1 Talers-2026-12-13.json", "unauthorized"], r.stderr
    assert sum(f["name"] == "Talers" for f in files.values()) == 1
    print("drive: ok")
    r = run("StagingTest")
    print(r.stdout, r.stderr[-3000:])
    assert r.returncode == 0 and r.stdout.strip().endswith("staging: ok")
