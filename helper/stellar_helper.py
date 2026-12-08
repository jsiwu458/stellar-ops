#!/usr/bin/env python3
"""Stellar Ops local helper (optional).

Serves the Stellar Ops display itself at http://127.0.0.1:47827/ together with
  /stats            read-only system statistics for the ENGINEERING screen (needs psutil)
  /dsn.xml, /dsn-config.xml
                    a relay of NASA's public Deep Space Network feed for the COMMS screen
  /health           liveness check for the launchers; with ?challenge=<hex> it also proves it is
                    this user's helper (HMAC with a key stored in a file only this user can read)

Security model: the display and its data share one origin, so the helper sends no CORS headers
and browsers keep every other web page (including sandboxed frames and local HTML files) from
reading its responses. It listens on 127.0.0.1 only, answers GET/HEAD only, rejects requests whose
Host header is not this address (DNS rebinding), serves only an allow-list of the app's own files,
and only ever fetches the two fixed NASA addresses. Nothing is written or changed.

Requires: Python 3.8+.  Optional: psutil (pip install -r requirements.txt) for system statistics,
nvidia-smi on PATH for NVIDIA GPU stats.

Usage: python3 stellar_helper.py [--port 47827] [--open] [--idle-exit SECONDS]
       python3 stellar_helper.py --check [--wait SECONDS] [--port 47827]
       --idle-exit 0 (default) runs until Ctrl+C; the launchers use 180 so the helper exits
       a few minutes after the display is closed.
       --check is for the launchers: exit status 0 if this user's helper answers on the port,
       3 if something else answers there (an older helper or another program), 1 if nothing does.
"""
from __future__ import annotations

import argparse
import hashlib
import hmac
import http.client
import json
import os
import platform
import re
import secrets
import shutil
import subprocess  # nosec B404 - runs only the fixed nvidia-smi / sysctl commands below, never input
import sys
import threading
import time
import traceback
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, Dict, Iterable, List, Mapping, NamedTuple, Optional, Protocol, Tuple

try:
    import psutil
    HAVE_PSUTIL = True
except ImportError:      # the display and the DSN relay work without it; /stats explains what is missing
    HAVE_PSUTIL = False

Json = Dict[str, Any]

VERSION = 3   # API version reported in /stats

# ---------------------------------------------------------------------------------------------
# Serving the display: an exact allow-list of the app's own files
# ---------------------------------------------------------------------------------------------

APP_ROOT = Path(__file__).resolve().parent.parent
# Only these files of the app are ever served: index.html, .css and .woff2 (fonts) below css/, .js below js/.
STATIC_DIRS = {"css": {".css", ".woff2"}, "js": {".js"}}
CONTENT_TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
                 ".js": "text/javascript; charset=utf-8", ".woff2": "font/woff2"}
# Defence in depth for the served page: scripts, styles and fonts only from this origin; images and
# feeds from the public HTTPS sources the screens use; never framed by another site.
CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
       "font-src 'self'; img-src 'self' https:; connect-src 'self' https:; "
       "frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'")
RESCAN_SECONDS = 5


class AppFiles:
    """Allow-list of the app's own files, keyed by URL path.

    Request paths are looked up exactly (never joined onto the file system), so '..', encoded
    variants, symlinks, hidden files and anything not listed are simply not found.
    """

    def __init__(self, root: Path) -> None:
        """Scan the app folder `root` once."""
        self.root = root
        self.files: Dict[str, Path] = {}
        self.scanned = 0.0
        self.scan()

    def scan(self) -> None:
        """Rebuild the allow-list from index.html and the css/ and js/ folders."""
        files: Dict[str, Path] = {}
        index = self.root / "index.html"
        if index.is_file():
            files["/"] = files["/index.html"] = index
        for folder, exts in STATIC_DIRS.items():
            for dirpath, dirnames, filenames in os.walk(self.root / folder):
                dirnames[:] = [d for d in dirnames if not d.startswith(".")]
                for name in filenames:
                    path = Path(dirpath) / name
                    if name.startswith(".") or path.suffix not in exts or path.is_symlink():
                        continue
                    files["/" + path.relative_to(self.root).as_posix()] = path
        self.files = files
        self.scanned = time.time()

    def get(self, url_path: str) -> Optional[Path]:
        """File for a URL path, or None. Rescans at most every few seconds to pick up a git pull."""
        path = self.files.get(url_path)
        if path is None and time.time() - self.scanned > RESCAN_SECONDS:
            self.scan()
            path = self.files.get(url_path)
        return path


