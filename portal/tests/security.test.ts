import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const student = "11111111-1111-4111-8111-111111111111",
  other = "22222222-2222-4222-8222-222222222222",
  advisor = "33333333-3333-4333-8333-333333333333",
  admin = "44444444-4444-4444-8444-444444444444";
test("real PostgreSQL migration: student isolation, advisor assignments, role safety, private storage", async () => {
  const pg = new PGlite();
  try {
    await pg.exec(
      "create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated; create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer,allowed_mime_types text[]); create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text); alter table storage.objects enable row level security; grant usage on schema storage to authenticated; grant select,insert,delete on storage.objects to authenticated;",
    );
    const sql = await fs.readFile(
      "supabase/migrations/202612310001_portal.sql",
      "utf8",
    );
    await pg.exec(sql);
    for (const [id, name, role] of [
      [student, "Student A", "student"],
      [other, "Student B", "student"],
      [advisor, "Advisor", "advisor"],
      [admin, "Admin", "admin"],
    ]) {
      await pg.query("insert into auth.users values($1)", [id]);
      await pg.query("insert into profiles values($1,$2,$3,$4)", [
        id,
        name,
        id + "@example.invalid",
        role,
      ]);
      if (role === "student")
        await pg.query("insert into students(id,name,email) values($1,$2,$3)", [
          id,
          name,
          id + "@example.invalid",
        ]);
    }
    await pg.query("insert into advisor_assignments values($1,$2)", [
      student,
      advisor,
    ]);
    await pg.query(
      "insert into tasks(student_id,title) values($1,'A'),($2,'B')",
      [student, other],
    );
    await pg.query(
      "insert into storage.objects(bucket_id,name) values('student-documents',$1),('student-documents',$2)",
      [student + "/abc/a.pdf", other + "/def/b.pdf"],
    );
    const impersonate = async (id: string) => {
      await pg.exec("reset role");
      await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
        id,
      ]);
      await pg.exec("set role authenticated");
    };
    await impersonate(student);
    assert.equal((await pg.query("select id from students")).rows.length, 1);
    assert.equal((await pg.query("select * from tasks")).rows.length, 1);
    assert.equal(
      (await pg.query("select * from storage.objects")).rows.length,
      1,
    );
    assert.equal((await pg.query("select id from profiles")).rows.length, 2);
    await pg.exec("update tasks set status='done'");
    assert.equal(
      (await pg.query<{ status: string }>("select status from tasks")).rows[0]
        .status,
      "done",
    );
    await assert.rejects(pg.exec("update tasks set title='tampered'"));
    await assert.rejects(pg.exec("update students set meeting_quota=100"));
    await assert.rejects(pg.exec("update profiles set role='admin'"));
    await assert.rejects(
      pg.query("insert into tasks(student_id,title) values($1,'bad')", [other]),
    );
    await assert.rejects(
      pg.query(
        "insert into storage.objects(bucket_id,name) values('student-documents',$1)",
        [other + "/x/a.pdf"],
      ),
    );
    await assert.rejects(
      pg.query(
        "insert into appointments(student_id,advisor_id,topic,preferred_at,status) values($1,$2,'school',now()+interval '1 day','confirmed')",
        [student, advisor],
      ),
    );
    await pg.query(
      "insert into appointments(student_id,advisor_id,topic,preferred_at) values($1,$2,'school',now()+interval '1 day')",
      [student, advisor],
    );
    await pg.exec("update appointments set status='cancelled'");
    await impersonate(advisor);
    assert.equal((await pg.query("select id from students")).rows.length, 1);
    await pg.query("insert into tasks(student_id,title) values($1,'allowed')", [
      student,
    ]);
    await assert.rejects(
      pg.query("insert into tasks(student_id,title) values($1,'blocked')", [
        other,
      ]),
    );
    await impersonate(admin);
    assert.equal((await pg.query("select id from students")).rows.length, 2);
    assert.equal(
      (await pg.query("select * from storage.objects")).rows.length,
      2,
    );
    await pg.exec("reset role");
    const a1 = "55555555-5555-4555-8555-555555555555",
      a2 = "66666666-6666-4666-8666-666666666666";
    await pg.query(
      "insert into appointments(id,student_id,advisor_id,topic,preferred_at) values($1,$3,$4,'school',now()+interval '1 day'),($2,$3,$4,'school',now()+interval '2 days')",
      [a1, a2, student, advisor],
    );
    await pg.exec("set role service_role");
    const start = "2027-01-06T00:00:00Z";
    const claim = async (id: string, time: string) =>
      (
        await pg.query<{ ok: boolean }>(
          "select public.claim_calendar_slot($1,$2,$3) as ok",
          [id, time, advisor],
        )
      ).rows[0].ok;
    assert.equal(await claim(a1, start), true);
    assert.equal(await claim(a1, start), true);
    assert.equal(await claim(a2, "2027-01-06T00:15:00Z"), false);
    assert.equal(await claim(a2, "2027-01-06T00:30:00Z"), true);
    await impersonate(student);
    await assert.rejects(
      pg.query("select public.claim_calendar_slot($1,$2,$3)", [
        a1,
        start,
        advisor,
      ]),
    );
    await pg.exec("reset role; set role anon");
    await assert.rejects(pg.exec("select * from students"));
  } finally {
    await pg.close();
  }
});
