// node --experimental-strip-types tests/frontend_bbparse.test.mjs
import assert from "node:assert/strict";
const { parseBBCode } = await import("../src/bbparse.ts");

const t = (name, fn) => { try { fn(); console.log("ok -", name); } catch (e) { console.log("NOT OK -", name); console.error(e); process.exitCode = 1; } };

t("paragraph and bold", () => {
  const n = parseBBCode("[p]Hello [b]world[/b][/p]");
  assert.equal(n[0].tag, "p");
  assert.equal(n[0].children[1].tag, "b");
});
t("list with unclosed [*]", () => {
  const n = parseBBCode("[list][*]one[*]two[/list]after");
  assert.equal(n[0].tag, "list");
  assert.equal(n[0].children.length, 2);
  assert.equal(n[1], "after");
});
t("nested list with [/*]", () => {
  const n = parseBBCode("[list][*][p]a[/p][list][*][p]b[/p][/*][/list][/*][*][p]c[/p][/*][/list]");
  assert.equal(n[0].children.length, 2);
  assert.equal(n[0].children[0].children[1].tag, "list");
});
t("quoted url", () => {
  const n = parseBBCode('[url="https://kde.org/x"]link[/url]');
  assert.equal(n[0].attr, "https://kde.org/x");
});
t("unknown tags stay as text", () => {
  const n = parseBBCode("price [foo] ok");
  assert.equal(n.join(""), "price [foo] ok");
});
t("closing tag without opening is ignored", () => {
  const n = parseBBCode("a[/b]c");
  assert.equal(n.join(""), "ac");
});
t("clan images removed", () => {
  const n = parseBBCode("[img]{STEAM_CLAN_IMAGE}/1/x.png[/img]text");
  assert.equal(n[0].tag, "img");
  assert.equal(n[n.length - 1], "text");
});