# ---------------------------------------------------------------------------------------------
# DSN relay: two fixed NASA addresses, cached briefly
# ---------------------------------------------------------------------------------------------

RELAY = {
    "/dsn.xml": "https://eyes.nasa.gov/dsn/data/dsn.xml",
    "/dsn-config.xml": "https://eyes.nasa.gov/dsn/config.xml",
}
RELAY_TTL = {"/dsn.xml": 4, "/dsn-config.xml": 6 * 3600}
RELAY_MAX_BYTES = 4_000_000
_relay_cache: Dict[str, Tuple[float, bytes]] = {}
_relay_lock = threading.Lock()


def relay(path: str) -> Tuple[int, bytes]:
    """Fetch one of the fixed RELAY addresses. Returns (HTTP status, body).

    On a network failure the last good copy is served; without one the status is 502.
    """
    now = time.time()
    with _relay_lock:
        hit = _relay_cache.get(path)
        if hit and now - hit[0] < RELAY_TTL[path]:
            return 200, hit[1]
    url = RELAY[path] + ("?r=" + str(int(now)) if path == "/dsn.xml" else "")
    req = urllib.request.Request(url, headers={"User-Agent": "StellarOps-helper/3 (ambient display)"})
    try:
        # nosec B310 - url is one of the two fixed https:// addresses in RELAY, never request input
        with urllib.request.urlopen(req, timeout=8) as resp:  # nosec B310
            body: bytes = resp.read(RELAY_MAX_BYTES)
    except (OSError, http.client.HTTPException, ValueError) as exc:   # OSError covers URLError and timeouts
        sys.stderr.write(f"stellar_helper: relay {path} failed: {exc}\n")
        return (200, hit[1]) if hit else (502, b"")
    with _relay_lock:
        _relay_cache[path] = (now, body)
    return 200, body


# ---------------------------------------------------------------------------------------------
# System probes. Small functions; the pure ones (parsers, filters, rate maths) are unit tested.
# Each catches only the errors a missing sensor or an unsupported platform can raise.
# ---------------------------------------------------------------------------------------------

SKIP_FS = {"squashfs", "tmpfs", "devtmpfs", "overlay", "proc", "sysfs", "cgroup", "cgroup2",
           "devpts", "mqueue", "tracefs", "debugfs", "securityfs", "pstore", "bpf", "autofs",
           "fusectl", "configfs", "efivarfs", "ramfs", "hugetlbfs", "binfmt_misc", "nsfs", "fuse.portal"}
SKIP_MOUNT_PREFIXES = ("/snap", "/boot/efi")
MIN_DISK_BYTES = 1e9
NVIDIA_FIELDS = ("name,utilization.gpu,memory.used,memory.total,temperature.gpu,"
                 "power.draw,power.limit,fan.speed,clocks.sm")
GPU_KEYS = ("name", "util", "mem_used", "mem_total", "temp", "power", "power_limit", "fan", "clock")
TOP_PROCESSES = 8


