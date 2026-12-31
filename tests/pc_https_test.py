"""The computer connection over HTTPS: the phone's own certificate authority, checked by OpenSSL, Python and a
real browser that was told to trust it: python3 tests/pc_https_test.py (needs openssl, certutil and a
private IPv4 address, one of the machine's or PC_ADDRESS)"""
import http.client, os, shutil, socket, ssl, subprocess, tempfile, time
from pathlib import Path
from playwright.sync_api import sync_playwright
import webtest  # noqa: F401  builds the bundles, exposes the app to evaluate()

APP = Path(__file__).resolve().parent.parent
JVM = APP / "tests/jvm"
CP = "/usr/share/java/com.android.json.jar:/usr/share/java/sqlite-jdbc.jar:/usr/share/java/slf4j-api.jar"
OUT = Path(tempfile.mkdtemp()); S = "../../src/by/finance/app/"
subprocess.run(["javac", "-encoding", "utf-8", "-cp", CP, "-d", str(OUT), "android/content/Context.java", "android/database/Cursor.java", "android/database/DatabaseErrorHandler.java",
                "android/database/sqlite/SQLiteDatabase.java", "by/finance/app/DbAccess.java", "by/finance/app/PcAccess.java", "by/finance/app/TlsAccess.java",
                "by/finance/app/TlsBridge.java", S + "FinanceDb.java", S + "WebServer.java", S + "Certificates.java", "PcHarness.java"],
               cwd=JVM, check=True, capture_output=True)
