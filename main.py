"""SteamOS Update Lock - backend Decky.

Il blocco vero è il servizio di sistema /etc/steamos-update-lock (vedi lock/update-lock), che
funziona anche senza Decky. Questo backend è solo un pannello di controllo sopra la CLI, più lo
"store" delle versioni di SteamOS (atomupd) con le note di rilascio ufficiali (annunci Steam).
"""
from __future__ import annotations

import asyncio
import os
import subprocess
import sys
import time
from typing import Any, Optional

import decky

_PY_MODULES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "py_modules")
if _PY_MODULES not in sys.path:
    sys.path.insert(0, _PY_MODULES)

from updatelock import builds as B  # noqa: E402
from updatelock import changelog as C  # noqa: E402
from updatelock import system as S  # noqa: E402

BUILDS_TTL = 10 * 60
TEMP_UNLOCK_MIN = "30"


class Plugin:
    def __init__(self) -> None:
        self.bundled_cli = os.path.join(decky.DECKY_PLUGIN_DIR, "lock", "update-lock")
        self.runtime = decky.DECKY_PLUGIN_RUNTIME_DIR
        self.news_cache = os.path.join(self.runtime, "news-cache.json")
        self.install_log = os.path.join(self.runtime, "install.log")
        self._builds: list = []
        self._builds_at = 0.0
        self._posts: list = []
        self._posts_lock = asyncio.Lock()
        self._install: dict = {"active": False, "phase": "idle", "error": "", "buildid": "", "version": ""}
        self._install_proc: Optional[subprocess.Popen] = None
        self._install_task: Optional[asyncio.Task] = None

    # ================================================================ ciclo di vita
    async def _main(self) -> None:
        decky.logger.info("SteamOS Update Lock avviato")
        try:
            await self._ensure_service()
        except Exception as e:  # mai bloccare il caricamento del plugin
            decky.logger.error(f"installazione automatica del servizio fallita: {e}")

    async def _unload(self) -> None:
        decky.logger.info("SteamOS Update Lock scaricato (il blocco di sistema resta attivo)")

    async def _uninstall(self) -> None:
        # Rimuovere il plugin NON toglie il lucchetto: il blocco deve funzionare anche senza Decky.
        decky.logger.info("plugin rimosso: il servizio steamos-update-lock resta installato")

    async def _ensure_service(self) -> None:
        """Installa il servizio se manca, o lo aggiorna se la CLI inclusa è più nuova. Lo stato salvato
        (bloccato/sbloccato) viene conservato; alla prima installazione parte BLOCCATO."""
        st = await S.cli_status(self.bundled_cli)
        want = S.bundled_version(self.bundled_cli)
        if not st.get("installed") or (want and B.version_key(st.get("tool_version", "0")) < B.version_key(want)):
            code, out, err = await S.run("/bin/bash", self.bundled_cli, "install", timeout=60)
            decky.logger.info(f"install servizio -> {code}: {(err or out).strip()}")

    # ================================================================ lucchetto
    async def get_status(self) -> dict:
        st = await S.cli_status(S.cli_path(self.bundled_cli))
        st["bundled_version"] = S.bundled_version(self.bundled_cli)
        st["install"] = dict(self._install)
        return st

    async def set_locked(self, locked: bool) -> dict:
        code, out, err = await S.cli(self.bundled_cli, "lock" if locked else "unlock", timeout=60)
        if code != 0:
            decky.logger.error(f"set_locked({locked}) -> {code}: {err or out}")
        st = await self.get_status()
        st["message"] = (err or out).strip()
        st["ok"] = code == 0
        return st

    async def install_service(self) -> dict:
        code, out, err = await S.run("/bin/bash", self.bundled_cli, "install", timeout=60)
        st = await self.get_status()
        st["ok"], st["message"] = code == 0, (err or out).strip()
        return st

    async def uninstall_service(self) -> dict:
        code, out, err = await S.cli(self.bundled_cli, "uninstall", timeout=60)
        st = await self.get_status()
        st["ok"], st["message"] = code == 0, (err or out).strip()
        return st

    # ================================================================ store versioni
    async def _all_builds(self, refresh: bool = False) -> list:
        if refresh or not self._builds or time.time() - self._builds_at > BUILDS_TTL:
            self._builds = B.normalize(await S.get_builds_raw())
            self._builds_at = time.time()
        return self._builds

    async def _current(self) -> dict:
        st = await S.cli_status(S.cli_path(self.bundled_cli))
        cur = {"buildid": st.get("buildid", ""), "version": st.get("os_version", ""), "branch": st.get("branch", "stable")}
        known = B.find_build(self._builds, cur["buildid"]) if self._builds else None
        if known:
            cur["branch"] = known["branch"]
        return cur

    async def list_versions(self, branch: str, refresh: bool = False) -> dict:
        if branch not in B.STORE_BRANCHES:
            return {"ok": False, "error": f"ramo non supportato: {branch}", "builds": []}
        try:
            allb = await self._all_builds(refresh)
        except Exception as e:
            decky.logger.error(f"list_versions: {e}")
            return {"ok": False, "error": str(e), "builds": []}
        cur = await self._current()
        return {"ok": True, "branch": branch, "current": cur, "builds": B.classify(allb, branch, cur["buildid"])}

    async def _load_posts(self) -> list:
        async with self._posts_lock:
            if self._posts:
                return self._posts
            cache = S.read_json(self.news_cache) or {}
            if C.cache_is_fresh(cache):
                self._posts = cache["posts"]
                return self._posts
            try:
                posts = await asyncio.to_thread(C.collect_posts, S.fetch_json)
                if posts:
                    S.write_json(self.news_cache, {"fetched_at": time.time(), "posts": posts})
                    self._posts = posts
                    return posts
            except Exception as e:
                decky.logger.warning(f"note di rilascio non scaricate: {e}")
            self._posts = cache.get("posts") or []   # cache vecchia meglio di niente
            return self._posts

    async def get_changelog(self, buildid: str, branch: str) -> dict:
        try:
            allb = await self._all_builds()
            cur = await self._current()
            rows = B.classify(allb, branch, cur["buildid"])
            target = B.find_build(rows, buildid)
            if not target:
                return {"ok": False, "error": f"build {buildid} non trovata nel ramo {branch}"}
            posts = await self._load_posts()
            res = C.changelog_between(rows, cur, target, C.build_index(posts))
            res.update(ok=True, target=target, current=cur, notes_available=bool(posts))
            return res
        except Exception as e:
            decky.logger.error(f"get_changelog: {e}")
            return {"ok": False, "error": str(e)}

    async def refresh_changelogs(self) -> bool:
        async with self._posts_lock:
            self._posts = []
            try:
                os.remove(self.news_cache)
            except OSError:
                pass
        return bool(await self._load_posts())

    async def simulate_install(self, buildid: str) -> dict:
        ok, out = await S.simulate(buildid)
        return {"ok": ok, "output": out[-4000:]}

    # ================================================================ installazione di una build
    async def start_install(self, buildid: str, branch: str) -> dict:
        if self._install.get("active"):
            return {"ok": False, "error": "un'installazione è già in corso"}
        prog = await S.progress()
        if prog["status"] in ("in-progress", "paused"):
            return {"ok": False, "error": "atomupd sta già installando un aggiornamento"}
        allb = await self._all_builds()
        target = B.find_build(allb, buildid)
        if not target or target["branch"] != branch:
            return {"ok": False, "error": f"build {buildid} non trovata nel ramo {branch}"}

        st = await S.cli_status(S.cli_path(self.bundled_cli))
        was_locked = st.get("state") == "locked"
        if was_locked:
            code, out, err = await S.cli(self.bundled_cli, "unlock", "--temporary", TEMP_UNLOCK_MIN)
            if code != 0:
                return {"ok": False, "error": f"impossibile sospendere il lucchetto: {(err or out).strip()}"}

        cmd = [S.ATOMUPD_MANAGER, "custom-update", buildid, "--custom-update-branch", branch]
        decky.logger.info(f"installazione voluta: {' '.join(cmd)} (lucchetto sospeso: {was_locked})")
        try:
            self._install_proc = S.spawn_logged(cmd, self.install_log)
        except Exception as e:
            if was_locked:
                await S.cli(self.bundled_cli, "relock")
            return {"ok": False, "error": f"avvio fallito: {e}"}
        self._install = {"active": True, "phase": "starting", "error": "", "buildid": buildid, "version": target["version"]}
        self._install_task = asyncio.create_task(self._watch_install(was_locked))
        return {"ok": True}

    async def _watch_install(self, was_locked: bool) -> None:
        relocked = not was_locked
        try:
            for _ in range(900):  # fino a ~15 min perché il download parta
                await asyncio.sleep(1)
                p = await S.progress()
                if p["status"] in ("in-progress", "paused", "successful"):
                    self._install["phase"] = "running"
                    break
                if self._install_proc and self._install_proc.poll() is not None:
                    await asyncio.sleep(2)
                    p = await S.progress()
                    if p["status"] in ("in-progress", "paused", "successful"):
                        self._install["phase"] = "running"
                    break
            # ri-blocca SUBITO: l'aggiornamento già avviato prosegue, nuovi tentativi no
            if was_locked:
                await S.cli(self.bundled_cli, "relock")
                relocked = True
            if self._install["phase"] != "running":
                self._install.update(active=False, phase="failed", error=self._log_tail() or "l'aggiornamento non è partito")
                return
            while True:
                await asyncio.sleep(2)
                p = await S.progress()
                if p["status"] == "successful":
                    self._install.update(active=False, phase="done")
                    return
                if p["status"] in ("failed", "cancelled", "idle"):
                    err = p["failure"] or self._log_tail() or p["status"]
                    self._install.update(active=False, phase=p["status"] if p["status"] != "idle" else "failed", error=err)
                    return
        except asyncio.CancelledError:
            raise
        except Exception as e:
            decky.logger.error(f"_watch_install: {e}")
            self._install.update(active=False, phase="failed", error=str(e))
        finally:
            if not relocked:
                await S.cli(self.bundled_cli, "relock")

    def _log_tail(self) -> str:
        try:
            with open(self.install_log) as f:
                return f.read()[-1500:].strip()
        except OSError:
            return ""

    async def get_progress(self) -> dict:
        p = await S.progress()
        p["install"] = dict(self._install)
        return p

    async def cancel_install(self) -> dict:
        ok, msg = await S.cancel_update()
        return {"ok": ok, "message": msg}

    async def reboot(self) -> bool:
        code, _, _ = await S.run(S.SYSTEMCTL, "reboot", timeout=20)
        return code == 0

    async def log_frontend(self, level: str, msg: str) -> None:
        getattr(decky.logger, level if level in ("info", "warning", "error") else "info")(f"[ui] {msg}")

    # helper per i test / debug
    async def ping(self) -> dict[str, Any]:
        return {"ok": True}
