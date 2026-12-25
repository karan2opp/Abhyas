"use client";

import React, { useState } from "react";
import { ImagePlus, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/controls/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/overlay/dialog";
import { youtubeEmbedUrl } from "@/lib/youtube";
import { cn } from "@/lib/utils";
import {
  createClassroomQuestionService,
  updateClassroomQuestionService,
  type ClassroomQuestion,
  type QuestionForm,
  type QuestionModule,
  type QuestionSolution,
} from "@/services/classroomQuestions.service";

interface QuestionFormDialogProps {
  classroomId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // The question being edited, with its answer; null to add a new one.
  editing: { question: ClassroomQuestion; solution: QuestionSolution } | null;
  // The syllabus's modules to choose from; empty when the classroom has no syllabus.
  modules: QuestionModule[];
  // Where a new question starts: the module and topic that are open.
  startIn: { moduleId: string; topicId: string };
  // `added` is true for a new question, false for an edited one.
  onSaved: (question: { moduleId: string | null }, added: boolean) => void;
}

const MAX_OPTIONS = 6;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const OPTION_LETTERS = "ABCDEF";

const initialForm = (editing: QuestionFormDialogProps["editing"], startIn: QuestionFormDialogProps["startIn"]): QuestionForm => ({
  moduleId: editing ? editing.question.moduleId ?? "" : startIn.moduleId,
  topicId: editing ? editing.question.topicId ?? "" : startIn.topicId,
  type: editing?.question.type ?? "mcq",
  questionText: editing?.question.questionText ?? "",
  options: editing?.question.type === "mcq" ? editing.question.options : ["", ""],
  correctOption: editing?.solution.correctOption ?? null,
  solution: editing?.solution.solution ?? "",
  videoUrl: editing?.question.videoUrl ?? "",
  image: null,
  removeImage: false,
});

const underline = "w-full py-3 text-white text-sm border-b transition-colors placeholder:text-zinc-500 rounded-none border-0 border-white/20 bg-transparent px-0 focus:border-orange-500 focus:outline-none focus:ring-0";
const area = "w-full bg-[#18181b] border border-white/10 rounded-xl px-4 py-3 text-white placeholder:text-gray-500 focus:outline-none focus:ring-1 focus:ring-white/30 transition-all text-sm resize-y";

// The parent gives this a new `key` each time it opens, so the form starts from `editing` (or empty) every time.
export function QuestionFormDialog({ classroomId, open, onOpenChange, editing, modules, startIn, onSaved }: QuestionFormDialogProps) {
  const [form, setForm] = useState<QuestionForm>(() => initialForm(editing, startIn));
  // The picture shown in the form: the new file's preview, or the saved one.
  const [imagePreview, setImagePreview] = useState<string | null>(editing?.question.imageUrl ?? null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof QuestionForm>(key: K, value: QuestionForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  const topics = modules.find((module) => module.id === form.moduleId)?.topics ?? [];

  const setOption = (i: number, value: string) => set("options", form.options.map((o, j) => (j === i ? value : o)));

  const removeOption = (i: number) => {
    setForm((f) => ({
      ...f,
      options: f.options.filter((_, j) => j !== i),
      correctOption: f.correctOption === i ? null : f.correctOption !== null && f.correctOption > i ? f.correctOption - 1 : f.correctOption,
    }));
  };

  const pickImage = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error("The picture must be under 5 MB");
      return;
    }
    setForm((f) => ({ ...f, image: file, removeImage: false }));
    setImagePreview(URL.createObjectURL(file));
  };

  const clearImage = () => {
    setForm((f) => ({ ...f, image: null, removeImage: !!editing?.question.imageUrl }));
    setImagePreview(null);
  };

  // The same checks as the server, so the teacher sees the problem before anything is sent.
  const problem = (): string | null => {
    if (modules.length > 0 && !form.moduleId) return "Choose a module";
    if (topics.length > 0 && !form.topicId) return "Choose a topic";
    if (!form.questionText.trim() && !imagePreview) return "Write the question or add a picture of it";
    if (form.type === "mcq") {
      if (form.options.some((o) => !o.trim())) return "Fill in every option or remove the empty ones";
      if (form.options.length < 2) return "An MCQ needs at least 2 options";
      if (form.correctOption === null) return "Pick the correct option";
    }
    if (!youtubeEmbedUrl(form.videoUrl.trim())) return "Enter a YouTube video link";
    return null;
  };

  const handleSave = async () => {
    const error = problem();
    if (error) {
      toast.error(error);
      return;
    }
    const payload = { ...form, questionText: form.questionText.trim(), solution: form.solution.trim(), videoUrl: form.videoUrl.trim(), options: form.options.map((o) => o.trim()) };
    setSaving(true);
    try {
      const res = editing
        ? await updateClassroomQuestionService(classroomId, editing.question.id, payload)
        : await createClassroomQuestionService(classroomId, payload);
      toast.success(editing ? `Q${res.data.number} updated` : `Added as Q${res.data.number}`);
      onOpenChange(false);
      onSaved(res.data, !editing);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Could not save the question");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-[#0f0f11] border border-white/10 text-white sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-white text-xl font-bold">{editing ? `Edit Q${editing.question.number}` : "Add question"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {modules.length > 0 && (
            <div className="space-y-4">
              <div>
                <label htmlFor="question-module" className="text-sm font-medium text-gray-300">Module</label>
                <select id="question-module" value={form.moduleId} onChange={(e) => setForm((f) => ({ ...f, moduleId: e.target.value, topicId: "" }))} className={`${underline} [&>option]:bg-zinc-900`}>
                  <option value="" disabled>Choose a module</option>
                  {modules.map((module) => <option key={module.id} value={module.id}>{module.name}</option>)}
                </select>
              </div>
              {topics.length > 0 && (
                <div>
                  <label htmlFor="question-topic" className="text-sm font-medium text-gray-300">Topic</label>
                  <select id="question-topic" value={form.topicId} onChange={(e) => set("topicId", e.target.value)} className={`${underline} [&>option]:bg-zinc-900`}>
                    <option value="" disabled>Choose a topic</option>
                    {topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}
                  </select>
                </div>
              )}
            </div>
          )}

          <div className="flex gap-2">
            {(["mcq", "descriptive"] as const).map((type) => (
              <button
                key={type}
                onClick={() => set("type", type)}
                className={cn(
                  "px-3.5 py-2 rounded-xl text-xs font-semibold transition-all border",
                  form.type === type
                    ? "bg-orange-600 text-white border-orange-500"
                    : "bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white hover:bg-zinc-800"
                )}
              >
                {type === "mcq" ? "MCQ" : "Written"}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-gray-300">Question</label>
            <textarea
              rows={4}
              placeholder="Type the question. Maths works with $...$, e.g. $x^2 + 1$"
              value={form.questionText}
              onChange={(e) => set("questionText", e.target.value)}
              className={area}
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-300">Picture (optional)</label>
            {imagePreview ? (
              <div className="relative w-fit">
                <img src={imagePreview} alt="Question" className="max-h-48 max-w-full object-contain rounded-lg border border-white/10" />
                <button onClick={clearImage} title="Remove picture" className="absolute -top-2 -right-2 p-1 rounded-full bg-zinc-800 border border-white/20 text-white hover:bg-red-600">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <label className="flex items-center gap-2 w-fit px-3.5 py-2 rounded-lg text-xs font-semibold border bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800 hover:text-white cursor-pointer">
                <ImagePlus className="h-4 w-4" /> Add a picture
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => pickImage(e.target.files?.[0])} />
              </label>
            )}
          </div>

          {form.type === "mcq" && (
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-300">Options (tap the letter of the correct one)</label>
              {form.options.map((option, i) => (
                <div key={i} className="flex items-center gap-3">
                  <button
                    onClick={() => set("correctOption", i)}
                    title="Mark as correct"
                    className={cn(
                      "h-8 w-8 shrink-0 rounded-full border text-xs font-bold transition-colors",
                      form.correctOption === i ? "bg-emerald-600 border-emerald-500 text-white" : "border-white/20 text-zinc-400 hover:border-emerald-500"
                    )}
                  >
                    {OPTION_LETTERS[i]}
                  </button>
                  <input value={option} onChange={(e) => setOption(i, e.target.value)} placeholder={`Option ${OPTION_LETTERS[i]}`} className={underline} />
                  {form.options.length > 2 && (
                    <button onClick={() => removeOption(i)} title="Remove option" className="p-1.5 text-zinc-500 hover:text-red-400">
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
              {form.options.length < MAX_OPTIONS && (
                <button onClick={() => set("options", [...form.options, ""])} className="flex items-center gap-1.5 text-xs font-semibold text-orange-400 hover:text-orange-300 pt-1">
                  <Plus className="h-3.5 w-3.5" /> Add option
                </button>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-gray-300">Solution (optional)</label>
            <textarea
              rows={4}
              placeholder="Explain the answer"
              value={form.solution}
              onChange={(e) => set("solution", e.target.value)}
              className={area}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-gray-300">YouTube video link</label>
            <input
              type="url"
              inputMode="url"
              placeholder="https://youtu.be/..."
              value={form.videoUrl}
              onChange={(e) => set("videoUrl", e.target.value)}
              className={underline}
            />
          </div>
        </div>

        <DialogFooter className="bg-transparent border-0 p-0 mt-2">
          <Button variant="ghost" size="lg" className="text-gray-300 hover:text-white" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button size="lg" className="bg-orange-600 hover:bg-orange-700 text-white" onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : editing ? "Save changes" : "Add question"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
