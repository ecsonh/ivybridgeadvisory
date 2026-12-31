export type Role = "student" | "advisor" | "admin";
export type Lang = "zh" | "en";
export type Profile = { id: string; name: string; email: string; role: Role };
export type Student = {
  id: string;
  name: string;
  email: string;
  school: string;
  major: string;
  entry_term: string;
  gpa: number | null;
  gpa_scale: number | null;
  english_test: string;
  english_score: string;
  gre_score: string;
  experience: string;
  goals: string;
  meeting_quota: number | null;
};
export type Program = {
  id: string;
  school: string;
  name: string;
  official_url: string;
  intake: string;
};
export type Application = {
  id: string;
  student_id: string;
  program_id: string;
  status: string;
  target: string;
  deadline: string | null;
  deadline_note: string;
  notes: string;
  programs: Program | null;
};
export type Task = {
  id: string;
  student_id: string;
  application_id: string | null;
  title: string;
  due_at: string | null;
  status: "todo" | "doing" | "done";
  notes: string;
};
export type Doc = {
  id: string;
  student_id: string;
  application_id: string | null;
  kind: string;
  name: string;
  storage_path: string;
  version: number;
  status: string;
  feedback: string;
  created_at: string;
};
export type Appointment = {
  id: string;
  student_id: string;
  advisor_id: string | null;
  topic: string;
  question: string;
  preferred_at: string;
  scheduled_at: string | null;
  status: string;
  meet_url: string | null;
  calendar_event_id: string | null;
  summary: string;
};
export type Assignment = { student_id: string; advisor_id: string };
export type Data = {
  account: Profile;
  students: Student[];
  programs: Program[];
  applications: Application[];
  tasks: Task[];
  documents: Doc[];
  appointments: Appointment[];
  staff: Profile[];
  assignments: Assignment[];
};
export const appStatuses = [
  "planning",
  "preparing",
  "ready",
  "submitted",
  "interview",
  "admitted",
  "waitlisted",
  "declined",
] as const;
export const taskStatuses = ["todo", "doing", "done"] as const;
export const appointmentStatuses = [
  "requested",
  "confirmed",
  "completed",
  "cancelled",
] as const;
export const documentStatuses = [
  "uploaded",
  "reviewing",
  "revision",
  "approved",
] as const;
export function progress(tasks: Task[]) {
  return tasks.length
    ? Math.round(
        (tasks.filter((t) => t.status === "done").length / tasks.length) * 100,
      )
    : 0;
}
export function nextDeadline(
  apps: Application[],
  tasks: Task[],
  now = Date.now(),
) {
  return (
    [
      ...apps
        .filter(
          (a) =>
            a.deadline && ["planning", "preparing", "ready"].includes(a.status),
        )
        .map((a) => ({
          label: (a.programs?.school || "") + " " + (a.programs?.name || ""),
          at: a.deadline!,
        })),
      ...tasks
        .filter((t) => t.due_at && t.status !== "done")
        .map((t) => ({ label: t.title, at: t.due_at! })),
    ]
      .filter((x) => Date.parse(x.at) >= now)
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0] ?? null
  );
}
export function dateLabel(date: string | null, lang: Lang) {
  return date
    ? new Intl.DateTimeFormat(lang === "zh" ? "zh-TW" : "en-US", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Taipei",
      }).format(new Date(date)) + " (Taipei)"
    : "—";
}
export function inputTime(date: string | null) {
  if (!date) return "";
  return new Date(Date.parse(date) + 8 * 3600000).toISOString().slice(0, 16);
}
export function taipeiTime(value: string) {
  if (!value) return null;
  const d = new Date(value + ":00+08:00");
  if (Number.isNaN(d.getTime())) throw new Error("Invalid date");
  return d.toISOString();
}
export function safeHttp(url: string) {
  try {
    const x = new URL(url);
    return x.protocol === "https:" ? x.href : null;
  } catch {
    return null;
  }
}
export const existingBookingUrl =
  "https://calendar.app.google/QXESU74MFC7xdMUD6";
export const maxFileSize = 10 * 1024 * 1024;
export const allowedFileTypes = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "image/png",
  "image/jpeg",
  "text/plain",
];
export function validateFile(file: {
  size: number;
  type: string;
  name: string;
}) {
  if (file.size <= 0 || file.size > maxFileSize)
    throw new Error("File must be 1 byte–10 MB");
  if (!allowedFileTypes.includes(file.type))
    throw new Error("Unsupported file type");
}
export function googleEventId(id: string) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error("Invalid appointment id");
  return "ib" + id.replaceAll("-", "").toLowerCase();
}
