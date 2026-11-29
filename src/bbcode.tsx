import { Focusable, Navigation } from "@decky/ui";
import { Fragment, ReactNode } from "react";
import { BNode, parseBBCode } from "./bbparse";

const styles = {
  h: (size: number): React.CSSProperties => ({
    fontSize: size, fontWeight: 700, color: "#fff", margin: "14px 0 6px", lineHeight: 1.25,
  }),
  p: { margin: "4px 0", lineHeight: 1.45, color: "#c7d5e0" } as React.CSSProperties,
  li: { margin: "3px 0", lineHeight: 1.4, color: "#c7d5e0" } as React.CSSProperties,
  code: {
    fontFamily: "monospace", background: "#ffffff14", borderRadius: 3, padding: "0 4px", fontSize: "0.92em",
  } as React.CSSProperties,
  link: { color: "#1a9fff", textDecoration: "underline" } as React.CSSProperties,
};

function isBlank(nodes: BNode[]): boolean {
  return nodes.every((n) => (typeof n === "string" ? !n.trim() : n.tag === "p" && isBlank(n.children)));
}

/** focusBlocks: wraps paragraphs/headings/bullets in Focusable so the D-pad can scroll through all the text. */
function render(nodes: BNode[], focusBlocks: boolean, key = "k"): ReactNode[] {
  return nodes.map((n, i) => {
    const k = `${key}.${i}`;
    if (typeof n === "string") return <Fragment key={k}>{n.replace(/\n+/g, " ")}</Fragment>;
    const kids = () => render(n.children, focusBlocks, k);
    const block = (el: ReactNode) =>
      focusBlocks ? (
        <Focusable key={k} onActivate={() => {}} noFocusRing={false} focusClassName="sul-focus">
          {el}
        </Focusable>
      ) : (
        <Fragment key={k}>{el}</Fragment>
      );
    switch (n.tag) {
      case "p":
        return isBlank(n.children) ? null : block(<div style={styles.p}>{kids()}</div>);
      case "h1":
        return block(<div style={styles.h(22)}>{kids()}</div>);
      case "h2":
        return block(<div style={styles.h(19)}>{kids()}</div>);
      case "h3":
      case "h4":
        return block(<div style={styles.h(17)}>{kids()}</div>);
      case "b":
        return <b key={k}>{kids()}</b>;
      case "i":
        return <i key={k}>{kids()}</i>;
      case "u":
        return <u key={k}>{kids()}</u>;
      case "s":
      case "strike":
        return <s key={k}>{kids()}</s>;
      case "c":
      case "code":
      case "noparse":
        return <code key={k} style={styles.code}>{kids()}</code>;
      case "list":
        return <ul key={k} style={{ margin: "4px 0", paddingLeft: 22 }}>{kids()}</ul>;
      case "olist":
        return <ol key={k} style={{ margin: "4px 0", paddingLeft: 22 }}>{kids()}</ol>;
      case "*":
        return focusBlocks ? (
          <Focusable key={k} onActivate={() => {}} focusClassName="sul-focus">
            <li style={styles.li}>{kids()}</li>
          </Focusable>
        ) : (
          <li key={k} style={styles.li}>{kids()}</li>
        );
      case "url": {
        const href = n.attr || (n.children.filter((c) => typeof c === "string").join("") as string);
        return (
          <span
            key={k}
            style={styles.link}
            onClick={() => href && Navigation.NavigateToExternalWeb(href)}
          >
            {kids()}
          </span>
        );
      }
      case "hr":
        return <hr key={k} style={{ border: 0, borderTop: "1px solid #ffffff22", margin: "10px 0" }} />;
      case "quote":
        return block(
          <div style={{ borderLeft: "3px solid #ffffff33", paddingLeft: 10, margin: "6px 0", opacity: 0.85 }}>{kids()}</div>
        );
      case "img":
      case "previewyoutube":
        return null;
      default:
        return <Fragment key={k}>{kids()}</Fragment>;
    }
  });
}

export function BBCode({ source, focusBlocks = true }: { source: string; focusBlocks?: boolean }) {
  return <div className="sul-bbcode">{render(parseBBCode(source), focusBlocks)}</div>;
}
