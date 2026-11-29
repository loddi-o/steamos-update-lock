"""SteamOS Update Lock - Decky backend.

The real lock is the system service in /etc/steamos-update-lock (see lock/update-lock), which keeps
working without Decky. This backend is a control panel on top of that CLI: it installs, repairs and
uninstalls the service, toggles the lock, and powers the SteamOS "version store" (atomupd builds)
with the official release notes (Steam announcements).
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
        self._service_lock = asyncio.Lock()
        self._install: dict = {"active": False, "phase": "idle", "error": "", "buildid": "", "version": ""}
        self._install_proc: Optional[subprocess.Popen] = None
        self._install_task: Optional[asyncio.Task] = None

    # ================================================================ lifecycle
    async def _main(self) -> None:
        decky.logger.info("SteamOS Update Lock started")
        try:
            await self._upgrade_service_if_needed()
        except Exception as e:  # never break plugin loading
            decky.logger.error(f"service upgrade check failed: {e}")

    async def _unload(self) -> None:
        decky.logger.info("SteamOS Update Lock unloaded (the system lock stays as it is)")

    async def _uninstall(self) -> None:
        # Removing the plugin does NOT remove the lock: it must work without Decky.
        # Users who want it gone use "Uninstall service" in the plugin first.
        decky.logger.info("plugin removed: the steamos-update-lock service (if installed) stays in place")

    async def _upgrade_service_if_needed(self) -> None:
        """If the service is installed with an older CLI than the bundled one, update it in place.
        The saved state (locked/unlocked) is kept. A missing service is NOT installed automatically:
        the user chooses to install it from the plugin (so an uninstall is respected)."""
        st = await S.cli_status(self.bundled_cli)
        want = S.bundled_version(self.bundled_cli)
        if st.get("installed") and want and B.version_key(st.get("tool_version", "0")) < B.version_key(want):
            code, out, err = await S.run("/bin/bash", self.bundled_cli, "install", timeout=60)
            decky.logger.info(f"service upgraded {st.get('tool_version')} -> {want}: {code} {(err or out).strip()}")

    # ================================================================ lock & service
    async def get_status(self) -> dict:
        st = await S.cli_status(S.cli_path(self.bundled_cli))
        st["bundled_version"] = S.bundled_version(self.bundled_cli)
        st["install"] = dict(self._install)
        return st

    async def _result(self, code: int, out: str, err: str) -> dict:
        st = await self.get_status()
        st["ok"] = code == 0
        st["message"] = (err or out).strip()
        return st

    async def set_locked(self, locked: bool) -> dict:
        async with self._service_lock:
            code, out, err = await S.cli(self.bundled_cli, "lock" if locked else "unlock", timeout=60)
        if code != 0:
            decky.logger.error(f"set_locked({locked}) -> {code}: {err or out}")
        return await self._result(code, out, err)

    async def install_service(self) -> dict:
        """Install (or repair/reinstall) the system service from the files shipped with the plugin.
        A fresh install starts LOCKED; a reinstall keeps the saved state."""
        async with self._service_lock:
            code, out, err = await S.run("/bin/bash", self.bundled_cli, "install", timeout=90)
        decky.logger.info(f"install_service -> {code}: {(err or out).strip()}")
        return await self._result(code, out, err)

    async def uninstall_service(self) -> dict:
        """Remove the service and both lock layers: SteamOS updates become allowed again."""
        if self._install.get("active"):
            return {**(await self.get_status()), "ok": False, "message": "an OS installation is in progress"}
        async with self._service_lock:
            code, out, err = await S.run("/bin/bash", self.bundled_cli, "uninstall", timeout=90)
        decky.logger.info(f"uninstall_service -> {code}: {(err or out).strip()}")
        return await self._result(code, out, err)

    # ================================================================ version store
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
            return {"ok": False, "error": f"unsupported branch: {branch}", "builds": []}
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
                decky.logger.warning(f"release notes not downloaded: {e}")
            self._posts = cache.get("posts") or []   # a stale cache beats nothing
            return self._posts

    async def get_changelog(self, buildid: str, branch: str) -> dict:
        try:
            allb = await self._all_builds()
            cur = await self._current()
            rows = B.classify(allb, branch, cur["buildid"])
            target = B.find_build(rows, buildid)
            if not target:
                return {"ok": False, "error": f"build {buildid} not found in branch {branch}"}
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

    # ================================================================ installing a build
    async def start_install(self, buildid: str, branch: str) -> dict:
        if self._install.get("active"):
            return {"ok": False, "error": "an installation is already in progress"}
        prog = await S.progress()
        if prog["status"] in ("in-progress", "paused"):
            return {"ok": False, "error": "atomupd is already installing an update"}
        allb = await self._all_builds()
        target = B.find_build(allb, buildid)
        if not target or target["branch"] != branch:
            return {"ok": False, "error": f"build {buildid} not found in branch {branch}"}

        st = await S.cli_status(S.cli_path(self.bundled_cli))
        was_locked = st.get("state") == "locked"
        if was_locked:
            code, out, err = await S.cli(self.bundled_cli, "unlock", "--temporary", TEMP_UNLOCK_MIN)
            if code != 0:
                return {"ok": False, "error": f"could not suspend the lock: {(err or out).strip()}"}

        cmd = [S.ATOMUPD_MANAGER, "custom-update", buildid, "--custom-update-branch", branch]
        decky.logger.info(f"requested install: {' '.join(cmd)} (lock suspended: {was_locked})")
        try:
            self._install_proc = S.spawn_logged(cmd, self.install_log)
        except Exception as e:
            if was_locked:
                await S.cli(self.bundled_cli, "relock")
            return {"ok": False, "error": f"failed to start: {e}"}
        self._install = {"active": True, "phase": "starting", "error": "", "buildid": buildid, "version": target["version"]}
        self._install_task = asyncio.create_task(self._watch_install(was_locked))
        return {"ok": True}

    async def _watch_install(self, was_locked: bool) -> None:
        relocked = not was_locked
        try:
            for _ in range(900):  # up to ~15 min for the download to start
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
            # re-lock RIGHT AWAY: the update already started goes on, new attempts are blocked
            if was_locked:
                await S.cli(self.bundled_cli, "relock")
                relocked = True
            if self._install["phase"] != "running":
                self._install.update(active=False, phase="failed", error=self._log_tail() or "the update did not start")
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

    async def ping(self) -> dict[str, Any]:
        return {"ok": True}
