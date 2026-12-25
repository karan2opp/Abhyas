"use client";

import React, { useEffect, useState } from "react";
import { FileUp, ListTree, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/controls/button";
import { Card, CardContent } from "@/components/ui/display/card";
import { formatDate } from "@/lib/date";
import { deleteSyllabusService, getSyllabusService, type Syllabus, type SyllabusDraft } from "@/services/classroomSyllabus.service";
import { SyllabusEditor } from "./SyllabusEditor";
import { SyllabusSource } from "./SyllabusSource";

// A classroom's syllabus. The same screen for both sides: students read it; teachers and managers (canManage) also upload
// one, check what the AI read, and edit it.
export function SyllabusView({ classroomId, canManage }: { classroomId: string; canManage: boolean }) {
  const [syllabus, setSyllabus] = useState<Syllabus | null>(null);
  const [status, setStatus] = useState<"loading" | "failed" | "ready">("loading");
  // Teacher side: choosing a new PDF or text, or checking the list in `draft`.
  const [uploading, setUploading] = useState(false);
  const [draft, setDraft] = useState<{ values: SyllabusDraft; fromAi: boolean } | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    (async () => {
      setStatus("loading");
      try {
        const res = await getSyllabusService(classroomId);
        setSyllabus(res.data);
        setStatus("ready");
      } catch {
        setStatus("failed");
      }
    })();
  }, [classroomId]);

  const handleDelete = async () => {
    if (!confirm("Delete this syllabus? This cannot be undone. The classroom's questions stay, but without a module or topic.")) return;
    setDeleting(true);
    try {
      await deleteSyllabusService(classroomId);
      toast.success("Syllabus deleted");
      setSyllabus(null);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Could not delete the syllabus");
    } finally {
      setDeleting(false);
    }
  };

  if (status === "loading") return <div className="text-gray-400 text-center py-6 sm:py-8 md:py-10">Loading...</div>;
  // Kept apart from "no syllabus", so a teacher isn't asked to upload over one that only failed to load.
  if (status === "failed") return <div className="text-gray-400 text-center py-6 sm:py-8 md:py-10">Could not load the syllabus. Refresh the page to try again.</div>;

  const choosing = canManage && !draft && (uploading || !syllabus);

  const subtitle = draft?.fromAi ? "Check this list and fix anything that's wrong. Nothing is saved until you tap Save."
    : draft ? "Renaming a module or topic keeps its questions."
    : choosing ? "Add what this classroom studies. AI turns it into modules and topics for you to check."
    : syllabus ? `Updated ${formatDate(syllabus.updatedAt)}`
    : "What this classroom studies.";

  return (
    <div>
      <div className="mb-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold text-white">{draft?.fromAi ? "Check the syllabus" : draft ? "Edit syllabus" : "Syllabus"}</h2>
          <p className="text-gray-400 text-base mt-1">{subtitle}</p>
        </div>
        {canManage && syllabus && !draft && !uploading && (
          <div className="flex gap-3">
            <Button
              variant="outline"
              size="lg"
              title="Delete syllabus"
              aria-label="Delete syllabus"
              className="shrink-0 text-zinc-400 hover:text-red-400 hover:bg-red-500/10"
              onClick={handleDelete}
              disabled={deleting}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="lg" className="flex-1 sm:flex-none" onClick={() => setUploading(true)}>
              <FileUp className="mr-2 h-4 w-4" /> Replace
            </Button>
            <Button size="lg" className="flex-1 sm:flex-none bg-orange-600 hover:bg-orange-700 text-white" onClick={() => setDraft({ values: syllabus, fromAi: false })}>
              <Pencil className="mr-2 h-4 w-4" /> Edit
            </Button>
          </div>
        )}
      </div>

      {draft ? (
        <SyllabusEditor
          classroomId={classroomId}
          draft={draft.values}
          onSaved={(saved) => {
            setSyllabus(saved);
            setDraft(null);
            setUploading(false);
          }}
          onCancel={() => {
            if (draft.fromAi && !confirm("Discard this list? You would have to upload the syllabus again.")) return;
            setDraft(null);
          }}
        />
      ) : choosing ? (
        <SyllabusSource
          classroomId={classroomId}
          onRead={(values) => setDraft({ values, fromAi: true })}
          onCancel={syllabus ? () => setUploading(false) : undefined}
        />
      ) : syllabus ? (
        <div className="max-w-2xl">
          {syllabus.title && <h3 className="text-lg font-semibold text-white mb-2">{syllabus.title}</h3>}
          <ol className="divide-y divide-white/10">
            {syllabus.modules.map((module, i) => (
              <li key={module.id} className="py-5 flex gap-4">
                <span className="text-orange-400 font-bold tabular-nums w-5 shrink-0">{i + 1}</span>
                <div className="min-w-0 wrap-break-word">
                  <h4 className="text-white font-semibold">{module.name}</h4>
                  {module.topics.length > 0 && (
                    <ul className="mt-2 space-y-1.5 text-sm text-zinc-300 list-disc pl-4 marker:text-zinc-600">
                      {module.topics.map((topic) => <li key={topic.id}>{topic.name}</li>)}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <Card className="bg-[#0f0f11] border-white/5 py-6 sm:py-8 md:py-10 text-center">
          <CardContent>
            <ListTree className="h-8 w-8 text-gray-500 mx-auto mb-3" />
            <p className="text-gray-400">Your teacher hasn&apos;t added the syllabus yet.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
