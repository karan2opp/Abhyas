import api from "@/utils/axios";

// `id` is there once a module or topic is saved. Sending it back with a new name renames it; its questions stay with it.
export interface SyllabusTopic {
  id?: string;
  name: string;
}

export interface SyllabusModule {
  id?: string;
  name: string;
  topics: SyllabusTopic[];
}

export interface SyllabusDraft {
  title: string;
  modules: SyllabusModule[];
}

export type Syllabus = SyllabusDraft & { updatedAt: string };

const base = (classroomId: string) => `/classrooms/${classroomId}/syllabus`;

// The saved syllabus; `data` is null when the classroom has none yet.
export const getSyllabusService = async (classroomId: string) => {
  const res = await api.get(base(classroomId));
  return res.data;
};

// AI reads a PDF or pasted text into modules and topics. A draft to check: nothing is saved.
export const readSyllabusService = async (classroomId: string, source: { file: File } | { text: string }) => {
  const data = new FormData();
  if ("file" in source) data.append("file", source.file);
  else data.append("text", source.text);
  const res = await api.post(`${base(classroomId)}/read`, data);
  return res.data;
};

// Refused with status 409 when it removes a module or topic that has questions, unless `confirmRemoval` is true.
export const saveSyllabusService = async (classroomId: string, draft: SyllabusDraft, confirmRemoval = false) => {
  const res = await api.put(base(classroomId), { ...draft, confirmRemoval });
  return res.data;
};

export const deleteSyllabusService = async (classroomId: string) => {
  const res = await api.delete(base(classroomId));
  return res.data;
};
