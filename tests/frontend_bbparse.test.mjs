// node --experimental-strip-types tests/frontend_bbparse.test.mjs
import assert from "node:assert/strict";
const { parseBBCode } = await import("../src/bbparse.ts");

const t = (name, fn) => { try { fn(); console.log("ok -", name); } catch (e) { console.log("NOT OK -", name); console.error(e); process.exitCode = 1; } };

t("paragrafo e grassetto", () => {
  const n = parseBBCode("[p]Ciao [b]mondo[/b][/p]");
  assert.equal(n[0].tag, "p");
  assert.equal(n[0].children[1].tag, "b");
});
t("lista con [*] senza chiusura", () => {
  const n = parseBBCode("[list][*]uno[*]due[/list]dopo");
  assert.equal(n[0].tag, "list");
  assert.equal(n[0].children.length, 2);
  assert.equal(n[1], "dopo");
});
t("lista annidata con [/*]", () => {
  const n = parseBBCode("[list][*][p]a[/p][list][*][p]b[/p][/*][/list][/*][*][p]c[/p][/*][/list]");
  assert.equal(n[0].children.length, 2);
  assert.equal(n[0].children[0].children[1].tag, "list");
});
t("url con virgolette", () => {
  const n = parseBBCode('[url="https://kde.org/x"]link[/url]');
  assert.equal(n[0].attr, "https://kde.org/x");
});
t("tag sconosciuti restano testo", () => {
  const n = parseBBCode("prezzo [foo] ok");
  assert.equal(n.join(""), "prezzo [foo] ok");
});
t("chiusura senza apertura ignorata", () => {
  const n = parseBBCode("a[/b]c");
  assert.equal(n.join(""), "ac");
});
t("immagini clan rimosse", () => {
  const n = parseBBCode("[img]{STEAM_CLAN_IMAGE}/1/x.png[/img]testo");
  assert.equal(n[0].tag, "img");
  assert.equal(n[n.length - 1], "testo");
});