def cpu_model() -> str:
    """Marketing name of the CPU, or a generic fallback."""
    try:
        if sys.platform.startswith("linux"):
            with open("/proc/cpuinfo", encoding="utf-8", errors="ignore") as f:
                for line in f:
                    if line.lower().startswith("model name"):
                        return line.split(":", 1)[1].strip()
        elif sys.platform == "darwin":
            out = subprocess.run(["sysctl", "-n", "machdep.cpu.brand_string"],  # nosec B603 B607 - fixed command
                                 capture_output=True, text=True, timeout=2, check=False).stdout
            return out.strip() or platform.processor() or "UNKNOWN CPU"
        elif sys.platform == "win32":
            import winreg  # noqa: PLC0415 - Windows only
            key = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0")
            return str(winreg.QueryValueEx(key, "ProcessorNameString")[0]).strip()
    except (OSError, subprocess.SubprocessError):
        pass   # unreadable or unavailable: use the generic name below
    return platform.processor() or "UNKNOWN CPU"


def cpu_freq() -> Optional[Json]:
    """Current and maximum CPU clock in MHz, if the platform reports it."""
    try:
        f = psutil.cpu_freq()
    except (OSError, NotImplementedError, RuntimeError):   # no cpufreq interface / unsupported platform
        return None
    return {"current": f.current, "max": f.max} if f else None


def load_average() -> Optional[List[float]]:
    """1/5/15-minute load average on Unix-like systems; None elsewhere."""
    if not hasattr(os, "getloadavg"):
        return None
    try:
        return list(os.getloadavg())
    except OSError:
        return None


def memory() -> Json:
    """RAM and swap usage in bytes and percent ('used' counts everything not available)."""
    vm, sw = psutil.virtual_memory(), psutil.swap_memory()
    return {"total": vm.total, "used": vm.total - vm.available, "percent": vm.percent,
            "swap_total": sw.total, "swap_used": sw.used, "swap_percent": sw.percent}


class NetCounters(Protocol):
    """The part of psutil's network counters used here."""

    @property
    def bytes_sent(self) -> int: ...  # noqa: D102

    @property
    def bytes_recv(self) -> int: ...  # noqa: D102


class DiskCounters(Protocol):
    """The part of psutil's disk I/O counters used here."""

    @property
    def read_bytes(self) -> int: ...  # noqa: D102

    @property
    def write_bytes(self) -> int: ...  # noqa: D102


class IoSample(NamedTuple):
    """Cumulative network and disk byte counters at one moment."""

    time: float
    net: NetCounters
    disk: Optional[DiskCounters]


def disk_io_counters() -> Optional[DiskCounters]:
    """System-wide disk I/O counters, or None where the platform has none (e.g. some containers)."""
    try:
        return psutil.disk_io_counters()
    except (OSError, RuntimeError, NotImplementedError):
        return None


def io_rates(prev: Optional[IoSample], cur: IoSample) -> Json:
    """Bytes per second between two samples. Empty for the first sample."""
    if prev is None:
        return {}
    dt = max(1e-3, cur.time - prev.time)
    rates = {"net_rx": (cur.net.bytes_recv - prev.net.bytes_recv) / dt,
             "net_tx": (cur.net.bytes_sent - prev.net.bytes_sent) / dt}
    if cur.disk is not None and prev.disk is not None:
        rates["disk_read"] = (cur.disk.read_bytes - prev.disk.read_bytes) / dt
        rates["disk_write"] = (cur.disk.write_bytes - prev.disk.write_bytes) / dt
    return rates


def list_disks(partitions: Iterable[Any], usage: Callable[[str], Any]) -> List[Json]:
    """Real storage volumes: skips pseudo/loop/snap file systems, volumes under 1 GB and duplicates
    (bind mounts of the same volume report the same total and used bytes)."""
    disks: List[Json] = []
    seen = set()
    for p in partitions:
        if p.fstype.lower() in SKIP_FS or "loop" in p.device or p.mountpoint.startswith(SKIP_MOUNT_PREFIXES):
            continue
        try:
            u = usage(p.mountpoint)
        except OSError:          # vanished mount, no permission, offline network drive
            continue
        if (u.total, u.used) in seen or u.total < MIN_DISK_BYTES:
            continue
        seen.add((u.total, u.used))
        disks.append({"mount": p.mountpoint, "fs": p.fstype, "total": u.total, "used": u.used, "percent": u.percent})
    return disks


