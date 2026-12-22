import api from "@/utils/axios";
import type { Page } from "@/lib/page";

export type SolvedFilter = "all" | "solved" | "unsolved";

// A classroom practice question as a list shows it: no answer (that comes from getQuestionSolutionService).
// The video link is shown openly.
export interface ClassroomQuestion {
  id: string;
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

export type QuestionList = Page<ClassroomQuestion> & {
  potd: ClassroomQuestion | null;
  counts: Record<SolvedFilter, number>;
};

export interface QuestionForm {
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

// One page of the questions, newest first, with today's Problem of the Day and the solved counts.
export const listClassroomQuestionsService = async (classroomId: string, page = 1, limit = 10, filter: SolvedFilter = "all") => {
  const res = await api.get(base(classroomId), { params: { page, limit, filter } });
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
