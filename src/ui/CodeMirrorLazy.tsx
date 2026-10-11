/** Lazy CodeMirror 6 wrapper — HTML/CSS/JS editing with syntax highlighting. */

import { useMemo } from "react";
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
  const extensions = useMemo(() => {
    const lang = language === "html" ? html() : language === "css" ? css() : javascript();
    return [lang, EditorView.lineWrapping];
  }, [language]);

  return (
    <div className="tw-codemirror">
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
