"use client";

import React, { useRef, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/controls/button";
import { saveSyllabusService, type Syllabus, type SyllabusDraft } from "@/services/classroomSyllabus.service";

interface SyllabusEditorProps {
  classroomId: string;
  draft: SyllabusDraft;
  onSaved: (syllabus: Syllabus) => void;
  onCancel: () => void;
}

// `key` keeps each field its own while others are added or removed; `id` is the saved module's or topic's.
type TopicField = { key: number; id?: string; name: string };
type ModuleField = { key: number; id?: string; name: string; topics: TopicField[] };

const underline = "w-full py-2.5 text-white border-b transition-colors placeholder:text-zinc-500 rounded-none border-0 border-white/20 bg-transparent px-0 focus:border-orange-500 focus:outline-none focus:ring-0";

// The modules and topics as an editable list. Used to check what the AI read and to edit a saved syllabus.
export function SyllabusEditor({ classroomId, draft, onSaved, onCancel }: SyllabusEditorProps) {
  const [title, setTitle] = useState(draft.title);
  const [modules, setModules] = useState<ModuleField[]>(() => {
    let key = 0;
    return draft.modules.map((module) => ({ ...module, key: key++, topics: module.topics.map((topic) => ({ ...topic, key: key++ })) }));
  });
  const nextKey = useRef(draft.modules.reduce((total, module) => total + 1 + module.topics.length, 0));
  // The field that was just added, so the cursor goes there.
  const [focusKey, setFocusKey] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const changeModule = (key: number, change: (module: ModuleField) => ModuleField) =>
    setModules((list) => list.map((module) => (module.key === key ? change(module) : module)));

  const addModule = () => {
    const key = nextKey.current++;
    setModules((list) => [...list, { key, name: "", topics: [] }]);
    setFocusKey(key);
  };

  const setTopics = (moduleKey: number, change: (topics: TopicField[]) => TopicField[]) =>
    changeModule(moduleKey, (module) => ({ ...module, topics: change(module.topics) }));

  // Adds topics after the one with key `after`, or at the end.
  const addTopics = (moduleKey: number, names: string[], after?: number) => {
    const added = names.map((name) => ({ key: nextKey.current++, name }));
    setTopics(moduleKey, (topics) => {
      const at = after === undefined ? topics.length : topics.findIndex((topic) => topic.key === after) + 1;
      return [...topics.slice(0, at), ...added, ...topics.slice(at)];
    });
    setFocusKey(added[added.length - 1].key);
  };

  const changeTopic = (moduleKey: number, topicKey: number, value: string) => {
    // Several lines pasted into one topic become several topics.
    const [first, ...rest] = value.split("\n");
    setTopics(moduleKey, (topics) => topics.map((topic) => (topic.key === topicKey ? { ...topic, name: first } : topic)));
    const others = rest.map((line) => line.trim()).filter(Boolean);
    if (others.length > 0) addTopics(moduleKey, others, topicKey);
  };

  const removeTopic = (moduleKey: number, topicKey: number) => setTopics(moduleKey, (topics) => topics.filter((topic) => topic.key !== topicKey));

  const handleSave = async () => {
    if (modules.length === 0) return toast.error("Add at least one module");
    if (modules.some((module) => !module.name.trim())) return toast.error("Every module needs a name");
    const values: SyllabusDraft = {
      title: title.trim(),
      modules: modules.map(({ id, name, topics }) => ({
        id,
        name: name.trim(),
        topics: topics.filter((topic) => topic.name.trim()).map((topic) => ({ id: topic.id, name: topic.name.trim() })),
      })),
    };
    setSaving(true);
    try {
      let res;
      try {
        res = await saveSyllabusService(classroomId, values);
      } catch (err: any) {
        // A module or topic with questions was removed: ask first.
        if (err.response?.status !== 409 || !confirm(`${err.response.data.message}\n\nSave anyway?`)) throw err;
        res = await saveSyllabusService(classroomId, values, true);
      }
      toast.success("Syllabus saved");
      onSaved(res.data);
    } catch (err: any) {
      if (err.response?.status !== 409) toast.error(err.response?.data?.message || "Could not save the syllabus");
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-8">
      <div>
        <label htmlFor="syllabus-title" className="text-sm font-medium text-gray-400">Course name</label>
        <input id="syllabus-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Class 10 Maths" className={`${underline} text-lg font-semibold`} />
      </div>

      {modules.map((module, i) => (
        <div key={module.key}>
          <div className="flex items-end gap-2">
            <div className="flex-1 min-w-0">
              <label htmlFor={`module-${module.key}`} className="text-sm font-medium text-gray-400">Module {i + 1}</label>
              {/* A textarea only so a long name wraps, as below. */}
              <textarea
                rows={1}
                id={`module-${module.key}`}
                autoFocus={module.key === focusKey}
                value={module.name}
                onChange={(e) => changeModule(module.key, (m) => ({ ...m, name: e.target.value.replace(/\s*\n\s*/g, " ") }))}
                placeholder="Module name"
                className={`${underline} block field-sizing-content resize-none font-semibold`}
              />
            </div>
            <button
              onClick={() => setModules((list) => list.filter((m) => m.key !== module.key))}
              title={`Remove module ${i + 1}`}
              className="p-2.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 shrink-0"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>

          <ul className="mt-2">
            {module.topics.map((topic, j) => (
              <li key={topic.key} className="flex items-start gap-2 border-b border-white/5 focus-within:border-orange-500 transition-colors">
                {/* A textarea only so a long topic wraps; Enter starts the next topic. */}
                <textarea
                  rows={1}
                  aria-label={`Module ${i + 1}, topic ${j + 1}`}
                  autoFocus={topic.key === focusKey}
                  value={topic.name}
                  onChange={(e) => changeTopic(module.key, topic.key, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      if (topic.name.trim()) addTopics(module.key, [""], topic.key);
                    }
                  }}
                  placeholder="Topic"
                  className="field-sizing-content flex-1 min-w-0 py-2.5 bg-transparent border-0 px-0 text-base sm:text-sm text-zinc-200 placeholder:text-zinc-500 focus:outline-none resize-none"
                />
                <button
                  onClick={() => removeTopic(module.key, topic.key)}
                  title="Remove topic"
                  className="p-2.5 rounded-lg text-zinc-500 hover:text-red-400 shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
          <button onClick={() => addTopics(module.key, [""])} className="flex items-center gap-1.5 py-2.5 text-xs font-semibold text-orange-400 hover:text-orange-300">
            <Plus className="h-3.5 w-3.5" /> Add topic
          </button>
          {!module.topics.some((topic) => topic.name.trim()) && (
            <p className="text-xs text-amber-400">No topics yet. Add some so students know what this module covers.</p>
          )}
        </div>
      ))}

      <button onClick={addModule} className="flex items-center gap-1.5 py-2 text-sm font-semibold text-orange-400 hover:text-orange-300">
        <Plus className="h-4 w-4" /> Add module
      </button>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-2">
        <Button variant="ghost" size="lg" className="text-gray-300 hover:text-white" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button size="lg" className="bg-orange-600 hover:bg-orange-700 text-white" onClick={handleSave} disabled={saving}>
          {saving ? "Saving..." : "Save syllabus"}
        </Button>
      </div>
    </div>
  );
}
