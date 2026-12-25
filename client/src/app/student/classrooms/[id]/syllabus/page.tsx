"use client";

import { useParams } from "next/navigation";
import { SyllabusView } from "@/components/classroom/syllabus/SyllabusView";

export default function StudentClassroomSyllabusPage() {
  const params = useParams();
  return <SyllabusView classroomId={params.id as string} canManage={false} />;
}
