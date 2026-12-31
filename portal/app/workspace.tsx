"use client";
import {
  useEffect,
  useState,
  useMemo,
  type FormEvent,
  type ReactNode,
} from "react";
import { db } from "@/lib/client";
import { sample } from "@/lib/demo";
import {
  type Data,
  type Lang,
  type Student,
  type Task,
  type Application,
  type Appointment,
  type Doc,
  type Role,
  appStatuses,
  taskStatuses,
  documentStatuses,
  progress,
  nextDeadline,
  dateLabel,
  inputTime,
  taipeiTime,
  safeHttp,
  validateFile,
  existingBookingUrl,
} from "@/lib/model";

const labels = {
  zh: {
    dashboard: "總覽",
    profile: "學生背景",
    applications: "選校與申請",
    tasks: "待辦事項",
    documents: "文件中心",
    timeline: "時間軸",
    appointments: "預約諮詢",
    admin: "帳號與分工",
  },
  en: {
    dashboard: "Overview",
    profile: "Student profile",
    applications: "Applications",
    tasks: "Tasks",
    documents: "Documents",
    timeline: "Timeline",
    appointments: "Appointments",
    admin: "Accounts & access",
  },
} as const;
type Page = keyof typeof labels.zh;
const statusText: Record<string, string> = {
  planning: "規劃中",
  preparing: "準備中",
  ready: "待送件",
  submitted: "已送件",
  interview: "面試",
  admitted: "錄取",
  waitlisted: "候補",
  declined: "未錄取",
  todo: "待完成",
  doing: "進行中",
  done: "已完成",
  uploaded: "已上傳",
  reviewing: "審核中",
  revision: "待修訂",
  approved: "已通過",
  requested: "待確認",
  confirmed: "已確認",
  completed: "已完成",
  cancelled: "已取消",
  reach: "衝刺",
  match: "目標",
  relative_safe: "相對穩妥",
  undecided: "待評估",
  school: "選校",
  essay: "文書",
  career: "職涯",
  other: "其他",
  cv: "CV",
  transcript: "成績單",
  test: "考試",
  student: "學生",
  advisor: "顧問",
  admin: "管理員",
};
const english = (s: string) =>
  s.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