ips = subprocess.run(["hostname", "-I"], capture_output=True, text=True).stdout.split() + os.environ.get("PC_ADDRESS", "").split()
private = lambda a: a.startswith(("10.", "192.168.")) or a.startswith("172.") and 16 <= int(a.split(".")[1]) < 32
ip = next((a for a in ips if private(a)), None)
assert ip, f"no private address among {ips}"
server = subprocess.Popen(["java", "-Dfile.encoding=UTF-8", "-cp", f"{OUT}:{CP}", "PcHarness", str(OUT / "db"), str(APP / "assets"), f"{ip},{OUT}"],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
host, code, plain, sha1, sha256 = server.stdout.readline().split()


def get(path, address=plain, headers={}, method="GET", body=None, context=None):
    c = http.client.HTTPSConnection(address, timeout=10, context=context) if context else http.client.HTTPConnection(address, timeout=10)
    c.request(method, path, body, headers); r = c.getresponse()
    return r.status, r.read(), dict(r.getheaders())


openssl = lambda *a, **k: subprocess.run(["openssl", *map(str, a)], capture_output=True, text=True, **k)
try:
    # the plain address has the instructions and the certificate, nothing else; no code is taken there
    s, page, h = get("/")
    assert s == 200 and f"https://{host}/" in page.decode() and "{url}" not in page.decode() and f"img-src https://{host}" in h["Content-Security-Policy"]
    for m, path in (("GET", "/index.html"), ("GET", "/pc/login.js"), ("GET", "/js/pc.js"), ("POST", "/login"), ("POST", "/api")):
        assert get(path, method=m, body="code=" + code if m == "POST" else None)[0] in (403, 404), path
    assert get("/", headers={"Host": "evil.example"})[0] == 403
    s, crt, h = get("/talers.crt"); assert s == 200 and h["Content-Type"] == "application/x-x509-ca-cert"
    (OUT / "ca.der").write_bytes(crt); openssl("x509", "-inform", "DER", "-in", OUT / "ca.der", "-out", OUT / "ca.pem")
    for algo, want in (("-sha1", sha1), ("-sha256", sha256)):
        assert openssl("x509", "-in", OUT / "ca.pem", "-noout", "-fingerprint", algo).stdout.strip().split("=")[1] == want
    text = openssl("x509", "-in", OUT / "ca.pem", "-noout", "-text").stdout
    for w in ("CA:TRUE, pathlen:0", "Certificate Sign", "IP:192.168.0.0/255.255.0.0", "IP:10.0.0.0/255.0.0.0", "IP:172.16.0.0/255.240.0.0", "Excluded"): assert w in text, (w, text)
    # the authority is worth nothing outside a home network
    for name, good in (("forged-home", True), ("forged-public", False)):
        openssl("x509", "-inform", "DER", "-in", OUT / f"{name}.der", "-out", OUT / f"{name}.pem")
        r = openssl("verify", "-CAfile", OUT / "ca.pem", OUT / f"{name}.pem")
        assert (r.returncode == 0) is good and (good or "permitted subtree violation" in r.stderr + r.stdout), (name, r.stdout, r.stderr)

    # strict clients: the chain, the address and the purpose are right
    ctx = ssl.create_default_context(cafile=str(OUT / "ca.pem"))
    s, page, h = get("/", host, context=ctx); assert s == 200 and "Введите код" in page.decode()
    assert get("/js/pc.js", host, context=ctx)[0] == 401 and get("/ok.svg", host, context=ctx)[0] == 200
    s, _, h = get("/login", host, method="POST", body="code=" + code, headers={"Origin": f"https://{host}"}, context=ctx)
    assert s == 303 and "; Secure" in h["Set-Cookie"] and "HttpOnly" in h["Set-Cookie"], h
    assert get("/login", host, method="POST", body="code=" + code, headers={"Origin": f"http://{host}"}, context=ctx)[0] == 403
    try: get("/", host, context=ssl.create_default_context()); raise SystemExit("trusted without the certificate")
    except ssl.SSLCertVerificationError: pass
    old = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT); old.check_hostname = False; old.verify_mode = ssl.CERT_NONE
    old.minimum_version = ssl.TLSVersion.TLSv1; old.maximum_version = ssl.TLSVersion.TLSv1_1
    try: get("/", host, context=old); raise SystemExit("an old protocol was accepted")
    except (ssl.SSLError, OSError): pass
    # someone who connects and says nothing, or speaks plain HTTP, does not hold it up
    idle = [socket.create_connection(host.split(":")) for _ in range(4)]
    try: get("/", host)
    except Exception: pass
    assert get("/", host, context=ctx)[0] == 200
    for c in idle: c.close()

    # a browser: refuses at first, and after the certificate is installed goes in by itself without a warning
    with sync_playwright() as p:
        home = OUT / "home"; (home / ".pki/nssdb").mkdir(parents=True)
        env = {**os.environ, "HOME": str(home)}
        b = p.chromium.launch(env=env, args=["--no-proxy-server"]); g = b.new_page()
        try: g.goto(f"https://{host}/"); raise SystemExit("opened without trust")
        except Exception as e: assert "ERR_CERT_AUTHORITY_INVALID" in str(e), e
        g = b.new_page(); g.goto(f"http://{plain}/"); g.wait_for_timeout(800); assert g.url == f"http://{plain}/", "waits for the certificate"
        b.close()
        db = f"sql:{home}/.pki/nssdb"
        (OUT / "none").write_text("\n"); run = lambda *a: subprocess.run(["certutil", *a, "-d", db, "-f", str(OUT / "none")], check=True, stdin=subprocess.DEVNULL, timeout=20)
        run("-N"); run("-A", "-t", "C,,", "-n", "Talers", "-i", str(OUT / "ca.pem"))
        b = p.chromium.launch(env=env, args=["--no-proxy-server"]); g = b.new_page(viewport={"width": 1280, "height": 800})
        errors = []; g.on("pageerror", lambda e: errors.append(str(e)))
        g.goto(f"http://{plain}/"); g.wait_for_url(f"https://{host}/", timeout=10000)
        # the first login used the code up: the phone shows another one
        server.stdin.write("code\n"); server.stdin.flush()
        g.fill("input[name=code]", server.stdout.readline().strip()); g.click("button"); g.wait_for_timeout(1500)
        assert g.evaluate("[location.protocol, isSecureContext, window.PC, S.tab]") == ["https:", True, True, "board"], errors
        g.evaluate("db.accounts=[{id:'a',name:'A',group:'Cash',cur:'BYN'}];db.cats=[{id:'c',name:'c',type:1,parent:''}];db.tx=[{id:'t',date:today,t:1,type:1,acc:'a',cat:'c',amt:5,byn:5,note:'tls'}];index();save()"); g.wait_for_timeout(800)
        g.reload(); g.wait_for_timeout(1500); assert g.evaluate("db.tx.map(x=>x.note)") == ["tls"] and errors == [], errors
        b.close()
    print("HTTPS for a computer: ok")
finally:
    server.kill(); shutil.rmtree(OUT, ignore_errors=True)
