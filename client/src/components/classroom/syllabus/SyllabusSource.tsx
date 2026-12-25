"use client";

import React, { useState } from "react";
import { FileUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/controls/button";
import { readSyllabusService, type SyllabusDraft } from "@/services/classroomSyllabus.service";

const MAX_PDF_BYTES = 10 * 1024 * 1024;

interface SyllabusSourceProps {
  classroomId: string;
  onRead: (draft: SyllabusDraft) => void;
  // Shown when there is already a syllabus to go back to.
  onCancel?: () => void;
}

// Where a syllabus comes from: a PDF or pasted text. AI turns it into a draft the teacher checks next.
export function SyllabusSource({ classroomId, onRead, onCancel }: SyllabusSourceProps) {
  const [text, setText] = useState("");
  const [reading, setReading] = useState(false);

  const read = async (source: { file: File } | { text: string }) => {
    setReading(true);
    try {
      const res = await readSyllabusService(classroomId, source);
      onRead(res.data);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Could not read the syllabus");
      setReading(false);
    }
  };

  const pickFile = (file: File | undefined) => {
    if (!file) return;
    if (file.type !== "application/pdf") return toast.error("Choose a PDF file");
    if (file.size > MAX_PDF_BYTES) return toast.error("The PDF must be under 10 MB");
    read({ file });
  };

  if (reading) {
    return (
      <div className="py-16 text-center" role="status">
        <Loader2 className="h-7 w-7 mx-auto mb-3 animate-spin text-orange-400" />
        <p className="text-white font-medium">Reading the syllabus...</p>
        <p className="text-sm text-gray-400 mt-1">This can take up to a minute.</p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <label className="flex flex-col items-center gap-2 px-4 py-10 rounded-xl border border-dashed border-white/20 text-center cursor-pointer hover:border-orange-500 transition-colors">
        <FileUp className="h-7 w-7 text-orange-400" />
        <span className="text-white font-medium">Upload the syllabus PDF</span>
        <span className="text-sm text-gray-400">Up to 20 pages. Scanned pages can&apos;t be read.</span>
        <input
          type="file"
          accept="application/pdf"
          className="hidden"
          onChange={(e) => {
            pickFile(e.target.files?.[0]);
            // So choosing the same file again after an error still counts as a change.
            e.target.value = "";
          }}
        />
      </label>

      <div className="space-y-2">
        <label htmlFor="syllabus-text" className="text-sm font-medium text-gray-300">Or paste it as text</label>
        <textarea
          id="syllabus-text"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"Module 1: Algebra\nPolynomials, Quadratic equations"}
          className="w-full bg-[#18181b] border border-white/10 rounded-xl px-4 py-3 text-white placeholder:text-gray-500 focus:outline-none focus:ring-1 focus:ring-white/30 transition-all text-sm resize-y"
        />
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
        {onCancel && (
          <Button variant="ghost" size="lg" className="text-gray-300 hover:text-white" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button size="lg" className="bg-orange-600 hover:bg-orange-700 text-white" disabled={!text.trim()} onClick={() => read({ text: text.trim() })}>
          Read this text
        </Button>
      </div>
    </div>
  );
}
