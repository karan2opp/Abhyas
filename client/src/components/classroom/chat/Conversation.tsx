"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, BookOpen, ClipboardList, Lightbulb } from "lucide-react";
import { toast } from "sonner";
import { ChatMarkdown } from "./ChatMarkdown";
import { OpenTestButton } from "./OpenTestButton";
import { PracticeTestForm } from "./PracticeTestForm";
import { useSmoothText } from "@/hooks/useSmoothText";
import { cn } from "@/lib/utils";
import { formatMarks } from "@/lib/formatMarks";
import { useAuthStore } from "@/store/authStore";
import { listChatMessagesService, sendChatMessageService, type ChatMessage, type StudyChat, type TestCard } from "@/services/studyChat.service";

// The chat text, message box and cards share this width.
const COLUMN = "mx-auto w-full max-w-3xl";

// Shown as cards on an empty chat. Tapping one sends its message.
const SUGGESTIONS = [
  { icon: ClipboardList, title: "Make a practice test", hint: "From your teachers' questions", message: "Make a practice test for me" },
  { icon: BookOpen, title: "Explain a topic", hint: "From your syllabus, in simple words", message: "Explain a topic from my syllabus in simple words" },
  { icon: Lightbulb, title: "Solve a problem", hint: "Step by step, with the working", message: "Help me solve a problem step by step" },
];

function PracticeTestCard({ card }: { card: TestCard }) {
  return (
    <div className="max-w-lg rounded-2xl border border-white/10 bg-[#0f0f11] p-4 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-white wrap-break-word">{card.title}</p>
        <p className="text-xs text-gray-400 mt-0.5">
          {card.progress === "done" ? `You got ${formatMarks(card.score ?? 0)} out of ${card.totalMarks}`
            : card.progress === "checking" ? "Your answers are being checked"
            : `${card.questionCount} question${card.questionCount === 1 ? "" : "s"}, ${card.totalMarks} mark${card.totalMarks === 1 ? "" : "s"}`}
        </p>
      </div>
      <OpenTestButton submissionId={card.submissionId} progress={card.progress} />
    </div>
  );
}

interface ConversationProps {
  classroomId: string;
  // null = a new chat, which is saved with its first reply. The page then passes the new id without starting this over.
  chatId: string | null;
  // A message and its reply were saved. `isOpen` is false when the student has gone to another chat meanwhile.
  onSaved: (chat: StudyChat, isOpen: boolean) => void;
  // The chat list or the exam lock may have changed.
  onStale: () => void;
}

