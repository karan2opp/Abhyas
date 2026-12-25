import api from "@/utils/axios";
import { streamPost, type ChatStreamHandlers } from "@/utils/streamPost";
import type { Page } from "@/lib/page";

export type TestType = "mcq" | "written" | "both";

export interface TestScope {
  moduleIds: string[];
  // Topics chosen one by one. A chosen module with none of its topics here counts whole.
  topicIds: string[];
}

// What the student has already chosen for a practice test; null = the form still has to ask.
export interface TestDraft {
  scope: TestScope | null;
  moduleIds: string[];
  type: TestType | null;
  mcqCount: number | null;
  writtenCount: number | null;
}

export interface TestFormCard {
  kind: "test_form";
  draft: TestDraft;
}

export type TestProgress = "new" | "started" | "checking" | "done";

// A test the student made for themselves.
export interface PracticeTest {
  id: string;
  title: string;
  progress: TestProgress;
  score: number | null;
  totalMarks: number;
  submittedAt: string | null;
  createdAt: string;
}

export interface TestCard {
  kind: "test";
  submissionId: string;
  title: string;
  questionCount: number;
  totalMarks: number;
  progress: TestProgress;
  score: number | null;
}

export interface ChatMessage {
  id: string;
  // Position in the chat; asks for the messages above this one.
  seq: number;
  role: "user" | "assistant";
  content: string;
  card: TestFormCard | TestCard | null;
  createdAt: string;
}

export interface StudyChat {
  id: string;
  title: string;
}

export interface QuestionAmount {
  mcq: number;
  written: number;
}

export type TestModule = QuestionAmount & { id: string; name: string; topics: (QuestionAmount & { id: string; name: string })[] };

export type TestOptions = QuestionAmount & { modules: TestModule[] };

const base = (classroomId: string) => `/classrooms/${classroomId}/chat`;

// One page of the student's chats, the last used first. `lockedBy` names the exam being taken, during which the chats are closed.
export const listStudyChatsService = async (classroomId: string, page: number, limit: number): Promise<Page<StudyChat> & { lockedBy: string | null }> => {
  const res = await api.get(base(classroomId), { params: { page, limit } });
  return res.data.data;
};

export const deleteStudyChatService = async (classroomId: string, chatId: string): Promise<void> => {
  await api.delete(`${base(classroomId)}/${chatId}`);
};

// The latest messages of a chat, oldest first; with `before`, the ones above that message.
export const listChatMessagesService = async (classroomId: string, chatId: string, before?: number): Promise<{ messages: ChatMessage[]; hasMore: boolean }> => {
  const res = await api.get(`${base(classroomId)}/${chatId}`, { params: { before } });
  return res.data.data;
};

// Sends a message and resolves with it and its reply as saved. Without a chatId it starts a new chat. `stream` receives the reply
// while it is being written.
export const sendChatMessageService = async (classroomId: string, chatId: string | null, message: string, stream?: ChatStreamHandlers): Promise<{ chat: StudyChat; messages: ChatMessage[] }> =>
  streamPost(base(classroomId), { message, chatId: chatId ?? undefined }, stream);

// One page of the practice tests the student made in this classroom, the latest first.
export const listPracticeTestsService = async (classroomId: string, page: number, limit: number): Promise<Page<PracticeTest>> => {
  const res = await api.get(`${base(classroomId)}/tests`, { params: { page, limit } });
  return res.data.data;
};

export const getTestOptionsService = async (classroomId: string): Promise<TestOptions> => {
  const res = await api.get(`${base(classroomId)}/test-options`);
  return res.data.data;
};

// Makes the test the form of `messageId` asked about; resolves with that message, now showing the test.
export const createPracticeTestService = async (classroomId: string, data: { messageId: string; mcqCount: number; writtenCount: number } & TestScope): Promise<ChatMessage> => {
  const res = await api.post(`${base(classroomId)}/tests`, data);
  return res.data.data;
};
