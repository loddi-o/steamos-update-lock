"""Accesso al sistema: CLI update-lock, atomupd (D-Bus/CLI), rete. Il plugin gira come root."""
from __future__ import annotations

import asyncio
import json
import os
import shutil
import subprocess
import urllib.request
from typing import Optional

INSTALLED_CLI = "/etc/steamos-update-lock/update-lock"
BUSCTL = shutil.which("busctl") or "/usr/bin/busctl"
ATOMUPD_MANAGER = shutil.which("atomupd-manager") or "/usr/bin/atomupd-manager"
SYSTEMCTL = shutil.which("systemctl") or "/usr/bin/systemctl"
CURL = shutil.which("curl") or "/usr/bin/curl"
BUS = "com.steampowered.Atomupd1"
OBJ = "/com/steampowered/Atomupd1"
UA = "steamos-update-lock (decky plugin)"

STATUS_NAMES = {0: "idle", 1: "in-progress", 2: "paused", 3: "successful", 4: "failed", 5: "cancelled"}


def _clean_env() -> dict:
    # Decky (PyInstaller) imposta LD_LIBRARY_PATH sulle sue librerie: i binari di sistema non devono vederle.
    env = {k: v for k, v in os.environ.items() if k not in ("LD_LIBRARY_PATH", "LD_PRELOAD", "PYTHONPATH", "PYTHONHOME")}
    env.setdefault("PATH", "/usr/local/sbin:/usr/local/bin:/usr/bin:/bin")
    env["LANG"] = "C.UTF-8"
    return env


async def run(*cmd: str, timeout: float = 60) -> tuple[int, str, str]:
    proc = await asyncio.create_subprocess_exec(
        *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE, env=_clean_env()
    )
    try:
        out, err = await asyncio.wait_for(proc.communicate(), timeout)
    except asyncio.TimeoutError:
        proc.kill()
        await proc.wait()
        return 124, "", f"timeout dopo {timeout:.0f}s: {' '.join(cmd)}"
    return proc.returncode or 0, out.decode(errors="replace"), err.decode(errors="replace")


def spawn_logged(cmd: list[str], log_path: str) -> subprocess.Popen:
    """Processo lungo (installazione di una build) con output su file."""
    logf = open(log_path, "w", buffering=1)
    return subprocess.Popen(cmd, stdout=logf, stderr=subprocess.STDOUT, env=_clean_env(), start_new_session=True)


# ------------------------------------------------------------------ CLI del lucchetto
def cli_path(bundled: str) -> str:
    return INSTALLED_CLI if os.path.isfile(INSTALLED_CLI) else bundled


async def cli(bundled: str, *args: str, timeout: float = 60) -> tuple[int, str, str]:
    return await run("/bin/bash", cli_path(bundled), *args, timeout=timeout)


async def cli_status(bundled: str) -> dict:
    code, out, err = await cli(bundled, "status", "--json", timeout=20)
    try:
        return json.loads(out)
    except ValueError:
        return {"error": (err or out or f"codice {code}").strip()}


def bundled_version(bundled: str) -> str:
    try:
        with open(bundled) as f:
            for line in f:
                if line.startswith('VERSION="'):
                    return line.split('"')[1]
    except OSError:
        pass
    return ""


# ------------------------------------------------------------------ atomupd
async def atomupd_active() -> bool:
    code, _, _ = await run(SYSTEMCTL, "is-active", "--quiet", "atomupd.service", timeout=10)
    return code == 0


async def get_builds_raw() -> list[dict]:
    """Tutte le build note ad atomupd. GetBuilds non è bloccato dal lucchetto."""
    code, out, err = await run(BUSCTL, "call", "--json=short", BUS, OBJ, BUS, "GetBuilds", "a{sv}", "0", timeout=90)
    if code == 0:
        try:
            path = json.loads(out)["data"][0]
            with open(path) as f:
                data = json.load(f)
            if isinstance(data, list):
                return data
        except (ValueError, KeyError, IndexError, OSError):
            pass
    from .builds import parse_list_builds_text
    code, out, err = await run(ATOMUPD_MANAGER, "list-builds", timeout=90)
    if code != 0:
        raise RuntimeError((err or out).strip() or "impossibile ottenere l'elenco delle build")
    return parse_list_builds_text(out)


async def get_props(*names: str) -> dict:
    if not await atomupd_active():
        return {}
    code, out, _ = await run(BUSCTL, "get-property", "--json=short", BUS, OBJ, BUS, *names, timeout=15)
    if code != 0:
        return {}
    vals = []
    for line in out.splitlines():
        line = line.strip()
        if line:
            try:
                vals.append(json.loads(line).get("data"))
            except ValueError:
                vals.append(None)
    return dict(zip(names, vals))


async def progress() -> dict:
    p = await get_props("UpdateStatus", "ProgressPercentage", "EstimatedCompletionTime",
                        "UpdateVersion", "UpdateBuildID", "FailureCode", "FailureMessage")
    code = p.get("UpdateStatus")
    return {
        "status": STATUS_NAMES.get(code, "idle") if code is not None else "idle",
        "percent": float(p.get("ProgressPercentage") or 0),
        "eta": int(p.get("EstimatedCompletionTime") or 0),
        "version": p.get("UpdateVersion") or "",
        "buildid": p.get("UpdateBuildID") or "",
        "failure": (p.get("FailureMessage") or p.get("FailureCode") or ""),
    }


async def cancel_update() -> tuple[bool, str]:
    code, out, err = await run(BUSCTL, "call", BUS, OBJ, BUS, "CancelUpdate", timeout=30)
    return code == 0, (err or out).strip()


async def simulate(buildid: str) -> tuple[bool, str]:
    code, out, err = await run(ATOMUPD_MANAGER, "simulate-update", buildid, timeout=300)
    return code == 0, (out + ("\n" + err if err else "")).strip()


# ------------------------------------------------------------------ rete
def fetch_json(url: str, timeout: float = 20) -> dict:
    """GET JSON. urllib prima; se fallisce (es. certificati nel Python di Decky) usa curl di sistema."""
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception:
        out = subprocess.run([CURL, "-fsSL", "--max-time", str(int(timeout)), "-A", UA, url],
                             capture_output=True, env=_clean_env(), check=True).stdout
        return json.loads(out.decode("utf-8"))


def read_json(path: str) -> Optional[dict]:
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def write_json(path: str, data: dict) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(data, f)
    os.replace(tmp, path)