// One chat: doubts in text, and practice tests made from the classroom's questions.
export function Conversation({ classroomId, chatId, onSaved, onStale }: ConversationProps) {
  const firstName = useAuthStore((state) => state.user?.name?.trim().split(/\s+/)[0]);
  const [messages, setMessages] = useState<ChatMessage[] | null>(chatId ? null : []);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const [text, setText] = useState("");
  // The message being answered, and its reply so far.
  const [sending, setSending] = useState<string | null>(null);
  const { text: reply, add: addToReply, clear: clearReply } = useSmoothText();

  const scroller = useRef<HTMLDivElement>(null);
  // Whether the page follows new text; off once the student scrolls up to read.
  const follow = useRef(true);
  // Height before older messages are added above, so what is being read stays in place.
  const heightBefore = useRef<number | null>(null);

  const isOpen = useRef(true);
  const openedWith = useRef(chatId);
  // The id a new chat got with its first reply. `chatId` follows a little later, and the student may already send more.
  const savedAs = useRef<string | null>(null);
  useEffect(() => {
    isOpen.current = true;
    if (openedWith.current) {
      listChatMessagesService(classroomId, openedWith.current).then((page) => {
        setMessages(page.messages);
        setHasMore(page.hasMore);
      }).catch((err) => setProblem(err.response?.data?.message || "Could not load the chat. Refresh the page to try again."));
    }
    return () => { isOpen.current = false; };
  }, [classroomId]);

  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    if (heightBefore.current !== null) {
      box.scrollTop += box.scrollHeight - heightBefore.current;
      heightBefore.current = null;
    } else if (follow.current) box.scrollTop = box.scrollHeight;
  }, [messages, sending, reply]);

  const loadEarlier = async () => {
    if (!chatId || !messages?.length) return;
    setLoadingMore(true);
    try {
      const earlier = await listChatMessagesService(classroomId, chatId, messages[0]!.seq);
      heightBefore.current = scroller.current?.scrollHeight ?? null;
      setMessages((list) => [...earlier.messages, ...(list ?? [])]);
      setHasMore(earlier.hasMore);
    } catch {
      toast.error("Could not load earlier messages");
    } finally {
      setLoadingMore(false);
    }
  };

  const send = async (value: string) => {
    const message = value.trim();
    if (!message || sending) return;
    follow.current = true;
    setText("");
    clearReply();
    setSending(message);
    try {
      const saved = await sendChatMessageService(classroomId, chatId ?? savedAs.current, message, {
        onText: addToReply,
        onReset: clearReply,
      });
      savedAs.current = saved.chat.id;
      setMessages((list) => [...(list ?? []), ...saved.messages]);
      onSaved(saved.chat, isOpen.current);
    } catch (err: any) {
      if (!isOpen.current) return;
      // Nothing was saved, so the message goes back into the box to send again.
      setText(message);
      toast.error(err.response?.data?.message || "Could not send your message. Please try again.");
      if (err.response?.status === 403) onStale();
    } finally {
      setSending(null);
      clearReply();
    }
  };

  const testCreated = (changed: ChatMessage) => {
    setMessages((list) => (list ?? []).map((m) => (m.id === changed.id ? changed : m)));
    // The test can give the chat its name.
    onStale();
  };

  if (problem) return <p className="text-gray-400 text-center py-10">{problem}</p>;
  if (!messages) return <p className="text-gray-400 text-center py-10">Loading...</p>;

  // Only the newest form can still be filled in.
  const lastCard = [...messages].reverse().find((m) => m.card);
  const isEmpty = messages.length === 0 && !sending;

  // The message box keeps its place in this list on both layouts, so it isn't rebuilt (and doesn't lose the keyboard) when the
  // first message moves it from the middle to the bottom.
  return (
    <div className={cn("h-full flex flex-col", isEmpty && "justify-center-safe")}>
      {isEmpty ? (
        <div className={cn(COLUMN, "pb-6 text-center")}>
          <h2 className="text-2xl sm:text-4xl font-bold text-white text-balance wrap-break-word">Hi{firstName && ` ${firstName}`}, what are we studying today?</h2>
          <p className="text-gray-400 text-sm mt-2">Ask a doubt or make a practice test. Only you can see your chats.</p>
        </div>
      ) : (
        <div
          ref={scroller}
          role="log"
          aria-label="Study chat"
          onScroll={(e) => {
            const box = e.currentTarget;
            follow.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
          }}
          className="flex-1 min-h-0 overflow-y-auto custom-scrollbar"
        >
          <div className={cn(COLUMN, "pb-6 space-y-6")}>
            {hasMore && (
              <div className="text-center">
                <button onClick={loadEarlier} disabled={loadingMore} className="py-2 text-sm font-semibold text-orange-400 hover:text-orange-300">
                  {loadingMore ? "Loading..." : "Show earlier messages"}
                </button>
              </div>
            )}

            {messages.map((message) => message.role === "user" ? (
              <UserBubble key={message.id} text={message.content} />
            ) : (
              <div key={message.id} className="space-y-3">
                <ChatMarkdown text={message.content} />
                {message.card?.kind === "test" && <PracticeTestCard card={message.card} />}
                {message.card?.kind === "test_form" && message.id === lastCard?.id && (
                  <PracticeTestForm classroomId={classroomId} messageId={message.id} draft={message.card.draft} onCreated={testCreated} />
                )}
              </div>
            ))}

            {sending && (
              <>
                <UserBubble text={sending} />
                {reply ? <ChatMarkdown text={reply} /> : <p className="text-sm text-gray-400 animate-pulse">Thinking...</p>}
              </>
            )}
          </div>
        </div>
      )}

      <div className={cn(COLUMN, "shrink-0")}>
        <div className="flex items-end gap-2 rounded-3xl border border-white/15 bg-[#0f0f11] p-2 pl-5 focus-within:border-orange-500 transition-colors">
          <textarea
            rows={1}
            aria-label="Your message"
            maxLength={4000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(text);
              }
            }}
            placeholder={isEmpty ? "Ask your doubt..." : "Reply..."}
            className={cn("field-sizing-content max-h-40 flex-1 min-w-0 py-2 px-0 resize-none bg-transparent border-0 text-base text-white placeholder:text-zinc-500 focus:outline-none custom-scrollbar", isEmpty && "min-h-20")}
          />
          <button
            onClick={() => send(text)}
            disabled={!text.trim() || !!sending}
            aria-label="Send"
            className="h-10 w-10 shrink-0 rounded-full flex items-center justify-center bg-orange-600 hover:bg-orange-700 text-white disabled:opacity-40"
          >
            <ArrowUp className="h-5 w-5" />
          </button>
        </div>
        {!isEmpty && <p className="pt-2 text-center text-xs text-zinc-500">AI can make mistakes. Check important answers with your teacher.</p>}
      </div>

      {isEmpty && (
        <div className={cn(COLUMN, "pt-4")}>
          <div className="grid gap-3 sm:grid-cols-3">
            {SUGGESTIONS.map(({ icon: Icon, title, hint, message }) => (
              <button
                key={title}
                onClick={() => send(message)}
                className="flex items-center gap-3 sm:flex-col sm:items-start rounded-2xl border border-white/10 bg-[#0f0f11] p-4 text-left hover:bg-[#18181b] hover:border-white/25 transition-colors"
              >
                <Icon className="h-5 w-5 shrink-0 text-orange-400" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-white">{title}</span>
                  <span className="block text-xs text-gray-400 mt-0.5">{hint}</span>
                </span>
              </button>
            ))}
          </div>
          <p className="pt-4 text-center text-xs text-zinc-500">AI can make mistakes. Check important answers with your teacher.</p>
        </div>
      )}
    </div>
  );
}

function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <p className="max-w-[85%] rounded-2xl bg-zinc-800 px-4 py-2.5 text-[15px] text-white whitespace-pre-wrap wrap-break-word">{text}</p>
    </div>
  );
}
