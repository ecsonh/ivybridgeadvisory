import type {
  Data,
  Profile,
  Student,
  Program,
  Application,
  Task,
  Doc,
  Appointment,
} from "./model";
export function sample(role: "student" | "advisor" | "admin"): Data {
  const people: Profile[] = [
    {
      id: "demo-student",
      name: "林同學 · 示範",
      email: "student@example.invalid",
      role: "student",
    },
    {
      id: "demo-advisor",
      name: "示範顧問",
      email: "advisor@example.invalid",
      role: "advisor",
    },
    {
      id: "demo-admin",
      name: "示範管理員",
      email: "admin@example.invalid",
      role: "admin",
    },
  ];
  const sid = people[0].id;
  const date = (days: number) =>
    new Date(Date.now() + days * 86400000).toISOString();
  const s: Student = {
    id: sid,
    name: people[0].name,
    email: people[0].email,
    school: "示範大學",
    major: "Information Management",
    entry_term: "Fall 2028",
    gpa: 3.4,
    gpa_scale: 4,
    english_test: "TOEFL",
    english_score: "98",
    gre_score: "",
    experience: "資料分析課程專案（示範）",
    goals: "MSIM / MSBA",
    meeting_quota: 4,
  };
  const programs: Program[] = [
    {
      id: "p1",
      school: "University A",
      name: "MS Information Management",
      intake: "Fall 2028",
      official_url: "",
    },
    {
      id: "p2",
      school: "University B",
      name: "MS Business Analytics",
      intake: "Fall 2028",
      official_url: "",
    },
  ];
  const applications: Application[] = programs.map((p, i) => ({
    id: "a" + i,
    student_id: sid,
    program_id: p.id,
    status: i ? "planning" : "preparing",
    target: i ? "match" : "reach",
    deadline: date(i ? 36 : 18),
    deadline_note: "Illustrative deadline · not an official school date",
    notes: "",
    programs: p,
  }));
  const tasks: Task[] = [
    {
      id: "t1",
      student_id: sid,
      application_id: "a0",
      title: "確認先修課程 / Check prerequisites",
      due_at: date(3),
      status: "todo",
      notes: "核對項目官網",
    },
    {
      id: "t2",
      student_id: sid,
      application_id: "a0",
      title: "提交 CV 初稿 / CV draft",
      due_at: date(5),
      status: "doing",
      notes: "",
    },
    {
      id: "t3",
      student_id: sid,
      application_id: null,
      title: "完成學生背景表 / Profile",
      due_at: date(-1),
      status: "done",
      notes: "",
    },
  ];
  const documents: Doc[] = [
    {
      id: "d1",
      student_id: sid,
      application_id: null,
      kind: "cv",
      name: "CV-draft.pdf (sample)",
      storage_path: "",
      version: 1,
      status: "reviewing",
      feedback: "",
      created_at: date(-2),
    },
  ];
  const appointments: Appointment[] = [
    {
      id: "m1",
      student_id: sid,
      advisor_id: people[1].id,
      topic: "school",
      question: "Discuss application strategy",
      preferred_at: date(4),
      scheduled_at: null,
      status: "requested",
      meet_url: null,
      calendar_event_id: null,
      summary: "",
    },
  ];
  return {
    account: people.find((p) => p.role === role)!,
    students: [s],
    programs,
    applications,
    tasks,
    documents,
    appointments,
    staff: people.slice(1),
    assignments: [{ student_id: sid, advisor_id: people[1].id }],
  };
}
