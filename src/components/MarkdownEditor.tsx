import { useEffect, useRef } from "react";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap, drawSelection, highlightActiveLine, placeholder } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { yamlFrontmatter } from "@codemirror/lang-yaml";
import { HighlightStyle, syntaxHighlighting, bracketMatching } from "@codemirror/language";
import { autocompletion, type CompletionContext } from "@codemirror/autocomplete";
import { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import { tags } from "@lezer/highlight";
import { api, stem } from "../api";
import { keepPlace, placeIn } from "../place";

const style = HighlightStyle.define([
  { tag: tags.heading1, fontWeight: "700", fontSize: "1.45em" },
  { tag: tags.heading2, fontWeight: "700", fontSize: "1.25em" },
  { tag: tags.heading3, fontWeight: "650", fontSize: "1.1em" },
  { tag: [tags.heading4, tags.heading5, tags.heading6], fontWeight: "650" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: [tags.link, tags.url], color: "var(--accent)" },
  { tag: tags.monospace, fontFamily: "var(--mono)", color: "#c2410c" },
  { tag: [tags.processingInstruction, tags.meta, tags.contentSeparator], color: "var(--faint)" },
  { tag: tags.quote, color: "var(--muted)", fontStyle: "italic" },
  { tag: [tags.keyword, tags.operator], color: "#8b5cf6" },
  { tag: [tags.string], color: "#15803d" },
  { tag: [tags.comment], color: "var(--faint)" },
  { tag: [tags.number, tags.bool], color: "#b45309" },
]);

const theme = EditorView.theme({
  "&": { color: "var(--text)", backgroundColor: "var(--panel)" },
  ".cm-content": { caretColor: "var(--accent)" },
  ".cm-cursor": { borderLeftColor: "var(--accent)" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": { backgroundColor: "var(--select) !important" },
  ".cm-activeLine": { backgroundColor: "transparent" },
  ".cm-tooltip": { background: "var(--panel)", border: "1px solid var(--line)", borderRadius: "8px" },
  ".cm-tooltip-autocomplete ul li[aria-selected]": { background: "var(--select)", color: "var(--text)" },
});

/** Suggest page names after typing [[ */
async function linkCompletions(ctx: CompletionContext) {
  const m = ctx.matchBefore(/\[\[[^\]\n]*$/);
  if (!m) return null;
  const q = m.text.slice(2);
  const hits = q.trim() ? await api.search(q).catch(() => []) : await api.recent("", 12).catch(() => []);
  return {
    from: m.from + 2,
    options: hits.map((h) => ({ label: stem(h.rel), detail: h.rel.split("/").slice(0, -1).join("/"), apply: `${stem(h.rel)}]]` })),
    filter: false,
  };
}

interface Props {
  rel: string;
  value: string;
  onChange: (v: string) => void;
}

export default function MarkdownEditor({ rel, value, onChange }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          history(),
          drawSelection(),
          highlightActiveLine(),
          bracketMatching(),
          highlightSelectionMatches(),
          EditorView.lineWrapping,
          yamlFrontmatter({ content: markdown({ base: markdownLanguage, codeLanguages: languages }) }),
          syntaxHighlighting(style),
          autocompletion({ override: [linkCompletions] }),
          placeholder("Start writing…"),
          keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
          theme,
          EditorView.updateListener.of((u) => {
            if (u.docChanged) changeRef.current(u.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = v;
    // Back to the line that was at the top, and the cursor if it is near there.
    const { line = 0, cursor } = placeIn(rel) ?? {};
    const doc = v.state.doc;
    const at = Math.min(doc.lines, Math.floor(line) + 1);
    const near = cursor !== undefined && cursor <= doc.length && Math.abs(doc.lineAt(cursor).number - at) < 60;
    v.dispatch({
      selection: { anchor: near ? cursor : line > 0 ? doc.line(at).from : 0 },
      effects: line > 0 ? EditorView.scrollIntoView(doc.line(at).from, { y: "start" }) : [],
    });
    v.focus();
    let started = false; // the first scroll is our own
    const scroller = v.scrollDOM;
    const ready = window.setTimeout(() => (started = true), 400);
    let width = scroller.clientWidth;
    const keep = () => {
      if (!started || !scroller.isConnected || scroller.clientWidth !== width) return void (width = scroller.clientWidth);
      const b = v.lineBlockAtHeight(scroller.getBoundingClientRect().top - v.documentTop);
      const top = v.state.doc.lineAt(b.from).number - 1;
      keepPlace(rel, { line: scroller.scrollTop < 4 ? 0 : top, cursor: v.state.selection.main.head });
    };
    scroller.addEventListener("scroll", keep, { passive: true });
    return () => {
      window.clearTimeout(ready);
      scroller.removeEventListener("scroll", keep);
      if (scroller.isConnected) keepPlace(rel, { cursor: v.state.selection.main.head });
      v.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Accept outside changes (file changed on disk) without losing the cursor if equal.
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
    }
  }, [value]);

  return <div className="editor" ref={host} />;
}
