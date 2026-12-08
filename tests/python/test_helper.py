"""Tests for helper/stellar_helper.py: what it serves, what it refuses, and its security headers.

Each test class starts real helper processes on free ports. The allow-list tests run the helper
from a temporary app folder with planted traps (symlink to a secret, hidden files, wrong file
types), so they do not depend on the repository's contents. No network access is needed.
Run: python3 -m unittest discover -s tests/python -v
"""
import hashlib
import hmac
import http.client
import http.server
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
HELPER = REPO / "helper" / "stellar_helper.py"
SECRET = b"TOP-SECRET-MARKER"
try:
    import psutil  # noqa: F401
    HAVE_PSUTIL = True
except ImportError:
    HAVE_PSUTIL = False
# Helpers started by the tests keep their launcher keys here, never in the user's real folders.
KEY_DIR = Path(tempfile.mkdtemp(prefix="stellar-helper-keys-"))
KEY_ENV = {"XDG_RUNTIME_DIR": str(KEY_DIR), "LOCALAPPDATA": str(KEY_DIR)}


def tearDownModule():
    shutil.rmtree(KEY_DIR, ignore_errors=True)


def key_file(port):
    return KEY_DIR / "stellar-ops" / f"helper-{port}.key"


def run_check(port, *args):
    """Exit status of `stellar_helper.py --check` for a port."""
    return subprocess.run([sys.executable, str(HELPER), "--check", "--port", str(port), *args],
                          env=dict(os.environ, **KEY_ENV), stdout=subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL, timeout=30, check=False).returncode


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def start_helper(script, port, *args, env=None):
    env = dict(env or os.environ, **KEY_ENV)
    proc = subprocess.Popen([sys.executable, str(script), "--port", str(port), *args],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=env)
    for _ in range(100):
        try:
            if request(port, "GET", "/health")[0] == 200:
                return proc
        except OSError:
            pass
        time.sleep(0.05)
    proc.kill()
    raise RuntimeError("helper did not start")


def request(port, method, path, host="default", raw=None):
    """Returns (status, headers dict with lower-case keys, body)."""
    if raw is not None:
        with socket.create_connection(("127.0.0.1", port), timeout=5) as s:
            s.sendall(raw)
            data = s.recv(65536).decode("latin-1")
        return int(data.split()[1]), {}, data.encode("latin-1")
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    conn.putrequest(method, path, skip_host=True, skip_accept_encoding=True)
    if host is not None:
        conn.putheader("Host", f"127.0.0.1:{port}" if host == "default" else host)
    conn.endheaders()
    resp = conn.getresponse()
    body = resp.read()
    conn.close()
    return resp.status, {k.lower(): v for k, v in resp.getheaders()}, body