def convert_temps(raw: Mapping[str, Iterable[Any]]) -> List[Json]:
    """Flatten psutil.sensors_temperatures() output; drops sensors without a positive reading."""
    temps: List[Json] = []
    for chip, entries in raw.items():
        for e in entries:
            if e.current is None or e.current <= 0:
                continue
            temps.append({"chip": chip, "label": e.label or chip, "current": e.current,
                          "high": e.high, "critical": e.critical})
    return temps


def temperatures() -> List[Json]:
    """Temperature sensors (Linux and some BSDs; not available on Windows or macOS via psutil)."""
    if not hasattr(psutil, "sensors_temperatures"):
        return []
    try:
        return convert_temps(psutil.sensors_temperatures())
    except (OSError, RuntimeError):          # unreadable hwmon entries
        return []


def battery() -> Optional[Json]:
    """Battery charge and whether mains power is connected; None without a battery."""
    if not hasattr(psutil, "sensors_battery"):
        return None
    try:
        b = psutil.sensors_battery()
    except (OSError, RuntimeError, NotImplementedError):
        return None
    return {"percent": b.percent, "plugged": b.power_plugged} if b else None


def _number(text: str) -> Optional[float]:
    """nvidia-smi value as float; None for '[N/A]', '[Not Supported]' and the like."""
    try:
        return float(text)
    except ValueError:
        return None


def parse_nvidia_smi(output: str) -> List[Json]:
    """Parse `nvidia-smi --query-gpu=NVIDIA_FIELDS --format=csv,noheader,nounits` output."""
    gpus: List[Json] = []
    for line in output.strip().splitlines():
        values = [v.strip() for v in line.split(",")]
        if len(values) < len(GPU_KEYS):
            continue
        gpu: Json = {"name": values[0]}
        # zip(strict=True) needs Python 3.10; the length is checked above
        gpu.update({key: _number(v) for key, v in zip(GPU_KEYS[1:], values[1:])})  # noqa: B905
        gpus.append(gpu)
    return gpus


