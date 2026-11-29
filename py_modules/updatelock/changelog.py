"""Note di rilascio ufficiali di SteamOS, dagli annunci Steam (Steam News API, app 1675200).

Le funzioni di parsing sono pure; il download vero e proprio riceve una funzione `fetch_json`
iniettata (vedi system.py), così è testabile senza rete.
"""
from __future__ import annotations

import re
import time
from typing import Callable, Optional

from .builds import buildid_key, version_key

STEAMDECK_APPID = 1675200
NEWS_URL = "https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/"
PAGE_SIZE = 100
MAX_PAGES = 15
MAX_ENTRIES = 12

# "SteamOS 3.8.28", "SteamOS 3.9.5 Beta", "SteamOS 3.7.8: Go Country", "SteamOS 3.6.24 Stable Update"
_TITLE = re.compile(r"^\s*SteamOS\s+(?P<ver>\d+\.\d+(?:\.\d+)?)(?![\d.])\s*(?P<suffix>[^:]*?)\s*(?::.*)?$")
_PLAIN_SUFFIX = re.compile(r"^(beta|preview|stable|stable update|update|release candidate|rc|hotfix)?$")
_RELEASED = re.compile(r"SteamOS\s+(\d+\.\d+\.\d+)")
_TAG_CHANNEL = {"stablechannel": "stable", "betachannel": "beta", "previewchannel": "preview"}


def news_page_url(enddate: Optional[int] = None) -> str:
    url = f"{NEWS_URL}?appid={STEAMDECK_APPID}&count={PAGE_SIZE}&maxlength=0&format=json&feeds=steam_community_announcements"
    if enddate:
        url += f"&enddate={int(enddate)}"
    return url


def parse_post(item: dict) -> Optional[dict]:
    """Un annuncio Steam -> nota di rilascio SteamOS, oppure None se non lo è."""
    title = str(item.get("title", ""))
    m = _TITLE.match(title)
    if not m:
        return None
    tags = [str(t) for t in (item.get("tags") or [])]
    suffix = (m.group("suffix") or "").strip().lower()
    is_notes = "patchnotes" in tags or any(t in _TAG_CHANNEL for t in tags)
    if not is_notes and not _PLAIN_SUFFIX.match(suffix):
        return None  # es. "SteamOS 3.7 is coming": annuncio, non note di rilascio
    body = str(item.get("contents", ""))
    version = m.group("ver")

    channels = sorted({_TAG_CHANNEL[t] for t in tags if t in _TAG_CHANNEL})
    if not channels:
        if "preview" in suffix:
            channels = ["preview"]
        elif "beta" in suffix or "candidate" in suffix:
            channels = ["beta"]
        else:
            channels = ["stable"]

    major = version.count(".") == 1
    if major:
        # "SteamOS 3.9" -> il corpo dice "SteamOS 3.9.5 has just been released..."
        rel = _RELEASED.search(body[:600])
        if rel and rel.group(1).startswith(version + "."):
            version = rel.group(1)

    return {
        "version": version,
        "channels": channels,
        "title": title.strip(),
        "date": int(item.get("date") or 0),
        "url": str(item.get("url", "")),
        "body": body,
        "major": major,
    }


def collect_posts(fetch_json: Callable[[str], dict], max_pages: int = MAX_PAGES) -> list[dict]:
    """Scarica tutte le pagine di annunci e tiene solo le note di rilascio di SteamOS."""
    posts: list[dict] = []
    seen: set = set()
    enddate: Optional[int] = None
    for _ in range(max_pages):
        data = fetch_json(news_page_url(enddate))
        items = (data.get("appnews") or {}).get("newsitems") or []
        new = [i for i in items if i.get("gid") not in seen]
        if not new:
            break
        for it in new:
            seen.add(it.get("gid"))
            p = parse_post(it)
            if p:
                posts.append(p)
        oldest = min(int(i.get("date") or 0) for i in new)
        if oldest <= 0 or len(items) < PAGE_SIZE:
            break
        enddate = oldest - 1
    return posts


def build_index(posts: list[dict]) -> dict:
    """(canale, versione) -> nota. A parità, vince il post più recente."""
    index: dict = {}
    for p in sorted(posts, key=lambda p: p["date"]):
        for ch in p["channels"]:
            index[(ch, p["version"])] = p
    return index


def find_post(index: dict, branch: str, version: str) -> Optional[dict]:
    order = {
        "stable": ["stable", "beta", "preview"],
        "beta": ["beta", "preview", "stable"],
        "preview": ["preview", "beta", "stable"],
    }.get(branch, [branch, "stable", "beta", "preview"])
    for ch in order:
        p = index.get((ch, version))
        if p:
            return {**p, "from_channel": ch}
    return None


def _entry(build: dict, post: Optional[dict]) -> dict:
    e = {"version": build["version"], "buildid": build["buildid"], "branch": build["branch"]}
    if post:
        e.update(title=post["title"], date=post["date"], url=post["url"], body=post["body"],
                 from_channel=post["from_channel"], found=True)
    else:
        e.update(title=f"SteamOS {build['version']}", date=0, url="", body="", from_channel="", found=False)
    return e


def changelog_between(branch_builds: list[dict], current: dict, target: dict, index: dict) -> dict:
    """Note cumulative fra la build installata e quella scelta, stile pagina aggiornamenti SteamOS.

    branch_builds: build del ramo di destinazione (output di builds.classify).
    current/target: {"buildid","version","branch"}.
    direction: upgrade -> "Cosa cambia", downgrade -> "Cosa perderai", current -> note della versione.
    """
    cur_k, tgt_k = buildid_key(current["buildid"]), buildid_key(target["buildid"])
    if tgt_k == cur_k:
        direction = "current"
        picked = [target]
    elif tgt_k > cur_k:
        direction = "upgrade"
        picked = [b for b in branch_builds if cur_k < buildid_key(b["buildid"]) <= tgt_k]
    else:
        direction = "downgrade"
        picked = [b for b in branch_builds if tgt_k < buildid_key(b["buildid"]) <= cur_k]
        if not any(b["buildid"] == current["buildid"] for b in picked):
            picked.append(current)

    # una voce per versione, dalla più recente
    picked.sort(key=lambda b: buildid_key(b["buildid"]), reverse=True)
    uniq, seen = [], set()
    for b in picked:
        if b["version"] in seen:
            continue
        seen.add(b["version"])
        uniq.append(b)

    entries = [_entry(b, find_post(index, b["branch"], b["version"])) for b in uniq[:MAX_ENTRIES]]
    return {
        "direction": direction,
        "from_version": current["version"],
        "to_version": target["version"],
        # cambia la serie principale (es. 3.9 -> 3.7): avviso più forte nell'interfaccia
        "series_change": version_key(target["version"])[:2] != version_key(current["version"])[:2],
        "entries": entries,
        "omitted": max(0, len(uniq) - MAX_ENTRIES),
    }


def cache_is_fresh(cache: dict, max_age_s: int = 6 * 3600, now: Optional[float] = None) -> bool:
    now = time.time() if now is None else now
    return bool(cache.get("posts")) and now - float(cache.get("fetched_at", 0)) < max_age_s