class SandboxHelper(unittest.TestCase):
    """Helper running from a temporary app folder with traps."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="stellar-helper-test-"))
        app = cls.tmp / "app"
        (app / "helper").mkdir(parents=True)
        shutil.copy(HELPER, app / "helper" / "stellar_helper.py")
        files = {
            "index.html": "<!doctype html><title>t</title>",
            "css/a.css": "body{}", "css/wrong.js": "x", "css/fonts/f.woff2": "wOF2", "js/f.woff2": SECRET.decode(),
            "js/a.js": "var a", "js/sub/b.js": "var b",
            "js/.hidden.js": SECRET.decode(), "js/.git/x.js": SECRET.decode(), "js/notes.md": SECRET.decode(),
            "README.md": SECRET.decode(), "secret.txt": SECRET.decode(),
        }
        for rel, text in files.items():
            (app / rel).parent.mkdir(parents=True, exist_ok=True)
            (app / rel).write_text(text)
        try:   # on Windows symlinks may need admin rights or developer mode; skip that trap then
            os.symlink(app / "secret.txt", app / "js" / "link.js")
        except OSError:
            pass
        cls.app = app
        cls.port = free_port()
        cls.proc = start_helper(app / "helper" / "stellar_helper.py", cls.port)

    @classmethod
    def tearDownClass(cls):
        cls.proc.kill()
        cls.proc.wait()
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def get(self, path, **kw):
        return request(self.port, "GET", path, **kw)

    def test_serves_the_allow_listed_app_files(self):
        for path, ctype in [("/", "text/html"), ("/index.html", "text/html"), ("/css/a.css", "text/css"),
                            ("/js/a.js", "text/javascript"), ("/js/sub/b.js", "text/javascript"),
                            ("/css/fonts/f.woff2", "font/woff2")]:
            with self.subTest(path=path):
                status, headers, _ = self.get(path)
                self.assertEqual(status, 200)
                self.assertTrue(headers["content-type"].startswith(ctype))

    def test_refuses_everything_else(self):
        for path in ["/README.md", "/secret.txt", "/helper/stellar_helper.py", "/js/link.js", "/js/.hidden.js",
                     "/js/.git/x.js", "/js/notes.md", "/css/wrong.js", "/js/", "/js", "/css", "/index.html/",
                     "/INDEX.HTML", "/js/a.js.map", "/js/../secret.txt", "/css/../helper/stellar_helper.py",
                     "/%2e%2e/secret.txt", "/js/%2e%2e/secret.txt", "/js/..%2fsecret.txt", "//secret.txt",
                     "/js/a.js%00", "/\\..\\secret.txt", "/js/f.woff2"]:
            with self.subTest(path=path):
                status, _, body = self.get(path)
                self.assertEqual(status, 404)
                self.assertNotIn(SECRET, body)

    def test_rejects_foreign_or_missing_host(self):
        for host in ["evil.example", f"evil.example:{self.port}", "127.0.0.1", "127.0.0.1:1",
                     f"localhost.evil.example:{self.port}", None]:
            with self.subTest(host=host):
                self.assertEqual(self.get("/health", host=host)[0], 403)
        self.assertEqual(request(self.port, None, None, raw=b"GET /health HTTP/1.0\r\n\r\n")[0], 403)
        for host in [f"localhost:{self.port}", f"LOCALHOST:{self.port}"]:
            with self.subTest(host=host):
                self.assertEqual(self.get("/health", host=host)[0], 200)

    def test_rejects_absolute_form_requests(self):
        raw = f"GET http://127.0.0.1:{self.port}/ HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\n\r\n".encode()
        self.assertEqual(request(self.port, None, None, raw=raw)[0], 400)

    def test_answers_only_get_and_head(self):
        for method in ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]:
            with self.subTest(method=method):
                status, headers, _ = request(self.port, method, "/stats")
                self.assertIn(status, (405, 501))
                self.assertFalse(any(k.startswith("access-control") for k in headers))
        status, headers, body = request(self.port, "HEAD", "/")
        self.assertEqual((status, body), (200, b""))
        self.assertGreater(int(headers["content-length"]), 0)

    def test_security_headers_and_no_cors(self):
        for path in ["/", "/js/a.js", "/stats", "/health", "/nope"]:
            with self.subTest(path=path):
                _, headers, _ = self.get(path)
                self.assertFalse(any(k.startswith("access-control") for k in headers), "no CORS headers at all")
                self.assertEqual(headers.get("cross-origin-resource-policy"), "same-origin")
                self.assertEqual(headers.get("x-content-type-options"), "nosniff")
                self.assertEqual(headers.get("x-frame-options"), "DENY")
        csp = self.get("/")[1]["content-security-policy"]
        for directive in ["script-src 'self'", "font-src 'self'", "frame-ancestors 'none'", "object-src 'none'"]:
            self.assertIn(directive, csp)
        self.assertNotIn("fonts.g", csp, "fonts are served by the app, not a font CDN")

    def test_stats_and_health(self):
        status, headers, body = self.get("/stats")
        if HAVE_PSUTIL:
            self.assertEqual(status, 200)
            data = json.loads(body)
            self.assertEqual(data["version"], 3)
            for key in ["cpu", "memory", "disks", "temps", "gpus", "processes", "uptime"]:
                self.assertIn(key, data)
        else:
            self.assertEqual(status, 503)
        self.assertEqual(headers["cache-control"], "no-store")
        self.assertEqual(json.loads(self.get("/health")[2]), {"ok": True, "telemetry": HAVE_PSUTIL})

    def test_picks_up_files_added_while_running(self):
        (self.app / "js" / "late.js").write_text("var late")
        time.sleep(5.5)   # the allow-list is rescanned at most every 5 s
        self.assertEqual(self.get("/js/late.js")[0], 200)

    def test_runs_until_stopped_by_default(self):
        self.assertIsNone(self.proc.poll(), "started without --idle-exit it keeps running")

    def test_health_proves_the_launcher_key(self):
        key = bytes.fromhex(key_file(self.port).read_text().strip())
        self.assertEqual(len(key), 32)
        if os.name == "posix":
            self.assertEqual(key_file(self.port).stat().st_mode & 0o077, 0, "key file readable only by its owner")
        challenge = "ab" * 16
        health = json.loads(self.get(f"/health?challenge={challenge}")[2])
        self.assertEqual(health["proof"], hmac.new(key, challenge.encode(), hashlib.sha256).hexdigest())
        self.assertNotIn(key.hex(), json.dumps(health))
        for bad in ["", "xyz", "AB" * 16, "ab" * 8, "ab" * 65, f"{challenge}&x=1"]:
            with self.subTest(challenge=bad):
                self.assertNotIn("proof", json.loads(self.get(f"/health?challenge={bad}")[2]))

    def test_closes_stalled_requests(self):
        # A client that sends half a request must not hold a server thread forever.
        with socket.create_connection(("127.0.0.1", self.port), timeout=20) as s:
            s.sendall(b"GET /health HTTP/1.1\r\n")
            start = time.time()
            self.assertEqual(s.recv(1), b"", "server closed the connection")
            self.assertLess(time.time() - start, 15)


class RepositoryHelper(unittest.TestCase):
    """Helper running from the repository serves the real display."""

    def test_serves_the_real_display(self):
        port = free_port()
        proc = start_helper(HELPER, port)
        try:
            status, _, body = request(port, "GET", "/")
            self.assertEqual(status, 200)
            self.assertIn(b'src="js/app.js"', body)
            for path in ["/css/style.css", "/js/app.js", "/js/vendor/satellite-5.0.0.min.js"]:
                with self.subTest(path=path):
                    self.assertEqual(request(port, "GET", path)[0], 200)
            for path in ["/README.md", "/CHANGELOG.md", "/run.sh", "/tests/python/test_helper.py", "/.git/HEAD"]:
                with self.subTest(path=path):
                    self.assertEqual(request(port, "GET", path)[0], 404)
        finally:
            proc.kill()
            proc.wait()


class WithoutPsutil(unittest.TestCase):
    """psutil missing: display and relay still served, /stats explains."""

    def test_serves_display_and_explains_missing_psutil(self):
        tmp = Path(tempfile.mkdtemp(prefix="stellar-nopsutil-"))
        (tmp / "psutil.py").write_text("raise ImportError('simulated: psutil not installed')\n")
        env = dict(os.environ, PYTHONPATH=str(tmp))
        port = free_port()
        proc = start_helper(HELPER, port, env=env)
        try:
            status, _, body = request(port, "GET", "/stats")
            self.assertEqual(status, 503)
            self.assertIn(b"psutil not installed", body)
            self.assertEqual(json.loads(request(port, "GET", "/health")[2]), {"ok": True, "telemetry": False})
            self.assertEqual(request(port, "GET", "/")[0], 200)
        finally:
            proc.kill()
            proc.wait()
            shutil.rmtree(tmp, ignore_errors=True)


class IdleExit(unittest.TestCase):
    def test_exits_after_idle_time(self):
        port = free_port()
        proc = start_helper(HELPER, port, "--idle-exit", "1")
        try:
            self.assertTrue(key_file(port).exists())
            proc.wait(timeout=15)   # checks every 5 s
            self.assertEqual(proc.returncode, 0)
            self.assertFalse(key_file(port).exists(), "launcher key removed on a normal exit")
        finally:
            if proc.poll() is None:
                proc.kill()


class FakeHelper(http.server.BaseHTTPRequestHandler):
    """Another program holding the port and answering /health like a helper would."""
    reply = b'{"ok": true, "telemetry": true}'

    def do_GET(self):  # noqa: N802
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(self.reply)

    def log_message(self, *args):
        pass


class LauncherCheck(unittest.TestCase):
    """`--check` tells the launchers whether the program on the port is really this user's helper."""

    def squat(self, reply):
        server = http.server.HTTPServer(("127.0.0.1", 0), type("Fake", (FakeHelper,), {"reply": reply}))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return server.server_address[1]

    def test_own_helper_is_verified(self):
        port = free_port()
        proc = start_helper(HELPER, port)
        try:
            self.assertEqual(run_check(port), 0)
        finally:
            proc.kill()
            proc.wait()

    def test_nothing_listening(self):
        port = free_port()
        start = time.time()
        self.assertEqual(run_check(port, "--wait", "1"), 1)
        self.assertGreaterEqual(time.time() - start, 0.9, "--wait keeps trying")

    def test_other_program_on_the_port_is_not_trusted(self):
        port = self.squat(b'{"ok": true, "telemetry": true}')
        self.assertEqual(run_check(port), 3)
        key_file(port).parent.mkdir(parents=True, exist_ok=True)
        key_file(port).write_text("00" * 32)       # even with a (stale) key file present
        self.assertEqual(run_check(port), 3)
        self.assertEqual(run_check(self.squat(b"<html>not json</html>")), 3)

    def test_replayed_proof_is_not_trusted(self):
        # A recorded answer of the real helper does not fit the next, random challenge.
        port = free_port()
        proc = start_helper(HELPER, port)
        try:
            recorded = request(port, "GET", "/health?challenge=" + "cd" * 16)[2]
        finally:
            proc.kill()
            proc.wait()
        self.assertIn(b"proof", recorded)
        squatter = self.squat(recorded)
        key_file(squatter).write_bytes(key_file(port).read_bytes())   # same user key on disk, wrong challenge
        self.assertEqual(run_check(squatter), 3)

    def test_key_written_after_the_check_connected(self):
        # A starting helper binds the port before it writes its key; a check that connects in
        # between must still accept it. This helper writes a fresh key only when the request arrives.
        port_box = []

        class LateKey(http.server.BaseHTTPRequestHandler):
            def do_GET(self):  # noqa: N802
                key = os.urandom(32)
                key_file(port_box[0]).write_text(key.hex())
                challenge = self.path.partition("challenge=")[2]
                body = json.dumps({"ok": True, "telemetry": True,
                                   "proof": hmac.new(key, challenge.encode(), hashlib.sha256).hexdigest()}).encode()
                self.send_response(200)
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *args):
                pass

        server = http.server.HTTPServer(("127.0.0.1", 0), LateKey)
        port_box.append(server.server_address[1])
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        key_file(port_box[0]).parent.mkdir(parents=True, exist_ok=True)
        key_file(port_box[0]).write_text("00" * 32)    # a previous helper's key, still on disk
        self.assertEqual(run_check(port_box[0]), 0)

    def test_helper_on_a_taken_port_exits_and_leaves_no_key(self):
        port = self.squat(b'{"ok": true, "telemetry": true}')
        key_file(port).unlink(missing_ok=True)
        proc = subprocess.run([sys.executable, str(HELPER), "--port", str(port)], env=dict(os.environ, **KEY_ENV),
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30, check=False)
        self.assertEqual(proc.returncode, 2)
        self.assertFalse(key_file(port).exists())


if __name__ == "__main__":
    unittest.main()
