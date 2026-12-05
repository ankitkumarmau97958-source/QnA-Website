import { useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeHighlight from "rehype-highlight";
import "katex/dist/katex.min.css";

// A code block with its language name and a Copy button.
function Pre({ children, ...rest }) {
  const ref = useRef();
  const [done, setDone] = useState(false);
  const lang = /language-(\w+)/.exec(children?.props?.className || "")?.[1];
  const copy = () => {
    navigator.clipboard.writeText(ref.current?.innerText || "");
    setDone(true); setTimeout(() => setDone(false), 1500);
  };
  return (
    <div className="code">
      <div className="code-bar"><span>{lang || "code"}</span><button onClick={copy}>{done ? "Copied ✓" : "Copy code"}</button></div>
      <pre ref={ref} {...rest}>{children}</pre>
    </div>
  );
}

const A = (p) => <a {...p} target="_blank" rel="noopener noreferrer" />;

export default function Markdown({ children }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }], rehypeKatex]}
      components={{ pre: Pre, a: A }}>
      {children}
    </ReactMarkdown>
  );
}
