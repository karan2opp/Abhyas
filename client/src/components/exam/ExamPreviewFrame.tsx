import React from "react";
import { Eye } from "lucide-react";

// Shows the exam screen over the whole page with a bar on top that says it is a preview and closes it. `note` is left out on
// phones, where there is no room for it.
export function ExamPreviewFrame({ title, note, onExit, children }: { title: string; note: string; onExit: () => void; children: React.ReactNode }) {
  return (
    // h-dvh follows the part of the screen that is actually visible, so a phone's browser bar never covers the bottom buttons.
    <div className="fixed inset-x-0 top-0 z-50 h-dvh bg-[#050505] text-white flex flex-col overflow-hidden animate-in fade-in duration-200">
      <div className="shrink-0 bg-amber-500/10 border-b border-amber-500/20 px-3 sm:px-6 py-2 flex items-center justify-between gap-2 text-xs text-amber-300">
        <div className="flex items-center gap-2 font-semibold min-w-0">
          <Eye className="h-4 w-4 text-amber-400 shrink-0" />
          <span>
            <span className="uppercase">{title}</span>
            <span className="hidden sm:inline"> — {note}</span>
          </span>
        </div>
        <button onClick={onExit} className="shrink-0 hover:text-white font-bold uppercase tracking-wider text-[11px] bg-amber-500/20 hover:bg-amber-500/30 px-3 py-1 rounded border border-amber-500/30 transition-colors">
          Exit<span className="hidden sm:inline"> preview</span> ✕
        </button>
      </div>

      <div className="flex-1 min-h-0 flex flex-col">{children}</div>
    </div>
  );
}
