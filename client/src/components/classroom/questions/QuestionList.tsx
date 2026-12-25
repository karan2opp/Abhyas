"use client";

import React, { useEffect, useState } from "react";
import { HelpCircle } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/display/card";
import { Pagination } from "@/components/common/Pagination";
import { pageCount, type Page } from "@/lib/page";
import { listClassroomQuestionsService, type ClassroomQuestion, type QuestionCounts, type SolvedFilter } from "@/services/classroomQuestions.service";

const PAGE_SIZE = 10;

const FILTERS: { key: SolvedFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "solved", label: "Solved" },
  { key: "unsolved", label: "Unsolved" },
];

interface QuestionListProps {
  classroomId: string;
  // What to list: one module or topic ("none" for questions without one), one question by its number, or everything.
  moduleId?: string;
  topicId?: string;
  number?: number;
  // How many questions that is; also switches on the solved filter (students).
  counts?: QuestionCounts;
  // Open on the last page, where a question that was just added is.
  startAtEnd?: boolean;
  // Changes after an add, edit or delete: loads the page again.
  reloadKey: number;
  emptyText: string;
  renderQuestion: (question: ClassroomQuestion) => React.ReactNode;
}

// One page of questions with its page buttons. The parent gives it a new `key` for another module, topic or search, so it
// starts again from the first page.
export function QuestionList({ classroomId, moduleId, topicId, number, counts, startAtEnd, reloadKey, emptyText, renderQuestion }: QuestionListProps) {
  const [list, setList] = useState<Page<ClassroomQuestion> | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<SolvedFilter>("all");
  const [goToEnd, setGoToEnd] = useState(!!startAtEnd);

  useEffect(() => {
    // An answer that arrives after a newer request was made is dropped, so the wrong questions never show.
    let current = true;
    (async () => {
      setLoading(true);
      try {
        const res = await listClassroomQuestionsService(classroomId, page, PAGE_SIZE, { filter, moduleId, topicId, number });
        if (!current) return;
        const lastPage = pageCount(res.data.total, PAGE_SIZE);
        // Past the end (its last question was deleted), or asked to open at the end.
        if (page > lastPage || (goToEnd && page < lastPage)) {
          setGoToEnd(false);
          setPage(lastPage);
          return;
        }
        setGoToEnd(false);
        setList(res.data);
        setLoading(false);
      } catch {
        if (!current) return;
        toast.error("Failed to load questions");
        setLoading(false);
      }
    })();
    return () => { current = false; };
    // goToEnd only matters for the first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classroomId, page, filter, moduleId, topicId, number, reloadKey]);

  const changeFilter = (next: SolvedFilter) => {
    setFilter(next);
    setPage(1);
  };

  const filterCount = (key: SolvedFilter) => !counts ? 0 : key === "all" ? counts.total : key === "solved" ? counts.solved : counts.total - counts.solved;
  const questions = list?.data ?? [];

  return (
    <div>
      {counts && (
        <div className="flex items-center gap-2 flex-wrap mb-6">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => changeFilter(f.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all duration-200 border ${
                filter === f.key
                  ? "bg-orange-600 text-white border-orange-500 shadow-md shadow-orange-950/40"
                  : "bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white hover:bg-zinc-800"
              }`}
            >
              {f.label} ({filterCount(f.key)})
            </button>
          ))}
        </div>
      )}

      {!list ? (
        loading && <div className="text-gray-400 text-center py-6 sm:py-8 md:py-10">Loading...</div>
      ) : questions.length === 0 ? (
        <Card className="bg-[#0f0f11] border-white/5 py-6 sm:py-8 md:py-10 text-center">
          <CardContent>
            <HelpCircle className="h-8 w-8 text-gray-500 mx-auto mb-3" />
            <p className="text-gray-400">
              {filter === "solved" ? "You haven't marked any question here as solved yet."
                : filter === "unsolved" && counts?.total ? "You've solved every question here. Well done!"
                : emptyText}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className={`flex flex-col gap-3 transition-opacity ${loading ? "opacity-60" : ""}`}>{questions.map(renderQuestion)}</div>
      )}

      <Pagination page={page} totalPages={pageCount(list?.total ?? 0, PAGE_SIZE)} onPageChange={setPage} />
    </div>
  );
}
