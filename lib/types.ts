export type Task = { assignee: string; task: string; deadline: string; at: string };

export type MeetingResult = {
  title: string;
  summary: string;
  key_points: string[];
  decisions: string[];
  tasks: Task[];
  open_questions: string[];
};

export type MeetingView = {
  id: string;
  status: "uploading" | "queued" | "processing" | "done" | "failed";
  file_name: string;
  duration_seconds: number | null;
  result: MeetingResult | null;
  error: string | null;
  created_at: string;
  expires_at: string | null;
  ahead: number;
};

export const LANGUAGES = {
  auto: "Same as the meeting",
  bangla: "বাংলা",
  english: "English",
} as const;
export type Language = keyof typeof LANGUAGES;
