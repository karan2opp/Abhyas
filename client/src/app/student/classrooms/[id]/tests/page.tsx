"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Pagination } from "@/components/common/Pagination";
import { OpenTestButton } from "@/components/classroom/chat/OpenTestButton";
import { listPracticeTestsService, type PracticeTest } from "@/services/studyChat.service";
import { pageCount, type Page } from "@/lib/page";
import { formatDateTime } from "@/lib/date";
import { formatMarks } from "@/lib/formatMarks";

const PAGE_SIZE = 10;

const describe = (test: PracticeTest) => {
  if (test.progress === "done") return `You got ${formatMarks(test.score)} out of ${test.totalMarks}. Submitted ${formatDateTime(test.submittedAt ?? test.createdAt)}`;
  if (test.progress === "checking") return "Your answers are being checked";
  return `${test.progress === "started" ? "Not submitted yet" : "Not started yet"}. Made ${formatDateTime(test.createdAt)}`;
};

// The tests a student made for themselves in the study chat.
export default function PracticeTestsPage() {
  const classroomId = useParams().id as string;
  const [page, setPage] = useState(1);
  const [tests, setTests] = useState<Page<PracticeTest> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    listPracticeTestsService(classroomId, page, PAGE_SIZE)
      .then((result) => current && (setTests(result), setFailed(false)))
      .catch(() => {
        if (!current) return;
        setFailed(true);
        toast.error("Could not load your practice tests");
      });
    return () => {
      current = false;
    };
  }, [classroomId, page]);

  return (
    <div className="max-w-4xl">
      <div className="mb-4 sm:mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold text-white">Practice tests{tests ? ` (${tests.total})` : ""}</h2>
          <p className="text-gray-400 text-sm sm:text-base mt-1">Tests you made for yourself. Only you can see them.</p>
        </div>
        <Link
          href={`/student/classrooms/${classroomId}/chat?chat=new`}
          className="shrink-0 px-4 py-2.5 rounded-lg text-sm font-semibold text-white border border-white/15 hover:bg-white/5"
        >
          Make a new test
        </Link>
      </div>

      {!tests ? (
        <p className="py-10 text-center text-gray-400">{failed ? "Your practice tests could not be loaded. Refresh the page to try again." : "Loading..."}</p>
      ) : tests.total === 0 ? (
        <p className="py-10 text-center text-gray-400">You have not made any practice tests yet. Ask for one in the study chat.</p>
      ) : (
        <ul className="divide-y divide-white/10 border-y border-white/10">
          {tests.data.map((test) => (
            <li key={test.id} className="py-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm sm:text-base font-semibold text-white wrap-break-word">{test.title}</p>
                <p className="text-xs sm:text-sm text-gray-400 mt-1">{describe(test)}</p>
              </div>
              <OpenTestButton submissionId={test.id} progress={test.progress} />
            </li>
          ))}
        </ul>
      )}

      {tests && <Pagination page={page} totalPages={pageCount(tests.total, PAGE_SIZE)} onPageChange={setPage} />}
    </div>
  );
}
