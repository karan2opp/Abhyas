import React, { memo } from "react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import { ChatCode } from "./ChatCode";
import { MarkdownCode } from "@/components/exam/QuestionContentBlocks";
import { MATH_REMARK_PLUGINS, MATH_REHYPE_PLUGINS } from "@/lib/markdownMath";

const REHYPE_PLUGINS = [...MATH_REHYPE_PLUGINS, rehypeHighlight];

// Maths the AI wrote as \( \) or \[ \], turned into the $ form the page reads. Code is left alone.
const withDollarMaths = (text: string) =>
  text.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/).map((part, i) => (i % 2 === 1 ? part : part
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, maths) => `$$${maths}$$`)
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, maths) => `$${maths}$`))).join("");

// A reply of the study helper: paragraphs, lists, headings, tables, code and maths. Remembered (memo), so the earlier replies on
// the page are not worked out again with every new piece of the one being written.
export const ChatMarkdown = memo(function ChatMarkdown({ text }: { text: string }) {
  return (
    <div className="min-w-0 space-y-3 text-[15px] leading-relaxed text-gray-100 wrap-break-word">
      <ReactMarkdown
        remarkPlugins={MATH_REMARK_PLUGINS}
        rehypePlugins={REHYPE_PLUGINS}
        components={{
          p: ({ children }) => <p>{children}</p>,
          ul: ({ children }) => <ul className="list-disc pl-5 space-y-1">{children}</ul>,
          ol: ({ children, start }) => <ol start={start} className="list-decimal pl-5 space-y-1">{children}</ol>,
          h1: ({ children }) => <h3 className="font-bold text-white">{children}</h3>,
          h2: ({ children }) => <h3 className="font-bold text-white">{children}</h3>,
          h3: ({ children }) => <h3 className="font-bold text-white">{children}</h3>,
          h4: ({ children }) => <h4 className="font-semibold text-white">{children}</h4>,
          a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer" className="text-orange-400 underline">{children}</a>,
          pre: ChatCode,
          code: ({ className, children }) => <MarkdownCode className={className} size="compact">{children}</MarkdownCode>,
          table: ({ children }) => <div className="overflow-x-auto custom-scrollbar"><table className="text-sm">{children}</table></div>,
          th: ({ children }) => <th className="border border-white/10 px-2 py-1.5 text-left font-semibold">{children}</th>,
          td: ({ children }) => <td className="border border-white/10 px-2 py-1.5 align-top">{children}</td>,
          // Pictures from addresses the AI made up are never loaded.
          img: ({ alt }) => <>{alt}</>,
        }}
      >
        {withDollarMaths(text)}
      </ReactMarkdown>
    </div>
  );
});
