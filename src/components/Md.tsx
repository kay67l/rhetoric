import { useEffect, useMemo, useRef } from "react";
import { decorateCallouts, renderMarkdown } from "../markdown";

/** Small read-only Markdown block (cards, previews). */
export default function Md({ text, className = "" }: { text: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const html = useMemo(() => renderMarkdown(text).html, [text]);
  useEffect(() => {
    if (ref.current) {
      ref.current.innerHTML = html;
      decorateCallouts(ref.current);
    }
  }, [html]);
  return <div className={`prose compact ${className}`} ref={ref} />;
}