def query_gpus(nvidia_smi: str) -> Optional[List[Json]]:
    """Ask nvidia-smi for GPU stats; None if it cannot be run."""
    try:
        out = subprocess.run([nvidia_smi, f"--query-gpu={NVIDIA_FIELDS}", "--format=csv,noheader,nounits"],  # nosec B603
                             capture_output=True, text=True, timeout=4, check=False,
                             creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout
    except (OSError, subprocess.SubprocessError):     # not runnable, or hung past the timeout
        return None
    return parse_nvidia_smi(out)


class ProcessTracker:
    """Per-process CPU share needs two readings, so process handles are kept between samples."""

    def __init__(self) -> None:
        """Start with no remembered processes."""
        self._cache: Dict[int, Any] = {}

    def top(self, limit: int = TOP_PROCESSES) -> List[Json]:
        """Busiest processes by CPU (share of the whole machine), then memory. Names only."""
        cores = psutil.cpu_count() or 1
        rows: List[Json] = []
        alive = set()
        for p in psutil.process_iter(["pid", "name", "memory_info"]):
            try:
                pid = p.info["pid"]
                alive.add(pid)
                proc = self._cache.get(pid)
                if proc is None:
                    self._cache[pid] = p
                    p.cpu_percent(None)   # prime; the first reading is meaningless
                    continue
                name = p.info["name"] or "?"
                if pid == 0 or name.lower() in ("system idle process", "idle"):
                    continue
                mem = p.info["memory_info"].rss if p.info["memory_info"] else 0
                rows.append({"name": name, "cpu": proc.cpu_percent(None) / cores, "mem": mem})
            except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
                continue
        for pid in [pid for pid in self._cache if pid not in alive]:
            del self._cache[pid]
        rows.sort(key=lambda r: (r["cpu"], r["mem"]), reverse=True)
        return rows[:limit]


class Sampler:
    """Collects stats in a background thread so HTTP requests are answered instantly."""

    def __init__(self) -> None:
        """Read the static facts and prime psutil's CPU counters."""
        self.lock = threading.Lock()
        self.data: Json = {}
        self.static: Json = {
            "version": VERSION,
            "os": f"{platform.system()} {platform.release()}",
            "host": platform.node(),
            "cpu_model": cpu_model(),
            "cores_physical": psutil.cpu_count(logical=False),
            "cores_logical": psutil.cpu_count(logical=True),
            "boot_time": psutil.boot_time(),
        }
        self.nvidia_smi = shutil.which("nvidia-smi")
        self.gpus: List[Json] = []
        self.procs: List[Json] = []
        self.processes = ProcessTracker()
        self._last_io: Optional[IoSample] = None
        psutil.cpu_percent(percpu=True)  # prime the counters

    def run(self) -> None:
        """Sample once a second, forever."""
        tick = 0
        while True:
            try:
                self.sample(tick)
            except Exception:  # noqa: BLE001 - last line of defence: keep sampling, but report the full error
                traceback.print_exc()
            tick += 1
            time.sleep(1.0)

    def sample(self, tick: int) -> None:
        """Take one sample. GPUs are queried every 2 s and processes every 3 s (they are slower)."""
        now = time.time()
        per_core: List[float] = psutil.cpu_percent(percpu=True)
        io = IoSample(now, psutil.net_io_counters(), disk_io_counters())
        rates = io_rates(self._last_io, io)
        self._last_io = io
        if self.nvidia_smi and tick % 2 == 0:
            self.gpus = query_gpus(self.nvidia_smi) or []
        if tick % 3 == 0:
            self.procs = self.processes.top()
        data = dict(self.static)
        data.update({
            "time": now,
            "uptime": now - self.static["boot_time"],
            "cpu": {"percent": sum(per_core) / max(1, len(per_core)), "per_core": per_core,
                    "freq": cpu_freq(), "load": load_average()},
            "memory": memory(),
            "disks": list_disks(psutil.disk_partitions(all=False), psutil.disk_usage),
            "io": rates,
            "net_total": {"rx": io.net.bytes_recv, "tx": io.net.bytes_sent},
            "temps": temperatures(),
            "gpus": self.gpus,
            "processes": self.procs,
            "battery": battery(),
        })
        with self.lock:
            self.data = data

    def snapshot(self) -> Json:
        """Latest sample (shared, do not modify)."""
        with self.lock:
            return self.data


# ---------------------------------------------------------------------------------------------
# Launcher check: is the program answering on the port really this user's helper?
# Another program (or another user's) could hold the port first and answer /health. The helper
# therefore writes a random key to a file only this user can read and proves knowledge of it by
# answering a fresh challenge with an HMAC. The key itself is never sent.
# ---------------------------------------------------------------------------------------------

CHALLENGE_RE = re.compile(r"[0-9a-f]{32,128}")
REQUEST_TIMEOUT = 10   # seconds a client may take to send its request before the connection is closed
CHECK_OK, CHECK_NOTHING, CHECK_FOREIGN = 0, 1, 3


def key_path(port: int) -> Path:
    """Per-user file for the launcher key of the helper on `port`."""
    if sys.platform == "win32":
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local")
    else:
        base = Path(os.environ.get("XDG_RUNTIME_DIR") or Path.home() / ".cache")
    return base / "stellar-ops" / f"helper-{port}.key"


def write_key(path: Path) -> Optional[bytes]:
    """Create a fresh key in `path`, readable only by this user. None if that is not possible."""
    key = secrets.token_bytes(32)
    try:
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="ascii") as f:
            f.write(key.hex())
    except OSError as exc:
        sys.stderr.write(f"stellar_helper: cannot write the launcher key {path} ({exc}); "
                         "run.sh / run.bat will not use this helper.\n")
        return None
    return key


