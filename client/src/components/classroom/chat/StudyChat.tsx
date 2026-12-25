"use client";

import { Lock } from "lucide-react";
import { Conversation } from "./Conversation";
import { useStudyChats } from "./StudyChatsContext";

// A student's private chat with the study helper of a classroom. The list of chats is in the sidebar (ChatList).
export function StudyChat({ classroomId }: { classroomId: string }) {
  const { chats, lockedBy, failed, openId, conversationKey, saved, reload } = useStudyChats();

  if (failed) return <p className="text-gray-400 text-center py-10">Could not load your chats. Refresh the page to try again.</p>;
  if (!chats) return <p className="text-gray-400 text-center py-10">Loading...</p>;

  if (lockedBy) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center px-4">
        <Lock className="h-8 w-8 text-zinc-500 mb-3" />
        <p className="font-semibold text-white">The study chat is closed during your exam</p>
        <p className="text-sm text-gray-400 mt-1 max-w-sm">You are taking &quot;{lockedBy}&quot;. The chat opens again when you submit it or its time is over.</p>
      </div>
    );
  }

  return <Conversation key={conversationKey} classroomId={classroomId} chatId={openId} onSaved={saved} onStale={reload} />;
}
