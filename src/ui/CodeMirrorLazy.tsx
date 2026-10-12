/** Lazy CodeMirror 6 wrapper — HTML/CSS/JS editing with syntax highlighting. */

import { useEffect, useMemo, useRef } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { EditorView } from "@codemirror/view";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { javascript } from "@codemirror/lang-javascript";
import { oneDark } from "@codemirror/theme-one-dark";

export default function CodeMirrorLazy({
  value,
  language,
  onChange,
}: {
  value: string;
  language: "html" | "css" | "javascript";
  onChange: (value: string) => void;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const extensions = useMemo(() => {
    const lang = language === "html" ? html() : language === "css" ? css() : javascript();
    return [lang, EditorView.lineWrapping];
  }, [language]);

  /**
   * CodeMirror 6 needs a pixel-sized container for internal scrolling:
   * percentage heights are unreliable inside flex chains (WebKit in
   * particular resolves them against content). Measure the available space
   * with a ResizeObserver and set an explicit height.
   */
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const parent = wrap.parentElement;
    if (!parent) return;
    const applyHeight = (): void => {
      const toolbar = parent.querySelector<HTMLElement>(".tw-code-toolbar");
      const available = parent.clientHeight - (toolbar?.offsetHeight ?? 0);
      wrap.style.height = `${Math.max(0, available)}px`;
    };
    applyHeight();
    const ro = new ResizeObserver(applyHeight);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="tw-codemirror" ref={wrapRef}>
      <CodeMirror
        value={value}
        theme={oneDark}
        extensions={extensions}
        onChange={onChange}
        basicSetup={{
          lineNumbers: true,
          foldGutter: true,
          highlightActiveLine: true,
          autocompletion: false,
          closeBrackets: true,
        }}
        height="100%"
      />
    </div>
  );
}
