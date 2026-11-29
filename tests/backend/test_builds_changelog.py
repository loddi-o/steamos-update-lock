import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "py_modules"))

from updatelock import builds as B  # noqa: E402
from updatelock import changelog as C  # noqa: E402

RAW = [
    {"version": "snapshot", "buildid": "20211122.10", "branch": "stable"},
    {"version": "3.8.16", "buildid": "20260716.1", "branch": "stable"},
    {"version": "3.8.28", "buildid": "20260922.1", "branch": "stable"},
    {"version": "3.9.5", "buildid": "20261023.100", "branch": "stable"},
    {"version": "3.9.6", "buildid": "20261105.100", "branch": "beta"},
    {"version": "3.9.7", "buildid": "20261120.100", "branch": "beta"},
    {"version": "3.10.1", "buildid": "20261118.1000", "branch": "preview"},
    {"version": "3.7.25", "buildid": "20260520.1", "branch": "stable"},
]


def item(gid, title, date, tags, body="[p]note[/p]"):
    return {"gid": gid, "title": title, "date": date, "tags": tags, "contents": body, "url": f"https://x/{gid}"}


NEWS = [
    item("1", "SteamOS 3.9.7 Beta", 300, ["patchnotes", "betachannel", "previewchannel"]),
    item("2", "SteamOS 3.9", 200, ["patchnotes", "stablechannel"],
         "[p]SteamOS 3.9.5 has just been released for all users with the following changes[/p]"),
    item("3", "SteamOS 3.8.28", 100, ["patchnotes", "stablechannel"]),
    item("4", "SteamOS 3.9.6 Beta", 250, []),
    item("5", "Steam Deck: new hardware", 260, []),
    item("6", "SteamOS 3.10.1 Preview", 280, ["previewchannel"]),
    item("7", "SteamOS 3.7.8: Go Country", 50, ["patchnotes", "stablechannel"]),
    item("8", "SteamOS 3.11 is coming soon", 270, []),
]


class BuildsTest(unittest.TestCase):
    def test_keys(self):
        self.assertGreater(B.buildid_key("20261023.100"), B.buildid_key("20260922.1"))
        self.assertGreater(B.version_key("3.10.1"), B.version_key("3.9.7"))
        self.assertEqual(B.buildid_key("garbage"), (0,))

    def test_parse_list_text(self):
        txt = "Available steamdeck builds:\nID: 20261023.100 - version: 3.9.5 - branch: stable\nrubbish\n"
        self.assertEqual(B.parse_list_builds_text(txt), [{"buildid": "20261023.100", "version": "3.9.5", "branch": "stable"}])

    def test_classify_stable(self):
        rows = B.classify(B.normalize(RAW), "stable", "20261023.100")
        self.assertEqual([r["version"] for r in rows], ["3.9.5", "3.8.28", "3.8.16", "3.7.25"])
        self.assertEqual(rows[0]["kind"], "current")
        self.assertTrue(rows[0]["latest"])
        self.assertTrue(all(r["kind"] == "downgrade" for r in rows[1:]))

    def test_classify_beta_upgrades(self):
        rows = B.classify(B.normalize(RAW), "beta", "20261023.100")
        self.assertEqual([(r["version"], r["kind"]) for r in rows], [("3.9.7", "upgrade"), ("3.9.6", "upgrade")])


class ChangelogTest(unittest.TestCase):
    def setUp(self):
        self.posts = C.collect_posts(lambda url: {"appnews": {"newsitems": NEWS}})
        self.index = C.build_index(self.posts)

    def test_parse(self):
        self.assertEqual(len(self.posts), 6)  # non-release-note announcements are dropped
        self.assertIn("3.7.8", [p["version"] for p in self.posts])
        major = [p for p in self.posts if p["title"] == "SteamOS 3.9"][0]
        self.assertEqual(major["version"], "3.9.5")
        self.assertTrue(major["major"])
        beta = [p for p in self.posts if p["title"] == "SteamOS 3.9.6 Beta"][0]
        self.assertEqual(beta["channels"], ["beta"])  # inferred from the title, no tags

    def test_find_post_fallbacks(self):
        self.assertEqual(C.find_post(self.index, "stable", "3.9.5")["title"], "SteamOS 3.9")
        self.assertEqual(C.find_post(self.index, "preview", "3.9.6")["from_channel"], "beta")
        self.assertIsNone(C.find_post(self.index, "stable", "3.1.0"))

    def test_upgrade_cumulative(self):
        rows = B.classify(B.normalize(RAW), "beta", "20261023.100")
        cur = {"buildid": "20261023.100", "version": "3.9.5", "branch": "stable"}
        res = C.changelog_between(rows, cur, rows[0], self.index)
        self.assertEqual(res["direction"], "upgrade")
        self.assertEqual([e["version"] for e in res["entries"]], ["3.9.7", "3.9.6"])
        self.assertTrue(all(e["found"] for e in res["entries"]))
        self.assertFalse(res["series_change"])

    def test_downgrade_lists_what_you_lose(self):
        rows = B.classify(B.normalize(RAW), "stable", "20261023.100")
        cur = {"buildid": "20261023.100", "version": "3.9.5", "branch": "stable"}
        target = B.find_build(rows, "20260716.1")
        res = C.changelog_between(rows, cur, target, self.index)
        self.assertEqual(res["direction"], "downgrade")
        self.assertEqual([e["version"] for e in res["entries"]], ["3.9.5", "3.8.28"])
        self.assertTrue(res["series_change"])

    def test_downgrade_from_other_branch_includes_current(self):
        rows = B.classify(B.normalize(RAW), "stable", "20261120.100")
        cur = {"buildid": "20261120.100", "version": "3.9.7", "branch": "beta"}
        target = B.find_build(rows, "20261023.100")
        res = C.changelog_between(rows, cur, target, self.index)
        self.assertEqual([e["version"] for e in res["entries"]], ["3.9.7"])

    def test_current(self):
        rows = B.classify(B.normalize(RAW), "stable", "20261023.100")
        res = C.changelog_between(rows, rows[0], rows[0], self.index)
        self.assertEqual(res["direction"], "current")
        self.assertEqual(res["entries"][0]["version"], "3.9.5")

    def test_missing_notes(self):
        rows = B.classify(B.normalize(RAW), "stable", "20261023.100")
        target = B.find_build(rows, "20260520.1")
        res = C.changelog_between(rows, rows[0], target, {})
        self.assertFalse(any(e["found"] for e in res["entries"]))

    def test_pagination_stops(self):
        calls = []

        def fetch(url):
            calls.append(url)
            return {"appnews": {"newsitems": NEWS}}
        C.collect_posts(fetch)
        self.assertEqual(len(calls), 1)  # fewer than PAGE_SIZE items => a single page

    def test_cache_fresh(self):
        self.assertTrue(C.cache_is_fresh({"posts": [1], "fetched_at": 1000}, now=1500))
        self.assertFalse(C.cache_is_fresh({"posts": [1], "fetched_at": 0}, now=10**6))
        self.assertFalse(C.cache_is_fresh({}, now=0))


if __name__ == "__main__":
    unittest.main()
