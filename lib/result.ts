import type { Line, MeetingResult, Task } from "./types.ts";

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

/** Reads "MM:SS | Speaker | words" lines and shifts their times to the full recording. */
export function parseTranscript(raw: string, offset = 0, duration = Infinity): Line[] {
  const lines: Line[] = [];
  let last = 0, repeats = 0;
  for (const row of raw.split("\n")) {
    const m = row.trim().match(/^\[?(\d{1,3}(?::\d{1,2}){1,2})\]?\s*\|([^|]*)\|(.*)$/);
    const words = (m ? m[3] : row).trim();
    if (!words || /^`{3}/.test(words)) continue;
    const prev = lines.at(-1);
    if (!m) {
      if (prev) prev.text += ` ${words}`;
      continue;
    }
    // Speech models sometimes get stuck and repeat one line; keep at most three in a row.
    repeats = prev && prev.text === words ? repeats + 1 : 0;
    if (repeats >= 3) continue;
    // Times only move forward, and never past the end of this part.
    last = Math.min(Math.max(parseTime(m[1])!, last), duration);
    lines.push({ at: formatTime(last + offset), speaker: m[2].trim().slice(0, 60), text: words });
  }
  return lines;
}

/** Puts names on the voice labels ("2-1" is part 2, voice 1). Voices without a clear name get a number. */
export function nameSpeakers(lines: Line[], names: Map<string, string>): Line[] {
  const all = [...new Set(lines.map((l) => l.speaker))];
  const final = new Map<string, string>();
  let next = 1;
  for (const label of all) {
    const name = names.get(label);
    const part = label.split("-")[0];
    // Two voices in one part with one name: at least one is wrong, so use neither.
    const clash = all.some((o) => o !== label && o.split("-")[0] === part && names.get(o) === name);
    final.set(label, name && !clash ? name : `Speaker ${next++}`);
  }
  return lines.map((l) => ({ ...l, speaker: final.get(l.speaker)! }));
}

export const transcriptAsText = (lines: Line[]) =>
  lines.map((l) => `[${l.at}] ${l.speaker ? `${l.speaker}: ` : ""}${l.text}`).join("\n");

/** The line being spoken at a time such as a task's "12:40". */
export function lineAt(lines: Line[], at: string): number {
  const t = parseTime(at) ?? 0;
  return Math.max(0, lines.findLastIndex((l) => (parseTime(l.at) ?? 0) <= t));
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
