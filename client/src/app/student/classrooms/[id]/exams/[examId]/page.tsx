"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { OptionValue, QuestionText } from "@/components/exam/QuestionContentBlocks";
import { flattenExamSections } from "@/components/exam/TestTakingScreen";
import { formatDateTime } from "@/lib/date";
import { getClosedExamService } from "../../../../student.service";

type ClosedExam = { title: string; groupId: string | null; endTime: string; totalMarks: number; sections: any[] };

// The questions of an exam that is over, only to read: there is nothing to answer or submit, and the answers aren't shown.
export default function ClosedExamPage() {
  const { id: classroomId, examId } = useParams() as { id: string; examId: string };
  const [exam, setExam] = useState<ClosedExam | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    getClosedExamService(examId)
      .then((res) => setExam(res.data))
      .catch((err) => setProblem(err.response?.data?.message || "The questions could not be loaded. Refresh the page to try again."));
  }, [examId]);

  const questions = useMemo(() => flattenExamSections(exam?.sections), [exam]);
  const hasSections = (exam?.sections.length ?? 0) > 1;
  const base = `/student/classrooms/${classroomId}`;

  return (
    <div className="max-w-3xl">
      <Link href={exam?.groupId ? `${base}/groups/${exam.groupId}/exams` : `${base}/exams`} className="inline-flex items-center gap-2 text-gray-400 hover:text-white text-sm mb-5 transition-colors">
        <ArrowLeft className="h-4 w-4" /> Back to exams
      </Link>

      {!exam ? (
        <p className="py-10 text-center text-gray-400">{problem ?? "Loading..."}</p>
      ) : (
        <>
          <h2 className="text-2xl font-bold text-white wrap-break-word">{exam.title}</h2>
          <p className="text-gray-400 text-sm sm:text-base mt-1">
            This exam closed on {formatDateTime(exam.endTime)}. You can read its {questions.length} question{questions.length === 1 ? "" : "s"} ({exam.totalMarks} marks), but not answer them.
          </p>

          <ol className="mt-6 divide-y divide-white/10 border-y border-white/10">
            {questions.map((q, i) => (
              <li key={q.id} className="py-5">
                {hasSections && q.sectionTitle !== questions[i - 1]?.sectionTitle && (
                  <h3 className="mb-4 text-xs font-semibold uppercase tracking-wider text-orange-400">{q.sectionTitle}</h3>
                )}
                <div className="flex items-start justify-between gap-4">
                  <QuestionText label={`Q${q.globalIndex + 1}.`} description={q.description} blocks={q.contentBlocks} className="text-white text-sm sm:text-base leading-relaxed" />
                  <span className="shrink-0 text-xs text-gray-400 pt-1">{q.marks} mark{q.marks === 1 ? "" : "s"}</span>
                </div>
                {q.images?.[0]?.url && <img src={q.images[0].url} alt="Question figure" className="mt-3 max-h-64 max-w-full object-contain rounded-lg" />}
                {q.options.length > 0 && (
                  <ul className="mt-3 space-y-2">
                    {q.options.map((option, n) => (
                      <li key={option.id} className="flex gap-3 text-sm sm:text-base text-gray-300">
                        <span className="shrink-0 text-gray-500">{String.fromCharCode(65 + n)}.</span>
                        <div className="min-w-0 wrap-break-word"><OptionValue value={option.value} isCode={option.isCode} size="compact" /></div>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