def read_key(path: Path) -> Optional[bytes]:
    """The key in `path`, or None if missing or malformed."""
    try:
        return bytes.fromhex(path.read_text(encoding="ascii").strip())
    except (OSError, ValueError):
        return None


def proof(key: bytes, challenge: str) -> str:
    """HMAC-SHA256 of a challenge under the launcher key."""
    return hmac.new(key, challenge.encode("ascii"), hashlib.sha256).hexdigest()


def check_once(port: int, key_file: Path) -> int:
    """CHECK_OK, CHECK_FOREIGN or CHECK_NOTHING for whatever answers on 127.0.0.1:port right now.

    The key is read only once the answer is in: a helper that is just starting binds the port
    first and writes its key after that, so a key read before the request could be missing or a
    previous helper's, and the own helper would be refused. It answers only after writing its key.
    """
    challenge = secrets.token_hex(16)
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))   # never route localhost via a proxy
    try:
        with opener.open(f"http://127.0.0.1:{port}/health?challenge={challenge}", timeout=1) as resp:
            data = json.loads(resp.read(4096))
    except (OSError, http.client.HTTPException):     # nothing listening, or no HTTP answer (URLError is an OSError)
        return CHECK_NOTHING
    except ValueError:                                # answered, but not with our JSON
        return CHECK_FOREIGN
    answer = data.get("proof") if isinstance(data, dict) else None
    key = read_key(key_file)
    if key is not None and isinstance(answer, str) and hmac.compare_digest(answer, proof(key, challenge)):
        return CHECK_OK
    return CHECK_FOREIGN


def check(port: int, wait: float) -> int:
    """Check, retrying for up to `wait` seconds while nothing answers (the helper may be starting)."""
    deadline = time.time() + wait
    while True:
        result = check_once(port, key_path(port))
        if result != CHECK_NOTHING or time.time() >= deadline:
            return result
        time.sleep(0.25)


# ---------------------------------------------------------------------------------------------
# HTTP
# ---------------------------------------------------------------------------------------------

def make_handler(sampler: Optional[Sampler], state: Dict[str, float], app_files: AppFiles,
                 port: int, key: Optional[bytes] = None) -> type[BaseHTTPRequestHandler]:
    """Request handler bound to this helper's sampler, file list and port."""
    allowed_hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}

    class Handler(BaseHTTPRequestHandler):
        server_version = "StellarOpsHelper/3"
        timeout = REQUEST_TIMEOUT   # a client that stops sending mid-request no longer holds a thread forever

        def _send(self, code: int, body: bytes = b"", ctype: str = "application/json",
                  cache: str = "no-store", head: bool = False) -> None:
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", cache)
            # No Access-Control-* headers on purpose: other origins must not read anything.
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Referrer-Policy", "no-referrer")
            if ctype.startswith("text/html"):
                self.send_header("Content-Security-Policy", CSP)
            self.end_headers()
            if not head:
                self.wfile.write(body)

        def _route(self, head: bool) -> None:
            # DNS rebinding: a foreign site's hostname pointed at 127.0.0.1 still carries that hostname.
            host = (self.headers.get("Host") or "").strip().lower()
            if host not in allowed_hosts:
                self._send(403, b'{"error":"forbidden host"}', head=head)
                return
            if not self.path.startswith("/"):
                self._send(400, b'{"error":"bad request"}', head=head)
                return
            state["last"] = time.time()
            path, _, query = self.path.split("#", 1)[0].partition("?")
            if path == "/stats":
                if sampler is None:
                    self._send(503, b'{"error":"psutil not installed","hint":"pip install psutil"}', head=head)
                else:
                    self._send(200, json.dumps(sampler.snapshot()).encode(), head=head)
            elif path in RELAY:
                code, body = relay(path)
                self._send(code, body, "application/xml", head=head)
            elif path == "/health":
                health: Json = {"ok": True, "telemetry": sampler is not None}
                challenge = query[len("challenge="):] if query.startswith("challenge=") else ""
                if key is not None and CHALLENGE_RE.fullmatch(challenge):
                    health["proof"] = proof(key, challenge)
                self._send(200, json.dumps(health).encode(), head=head)
            else:
                self._serve_file(path, head)

        def _serve_file(self, path: str, head: bool) -> None:
            file = app_files.get(path)
            try:
                body = file.read_bytes() if file else None
            except OSError:       # removed or unreadable since the last scan
                body = None
            if file is None or body is None:
                self._send(404, b'{"error":"not found"}', head=head)
            else:
                self._send(200, body, CONTENT_TYPES[file.suffix], cache="no-cache", head=head)

        def do_GET(self) -> None:  # noqa: N802 - name required by BaseHTTPRequestHandler
            self._route(head=False)

        def do_HEAD(self) -> None:  # noqa: N802 - name required by BaseHTTPRequestHandler
            self._route(head=True)

        def log_message(self, format: str, *args: object) -> None:  # noqa: A002 - signature of the base class
            """Keep the console quiet."""

    return Handler


