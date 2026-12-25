import api from "@/utils/axios";
import type { Page } from "@/lib/page";

export type SolvedFilter = "all" | "solved" | "unsolved";

// A classroom practice question as a list shows it: no answer (that comes from getQuestionSolutionService).
// The video link is shown openly.
export interface ClassroomQuestion {
  id: string;
  // Its number in the classroom, from 1; stays the same when other questions are deleted.
  number: number;
  // Its place in the syllabus; null when it has none.
  moduleId: string | null;
  moduleName: string | null;
  topicId: string | null;
  topicName: string | null;
  type: "mcq" | "descriptive";
  questionText: string;
  imageUrl: string | null;
  options: string[];
  videoUrl: string;
  createdAt: string;
  solved: boolean;
}

export interface QuestionSolution {
  correctOption: number | null;
  solution: string;
}

export interface QuestionCounts {
  total: number;
  // By the person looking.
  solved: number;
}

export type QuestionModule = QuestionCounts & {
  id: string;
  name: string;
  topics: (QuestionCounts & { id: string; name: string })[];
  withoutTopic: QuestionCounts;
};

export type QuestionsOverview = QuestionCounts & {
  potd: ClassroomQuestion | null;
  // The syllabus's modules; empty when the classroom has no syllabus.
  modules: QuestionModule[];
  withoutModule: QuestionCounts;
};

export interface QuestionScope {
  filter?: SolvedFilter;
  // "none" for the questions without a module, or without a topic.
  moduleId?: string;
  topicId?: string;
  // Only the question with this number.
  number?: number;
}

export interface QuestionForm {
  moduleId: string;
  topicId: string;
  type: "mcq" | "descriptive";
  questionText: string;
  options: string[];
  correctOption: number | null;
  solution: string;
  videoUrl: string;
  image: File | null;
  removeImage: boolean;
}

const base = (classroomId: string) => `/classrooms/${classroomId}/questions`;

// Sent as multipart because it can carry a picture.
const toFormData = (form: QuestionForm) => {
  const data = new FormData();
  data.append("moduleId", form.moduleId);
  data.append("topicId", form.topicId);
  data.append("type", form.type);
  data.append("questionText", form.questionText);
  data.append("solution", form.solution);
  data.append("videoUrl", form.videoUrl);
  if (form.type === "mcq") {
    data.append("options", JSON.stringify(form.options));
    if (form.correctOption !== null) data.append("correctOption", String(form.correctOption));
  }
  if (form.image) data.append("image", form.image);
  if (form.removeImage) data.append("removeImage", "true");
  return data;
};

// Today's Problem of the Day, and the modules with how many questions each has.
export const getQuestionsOverviewService = async (classroomId: string): Promise<{ data: QuestionsOverview }> => {
  const res = await api.get(`${base(classroomId)}/overview`);
  return res.data;
};

// One page of the questions, Q1 first.
export const listClassroomQuestionsService = async (classroomId: string, page = 1, limit = 10, scope: QuestionScope = {}): Promise<{ data: Page<ClassroomQuestion> }> => {
  const res = await api.get(base(classroomId), { params: { page, limit, ...scope } });
  return res.data;
};

export const createClassroomQuestionService = async (classroomId: string, form: QuestionForm) => {
  const res = await api.post(base(classroomId), toFormData(form));
  return res.data;
};

export const updateClassroomQuestionService = async (classroomId: string, questionId: string, form: QuestionForm) => {
  const res = await api.patch(`${base(classroomId)}/${questionId}`, toFormData(form));
  return res.data;
};

export const deleteClassroomQuestionService = async (classroomId: string, questionId: string) => {
  const res = await api.delete(`${base(classroomId)}/${questionId}`);
  return res.data;
};

export const getQuestionSolutionService = async (classroomId: string, questionId: string) => {
  const res = await api.get(`${base(classroomId)}/${questionId}/solution`);
  return res.data;
};

export const setQuestionSolvedService = async (classroomId: string, questionId: string, solved: boolean) => {
  const res = await api.put(`${base(classroomId)}/${questionId}/solved`, { solved });
  return res.data;
};
