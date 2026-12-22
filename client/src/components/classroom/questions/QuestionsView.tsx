"use client";

import React, { useEffect, useState } from "react";
import { HelpCircle, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/controls/button";
import { Card, CardContent } from "@/components/ui/display/card";
import { Pagination } from "@/components/common/Pagination";
import { pageCount } from "@/lib/page";
import { QuestionCard } from "./QuestionCard";
import { QuestionFormDialog } from "./QuestionFormDialog";
import {
  listClassroomQuestionsService,
  deleteClassroomQuestionService,
  getQuestionSolutionService,
  setQuestionSolvedService,
  type ClassroomQuestion,
  type QuestionList,
  type QuestionSolution,
  type SolvedFilter,
} from "@/services/classroomQuestions.service";

const PAGE_SIZE = 10;

const FILTERS: { key: SolvedFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "solved", label: "Solved" },
  { key: "unsolved", label: "Unsolved" },
];

// A classroom's practice questions with today's Problem of the Day on top. The same screen for both sides:
// teachers and managers (canManage) add, edit and delete; students tick what they've solved and filter by it.
export function QuestionsView({ classroomId, canManage }: { classroomId: string; canManage: boolean }) {
  const [list, setList] = useState<QuestionList | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<SolvedFilter>("all");
  // Bumped after an add, edit or delete: reloads the page and resets every card's saved answer.
  const [reloadKey, setReloadKey] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  // New on every open, so the form starts fresh.
  const [formKey, setFormKey] = useState(0);
  const [editing, setEditing] = useState<{ question: ClassroomQuestion; solution: QuestionSolution } | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const res = await listClassroomQuestionsService(classroomId, page, PAGE_SIZE, filter);
        setList(res.data);
      } catch {
        toast.error("Failed to load questions");
      } finally {
        setLoading(false);
      }
    })();
  }, [classroomId, page, filter, reloadKey]);

  const changeFilter = (next: SolvedFilter) => {
    setFilter(next);
    setPage(1);
  };

  // Shows the tick at once and undoes it if saving fails.
  const applySolved = (id: string, solved: boolean) => {
    const step = solved ? 1 : -1;
    setList((l) => l && {
      ...l,
      data: l.data.map((q) => (q.id === id ? { ...q, solved } : q)),
      potd: l.potd?.id === id ? { ...l.potd, solved } : l.potd,
      counts: { all: l.counts.all, solved: l.counts.solved + step, unsolved: l.counts.unsolved - step },
    });
  };

  const toggleSolved = async (question: ClassroomQuestion) => {
    const solved = !question.solved;
    applySolved(question.id, solved);
    try {
      await setQuestionSolvedService(classroomId, question.id, solved);
    } catch (err: any) {
      applySolved(question.id, !solved);
      toast.error(err.response?.data?.message || "Could not save your tick");
    }
  };

  const openAdd = () => {
    setEditing(null);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  };

  const openEdit = async (question: ClassroomQuestion) => {
    try {
      const res = await getQuestionSolutionService(classroomId, question.id);
      setEditing({ question, solution: res.data });
      setFormKey((k) => k + 1);
      setFormOpen(true);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Could not open the question");
    }
  };

  const handleDelete = async (question: ClassroomQuestion) => {
    if (!confirm("Delete this question? Students' solved ticks on it are removed too. This cannot be undone.")) return;
    try {
      await deleteClassroomQuestionService(classroomId, question.id);
      toast.success("Question deleted");
      // The last question on a later page: go back one page.
      if (list && list.data.length === 1 && page > 1) setPage(page - 1);
      setReloadKey((k) => k + 1);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Could not delete the question");
    }
  };

  const cardProps = {
    classroomId,
    canManage,
    onToggleSolved: toggleSolved,
    onEdit: openEdit,
    onDelete: handleDelete,
  };

  if (loading && !list) return <div className="text-gray-400 text-center py-6 sm:py-8 md:py-10">Loading...</div>;

  const counts = list?.counts ?? { all: 0, solved: 0, unsolved: 0 };
  const questions = list?.data ?? [];

  return (
    <div>
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white">Questions ({counts.all})</h2>
          <p className="text-gray-400 text-base mt-1">
            {canManage ? "Practice questions for this classroom. A new Problem of the Day is picked every day." : "Practice questions from your teachers. Tap Show solution when you're ready."}
          </p>
        </div>
        {canManage && (
          <Button size="lg" className="bg-orange-600 hover:bg-orange-700 text-white w-full sm:w-auto" onClick={openAdd}>
            <Plus className="mr-2 h-4 w-4" /> Add question
          </Button>
        )}
      </div>

      {list?.potd && (
        <div className="mb-6">
          <QuestionCard key={`potd-${list.potd.id}-${reloadKey}`} question={list.potd} isPotd {...cardProps} />
        </div>
      )}

      {!canManage && (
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
              {f.label} ({counts[f.key]})
            </button>
          ))}
        </div>
      )}

      {questions.length === 0 ? (
        <Card className="bg-[#0f0f11] border-white/5 py-6 sm:py-8 md:py-10 text-center">
          <CardContent>
            <HelpCircle className="h-8 w-8 text-gray-500 mx-auto mb-3" />
            <p className="text-gray-400">
              {filter === "solved" ? "You haven't marked any question as solved yet."
                : filter === "unsolved" ? "You've solved every question. Well done!"
                : canManage ? "No questions yet. Add the first one." : "No questions yet."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className={`flex flex-col gap-3 transition-opacity ${loading ? "opacity-60" : ""}`}>
          {questions.map((question) => (
            <QuestionCard key={`${question.id}-${reloadKey}`} question={question} {...cardProps} />
          ))}
        </div>
      )}

      <Pagination page={page} totalPages={pageCount(list?.total ?? 0, PAGE_SIZE)} onPageChange={setPage} />

      {canManage && (
        <QuestionFormDialog
          key={formKey}
          classroomId={classroomId}
          open={formOpen}
          onOpenChange={setFormOpen}
          editing={editing}
          onSaved={() => setReloadKey((k) => k + 1)}
        />
      )}
    </div>
  );
}
