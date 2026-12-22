import { useEffect, useMemo, useRef } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { api, isImage } from "../api";
import { drawDiagrams } from "../diagrams";
import { decorateCallouts, renderMarkdown } from "../markdown";

interface Props {
  text: string;
  rel: string;
  onOpenLink: (target: string) => void;
}

export default function Preview({ text, rel, onOpenLink }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const rendered = useMemo(() => renderMarkdown(text), [text]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = rendered.html;
    decorateCallouts(el);
    void drawDiagrams(el);
    let alive = true;
    // Mark links that point nowhere, and load embedded images.
    el.querySelectorAll<HTMLAnchorElement>("a[data-wikilink]").forEach((a) => {
      api.resolveLink(a.dataset.wikilink!, rel).then((r) => {
        if (alive && !r) a.classList.add("broken");
      });
    });
    el.querySelectorAll<HTMLElement>("[data-embed]").forEach((span) => {
      const name = span.dataset.embed!;
      api.resolveLink(name, rel).then(async (r) => {
        if (!alive || !r) return;
        if (isImage(r)) {
          const img = document.createElement("img");
          img.alt = name;
          img.src = convertFileSrc(await api.absPath(r));
          span.replaceWith(img);
        } else {
          const a = document.createElement("a");
          a.href = "#";
          a.className = "wikilink";
          a.dataset.wikilink = name;
          a.textContent = name;
          span.replaceWith(a);
        }
      });
    });
    // Relative Markdown image paths.
    el.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
      const src = img.getAttribute("src") ?? "";
      if (src && !/^(https?:|data:|asset:|http:\/\/asset)/.test(src)) {
        const dir = rel.split("/").slice(0, -1).join("/");
        const target = decodeURIComponent(src.replace(/^\.\//, ""));
        api.absPath(dir ? `${dir}/${target}` : target).then((abs) => {
          if (alive) img.src = convertFileSrc(abs);
        });
      }
    });
    return () => {
      alive = false;
    };
  }, [rendered, rel]);

  const onClick = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a");
    if (!a) return;
    if (a.dataset.wikilink) {
      e.preventDefault();
      onOpenLink(a.dataset.wikilink);
      return;
    }
    const href = a.getAttribute("href") ?? "";
    if (/^https?:/.test(href)) {
      e.preventDefault();
      import("@tauri-apps/plugin-opener").then((o) => o.openUrl(href));
    } else if (href.endsWith(".md") || href.includes(".md#")) {
      e.preventDefault();
      onOpenLink(decodeURIComponent(href.split("#")[0]));
    }
  };

  return (
    <>
      {rendered.properties.length > 0 && (
        <div className="properties">
          {rendered.properties.map(([k, v]) => (
            <span className="prop" key={k}>
              <b>{k}</b> {v}
            </span>
          ))}
        </div>
      )}
      <div className="prose" ref={ref} onClick={onClick} />
    </>
  );
}
