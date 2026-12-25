import React from "react";
import { Code } from "lucide-react";
import { CopyButton } from "@/components/common/CopyButton";
import "./code-colours.css";

const LANGUAGE_NAMES: Record<string, string> = {
  js: "JavaScript", javascript: "JavaScript", jsx: "JavaScript", ts: "TypeScript", typescript: "TypeScript", tsx: "TypeScript",
  py: "Python", python: "Python", html: "HTML", xml: "XML", css: "CSS", json: "JSON", sql: "SQL", php: "PHP", c: "C", cpp: "C++", "c++": "C++",
  cs: "C#", csharp: "C#", sh: "Shell", shell: "Shell", bash: "Bash", text: "Text", txt: "Text", plaintext: "Text",
};

interface MarkdownNode {
  value?: string;
  children?: MarkdownNode[];
}

const textOf = (node?: MarkdownNode): string => node?.value ?? node?.children?.map(textOf).join("") ?? "";

// A block of code in a chat reply: a grey box with the language's name and a copy button. Used as the markdown `pre`; its
// colours come from rehype-highlight. Long lines scroll sideways, so the code keeps its shape on a phone.
export function ChatCode({ node, children }: { node?: MarkdownNode; children?: React.ReactNode }) {
  const code = React.isValidElement<{ className?: string; children?: React.ReactNode }>(children) ? children.props : { children };
  const language = /language-([^\s]+)/.exec(code.className ?? "")?.[1]?.toLowerCase();
  return (
    <div className="chat-code keep-dark rounded-3xl border border-white/10 overflow-hidden">
      <div className="flex items-center gap-2 pl-5 pr-3 pt-2.5">
        <Code className="h-4 w-4 shrink-0" />
        <span className="flex-1 min-w-0 truncate text-sm font-semibold">{language ? LANGUAGE_NAMES[language] ?? language[0]!.toUpperCase() + language.slice(1) : "Code"}</span>
        <CopyButton text={textOf(node).replace(/\n$/, "")} className="p-2 text-white" />
      </div>
      <pre className="px-5 pt-1.5 pb-4 overflow-x-auto custom-scrollbar font-mono text-[13px] leading-relaxed"><code>{code.children}</code></pre>
    </div>
  );
}
