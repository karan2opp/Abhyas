"use client";

import { useParams } from "next/navigation";
import { QuestionsView } from "@/components/classroom/questions/QuestionsView";

export default function TeacherClassroomQuestionsPage() {
  const params = useParams();
  return <QuestionsView classroomId={params.id as string} canManage />;
}
