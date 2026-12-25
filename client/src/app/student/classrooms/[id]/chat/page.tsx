"use client";

import { useParams } from "next/navigation";
import { StudyChat } from "@/components/classroom/chat/StudyChat";

export default function StudentClassroomChatPage() {
  const params = useParams();
  return <StudyChat classroomId={params.id as string} />;
}