def main() -> None:
    """Parse arguments, start the sampler and the server, run until Ctrl+C or the idle timeout."""
    ap = argparse.ArgumentParser(
        description="Stellar Ops local helper: serves the display, system stats and the DSN relay")
    ap.add_argument("--port", type=int, default=47827)
    ap.add_argument("--open", action="store_true", help="open the display in the default browser")
    ap.add_argument("--idle-exit", type=int, default=0,
                    help="exit after N seconds without requests (default 0 = run until Ctrl+C; the launchers use 180)")
    ap.add_argument("--check", action="store_true",
                    help="for the launchers: exit 0 if this user's helper answers on the port, 3 if something else "
                         "answers, 1 if nothing does")
    ap.add_argument("--wait", type=float, default=0, help="with --check: keep trying for up to N seconds")
    args = ap.parse_args()
    if args.check:
        sys.exit(check(args.port, args.wait))

    sampler = None
    if HAVE_PSUTIL:
        sampler = Sampler()
        threading.Thread(target=sampler.run, daemon=True).start()
    state = {"last": time.time()}
    app_files = AppFiles(APP_ROOT)
    try:
        # Bind first: the launcher key is written only once the port is ours. The real handler,
        # which needs the key, is installed before the server answers any request.
        server = ThreadingHTTPServer(("127.0.0.1", args.port), BaseHTTPRequestHandler)
    except OSError as exc:
        sys.stderr.write(f"stellar_helper: cannot listen on 127.0.0.1:{args.port} ({exc}); already running?\n")
        sys.exit(2)
    key_file = key_path(args.port)
    key = write_key(key_file)
    server.RequestHandlerClass = make_handler(sampler, state, app_files, args.port, key)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{args.port}/"
    print(f"Stellar Ops: open {url}   (Ctrl+C to stop)", flush=True)
    if sampler is None:
        print("stellar_helper: psutil not installed; the ENGINEERING screen will show no system data "
              "(pip install psutil).", flush=True)
    if args.open:
        webbrowser.open(url)
    try:
        while True:
            time.sleep(5)
            if args.idle_exit and time.time() - state["last"] > args.idle_exit:
                print("stellar_helper: no requests for a while, exiting.", flush=True)
                break
    except KeyboardInterrupt:
        pass
    server.shutdown()
    if key is not None and read_key(key_file) == key:   # leave a newer helper's key alone
        try:
            key_file.unlink()
        except OSError:
            pass


if __name__ == "__main__":
    main()
