"use client";

import React, { useState } from "react";
import { Check, Eye, EyeOff, Link2, Pencil, Trash2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { QuestionText, OptionValue } from "@/components/exam/QuestionContentBlocks";
import { cn } from "@/lib/utils";
import { getQuestionSolutionService, type ClassroomQuestion, type QuestionSolution } from "@/services/classroomQuestions.service";

interface QuestionCardProps {
  classroomId: string;
  question: ClassroomQuestion;
  isPotd?: boolean;
  // Teachers and managers edit and delete; students tick "Solved".
  canManage: boolean;
  onToggleSolved?: (question: ClassroomQuestion) => void;
  onEdit?: (question: ClassroomQuestion) => void;
  onDelete?: (question: ClassroomQuestion) => void;
}

const OPTION_LETTERS = "ABCDEF";
const actionButton = "inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border";

// One practice question. The answer (correct option and written solution) stays on the server until "Show solution" is
// tapped, then is kept for this card. The video link is always there, as its own button.
export function QuestionCard({ classroomId, question, isPotd, canManage, onToggleSolved, onEdit, onDelete }: QuestionCardProps) {
  const [solution, setSolution] = useState<QuestionSolution | null>(null);
  const [showSolution, setShowSolution] = useState(false);
  const [loadingSolution, setLoadingSolution] = useState(false);

  const toggleSolution = async () => {
    if (showSolution || solution) {
      setShowSolution(!showSolution);
      return;
    }
    setLoadingSolution(true);
    try {
      const res = await getQuestionSolutionService(classroomId, question.id);
      setSolution(res.data);
      setShowSolution(true);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Could not load the solution");
    } finally {
      setLoadingSolution(false);
    }
  };

  const revealed = showSolution && solution;

  return (
    <div className={cn(
      "p-4 rounded-xl border space-y-3",
      isPotd ? "bg-orange-500/5 border-orange-500/30" : "bg-[#0f0f11] border-white/5"
    )}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-base font-bold text-white tabular-nums">Q{question.number}</span>
          {isPotd && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border bg-orange-600 text-white border-orange-500">
              <Sparkles className="h-3 w-3" /> Problem of the Day
            </span>
          )}
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold border bg-zinc-800/60 text-zinc-300 border-zinc-700">
            {question.type === "mcq" ? "MCQ" : "Written"}
          </span>
        </div>
        {canManage && (
          <div className="flex items-center gap-1 shrink-0">
            <button onClick={() => onEdit?.(question)} title="Edit" className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5">
              <Pencil className="h-4 w-4" />
            </button>
            <button onClick={() => onDelete?.(question)} title="Delete" className="p-2 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {question.moduleName && (
        <p className="text-xs text-zinc-400 wrap-break-word">
          {question.moduleName}{question.topicName && ` › ${question.topicName}`}
        </p>
      )}

      {question.questionText && (
        <QuestionText description={question.questionText} className="text-white text-sm sm:text-base leading-relaxed" />
      )}
      {question.imageUrl && (
        <img src={question.imageUrl} alt="Question" className="max-h-80 w-auto max-w-full object-contain rounded-lg border border-white/10" />
      )}

      {question.type === "mcq" && (
        <div className="flex flex-col gap-2">
          {question.options.map((option, i) => {
            const isCorrect = revealed && solution.correctOption === i;
            return (
              <div
                key={i}
                className={cn(
                  "flex items-start gap-3 px-3 py-2.5 rounded-lg border text-sm",
                  isCorrect ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-200" : "bg-white/2 border-white/10 text-zinc-200"
                )}
              >
                <span className={cn("font-bold shrink-0", isCorrect ? "text-emerald-300" : "text-zinc-500")}>{OPTION_LETTERS[i]}</span>
                <span className="min-w-0 wrap-break-word"><OptionValue value={option} size="compact" /></span>
                {isCorrect && <Check className="h-4 w-4 ml-auto shrink-0 text-emerald-300" />}
              </div>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 pt-1">
        {!canManage ? (
          <button
            role="checkbox"
            aria-checked={question.solved}
            onClick={() => onToggleSolved?.(question)}
            className="flex items-center gap-2 py-1.5 text-sm font-medium text-zinc-300 hover:text-white"
          >
            <span className={cn(
              "h-5 w-5 rounded-md border flex items-center justify-center transition-colors",
              question.solved ? "bg-emerald-600 border-emerald-500" : "border-white/25"
            )}>
              {question.solved && <Check className="h-3.5 w-3.5 text-white" />}
            </span>
            Solved
          </button>
        ) : <span />}
        <div className="flex flex-col items-stretch gap-2">
          <a
            href={question.videoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(actionButton, "bg-orange-600/15 border-orange-500/40 text-orange-300 hover:bg-orange-600/25 hover:text-orange-200")}
          >
            <Link2 className="h-3.5 w-3.5" /> Video solution
          </a>
          <button
            onClick={toggleSolution}
            disabled={loadingSolution}
            className={cn(actionButton, "bg-zinc-900 border-zinc-800 text-zinc-200 hover:bg-zinc-800 hover:text-white disabled:opacity-50")}
          >
            {showSolution ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {loadingSolution ? "Loading..." : showSolution ? "Hide solution" : "Show solution"}
          </button>
        </div>
      </div>

      {revealed && (solution.solution || question.type === "descriptive") && (
        <div className="pt-3 border-t border-white/10">
          {solution.solution ? (
            <QuestionText label="Solution:" description={solution.solution} className="text-zinc-200 text-sm leading-relaxed" />
          ) : (
            <p className="text-sm text-zinc-400">No written solution for this question. Watch the video solution.</p>
          )}
        </div>
      )}
    </div>
  );
}
