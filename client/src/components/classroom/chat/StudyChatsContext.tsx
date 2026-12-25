"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { deleteStudyChatService, listStudyChatsService, type StudyChat } from "@/services/studyChat.service";

const PAGE_SIZE = 20;
const NEW = "new";

interface StudyChats {
  // null while loading. The last used chat is first.
  chats: StudyChat[] | null;
  hasMore: boolean;
  loadingMore: boolean;
  // The exam being taken right now: the chats are closed until it is submitted.
  lockedBy: string | null;
  failed: boolean;
  // The chat on screen; null = a new one.
  openId: string | null;
  // Changes when another conversation has to be shown, and not when a new chat gets its id.
  conversationKey: string;
  open: (id: string) => void;
  startNew: () => void;
  showMore: () => void;
  remove: (chat: StudyChat) => void;
  reload: () => void;
  saved: (chat: StudyChat, isOpen: boolean) => void;
}

const StudyChatsContext = createContext<StudyChats | null>(null);

export const useStudyChats = () => {
  const value = useContext(StudyChatsContext);
  if (!value) throw new Error("useStudyChats must be used inside StudyChatsProvider");
  return value;
};

// `first` on top, then the rest of `others`.
const withoutRepeats = (first: StudyChat[], others: StudyChat[]) => [...first, ...others.filter((chat) => !first.some((c) => c.id === chat.id))];

// A student's chats in a classroom, shared by the sidebar (the list) and the page (the open chat). `active` = the study chat is on
// screen; nothing is loaded otherwise. The open chat is in the address (?chat=ID, or ?chat=new), so going back from a practice
// test returns to it.
export function StudyChatsProvider({ classroomId, active, children }: { classroomId: string; active: boolean; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const inAddress = useSearchParams().get("chat");

  const [chats, setChats] = useState<StudyChat[] | null>(null);
  const [total, setTotal] = useState(0);
  const [lockedBy, setLockedBy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // The new chat on screen: its number, and its id once it is saved.
  const [draft, setDraft] = useState<{ number: number; savedAs: string | null }>({ number: 1, savedAs: null });

  const reload = useCallback(async () => {
    try {
      const page = await listStudyChatsService(classroomId, 1, PAGE_SIZE);
      setChats((list) => withoutRepeats(page.data, list ?? []));
      setTotal(page.total);
      setLockedBy(page.lockedBy);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [classroomId]);

  useEffect(() => {
    if (!active) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
    return () => setChats(null);
  }, [active, reload]);

  // Opened without saying which chat: continue the last one.
  const wanted = inAddress ?? chats?.[0]?.id ?? NEW;
  const openId = wanted === NEW ? null : wanted;
  useEffect(() => {
    if (active && chats && !lockedBy && !inAddress) router.replace(`${pathname}?chat=${wanted}`);
  }, [active, chats, lockedBy, inAddress, wanted, pathname, router]);

  const open = (id: string) => {
    if (id !== inAddress) router.push(`${pathname}?chat=${id}`);
  };

  const startNew = () => {
    setDraft(({ number }) => ({ number: number + 1, savedAs: null }));
    open(NEW);
  };

  const saved = (chat: StudyChat, isOpen: boolean) => {
    if (!chats?.some((c) => c.id === chat.id)) setTotal((n) => n + 1);
    setChats((list) => withoutRepeats([chat], list ?? []));
    if (isOpen && !openId) {
      setDraft(({ number }) => ({ number, savedAs: chat.id }));
      router.replace(`${pathname}?chat=${chat.id}`);
    }
  };

  const showMore = async () => {
    setLoadingMore(true);
    try {
      const page = await listStudyChatsService(classroomId, Math.floor((chats ?? []).length / PAGE_SIZE) + 1, PAGE_SIZE);
      setChats((list) => withoutRepeats(list ?? [], page.data));
      setTotal(page.total);
    } catch {
      toast.error("Could not load more chats");
    } finally {
      setLoadingMore(false);
    }
  };

  const remove = async (chat: StudyChat) => {
    if (!confirm(`Delete "${chat.title}"? This cannot be undone. Practice tests you made in it stay in your results.`)) return;
    try {
      await deleteStudyChatService(classroomId, chat.id);
      setChats((list) => (list ?? []).filter((c) => c.id !== chat.id));
      setTotal((n) => n - 1);
      if (chat.id === openId) startNew();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Could not delete the chat");
    }
  };

  const conversationKey = !openId || openId === draft.savedAs ? `${NEW}-${draft.number}` : openId;

  return (
    <StudyChatsContext.Provider value={{ chats, hasMore: (chats?.length ?? 0) < total, loadingMore, lockedBy, failed, openId, conversationKey, open, startNew, showMore, remove, reload, saved }}>
      {children}
    </StudyChatsContext.Provider>
  );
}
