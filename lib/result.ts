import type { MeetingResult, Task } from "./types.ts";

export function parseTime(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{1,3}(:\d{1,2}){1,2}$/.test(value.trim())) return null;
  return value.trim().split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  return `${h ? `${h}:` : ""}${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
}

/** Splits long audio into equal parts, so the last part is never a few stray seconds. */
export function planChunks(duration: number, chunkSeconds: number): number[] {
  const count = Math.max(1, Math.ceil(duration / (chunkSeconds * 1.1)));
  return Array.from({ length: count }, (_, i) => Math.round((duration / count) * i));
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const list = (v: unknown) => (Array.isArray(v) ? v.map(text).filter(Boolean) : []);

/** Model output is untrusted: keep only the fields and types the page expects. */
export function normalizeResult(raw: unknown, offset = 0, duration = Infinity): MeetingResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Gemini did not return an object");
  const r = raw as Record<string, unknown>;
  const summary = text(r.summary);
  if (!summary) throw new Error("Gemini returned an empty summary");
  const tasks: Task[] = (Array.isArray(r.tasks) ? r.tasks : []).flatMap((t) => {
    if (!t || typeof t !== "object" || !text(t.task)) return [];
    const at = parseTime(t.at);
    return [{
      assignee: text(t.assignee),
      task: text(t.task),
      deadline: text(t.deadline),
      at: at === null || at > duration ? "" : formatTime(at + offset),
    }];
  });
  return {
    title: text(r.title) || "Meeting",
    summary,
    key_points: list(r.key_points),
    decisions: list(r.decisions),
    tasks,
    open_questions: list(r.open_questions),
  };
}

/** Tasks grouped by person, in the order they first appear; unassigned tasks last. */
export function groupTasks(tasks: Task[]): { name: string; tasks: Task[] }[] {
  const groups = new Map<string, { name: string; tasks: Task[] }>();
  for (const t of tasks) {
    const key = t.assignee.toLocaleLowerCase();
    if (!groups.has(key)) groups.set(key, { name: t.assignee, tasks: [] });
    groups.get(key)!.tasks.push(t);
  }
  return [...groups.values()].sort((a, b) => Number(!a.name) - Number(!b.name));
}

export function tasksAsText(tasks: Task[]): string {
  return groupTasks(tasks).map((g) =>
    `${g.name || "Not assigned"}\n` +
    g.tasks.map((t) => `- ${t.task}${t.deadline ? ` (${t.deadline})` : ""}`).join("\n"),
  ).join("\n\n");
}

export function resultAsText(r: MeetingResult): string {
  const section = (title: string, items: string[]) =>
    items.length ? `${title}\n${items.map((i) => `- ${i}`).join("\n")}` : "";
  return [
    r.title, r.summary,
    r.tasks.length ? `TASKS\n${tasksAsText(r.tasks)}` : "",
    section("DECISIONS", r.decisions),
    section("KEY POINTS", r.key_points),
    section("OPEN QUESTIONS", r.open_questions),
  ].filter(Boolean).join("\n\n");
}
