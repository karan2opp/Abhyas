"use client";

import React, { useEffect, useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/controls/button";
import { cn } from "@/lib/utils";
import {
  createPracticeTestService,
  getTestOptionsService,
  type ChatMessage,
  type QuestionAmount,
  type TestDraft,
  type TestModule,
  type TestOptions,
  type TestScope,
  type TestType,
} from "@/services/studyChat.service";

const MAX_QUESTIONS = 50;

type Step = "modules" | "topics" | "type" | "count";

const TYPES: { key: TestType; label: string; hint: string }[] = [
  { key: "mcq", label: "MCQ", hint: "Pick the right option" },
  { key: "written", label: "Written", hint: "Type your answer, checked by AI" },
  { key: "both", label: "Both", hint: "Two separate sections" },
];

const amountText = ({ mcq, written }: QuestionAmount) => (mcq + written === 0 ? "No questions yet" : [mcq > 0 && `${mcq} MCQ`, written > 0 && `${written} written`].filter(Boolean).join(", "));

// How many questions a choice has; the same rule as on the server (countInScope).
const amountIn = (scope: TestScope, options: TestOptions): QuestionAmount => {
  if (scope.moduleIds.length === 0 && scope.topicIds.length === 0) return options;
  const parts = options.modules.flatMap((module): QuestionAmount[] => {
    const topics = module.topics.filter((topic) => scope.topicIds.includes(topic.id));
    return topics.length > 0 ? topics : scope.moduleIds.includes(module.id) ? [module] : [];
  });
  return { mcq: parts.reduce((sum, p) => sum + p.mcq, 0), written: parts.reduce((sum, p) => sum + p.written, 0) };
};

function PickRow({ picked, label, hint, disabled, onClick }: { picked: boolean; label: string; hint: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button role="checkbox" aria-checked={picked} disabled={disabled} onClick={onClick} className="w-full flex items-center gap-3 py-3 text-left disabled:opacity-50">
      <span className={cn("h-5 w-5 shrink-0 rounded-md border flex items-center justify-center", picked ? "bg-orange-600 border-orange-500" : "border-white/25")}>
        {picked && <Check className="h-3.5 w-3.5 text-white" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-white wrap-break-word">{label}</span>
        <span className="block text-xs text-gray-400 mt-0.5">{hint}</span>
      </span>
    </button>
  );
}

function CountRow({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (value: number) => void }) {
  const button = "h-10 w-10 rounded-lg border border-white/10 flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/5 disabled:opacity-40";
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <span className="min-w-0">
        <span className="block text-sm font-medium text-white">{label}</span>
        <span className="block text-xs text-gray-400 mt-0.5">{max} available</span>
      </span>
      <span className="flex items-center gap-1 shrink-0">
        <button className={button} aria-label={`Fewer ${label} questions`} disabled={value <= 0} onClick={() => onChange(value - 1)}><Minus className="h-4 w-4" /></button>
        <input
          inputMode="numeric"
          aria-label={`${label} questions`}
          value={value}
          onChange={(e) => onChange(Math.min(max, Number(e.target.value.replace(/\D/g, "").slice(0, 3))))}
          className="w-10 text-center text-base font-semibold tabular-nums text-white bg-transparent focus:outline-none"
        />
        <button className={button} aria-label={`More ${label} questions`} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus className="h-4 w-4" /></button>
      </span>
    </div>
  );
}

interface PracticeTestFormProps {
  classroomId: string;
  messageId: string;
  draft: TestDraft;
  onCreated: (message: ChatMessage) => void;
}

// Asks for what is still missing to make a practice test, one step at a time: modules, topics, kind of questions, how many.
// Whatever the student already said in the chat is skipped.
export function PracticeTestForm({ classroomId, messageId, draft, onCreated }: PracticeTestFormProps) {
  const [options, setOptions] = useState<TestOptions | null>(null);
  const [failed, setFailed] = useState(false);
  const [moduleIds, setModuleIds] = useState(draft.scope?.moduleIds ?? draft.moduleIds);
  const [topicIds, setTopicIds] = useState(draft.scope?.topicIds ?? []);
  const [type, setType] = useState(draft.type);
  const [counts, setCounts] = useState<{ mcq: number | null; written: number | null }>({ mcq: draft.mcqCount, written: draft.writtenCount });
  // How many steps have been answered here.
  const [stepIndex, setStepIndex] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let current = true;
    getTestOptionsService(classroomId)
      .then((loaded) => current && setOptions(loaded))
      .catch(() => current && setFailed(true));
    return () => { current = false; };
  }, [classroomId]);

  if (failed) return <p className="text-sm text-gray-400">Could not load the modules. Refresh the page to try again.</p>;
  if (!options) return <p className="text-sm text-gray-400">Loading...</p>;

  const chosen = options.modules.filter((module) => moduleIds.includes(module.id));
  const withTopics = chosen.filter((module) => module.topics.length > 0);

  // A module with some of its topics ticked counts for those only; with all of them (or none, for a module without topics) whole.
  const scope: TestScope = draft.scope ?? {
    moduleIds,
    topicIds: withTopics.flatMap((module) => {
      const ticked = module.topics.filter((topic) => topicIds.includes(topic.id));
      return ticked.length === module.topics.length ? [] : ticked.map((topic) => topic.id);
    }),
  };
  const available = amountIn(scope, options);

  const steps: Step[] = [
    ...(!draft.scope && options.modules.length > 0 ? [
      ...(draft.moduleIds.length === 0 ? ["modules" as const] : []),
      ...(withTopics.length > 0 ? ["topics" as const] : []),
    ] : []),
    ...(!draft.type ? ["type" as const] : []),
    "count",
  ];
  const step = steps[Math.min(stepIndex, steps.length - 1)]!;

  const wantsMcq = type !== "written", wantsWritten = type !== "mcq";
  // Starts at what was asked for, or 10 (5 of each), as far as there are questions.
  const countOf = (kind: "mcq" | "written") => Math.min(counts[kind] ?? (type === "both" ? 5 : 10), available[kind]);
  const mcqCount = wantsMcq ? countOf("mcq") : 0;
  const writtenCount = wantsWritten ? countOf("written") : 0;
  const total = mcqCount + writtenCount;

  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const hasAllTopics = (module: TestModule) => module.topics.every((topic) => topicIds.includes(topic.id));
  const toggleAllTopics = (module: TestModule) => {
    const own = module.topics.map((topic) => topic.id);
    setTopicIds([...topicIds.filter((id) => !own.includes(id)), ...(hasAllTopics(module) ? [] : own)]);
  };
  const withoutChoice = withTopics.find((module) => !module.topics.some((topic) => topicIds.includes(topic.id)));

  const problem =
    step === "modules" && moduleIds.length === 0 ? "Choose at least one module"
    : step === "topics" && withoutChoice ? `Choose a topic from ${withoutChoice.name}`
    : (step === "modules" || step === "topics") && available.mcq + available.written === 0 ? "There are no questions here yet"
    : step === "type" && !type ? "Choose one"
    : step === "count" && total === 0 ? "Choose at least 1 question"
    : step === "count" && total > MAX_QUESTIONS ? `At most ${MAX_QUESTIONS} questions in one test`
    : null;

  const next = async () => {
    if (problem) return void toast.error(problem);
    if (step !== "count") return setStepIndex(stepIndex + 1);
    setSaving(true);
    try {
      onCreated(await createPracticeTestService(classroomId, { messageId, ...scope, mcqCount, writtenCount }));
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Could not make the test");
      setSaving(false);
    }
  };

  const heading = { modules: "Which modules?", topics: "Which topics?", type: "What kind of questions?", count: "How many questions?" }[step];

  return (
    <div className="max-w-lg">
      <p className="text-sm font-semibold text-white">{heading}</p>
      <div className="mt-1 divide-y divide-white/5 border-b border-white/10">
        {step === "modules" && options.modules.map((module) => (
          <PickRow key={module.id} label={module.name} hint={amountText(module)} disabled={module.mcq + module.written === 0} picked={moduleIds.includes(module.id)} onClick={() => setModuleIds(toggle(moduleIds, module.id))} />
        ))}

        {step === "topics" && withTopics.map((module) => (
          <div key={module.id}>
            {withTopics.length > 1 && <p className="pt-3 text-xs font-semibold text-gray-400 wrap-break-word">{module.name}</p>}
            {module.topics.length > 1 && <PickRow label="All topics" hint={amountText(module)} picked={hasAllTopics(module)} onClick={() => toggleAllTopics(module)} />}
            {module.topics.map((topic) => (
              <PickRow key={topic.id} label={topic.name} hint={amountText(topic)} picked={topicIds.includes(topic.id)} onClick={() => setTopicIds(toggle(topicIds, topic.id))} />
            ))}
          </div>
        ))}

        {step === "type" && TYPES.map(({ key, label, hint }) => {
          const none = key === "both" ? available.mcq === 0 || available.written === 0 : available[key] === 0;
          return <PickRow key={key} label={label} hint={none ? "Not enough questions here" : hint} disabled={none} picked={type === key} onClick={() => setType(key)} />;
        })}

        {step === "count" && (
          <>
            {wantsMcq && <CountRow label="MCQ" value={mcqCount} max={available.mcq} onChange={(mcq) => setCounts({ ...counts, mcq })} />}
            {wantsWritten && <CountRow label="Written" value={writtenCount} max={available.written} onChange={(written) => setCounts({ ...counts, written })} />}
          </>
        )}
      </div>

      <div className="flex items-center gap-2 mt-3">
        <Button size="lg" className="bg-orange-600 hover:bg-orange-700 text-white" onClick={next} disabled={saving}>
          {step !== "count" ? "Next" : saving ? "Making your test..." : `Make test (${total})`}
        </Button>
        {stepIndex > 0 && (
          <Button size="lg" variant="ghost" className="text-gray-300 hover:text-white" onClick={() => setStepIndex(stepIndex - 1)} disabled={saving}>Back</Button>
        )}
      </div>
    </div>
  );
}
