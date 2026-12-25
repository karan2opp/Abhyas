"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ExamPreviewFrame } from "@/components/exam/ExamPreviewFrame";
import { TestTakingScreen, flattenExamSections } from "@/components/exam/TestTakingScreen";
import { getClosedExamService } from "../../../../student.service";

type ClosedExam = { title: string; groupId: string | null; endTime: string; sections: any[]; correctOptionIds: string[] };

const NO_ANSWERS = {};
const doNothing = async () => {};

// An exam that is over, on the same screen it was taken on. It is only to read: nothing can be answered, saved or submitted.
// The correct options of MCQs are marked.
export default function ClosedExamPage() {
  const { id: classroomId, examId } = useParams() as { id: string; examId: string };
  const router = useRouter();
  const [exam, setExam] = useState<ClosedExam | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    getClosedExamService(examId)
      .then((res) => setExam(res.data))
      .catch((err) => setProblem(err.response?.data?.message || "The questions could not be loaded. Refresh the page to try again."));
  }, [examId]);

  const questions = useMemo(() => flattenExamSections(exam?.sections), [exam]);

  if (!exam) return <p className="py-10 text-center text-gray-400">{problem ?? "Loading..."}</p>;
  if (questions.length === 0) return <p className="py-10 text-center text-gray-400">This exam has no questions.</p>;

  const list = `/student/classrooms/${classroomId}${exam.groupId ? `/groups/${exam.groupId}` : ""}/exams`;
  return (
    <ExamPreviewFrame title="This exam is over" note="You can see its questions and the correct options, but not answer or submit them." onExit={() => router.push(list)}>
      <TestTakingScreen
        preview
        skipInstructions
        kind="exam"
        title={exam.title}
        storageId={`closed:${examId}`}
        questions={questions}
        sectionTitles={exam.sections.map((section) => section.title)}
        initialAnswers={NO_ANSWERS}
        initialTextAnswers={NO_ANSWERS}
        clock={{ kind: "closed", endedAt: exam.endTime }}
        correctOptionIds={exam.correctOptionIds}
        instructionStats={[]}
        saveAnswer={doNothing}
        submit={doNothing}
        onSubmitted={doNothing}
      />
    </ExamPreviewFrame>
  );
}