function Badge({ value, lang }: { value: string; lang: Lang }) {
  return (
    <span
      className={
        "badge " +
        (["done", "approved", "admitted", "confirmed", "completed"].includes(
          value,
        )
          ? "positive"
          : ["declined", "cancelled"].includes(value)
            ? "muted"
            : "")
      }
    >
      {lang === "zh" ? statusText[value] || value : english(value)}
    </span>
  );
}
function Panel({
  title,
  sub,
  action,
  children,
}: {
  title: string;
  sub?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel">
      <header className="panel-head">
        <div>
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Submit({ children, busy }: { children: ReactNode; busy: boolean }) {
  return (
    <button className="primary" disabled={busy} type="submit">
      {busy ? "…" : children}
    </button>
  );
}
function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
const textForm = (f: FormData, key: string) => String(f.get(key) || "").trim();
const chooser = (values: readonly string[], lang: Lang) =>
  values.map((s) => (
    <option value={s} key={s}>
      {lang === "zh" ? statusText[s] || s : english(s)}
    </option>
  ));
export default function Workspace({ demo }: { demo: boolean }) {
  const [lang, setLang] = useState<Lang>("zh"),
    [page, setPage] = useState<Page>("dashboard"),
    [data, setData] = useState<Data | null>(null),
    [selected, setSelected] = useState(""),
    [loading, setLoading] = useState(!demo),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [email, setEmail] = useState(""),
    [otp, setOtp] = useState(""),
    [sent, setSent] = useState(false),
    [demoRole, setDemoRole] = useState<Role>("student");
  const t = (zh: string, en: string) => (lang === "zh" ? zh : en);
  const client = demo ? null : db();
  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-Hant" : "en";
  }, [lang]);
  const read = async () => {
    if (!client) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const {
        data: { user },
      } = await client.auth.getUser();
      if (!user) {
        setData(null);
        return;
      }
      const account = await client
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();
      if (account.error || !account.data)
        throw new Error("Account has not been provisioned. Contact IvyBridge.");
      const [
        students,
        programs,
        applications,
        tasks,
        documents,
        appointments,
        staff,
        assignments,
      ] = await Promise.all([
        client.from("students").select("*").order("name"),
        client.from("programs").select("*").order("school"),
        client.from("applications").select("*,programs(*)"),
        client.from("tasks").select("*").order("due_at"),
        client
          .from("documents")
          .select("*")
          .order("created_at", { ascending: false }),
        client.from("appointments").select("*").order("preferred_at"),
        client.from("profiles").select("*").in("role", ["advisor", "admin"]),
        client.from("advisor_assignments").select("*"),
      ]);
      for (const response of [
        students,
        programs,
        applications,
        tasks,
        documents,
        appointments,
        staff,
        assignments,
      ])
        if (response.error) throw new Error(response.error.message);
      const next = {
        account: account.data,
        students: students.data!,
        programs: programs.data!,
        applications: applications.data!,
        tasks: tasks.data!,
        documents: documents.data!,
        appointments: appointments.data!,
        staff: staff.data!,
        assignments: assignments.data!,
      } as Data;
      setData(next);
      setSelected((prev) =>
        next.students.some((s) => s.id === prev)
          ? prev
          : next.students[0]?.id || "",
      );
    } catch (e) {
      setData(null);
      setError(e instanceof Error ? e.message : "Unable to load workspace");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    if (demo) {
      const d = sample(demoRole);
      setData(d);
      setSelected(d.students[0].id);
      setPage("dashboard");
      return;
    }
    if (client) {
      void read();
      const {
        data: { subscription },
      } = client.auth.onAuthStateChange((_event, session) => {
        if (!session) {
          setData(null);
          setLoading(false);
        } else
          setTimeout(() => {
            void read();
          }, 0);
      });
      return () => subscription.unsubscribe();
    }
    setLoading(false);
  }, [demo, client, demoRole]);
  const student = data?.students.find((s) => s.id === selected);
  const staff = Boolean(data && data.account.role !== "student");
  const admin = data?.account.role === "admin";
  const apps =
    data?.applications.filter((a) => a.student_id === selected) || [];
  const tasks = data?.tasks.filter((a) => a.student_id === selected) || [];
  const docs = data?.documents.filter((a) => a.student_id === selected) || [];
  const meetings =
    data?.appointments.filter((a) => a.student_id === selected) || [];
  const advisors =
    data?.staff.filter(
      (p) =>
        p.role === "advisor" &&
        data.assignments.some(
          (a) => a.student_id === selected && a.advisor_id === p.id,
        ),
    ) || [];
  const next = nextDeadline(apps, tasks);
  const nextMeeting = meetings
    .filter(
      (m) =>
        m.status === "confirmed" &&
        m.scheduled_at &&
        Date.parse(m.scheduled_at) >= Date.now(),
    )
    .sort(
      (a, b) => Date.parse(a.scheduled_at!) - Date.parse(b.scheduled_at!),
    )[0];
  const navigate = (p: Page) => {
    setPage(p);
    setNotice("");
    setError("");
  };
  const run = async (fn: () => Promise<void>, message?: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      if (!demo) await read();
      setNotice(message || t("已儲存", "Saved"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  };
  const submit =
    (fn: (form: FormData) => Promise<void>, msg?: string) =>
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      void run(() => fn(form), msg);
    };
  const mutate = async (
    table: string,
    operation: "insert" | "update",
    value: Record<string, unknown>,
    id?: string,
  ) => {
    if (demo) {
      const key = (
        {
          students: "students",
          programs: "programs",
          applications: "applications",
          tasks: "tasks",
          documents: "documents",
          appointments: "appointments",
          advisor_assignments: "assignments",
        } as Record<string, keyof Data>
      )[table];
      if (!key) throw new Error("Unavailable");
      setData((prev) => {
        if (!prev) return prev;
        const old = prev[key] as unknown as Record<string, unknown>[];
        const item = { ...value, id: value.id || crypto.randomUUID() };
        if (table === "applications" && operation === "insert")
          item["programs" as keyof typeof item] = prev.programs.find(
            (p) => p.id === value.program_id,
          ) as never;
        return {
          ...prev,
          [key]:
            operation === "insert"
              ? [...old, item]
              : old.map((r) => (r.id === id ? { ...r, ...value } : r)),
        };
      });
      return;
    }
    if (!client) throw new Error("Not configured");
    const r =
      operation === "insert"
        ? await client.from(table).insert(value)
        : await client.from(table).update(value).eq("id", id!).select("id");
    if (r.error) throw new Error(r.error.message);
    if (operation === "update" && !r.data?.length)
      throw new Error("Not permitted or record changed");
  };
  const api = async (path: string, body: unknown) => {
    const session = await client?.auth.getSession();
    const token = session?.data.session?.access_token;
    if (!token) throw new Error("Log in again");
    const r = await fetch(path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify(body),
    });
    const result = await r.json();
    if (!r.ok) throw new Error(result.error || "Request failed");
    return result;
  };
  const profileSave = async (f: FormData) => {
    const gpa = textForm(f, "gpa"),
      scale = textForm(f, "gpa_scale");
    if (gpa && (!scale || Number(gpa) > Number(scale)))
      throw new Error(t("請確認 GPA 與滿分", "Check GPA and scale"));
    const payload = Object.fromEntries(
      [
        "name",
        "school",
        "major",
        "entry_term",
        "english_test",
        "english_score",
        "gre_score",
        "experience",
        "goals",
      ].map((k) => [k, textForm(f, k)]),
    );
    await mutate(
      "students",
      "update",
      {
        ...payload,
        gpa: gpa ? Number(gpa) : null,
        gpa_scale: scale ? Number(scale) : null,
        ...(staff
          ? {
              meeting_quota: textForm(f, "meeting_quota")
                ? Number(textForm(f, "meeting_quota"))
                : null,
            }
          : {}),
      },
      selected,
    );
  };
  const sendOtp = (e: FormEvent) => {
    e.preventDefault();
    if (!client) return;
    void run(
      async () => {
        const result = await client.auth.signInWithOtp({
          email: email.trim(),
          options: { shouldCreateUser: false },
        });
        if (result.error)
          throw new Error(
            t(
              "無法寄送登入驗證碼。請確認邀請信箱或聯絡 IvyBridge。",
              "Could not send a sign-in code. Check your invited address or contact IvyBridge.",
            ),
          );
        setSent(true);
      },
      t("請檢查電子郵件", "Check your email"),
    );
  };
  const verifyOtp = (e: FormEvent) => {
    e.preventDefault();
    if (!client) return;
    void run(
      async () => {
        const result = await client.auth.verifyOtp({
          email: email.trim(),
          token: otp.trim(),
          type: "email",
        });
        if (result.error) throw new Error(result.error.message);
        await read();
      },
      t("已登入", "Signed in"),
    );
  };
  const upload = async (f: FormData) => {
    const file = f.get("file") as File;
    if (!file || !file.name) throw new Error(t("請選擇文件", "Choose a file"));
    validateFile(file);
    const kind = textForm(f, "kind"),
      application_id = textForm(f, "application") || null;
    const version =
      1 +
      Math.max(
        0,
        ...docs
          .filter((d) => d.kind === kind && d.application_id === application_id)
          .map((d) => d.version),
      );
    const path =
      selected +
      "/" +
      crypto.randomUUID() +
      "/" +
      file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    if (!demo) {
      if (!client) throw new Error("Not configured");
      const r = await client.storage
        .from("student-documents")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (r.error) throw new Error(r.error.message);
    }
    try {
      await mutate("documents", "insert", {
        student_id: selected,
        application_id,
        kind,
        name: file.name,
        storage_path: path,
        version,
        status: "uploaded",
        feedback: "",
        created_at: new Date().toISOString(),
      });
    } catch (e) {
      if (client) await client.storage.from("student-documents").remove([path]);
      throw e;
    }
  };
  const download = async (doc: Doc) => {
    if (demo) {
      setNotice(t("示範文件沒有真實檔案", "Demo file has no real content"));
      return;
    }
    if (!client) return;
    const result = await client.storage
      .from("student-documents")
      .download(doc.storage_path);
    if (result.error) {
      setError(result.error.message);
      return;
    }
    const url = URL.createObjectURL(result.data);
    const link = document.createElement("a");
    link.href = url;
    link.download = doc.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const upcoming = useMemo(
    () =>
      [
        ...apps
          .filter((a) => a.deadline)
          .map((a) => ({
            id: a.id,
            name: a.programs?.school + " · " + a.programs?.name,
            date: a.deadline!,
            status: a.status,
            type: "application",
          })),
        ...tasks
          .filter((a) => a.due_at)
          .map((a) => ({
            id: a.id,
            name: a.title,
            date: a.due_at!,
            status: a.status,
            type: "task",
          })),
        ...meetings
          .filter((m) => m.status !== "cancelled")
          .map((m) => ({
            id: m.id,
            name: t("諮詢", "Consultation") + " · " + m.topic,
            date: m.scheduled_at || m.preferred_at,
            status: m.status,
            type: "meeting",
          })),
      ].sort((a, b) => Date.parse(a.date) - Date.parse(b.date)),
    [apps, tasks, meetings, lang],
  );
  const bookingUrl = safeHttp(
    process.env.NEXT_PUBLIC_GOOGLE_BOOKING_URL || existingBookingUrl,
  );
  const originalBooking = bookingUrl === existingBookingUrl;
  const top = (
    <div className="topbar">
      <a href="https://ivybridgeadvisory.org" className="wordmark">
        <img src="/crest.jpg" alt="" width="38" height="38" />
        <div>
          <strong>IvyBridge</strong>
          <small>ADVISORY</small>
        </div>
      </a>
      <button
        className="quiet"
        onClick={() => setLang(lang === "zh" ? "en" : "zh")}
      >
        {lang === "zh" ? "English" : "繁體中文"}
      </button>
    </div>
  );
  if (loading)
    return (
      <div>
        {top}
        <main className="login">
          <Panel title={t("載入工作區", "Loading workspace")}>
            <p role="status">{t("讀取中…", "Loading…")}</p>
          </Panel>
        </main>
      </div>
    );
  if (!data)
    return (
      <div>
        {top}
        <main className="login">
          <div className="login-copy">
            <p className="eyebrow">STUDENT PORTAL</p>
            <h1>
              {t(
                "你的申請旅程，一步一步。",
                "Your admissions journey, step by step.",
              )}
            </h1>
            <p>
              {t(
                "學生背景、申請進度、文件和顧問會議，一個工作區。",
                "Your profile, programs, documents and appointments in one workspace.",
              )}
            </p>
          </div>
          <Panel
            title={t("登入 IvyBridge", "Sign in to IvyBridge")}
            sub={t("僅限已受邀帳號。", "Invitation-only access.")}
          >
            {!client ? (
              <>
                <p className="alert">
                  {t(
                    "尚未連接正式驗證服務。",
                    "Authentication is not configured yet.",
                  )}
                </p>
                <a className="secondary" href="/demo">
                  {t("查看匿名示範", "Open fictional demo")}
                </a>
              </>
            ) : (
              <form className="form" onSubmit={sent ? verifyOtp : sendOtp}>
                <Field label={t("電子郵件", "Email")}>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setSent(false);
                    }}
                    autoComplete="email"
                  />
                </Field>
                {sent && (
                  <Field label={t("電子郵件驗證碼", "Email code")}>
                    <input
                      required
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      autoComplete="one-time-code"
                      inputMode="numeric"
                    />
                  </Field>
                )}
                <Submit busy={busy}>
                  {sent
                    ? t("驗證並登入", "Verify and sign in")
                    : t("寄送登入驗證碼", "Send sign-in code")}
                </Submit>
              </form>
            )}
            {error && (
              <div role="alert" className="alert">
                {error}
              </div>
            )}
            {notice && (
              <div role="status" className="notice">
                {notice}
              </div>
            )}
          </Panel>
        </main>
      </div>
    );
  return (
    <div className="app">
      {demo && (
        <div className="demo-banner">
          {t(
            "示範模式｜所有資料皆為虛構；不會寄送郵件或建立會議。",
            "Demo · Fictional data only; no email or meetings are sent.",
          )}
          <select
            aria-label="Demo role"
            value={demoRole}
            onChange={(e) => setDemoRole(e.target.value as Role)}
          >
            {chooser(["student", "advisor", "admin"], lang)}
          </select>
          <a href="/">{t("正式登入", "Sign in")}</a>
        </div>
      )}
      <aside className="sidebar">
        <a className="wordmark" href="/">
          <img src="/crest.jpg" alt="" width="42" height="42" />
          <div>
            <strong>IvyBridge</strong>
            <small>STUDENT PORTAL</small>
          </div>
        </a>
        <div className="nav-label">{t("工作區", "WORKSPACE")}</div>
        <nav aria-label={t("工作區導覽", "Workspace navigation")}>
          {(Object.keys(labels[lang]) as Page[])
            .filter((p) => p !== "admin" || admin)
            .map((p, i) => (
              <button
                key={p}
                className={page === p ? "active" : ""}
                aria-current={page === p ? "page" : undefined}
                onClick={() => navigate(p)}
              >
                <span className="nav-index">
                  {String(i + 1).padStart(2, "0")}
                </span>
                {labels[lang][p]}
              </button>
            ))}
        </nav>
        <div className="sidebar-bottom">
          <p>
            {data.account.name}
            <br />
            <small>
              {lang === "zh"
                ? statusText[data.account.role]
                : english(data.account.role)}
            </small>
          </p>
          <button
            className="quiet"
            onClick={() => setLang(lang === "zh" ? "en" : "zh")}
          >
            {lang === "zh" ? "English" : "繁體中文"}
          </button>
          {!demo && (
            <button
              className="quiet"
              onClick={() => void client?.auth.signOut()}
            >
              {t("登出", "Sign out")}
            </button>
          )}
        </div>
      </aside>
      <main className="work">
        <header className="work-head">
          <div>
            <p className="eyebrow">
              {staff
                ? t("顧問工作區", "ADVISOR WORKSPACE")
                : t("學生工作區", "STUDENT WORKSPACE")}
            </p>
            <h1>{labels[lang][page]}</h1>
          </div>
          {staff && (
            <Field label={t("目前學生", "Current student")}>
              <select
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
              >
                {data.students.length ? (
                  data.students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))
                ) : (
                  <option value="">{t("尚無學生", "No students")}</option>
                )}
              </select>
            </Field>
          )}
        </header>
        {error && (
          <div role="alert" className="alert">
            {error}
          </div>
        )}
        {notice && (
          <div role="status" className="notice">
            {notice}
          </div>
        )}
        {!student && page !== "admin" && (
          <Empty>
            {t("目前沒有已分配的學生。", "No assigned students yet.")}
            {admin && (
              <button className="secondary" onClick={() => navigate("admin")}>
                {t("管理帳號", "Manage accounts")}
              </button>
            )}
          </Empty>
        )}
        {student && page === "dashboard" && (
          <>
            <section className="hero">
              <div>
                <p className="eyebrow">YOUR NEXT CHAPTER</p>
                <h2>
                  {t("你好，", "Welcome, ")}
                  {student.name}
                </h2>
                <p>
                  {student.entry_term || t("尚未設定入學季", "Intake not set")}{" "}
                  · {student.major || t("待補背景", "Profile to complete")}
                </p>
              </div>
              <button className="gold" onClick={() => navigate("appointments")}>
                {t("預約顧問", "Book a consultation")}
              </button>
            </section>
            <div className="stats">
              <div className="stat">
                <span>{t("任務完成率", "Task completion")}</span>
                <strong>{progress(tasks)}%</strong>
                <progress value={progress(tasks)} max={100} />
                <small>
                  {tasks.filter((x) => x.status === "done").length}/
                  {tasks.length} {t("項任務", "tasks")}
                </small>
              </div>
              <div className="stat">
                <span>{t("申請項目", "Applications")}</span>
                <strong>{apps.length}</strong>
                <small>
                  {
                    apps.filter((a) =>
                      [
                        "submitted",
                        "interview",
                        "admitted",
                        "waitlisted",
                        "declined",
                      ].includes(a.status),
                    ).length
                  }{" "}
                  {t("已送件或結果", "submitted or resolved")}
                </small>
              </div>
              <div className="stat">
                <span>{t("待審文件", "Documents to review")}</span>
                <strong>
                  {docs.filter((d) => d.status !== "approved").length}
                </strong>
                <small>{t("包含待修訂版本", "Includes revisions")}</small>
              </div>
            </div>
            <div className="columns">
              <Panel
                title={t("下一個截止日", "Next deadline")}
                action={
                  <button
                    className="quiet"
                    onClick={() => navigate("timeline")}
                  >
                    {t("時間軸", "Timeline")} →
                  </button>
                }
              >
                {next ? (
                  <div className="highlight">
                    <strong>{next.label}</strong>
                    <p>{dateLabel(next.at, lang)}</p>
                  </div>
                ) : (
                  <Empty>
                    {t("暫無即將到期的任務", "No upcoming deadline")}
                  </Empty>
                )}
              </Panel>
              <Panel
                title={t("下一次諮詢", "Next appointment")}
                action={
                  <button
                    className="quiet"
                    onClick={() => navigate("appointments")}
                  >
                    {t("全部預約", "All appointments")} →
                  </button>
                }
              >
                {nextMeeting ? (
                  <div className="highlight">
                    <strong>{dateLabel(nextMeeting.scheduled_at, lang)}</strong>
                    {safeHttp(nextMeeting.meet_url || "") && (
                      <a
                        href={safeHttp(nextMeeting.meet_url || "")!}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Google Meet ↗
                      </a>
                    )}
                  </div>
                ) : (
                  <Empty>
                    {meetings.some((m) => m.status === "requested")
                      ? t("已有待確認的預約", "Request awaiting confirmation")
                      : t("尚未確認會議", "No confirmed meeting")}
                  </Empty>
                )}
              </Panel>
            </div>
            <Panel
              title={t("優先待辦", "Priority tasks")}
              action={
                <button className="quiet" onClick={() => navigate("tasks")}>
                  {t("全部任務", "All tasks")} →
                </button>
              }
            >
              {tasks
                .filter((x) => x.status !== "done")
                .slice(0, 4)
                .map((x) => (
                  <div className="row" key={x.id}>
                    <div>
                      <strong>{x.title}</strong>
                      <small>{dateLabel(x.due_at, lang)}</small>
                    </div>
                    <Badge value={x.status} lang={lang} />
                  </div>
                ))}
              {!tasks.some((x) => x.status !== "done") && (
                <Empty>{t("沒有未完成任務", "All caught up")}</Empty>
              )}
            </Panel>
          </>
        )}
        {student && page === "profile" && (
          <Panel
            title={t("個人申請資料", "Academic profile")}
            sub={t(
              "必要資料由你填寫，顧問協助確認。",
              "Complete your own information; your advisor can help review it.",
            )}
          >
            <form
              key={student.id}
              className="form"
              onSubmit={submit(profileSave)}
            >
              <div className="form-grid">
                {[
                  ["name", t("姓名", "Name")],
                  ["school", t("就讀學校", "School")],
                  ["major", t("科系", "Major")],
                  ["entry_term", t("預計入學季", "Intake")],
                  ["english_test", t("英文考試", "English test")],
                  ["english_score", t("英文成績", "English score")],
                  ["gre_score", "GRE / GMAT"],
                ].map(([k, label]) => (
                  <Field key={k} label={label}>
                    <input
                      name={k}
                      defaultValue={String(student[k as keyof Student] ?? "")}
                      required={k === "name"}
                      maxLength={200}
                    />
                  </Field>
                ))}
                <Field label="GPA">
                  <input
                    name="gpa"
                    type="number"
                    min="0"
                    step=".01"
                    defaultValue={student.gpa ?? ""}
                  />
                </Field>
                <Field label={t("GPA 滿分", "GPA scale")}>
                  <input
                    name="gpa_scale"
                    type="number"
                    min=".01"
                    step=".01"
                    defaultValue={student.gpa_scale ?? ""}
                  />
                </Field>
                {staff && (
                  <Field
                    label={t(
                      "可用諮詢堂數（空白：尚未設定）",
                      "Meeting allowance (blank: not configured)",
                    )}
                  >
                    <input
                      name="meeting_quota"
                      type="number"
                      min="0"
                      step="1"
                      defaultValue={student.meeting_quota ?? ""}
                    />
                  </Field>
                )}
              </div>
              <Field label={t("實習、研究與專案", "Experience")}>
                <textarea
                  name="experience"
                  defaultValue={student.experience}
                  rows={4}
                  maxLength={10000}
                />
              </Field>
              <Field label={t("申請方向與目標", "Goals")}>
                <textarea
                  name="goals"
                  defaultValue={student.goals}
                  rows={3}
                  maxLength={10000}
                />
              </Field>
              <Submit busy={busy}>{t("儲存資料", "Save profile")}</Submit>
            </form>
          </Panel>
        )}
        {student && page === "applications" && (
          <>
            <Panel
              title={t("申請清單", "Application list")}
              sub={t(
                "每個學程獨立追蹤。日期由顧問核實，所有時間以台北顯示。",
                "Track each degree separately. Advisor-verified dates, displayed in Taipei time.",
              )}
            >
              <div className="cards">
                {apps.map((a) => (
                  <article className="record" key={a.id}>
                    <div className="record-top">
                      <h3>{a.programs?.school || "—"}</h3>
                      <Badge value={a.status} lang={lang} />
                    </div>
                    <strong>{a.programs?.name}</strong>
                    <p>
                      {a.programs?.intake} ·{" "}
                      <Badge value={a.target} lang={lang} />
                    </p>
                    <p>{dateLabel(a.deadline, lang)}</p>
                    <small>
                      {a.deadline_note ||
                        t("截止日來源尚未提供", "Deadline source not provided")}
                    </small>
                    {safeHttp(a.programs?.official_url || "") && (
                      <a
                        href={safeHttp(a.programs!.official_url)!}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {t("學程官網", "Official program page")} ↗
                      </a>
                    )}
                    {a.notes && <p>{a.notes}</p>}
                    {staff && (
                      <details>
                        <summary>{t("更新申請", "Edit application")}</summary>
                        <form
                          className="form compact"
                          onSubmit={submit(async (f) =>
                            mutate(
                              "applications",
                              "update",
                              {
                                status: textForm(f, "status"),
                                target: textForm(f, "target"),
                                deadline: taipeiTime(textForm(f, "deadline")),
                                deadline_note: textForm(f, "deadline_note"),
                                notes: textForm(f, "notes"),
                              },
                              a.id,
                            ),
                          )}
                        >
                          <Field label={t("狀態", "Status")}>
                            <select name="status" defaultValue={a.status}>
                              {chooser(appStatuses, lang)}
                            </select>
                          </Field>
                          <Field label={t("分類", "Fit")}>
                            <select name="target" defaultValue={a.target}>
                              {chooser(
                                [
                                  "reach",
                                  "match",
                                  "relative_safe",
                                  "undecided",
                                ],
                                lang,
                              )}
                            </select>
                          </Field>
                          <Field
                            label={t("截止日（台北時間）", "Deadline (Taipei)")}
                          >
                            <input
                              type="datetime-local"
                              name="deadline"
                              defaultValue={inputTime(a.deadline)}
                            />
                          </Field>
                          <Field
                            label={t(
                              "官方截止日與查核來源",
                              "Official deadline and source",
                            )}
                          >
                            <textarea
                              name="deadline_note"
                              defaultValue={a.deadline_note}
                            />
                          </Field>
                          <Field
                            label={t(
                              "備註（學生可見）",
                              "Notes visible to student",
                            )}
                          >
                            <textarea name="notes" defaultValue={a.notes} />
                          </Field>
                          <Submit busy={busy}>{t("儲存", "Save")}</Submit>
                        </form>
                      </details>
                    )}
                  </article>
                ))}
              </div>
              {!apps.length && (
                <Empty>{t("尚未建立申請項目", "No applications yet")}</Empty>
              )}
            </Panel>
            {staff && (
              <Panel title={t("新增申請項目", "Add program application")}>
                <form
                  className="form"
                  onSubmit={submit(async (f) => {
                    let pid = textForm(f, "existing");
                    if (!pid) {
                      const school = textForm(f, "school"),
                        name = textForm(f, "name"),
                        intake = textForm(f, "intake"),
                        url = textForm(f, "official_url");
                      if (!school || !name)
                        throw new Error(
                          t("請填學校與項目", "School and program required"),
                        );
                      if (url && !safeHttp(url))
                        throw new Error("HTTPS URL required");
                      pid =
                        data.programs.find(
                          (p) =>
                            p.school === school &&
                            p.name === name &&
                            p.intake === intake,
                        )?.id || crypto.randomUUID();
                      if (!data.programs.some((p) => p.id === pid))
                        await mutate("programs", "insert", {
                          id: pid,
                          school,
                          name,
                          intake,
                          official_url: url,
                        });
                    }
                    await mutate("applications", "insert", {
                      student_id: selected,
                      program_id: pid,
                      status: "planning",
                      target: "undecided",
                      deadline: null,
                      deadline_note: "",
                      notes: "",
                    });
                  })}
                >
                  <Field
                    label={t(
                      "已建立項目（選填）",
                      "Existing program (optional)",
                    )}
                  >
                    <select name="existing">
                      <option value="">{t("建立新項目", "Create new")}</option>
                      {data.programs.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.school} · {p.name} · {p.intake}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <div className="form-grid">
                    <Field label={t("學校", "University")}>
                      <input name="school" />
                    </Field>
                    <Field label={t("學程", "Program")}>
                      <input name="name" />
                    </Field>
                    <Field label={t("入學季", "Intake")}>
                      <input name="intake" defaultValue={student.entry_term} />
                    </Field>
                    <Field label={t("官方網址", "Official URL")}>
                      <input name="official_url" type="url" />
                    </Field>
                  </div>
                  <Submit busy={busy}>
                    {t("新增申請", "Add application")}
                  </Submit>
                </form>
              </Panel>
            )}
          </>
        )}
        {student && page === "tasks" && (
          <>
            <Panel
              title={t("待辦清單", "Task board")}
              sub={t(
                "學生可更新完成狀態；顧問負責建立與修改內容。",
                "Students update completion; advisors own task details.",
              )}
            >
              {tasks.map((x) => (
                <div className="record" key={x.id}>
                  <div className="record-top">
                    <div>
                      <h3>{x.title}</h3>
                      <small>{dateLabel(x.due_at, lang)}</small>
                    </div>
                    <Badge value={x.status} lang={lang} />
                  </div>
                  <p>{x.notes}</p>
                  <div className="actions">
                    <Field label={t("完成狀態", "Task status")}>
                      <select
                        aria-label={x.title + " status"}
                        value={x.status}
                        disabled={busy}
                        onChange={(e) =>
                          void run(() =>
                            mutate(
                              "tasks",
                              "update",
                              { status: e.target.value },
                              x.id,
                            ),
                          )
                        }
                      >
                        {chooser(taskStatuses, lang)}
                      </select>
                    </Field>
                    {staff && (
                      <details>
                        <summary>{t("修改任務", "Edit task")}</summary>
                        <form
                          className="form compact"
                          onSubmit={submit(async (f) =>
                            mutate(
                              "tasks",
                              "update",
                              {
                                title: textForm(f, "title"),
                                due_at: taipeiTime(textForm(f, "due")),
                                notes: textForm(f, "notes"),
                                application_id:
                                  textForm(f, "application") || null,
                              },
                              x.id,
                            ),
                          )}
                        >
                          <Field label={t("任務", "Task")}>
                            <input
                              name="title"
                              required
                              defaultValue={x.title}
                            />
                          </Field>
                          <Field label={t("截止日（台北）", "Due (Taipei)")}>
                            <input
                              type="datetime-local"
                              name="due"
                              defaultValue={inputTime(x.due_at)}
                            />
                          </Field>
                          <Field label={t("申請項目", "Application")}>
                            <select
                              name="application"
                              defaultValue={x.application_id || ""}
                            >
                              <option value="">
                                {t("一般任務", "General")}
                              </option>
                              {apps.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.programs?.school} · {a.programs?.name}
                                </option>
                              ))}
                            </select>
                          </Field>
                          <Field label={t("備註", "Notes")}>
                            <textarea name="notes" defaultValue={x.notes} />
                          </Field>
                          <Submit busy={busy}>{t("儲存", "Save")}</Submit>
                        </form>
                      </details>
                    )}
                  </div>
                </div>
              ))}
              {!tasks.length && <Empty>{t("尚無任務", "No tasks yet")}</Empty>}
            </Panel>
            {staff && (
              <Panel title={t("指派任務", "Assign a task")}>
                <form
                  className="form"
                  onSubmit={submit(async (f) =>
                    mutate("tasks", "insert", {
                      student_id: selected,
                      title: textForm(f, "title"),
                      due_at: taipeiTime(textForm(f, "due")),
                      status: "todo",
                      notes: textForm(f, "notes"),
                      application_id: textForm(f, "application") || null,
                    }),
                  )}
                >
                  <Field label={t("任務標題", "Task title")}>
                    <input name="title" required maxLength={200} />
                  </Field>
                  <Field label={t("申請項目", "Application")}>
                    <select name="application">
                      <option value="">{t("一般任務", "General")}</option>
                      {apps.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.programs?.school} · {a.programs?.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t("截止日（台北）", "Due (Taipei)")}>
                    <input type="datetime-local" name="due" />
                  </Field>
                  <Field label={t("說明", "Instructions")}>
                    <textarea name="notes" />
                  </Field>
                  <Submit busy={busy}>{t("指派", "Assign task")}</Submit>
                </form>
              </Panel>
            )}
          </>
        )}
        {student && page === "documents" && (
          <>
            <Panel
              title={t("文件與版本", "Documents & versions")}
              sub={t(
                "保留每一次上傳，顧問可提供回饋。",
                "Keep every upload; advisors can review and leave feedback.",
              )}
            >
              {docs.map((d) => (
                <div className="record" key={d.id}>
                  <div className="record-top">
                    <div>
                      <h3>{d.name}</h3>
                      <small>
                        {lang === "zh" ? statusText[d.kind] : english(d.kind)} ·
                        V{d.version} · {dateLabel(d.created_at, lang)}
                      </small>
                    </div>
                    <Badge value={d.status} lang={lang} />
                  </div>
                  {d.feedback && <p>{d.feedback}</p>}
                  <button
                    className="secondary"
                    onClick={() => void download(d)}
                  >
                    {t("下載", "Download")}
                  </button>
                  {staff && (
                    <details>
                      <summary>{t("審核文件", "Review document")}</summary>
                      <form
                        className="form compact"
                        onSubmit={submit(async (f) =>
                          mutate(
                            "documents",
                            "update",
                            {
                              status: textForm(f, "status"),
                              feedback: textForm(f, "feedback"),
                            },
                            d.id,
                          ),
                        )}
                      >
                        <Field label={t("審核狀態", "Review status")}>
                          <select name="status" defaultValue={d.status}>
                            {chooser(documentStatuses, lang)}
                          </select>
                        </Field>
                        <Field
                          label={t("給學生的回饋", "Feedback for student")}
                        >
                          <textarea name="feedback" defaultValue={d.feedback} />
                        </Field>
                        <Submit busy={busy}>
                          {t("儲存審核", "Save review")}
                        </Submit>
                      </form>
                    </details>
                  )}
                </div>
              ))}
              {!docs.length && <Empty>{t("尚無文件", "No documents")}</Empty>}
            </Panel>
            <Panel
              title={t("上傳新版本", "Upload a new version")}
              sub={t(
                "PDF、Word、TXT、PNG 或 JPG，最多 10 MB。不要上傳護照或帳號密碼。",
                "PDF, Word, TXT, PNG or JPG, up to 10 MB. Do not upload passports or passwords.",
              )}
            >
              <form className="form" onSubmit={submit(upload)}>
                <div className="form-grid">
                  <Field label={t("文件類型", "Document type")}>
                    <select name="kind">
                      {chooser(
                        ["cv", "essay", "transcript", "test", "other"],
                        lang,
                      )}
                    </select>
                  </Field>
                  <Field label={t("申請項目", "Application")}>
                    <select name="application">
                      <option value="">{t("通用文件", "General")}</option>
                      {apps.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.programs?.school} · {a.programs?.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Field label={t("選擇檔案", "Choose file")}>
                  <input
                    type="file"
                    name="file"
                    required
                    accept=".pdf,.doc,.docx,.txt,.png,.jpeg,.jpg"
                  />
                </Field>
                <Submit busy={busy}>{t("上傳", "Upload")}</Submit>
              </form>
            </Panel>
          </>
        )}
        {student && page === "timeline" && (
          <Panel
            title={t("申請時間軸", "Application timeline")}
            sub={t(
              "合併學校截止、任務與預約，依時間排序（台北時間）。",
              "Deadlines, tasks and meetings together, sorted in Taipei time.",
            )}
          >
            {upcoming.map((x) => (
              <div key={x.type + x.id} className="timeline-item">
                <div className="timeline-date">{dateLabel(x.date, lang)}</div>
                <div>
                  <strong>{x.name}</strong>
                  <small>
                    {x.type === "meeting"
                      ? t("諮詢", "Meeting")
                      : x.type === "task"
                        ? t("任務", "Task")
                        : t("申請", "Application")}
                  </small>
                </div>
                <Badge value={x.status} lang={lang} />
              </div>
            ))}
            {!upcoming.length && (
              <Empty>{t("尚無時程", "No scheduled items")}</Empty>
            )}
          </Panel>
        )}
        {student && page === "appointments" && (
          <>
            <Panel
              title={t("預約諮詢", "Consultations")}
              sub={t(
                "提交需求後，顧問確認時間；確認後才會產生會議連結。",
                "Send a request; your advisor confirms before a meeting is created.",
              )}
            >
              <div className="quota">
                <span>
                  {t("已完成諮詢", "Completed sessions")}:{" "}
                  {meetings.filter((m) => m.status === "completed").length}
                </span>
                <span>
                  {t("剩餘堂數", "Remaining")}:{" "}
                  {student.meeting_quota === null
                    ? t("尚未設定", "Not configured")
                    : Math.max(
                        0,
                        student.meeting_quota -
                          meetings.filter((m) => m.status === "completed")
                            .length,
                      )}
                </span>
              </div>
              <form
                className="form"
                onSubmit={submit(
                  async (f) => {
                    const at = taipeiTime(textForm(f, "preferred"));
                    if (!at || Date.parse(at) <= Date.now())
                      throw new Error(
                        t("請選未來時間", "Choose a future time"),
                      );
                    const id = crypto.randomUUID();
                    await mutate("appointments", "insert", {
                      id,
                      student_id: selected,
                      advisor_id: textForm(f, "advisor") || null,
                      topic: textForm(f, "topic"),
                      question: textForm(f, "question"),
                      preferred_at: at,
                      scheduled_at: null,
                      status: "requested",
                      meet_url: null,
                      calendar_event_id: null,
                      summary: "",
                    });
                    if (!demo) {
                      try {
                        const result = await api("/api/appointments/notify", {
                          id,
                        });
                        if (!result.accepted)
                          setError(
                            t(
                              "預約需求已儲存，但電子郵件尚未確認。顧問可在 Portal 查看。",
                              "Request saved, but email notification is not confirmed. Advisor can view it in the portal.",
                            ),
                          );
                      } catch {
                        setError(
                          t(
                            "預約需求已儲存；電子郵件通知未確認。",
                            "Request saved; email notification not confirmed.",
                          ),
                        );
                      }
                    }
                  },
                  t(
                    "已提出需求，尚未確認會議。",
                    "Request saved; not a confirmed meeting.",
                  ),
                )}
              >
                <div className="form-grid">
                  <Field label={t("諮詢類型", "Topic")}>
                    <select name="topic">
                      {chooser(
                        ["school", "essay", "interview", "career", "other"],
                        lang,
                      )}
                    </select>
                  </Field>
                  <Field label={t("顧問", "Advisor")}>
                    <select name="advisor">
                      <option value="">
                        {t("請團隊安排", "Team will assign")}
                      </option>
                      {advisors.map((a) => (
                        <option value={a.id} key={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    label={t("希望時間（台北）", "Preferred time (Taipei)")}
                  >
                    <input
                      type="datetime-local"
                      name="preferred"
                      required
                      min={inputTime(new Date().toISOString())}
                    />
                  </Field>
                </div>
                <Field label={t("想討論的問題", "Questions")}>
                  <textarea name="question" maxLength={2000} rows={3} />
                </Field>
                <Submit busy={busy}>
                  {t("提出預約需求", "Request meeting")}
                </Submit>
              </form>
              {bookingUrl && (
                <div className="external-booking">
                  <strong>
                    {t(
                      "已使用 IvyBridge Google 預約？",
                      "Already using IvyBridge Google booking?",
                    )}
                  </strong>
                  <p>
                    {t(
                      "你可以直接到 Google 查看時間；預約成功後會由 Google 寄送 Meet 資訊。Portal 內請填同一時間讓顧問核對，不會自動同步。",
                      "Check times on Google; Google sends Meet details after successful booking. Record the same time here for advisor reconciliation; no automatic sync.",
                    )}
                  </p>
                  {originalBooking && (
                    <small>
                      {t(
                        "原官網連結：私人免費諮詢，45 分鐘。",
                        "Existing public link: 45-minute free consultation.",
                      )}
                    </small>
                  )}
                  <a
                    className="secondary"
                    href={bookingUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t(
                      "開啟 IvyBridge Google 預約",
                      "Open IvyBridge Google booking",
                    )}{" "}
                    ↗
                  </a>
                </div>
              )}
            </Panel>
            <Panel title={t("預約紀錄", "Meeting history")}>
              {meetings.map((m) => (
                <article className="record" key={m.id}>
                  <div className="record-top">
                    <h3>
                      {lang === "zh" ? statusText[m.topic] : english(m.topic)}
                    </h3>
                    <Badge value={m.status} lang={lang} />
                  </div>
                  <p>
                    {dateLabel(m.scheduled_at || m.preferred_at, lang)} ·{" "}
                    {data.staff.find((a) => a.id === m.advisor_id)?.name ||
                      t("待分配", "Unassigned")}
                  </p>
                  <p>{m.question}</p>
                  {m.meet_url &&
                    m.status === "confirmed" &&
                    safeHttp(m.meet_url) && (
                      <a
                        className="primary"
                        href={safeHttp(m.meet_url)!}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Google Meet ↗
                      </a>
                    )}
                  {m.summary && <p>{m.summary}</p>}
                  {m.status === "requested" && (
                    <button
                      className="quiet"
                      disabled={busy}
                      onClick={() =>
                        void run(() =>
                          mutate(
                            "appointments",
                            "update",
                            { status: "cancelled" },
                            m.id,
                          ),
                        )
                      }
                    >
                      {t("取消未確認需求", "Cancel pending request")}
                    </button>
                  )}
                  {staff && m.status === "requested" && (
                    <details>
                      <summary>
                        {t("確認時間與顧問", "Confirm appointment")}
                      </summary>
                      <form
                        className="form compact"
                        onSubmit={submit(
                          async (f) => {
                            const scheduledAt = taipeiTime(
                              textForm(f, "scheduled"),
                            );
                            const advisorId = textForm(f, "advisor");
                            if (
                              !scheduledAt ||
                              Date.parse(scheduledAt) <= Date.now() ||
                              !advisorId
                            )
                              throw new Error(
                                t(
                                  "選擇未來時間與顧問",
                                  "Select a future date and advisor",
                                ),
                              );
                            if (demo) {
                              await mutate(
                                "appointments",
                                "update",
                                {
                                  status: "confirmed",
                                  advisor_id: advisorId,
                                  scheduled_at: scheduledAt,
                                  meet_url: null,
                                },
                                m.id,
                              );
                              return;
                            }
                            const manualMeetUrl = textForm(f, "manual_meet");
                            await api("/api/appointments/confirm", {
                              id: m.id,
                              advisorId,
                              scheduledAt,
                              ...(manualMeetUrl ? { manualMeetUrl } : {}),
                            });
                          },
                          demo
                            ? t(
                                "示範確認，未建立 Google Meet",
                                "Demo confirmation; no Meet created",
                              )
                            : t("已確認日曆會議", "Calendar meeting confirmed"),
                        )}
                      >
                        <Field label={t("負責顧問", "Advisor")}>
                          <select
                            required
                            name="advisor"
                            defaultValue={m.advisor_id || ""}
                          >
                            <option value="">
                              {t("選擇顧問", "Select advisor")}
                            </option>
                            {advisors.map((a) => (
                              <option value={a.id} key={a.id}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        </Field>
                        <Field
                          label={t(
                            "正式時間（台北）",
                            "Confirmed time (Taipei)",
                          )}
                        >
                          <input
                            name="scheduled"
                            type="datetime-local"
                            required
                            defaultValue={inputTime(m.preferred_at)}
                          />
                        </Field>
                        <Field
                          label={t(
                            "若 Google 已預約，貼上已核實的 Meet 連結（選填）",
                            "If already booked in Google, paste its verified Meet link (optional)",
                          )}
                        >
                          <input
                            name="manual_meet"
                            type="url"
                            placeholder="https://meet.google.com/abc-defg-hij"
                          />
                        </Field>
                        <p className="hint">
                          {t(
                            "留空：由 API 建立新的 30 分鐘會議（需連接帳號）；填寫：只登記已在 Google 確認的會議，不重複寄信或建會議。",
                            "Blank: create a new 30-minute meeting using the configured API. Filled: record an existing confirmed Google meeting; no duplicate event or email.",
                          )}
                        </p>
                        <Submit busy={busy}>
                          {t(
                            "確認並建立日曆會議",
                            "Confirm & create Calendar event",
                          )}
                        </Submit>
                      </form>
                    </details>
                  )}
                  {m.status === "confirmed" &&
                    (demo || m.calendar_event_id || staff ? (
                      <button
                        className="quiet"
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              !demo && !m.calendar_event_id
                                ? t(
                                    "請先在 Google Calendar 取消並通知對方。已完成後才確認。",
                                    "Cancel in Google Calendar and notify the guest first. Confirm only after cancellation.",
                                  )
                                : t(
                                    "確定取消此會議？如需改期，可再提出新需求。",
                                    "Cancel this meeting? Request a new time to reschedule.",
                                  ),
                            )
                          )
                            void run(async () => {
                              if (demo)
                                await mutate(
                                  "appointments",
                                  "update",
                                  { status: "cancelled" },
                                  m.id,
                                );
                              else
                                await api("/api/appointments/cancel", {
                                  id: m.id,
                                  manualCancelled: !m.calendar_event_id,
                                });
                            });
                        }}
                      >
                        {t("取消已確認會議", "Cancel confirmed meeting")}
                      </button>
                    ) : (
                      <p>
                        {t(
                          "此為外部預約，請從原 Google 預約確認信取消或改期，並通知顧問。",
                          "For an external booking, cancel or reschedule via the original Google confirmation and notify your advisor.",
                        )}
                      </p>
                    ))}
                  {staff && m.status === "confirmed" && (
                    <details>
                      <summary>{t("會後紀錄", "Meeting summary")}</summary>
                      <form
                        className="form compact"
                        onSubmit={submit(async (f) =>
                          mutate(
                            "appointments",
                            "update",
                            {
                              status: "completed",
                              summary: textForm(f, "summary"),
                            },
                            m.id,
                          ),
                        )}
                      >
                        <Field
                          label={t(
                            "摘要（學生可見）",
                            "Summary visible to student",
                          )}
                        >
                          <textarea
                            name="summary"
                            required
                            defaultValue={m.summary}
                          />
                        </Field>
                        <Submit busy={busy}>
                          {t("標記已完成", "Mark completed")}
                        </Submit>
                      </form>
                    </details>
                  )}
                </article>
              ))}
              {!meetings.length && (
                <Empty>{t("尚無預約", "No appointments")}</Empty>
              )}
            </Panel>
          </>
        )}
        {page === "admin" && admin && (
          <>
            <Panel
              title={t("邀請帳號", "Invite account")}
              sub={t(
                "不開放自行註冊。邀請會寄到指定電子郵件。",
                "Registration is closed. Send an invite to the specified email.",
              )}
            >
              <form
                className="form"
                onSubmit={submit(
                  async (f) => {
                    if (demo) {
                      setNotice(
                        t("示範不發送邀請", "Demo does not send invites"),
                      );
                      return;
                    }
                    await api("/api/admin/invite", {
                      name: textForm(f, "name"),
                      email: textForm(f, "email"),
                      role: textForm(f, "role"),
                    });
                  },
                  demo
                    ? t("未寄出真實邀請", "No real invitation sent")
                    : t("帳號邀請已受理", "Invitation accepted"),
                )}
              >
                <div className="form-grid">
                  <Field label={t("姓名", "Name")}>
                    <input required name="name" />
                  </Field>
                  <Field label={t("電子郵件", "Email")}>
                    <input required type="email" name="email" />
                  </Field>
                  <Field label={t("身份", "Role")}>
                    <select name="role">
                      {chooser(["student", "advisor"], lang)}
                    </select>
                  </Field>
                </div>
                <Submit busy={busy}>{t("邀請", "Invite")}</Submit>
              </form>
            </Panel>
            <Panel title={t("學生與顧問分工", "Student assignments")}>
              {data.students.map((s) => (
                <div className="record" key={s.id}>
                  <h3>{s.name}</h3>
                  <p>{s.email}</p>
                  <div className="actions">
                    {data.staff
                      .filter((p) => p.role === "advisor")
                      .map((a) => {
                        const assigned = data.assignments.some(
                          (x) => x.student_id === s.id && x.advisor_id === a.id,
                        );
                        return (
                          <button
                            key={a.id}
                            className={assigned ? "secondary" : "primary"}
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                if (demo) {
                                  setData(
                                    (prev) =>
                                      prev && {
                                        ...prev,
                                        assignments: assigned
                                          ? prev.assignments.filter(
                                              (x) =>
                                                !(
                                                  x.student_id === s.id &&
                                                  x.advisor_id === a.id
                                                ),
                                            )
                                          : [
                                              ...prev.assignments,
                                              {
                                                student_id: s.id,
                                                advisor_id: a.id,
                                              },
                                            ],
                                      },
                                  );
                                  return;
                                }
                                if (!client) throw new Error("Not configured");
                                const r = assigned
                                  ? await client
                                      .from("advisor_assignments")
                                      .delete()
                                      .eq("student_id", s.id)
                                      .eq("advisor_id", a.id)
                                  : await client
                                      .from("advisor_assignments")
                                      .insert({
                                        student_id: s.id,
                                        advisor_id: a.id,
                                      });
                                if (r.error) throw new Error(r.error.message);
                              })
                            }
                          >
                            {assigned
                              ? t("解除", "Remove")
                              : t("指派", "Assign")}{" "}
                            {a.name}
                          </button>
                        );
                      })}
                  </div>
                </div>
              ))}
            </Panel>
          </>
        )}
        <footer className="work-foot">
          IvyBridge Advisory · {t("私人工作區", "Private workspace")} ·
          Asia/Taipei
        </footer>
      </main>
    </div>
  );
}
