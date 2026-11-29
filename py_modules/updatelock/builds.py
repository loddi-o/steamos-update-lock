"""Elenco delle build di SteamOS disponibili (atomupd) e loro classificazione.

Funzioni pure: nessun accesso al sistema, così sono testabili. L'I/O sta in system.py.
"""
from __future__ import annotations

import re
from typing import Iterable, Optional

STORE_BRANCHES = ("stable", "beta", "preview")

_LIST_LINE = re.compile(r"ID:\s*(?P<buildid>\S+)\s*-\s*version:\s*(?P<version>\S+)\s*-\s*branch:\s*(?P<branch>\S+)")
_VERSION = re.compile(r"^\d+(\.\d+)*$")


def buildid_key(buildid: str) -> tuple:
    """'20261023.100' -> (20261023, 100). Valori non validi finiscono in fondo."""
    parts = []
    for p in str(buildid or "").split("."):
        try:
            parts.append(int(p))
        except ValueError:
            return (0,)
    return tuple(parts) or (0,)


def version_key(version: str) -> tuple:
    try:
        return tuple(int(x) for x in str(version).split("."))
    except ValueError:
        return (0,)


def is_real_version(version: str) -> bool:
    return bool(_VERSION.match(str(version or "")))


def parse_list_builds_text(text: str) -> list[dict]:
    """Ripiego: interpreta l'output testuale di `atomupd-manager list-builds`."""
    out = []
    for line in text.splitlines():
        m = _LIST_LINE.search(line)
        if m:
            out.append(m.groupdict())
    return out


def normalize(raw: Iterable[dict]) -> list[dict]:
    out = []
    for b in raw:
        if not isinstance(b, dict):
            continue
        bid, ver, br = str(b.get("buildid", "")), str(b.get("version", "")), str(b.get("branch", ""))
        if bid and ver and br:
            out.append({"buildid": bid, "version": ver, "branch": br})
    return out


def classify(builds: list[dict], branch: str, current_buildid: str) -> list[dict]:
    """Build reali (niente 'snapshot') del ramo richiesto, dalla più recente, con il tipo rispetto
    alla build installata: current / upgrade / downgrade, e il flag latest."""
    cur = buildid_key(current_buildid)
    seen = set()
    rows = []
    for b in builds:
        if b["branch"] != branch or not is_real_version(b["version"]) or b["buildid"] in seen:
            continue
        seen.add(b["buildid"])
        k = buildid_key(b["buildid"])
        kind = "current" if b["buildid"] == current_buildid else ("upgrade" if k > cur else "downgrade")
        rows.append({**b, "kind": kind, "latest": False})
    rows.sort(key=lambda r: buildid_key(r["buildid"]), reverse=True)
    if rows:
        rows[0]["latest"] = True
    return rows


def find_build(builds: list[dict], buildid: str) -> Optional[dict]:
    for b in builds:
        if b["buildid"] == buildid:
            return b
    return None
