/** Tiny BBCode parser for Steam announcements ([p] [b] [i] [h1-3] [list] [*] [url=] [c] ...). */
export type BNode = string | { tag: string; attr: string; children: BNode[] };
type Elem = Exclude<BNode, string>;

const TOKEN = /\[(\/?)([a-z0-9*]+)(?:=(?:"([^"\]]*)"|([^\]]*)))?\]/gi;
const KNOWN = new Set([
  "p", "b", "i", "u", "s", "strike", "h1", "h2", "h3", "h4", "list", "olist", "*", "url",
  "c", "code", "img", "hr", "quote", "spoiler", "noparse", "previewyoutube", "table", "tr", "td", "th",
]);
const VOID = new Set(["hr", "previewyoutube"]); // [img]...[/img] is a container: its content (the URL) is dropped

export function parseBBCode(src: string): BNode[] {
  const text = src.replace(/\{STEAM_CLAN_IMAGE\}[^\s\[\]"]*/g, "").replace(/\r/g, "");
  const root: Elem = { tag: "root", attr: "", children: [] };
  const stack: Elem[] = [root];
  const top = () => stack[stack.length - 1];
  let last = 0;
  let m: RegExpExecArray | null;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(text))) {
    const [raw, close, nameRaw, q, uq] = m;
    const name = nameRaw.toLowerCase();
    if (!KNOWN.has(name)) continue;
    if (m.index > last) top().children.push(text.slice(last, m.index));
    last = m.index + raw.length;
    if (close) {
      const idx = stack.map((s) => s.tag).lastIndexOf(name);
      if (idx > 0) stack.length = idx;
      continue;
    }
    if (name === "*") {
      // a new bullet closes the previous one
      const idx = stack.map((s) => s.tag).lastIndexOf("*");
      const listIdx = Math.max(stack.map((s) => s.tag).lastIndexOf("list"), stack.map((s) => s.tag).lastIndexOf("olist"));
      if (idx > listIdx && idx > 0) stack.length = idx;
    }
    const el: Elem = { tag: name, attr: (q ?? uq ?? "").trim(), children: [] };
    top().children.push(el);
    if (!VOID.has(name)) stack.push(el);
  }
  if (last < text.length) top().children.push(text.slice(last));
  return root.children;
}
