"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ChevronRight, MessageCircle, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/controls/button";
import { QuestionCard } from "./QuestionCard";
import { QuestionFormDialog } from "./QuestionFormDialog";
import { QuestionList } from "./QuestionList";
import {
  getQuestionsOverviewService,
  deleteClassroomQuestionService,
  getQuestionSolutionService,
  setQuestionSolvedService,
  type ClassroomQuestion,
  type QuestionCounts,
  type QuestionsOverview,
  type QuestionSolution,
} from "@/services/classroomQuestions.service";

// In the address and the API, "none" stands for the questions without a module (or without a topic).
const NONE = "none";

// A classroom's practice questions: today's Problem of the Day, then the syllabus modules; opening a module shows its
// questions. A classroom without a syllabus has one plain list instead. The same screen for both sides: teachers and
// managers (canManage) add, edit and delete; students tick what they've solved and filter by it.
export function QuestionsView({ classroomId, canManage }: { classroomId: string; canManage: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  // The open module is part of the address, so the phone's back button returns to the modules.
  const openModuleId = useSearchParams().get("module");

  const [overview, setOverview] = useState<QuestionsOverview | null>(null);
  const [failed, setFailed] = useState(false);
  // The chosen topic, kept with its module so another module starts on "All topics".
  const [chosenTopic, setChosenTopic] = useState({ moduleId: "", topicId: "" });
  const topicId = chosenTopic.moduleId === openModuleId ? chosenTopic.topicId : "";
  // The number typed in the search box (digits only), and the same a moment later, once typing stops.
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  // Ticks changed since the page loaded, so a question shows the same tick everywhere it appears.
  const [solvedChanges, setSolvedChanges] = useState<Record<string, boolean>>({});
  // Bumped after an add, edit or delete: reloads the questions and resets every card's saved answer.
  const [reloadKey, setReloadKey] = useState(0);
  // The reloadKey of the last added question: its list opens at the end, where the new question is.
  const [addedAt, setAddedAt] = useState(-1);

  const [formOpen, setFormOpen] = useState(false);
  // New on every open, so the form starts fresh.
  const [formKey, setFormKey] = useState(0);
  const [editing, setEditing] = useState<{ question: ClassroomQuestion; solution: QuestionSolution } | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const res = await getQuestionsOverviewService(classroomId);
      setOverview(res.data);
      setFailed(false);
    } catch {
      setFailed(true);
      toast.error("Failed to load questions");
    }
  }, [classroomId]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview, reloadKey]);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchText), 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  // Choosing another module or topic: its list starts at the first page, also right after an add.
  const chooseTopic = (moduleId: string, id: string) => {
    setChosenTopic({ moduleId, topicId: id });
    setAddedAt(-1);
  };

  const clearSearch = () => {
    setSearchText("");
    setSearch("");
  };

  // Shows the tick at once and undoes it if saving fails.
  const toggleSolved = async (question: ClassroomQuestion) => {
    const solved = !question.solved;
    setSolvedChanges((changes) => ({ ...changes, [question.id]: solved }));
    try {
      await setQuestionSolvedService(classroomId, question.id, solved);
      loadOverview();
    } catch (err: any) {
      setSolvedChanges((changes) => ({ ...changes, [question.id]: !solved }));
      toast.error(err.response?.data?.message || "Could not save your tick");
    }
  };

  const openForm = (value: typeof editing) => {
    setEditing(value);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  };

  const openEdit = async (question: ClassroomQuestion) => {
    try {
      const res = await getQuestionSolutionService(classroomId, question.id);
      openForm({ question, solution: res.data });
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Could not open the question");
    }
  };

  // A new question is shown where it was put: its module's list, opened at the end.
  const handleSaved = (question: { moduleId: string | null }, added: boolean) => {
    if (added) {
      clearSearch();
      setChosenTopic({ moduleId: "", topicId: "" });
      setAddedAt(reloadKey + 1);
      if (question.moduleId && question.moduleId !== openModuleId) router.push(`${pathname}?module=${question.moduleId}`);
    }
    setReloadKey((k) => k + 1);
  };

  const handleDelete = async (question: ClassroomQuestion) => {
    if (!confirm(`Delete Q${question.number}? It will disappear for students too, and its number won't be used again.`)) return;
    try {
      await deleteClassroomQuestionService(classroomId, question.id);
      toast.success("Question deleted");
      setReloadKey((k) => k + 1);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Could not delete the question");
    }
  };

  if (!overview) {
    return <div className="text-gray-400 text-center py-6 sm:py-8 md:py-10">{failed ? "Could not load the questions. Refresh the page to try again." : "Loading..."}</div>;
  }

  const { modules, potd, withoutModule } = overview;
  const openModule = modules.find((module) => module.id === openModuleId);
  const inUnsorted = openModuleId === NONE && modules.length > 0;
  const inModule = !!openModule || inUnsorted;
  const topic = openModule?.topics.find((t) => t.id === topicId);
  const scopeCounts: QuestionCounts = topic ?? (topicId === NONE && openModule ? openModule.withoutTopic : openModule ?? (inUnsorted ? withoutModule : overview));

  const renderCard = (question: ClassroomQuestion, isPotd = false) => (
    <QuestionCard
      key={`${question.id}-${reloadKey}`}
      classroomId={classroomId}
      question={{ ...question, solved: solvedChanges[question.id] ?? question.solved }}
      isPotd={isPotd}
      canManage={canManage}
      onToggleSolved={toggleSolved}
      onEdit={openEdit}
      onDelete={handleDelete}
    />
  );

  const moduleRow = (id: string, name: string, counts: QuestionCounts) => (
    <li key={id}>
      <Link href={`${pathname}?module=${id}`} onClick={() => chooseTopic(id, "")} className="flex items-center gap-3 py-4 group">
        <span className="flex-1 min-w-0">
          <span className="block font-semibold text-white wrap-break-word group-hover:text-orange-400 transition-colors">{name}</span>
          <span className="block text-sm text-gray-400 mt-0.5">
            {counts.total === 1 ? "1 question" : `${counts.total} questions`}
            {!canManage && counts.total > 0 && `, ${counts.solved} solved`}
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-zinc-500 group-hover:text-orange-400 transition-colors" />
      </Link>
    </li>
  );

  return (
    <div>
      {inModule && !search && (
        <Link href={pathname} className="inline-flex items-center gap-1.5 py-1 mb-3 text-sm text-gray-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> All modules
        </Link>
      )}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold text-white wrap-break-word">
            {openModule ? openModule.name : inUnsorted ? "No module yet" : `Questions (${overview.total})`}
          </h2>
          <p className="text-gray-400 text-base mt-1">
            {inUnsorted ? (canManage ? "Edit a question to choose its module and topic." : "Questions that aren't in a module yet.")
              : openModule ? (openModule.total === 1 ? "1 question" : `${openModule.total} questions`)
              : canManage ? "Practice questions for this classroom. A new Problem of the Day is picked every day." : "Practice questions from your teachers. Tap Show solution when you're ready."}
          </p>
        </div>
        {canManage ? (
          <Button size="lg" className="bg-orange-600 hover:bg-orange-700 text-white w-full sm:w-auto" onClick={() => openForm(null)}>
            <Plus className="mr-2 h-4 w-4" /> Add question
          </Button>
        ) : (
          <Link href={pathname.replace(/\/questions$/, "/chat")} className="inline-flex items-center gap-2 shrink-0 py-1 text-sm font-semibold text-orange-400 hover:text-orange-300">
            <MessageCircle className="h-4 w-4" /> Ask a doubt or make a practice test
          </Link>
        )}
      </div>

      {overview.total > 0 && (
        <div className="flex items-center gap-3 mb-6 sm:max-w-xs border-b border-white/20 focus-within:border-orange-500 transition-colors">
          <Search className="h-4 w-4 shrink-0 text-zinc-500" />
          <input
            inputMode="numeric"
            aria-label="Search by question number"
            placeholder="Search by number, e.g. 5"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value.replace(/\D/g, "").slice(0, 6))}
            className="flex-1 min-w-0 py-3 text-base sm:text-sm text-white border-0 rounded-none bg-transparent placeholder:text-zinc-500 focus:outline-none focus:ring-0"
          />
          {searchText && (
            <button onClick={clearSearch} aria-label="Clear search" className="p-2 shrink-0 text-zinc-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {search ? (
        // A search looks through every question of the classroom, whichever module is open.
        <QuestionList
          key={`search-${search}`}
          classroomId={classroomId}
          number={Number(search)}
          reloadKey={reloadKey}
          emptyText={`There is no Q${search} in this classroom.`}
          renderQuestion={(question) => renderCard(question)}
        />
      ) : (
        <>
          {potd && !inModule && <div className="mb-6">{renderCard(potd, true)}</div>}

          {modules.length > 0 && !inModule ? (
            <ul className="divide-y divide-white/10 border-y border-white/10">
              {modules.map((module) => moduleRow(module.id, module.name, module))}
              {withoutModule.total > 0 && moduleRow(NONE, "No module yet", withoutModule)}
            </ul>
          ) : (
            <>
              {openModule && openModule.topics.length > 0 && (
                <div className="mb-6 sm:max-w-md">
                  <label htmlFor="topic-filter" className="text-sm font-medium text-gray-400">Topic</label>
                  <select
                    id="topic-filter"
                    value={topicId}
                    onChange={(e) => chooseTopic(openModule.id, e.target.value)}
                    className="w-full py-2.5 text-base sm:text-sm text-white border-0 border-b border-white/20 rounded-none bg-transparent focus:border-orange-500 focus:outline-none [&>option]:bg-zinc-900"
                  >
                    <option value="">All topics ({openModule.total})</option>
                    {openModule.topics.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.total})</option>)}
                    {openModule.withoutTopic.total > 0 && <option value={NONE}>No topic ({openModule.withoutTopic.total})</option>}
                  </select>
                </div>
              )}
              {modules.length === 0 && canManage && (
                <p className="mb-6 text-sm text-gray-400">
                  <Link href={pathname.replace(/\/questions$/, "/syllabus")} className="font-semibold text-orange-400 hover:text-orange-300">Add a syllabus</Link> to group these questions into modules and topics.
                </p>
              )}
              <QuestionList
                key={`${openModuleId}-${topicId}-${addedAt}`}
                classroomId={classroomId}
                moduleId={openModule ? openModule.id : inUnsorted ? NONE : undefined}
                topicId={topicId || undefined}
                counts={canManage ? undefined : scopeCounts}
                startAtEnd={addedAt === reloadKey}
                reloadKey={reloadKey}
                emptyText={canManage ? "No questions here yet. Add the first one." : "No questions here yet."}
                renderQuestion={(question) => renderCard(question)}
              />
            </>
          )}
        </>
      )}

      {canManage && (
        <QuestionFormDialog
          key={formKey}
          classroomId={classroomId}
          open={formOpen}
          onOpenChange={setFormOpen}
          editing={editing}
          modules={modules}
          startIn={{ moduleId: openModule?.id ?? "", topicId: topic?.id ?? "" }}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
}
