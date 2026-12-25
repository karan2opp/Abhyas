"use client";

import { SquarePen, Trash2 } from "lucide-react";
import { useStudyChats } from "./StudyChatsContext";
import { cn } from "@/lib/utils";

// The "New chat" button and the student's chats, in the classroom's sidebar while the study chat is open. `collapsed`: the sidebar
// shows only icons. `onChosen` closes the menu on phones.
export function ChatList({ collapsed, onChosen }: { collapsed?: boolean; onChosen?: () => void }) {
  const { chats, hasMore, loadingMore, lockedBy, openId, open, startNew, showMore, remove } = useStudyChats();
  if (!chats || lockedBy) return null;

  return (
    <section aria-label="Your chats" className="mt-3 pt-3 border-t border-white/10">
      <button
        onClick={() => { startNew(); onChosen?.(); }}
        title={collapsed ? "New chat" : undefined}
        aria-label="New chat"
        className={cn("w-full flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-semibold text-white hover:bg-white/5", collapsed && "justify-center")}
      >
        <SquarePen className="h-4 w-4 shrink-0 text-orange-400" /> {!collapsed && "New chat"}
      </button>

      {!collapsed && (
        <ul className="mt-1 space-y-0.5">
          {chats.map((chat) => (
            <li key={chat.id} className={cn("group flex items-center rounded-lg", chat.id === openId ? "bg-white/10" : "hover:bg-white/5")}>
              <button
                onClick={() => { open(chat.id); onChosen?.(); }}
                title={chat.title}
                aria-current={chat.id === openId || undefined}
                className={cn("flex-1 min-w-0 truncate pl-3 py-2.5 text-left text-sm", chat.id === openId ? "text-white" : "text-gray-300")}
              >
                {chat.title}
              </button>
              <button onClick={() => remove(chat)} aria-label={`Delete ${chat.title}`} title="Delete" className="shrink-0 p-2.5 text-gray-500 hover:text-red-400 focus-visible:opacity-100 lg:opacity-0 lg:group-hover:opacity-100">
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
          {hasMore && (
            <li>
              <button onClick={showMore} disabled={loadingMore} className="px-3 py-2.5 text-sm font-semibold text-orange-400 hover:text-orange-300">{loadingMore ? "Loading..." : "Show more"}</button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
