-- Dedicated project only, no existing production data. Enable invite-only auth in
-- Auth settings; bootstrap the first admin as documented in SETUP.md.
begin;
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 name text not null check(length(name) between 1 and 120),
 email text not null unique,
 role text not null default 'student' check(role in ('student','advisor','admin'))
);
create table public.students (
 id uuid primary key references public.profiles(id) on delete cascade,
 name text not null, email text not null, school text not null default '',
 major text not null default '', entry_term text not null default '',
 gpa numeric check(gpa is null or (gpa_scale is not null and gpa>=0 and gpa<=gpa_scale)), gpa_scale numeric check(gpa_scale>0),
 english_test text not null default '', english_score text not null default '',
 gre_score text not null default '', experience text not null default '',
 goals text not null default '', meeting_quota integer check(meeting_quota>=0)
);
create table public.advisor_assignments (
 student_id uuid references public.students(id) on delete cascade,
 advisor_id uuid references public.profiles(id) on delete cascade,
 primary key(student_id,advisor_id)
);
create table public.programs (
 id uuid primary key default gen_random_uuid(), school text not null check(length(school) between 1 and 200),
 name text not null check(length(name) between 1 and 200),
 official_url text not null default '' check(official_url='' or official_url like 'https://%'),
 intake text not null default '', unique(school,name,intake)
);
create table public.applications (
 id uuid primary key default gen_random_uuid(), student_id uuid not null references public.students(id) on delete cascade,
 program_id uuid not null references public.programs(id),
 status text not null default 'planning' check(status in ('planning','preparing','ready','submitted','interview','admitted','waitlisted','declined')),
 target text not null default 'undecided' check(target in ('reach','match','relative_safe','undecided')),
 deadline timestamptz, deadline_note text not null default '', notes text not null default '',
 unique(student_id,program_id), unique(id,student_id)
);
create table public.tasks (
 id uuid primary key default gen_random_uuid(), student_id uuid not null references public.students(id) on delete cascade,
 application_id uuid, title text not null check(length(title) between 1 and 200),
 due_at timestamptz, status text not null default 'todo' check(status in ('todo','doing','done')),
 notes text not null default '', foreign key (application_id,student_id) references public.applications(id,student_id) on delete cascade
);
create table public.documents (
 id uuid primary key default gen_random_uuid(), student_id uuid not null references public.students(id) on delete cascade,
 application_id uuid, kind text not null check(kind in ('cv','essay','transcript','test','other')),
 name text not null, storage_path text not null unique,
 version int not null default 1 check(version>=1),
 status text not null default 'uploaded' check(status in ('uploaded','reviewing','revision','approved')),
 feedback text not null default '', created_at timestamptz not null default now(),
 foreign key (application_id,student_id) references public.applications(id,student_id) on delete cascade,
 check(split_part(storage_path,'/',1)=student_id::text)
);
create table public.appointments (
 id uuid primary key default gen_random_uuid(), student_id uuid not null references public.students(id) on delete cascade,
 advisor_id uuid references public.profiles(id) on delete set null,
 topic text not null check(topic in ('school','essay','interview','career','other')),
 question text not null default '', preferred_at timestamptz not null,
 scheduled_at timestamptz,status text not null default 'requested' check(status in ('requested','confirmed','completed','cancelled')),
 meet_url text check(meet_url is null or meet_url like 'https://meet.google.com/%'),
 calendar_event_id text unique, summary text not null default '',
 created_at timestamptz not null default now(), notification_accepted_at timestamptz,
 check(status not in ('confirmed','completed') or (scheduled_at is not null and advisor_id is not null and meet_url is not null))
);
create table public.calendar_claims(
 appointment_id uuid primary key references public.appointments(id) on delete cascade,
 starts_at timestamptz not null,
 advisor_id uuid not null references public.profiles(id),
 created_at timestamptz not null default now()
);
alter table public.calendar_claims enable row level security;
revoke all on public.calendar_claims from anon,authenticated;
create or replace function public.claim_calendar_slot(aid uuid, starts timestamptz, advisor uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare old_claim public.calendar_claims%rowtype;
begin
 perform pg_advisory_xact_lock(830142);
 if not exists(select 1 from public.appointments where id=aid and status='requested') then return false; end if;
 select * into old_claim from public.calendar_claims where appointment_id=aid;
 if found then return old_claim.starts_at=starts and old_claim.advisor_id=advisor; end if;
 if exists(select 1 from public.calendar_claims where appointment_id<>aid and starts_at < starts+interval '30 minutes' and starts_at+interval '30 minutes'>starts) or
 exists(select 1 from public.appointments where id<>aid and status='confirmed' and scheduled_at < starts+interval '30 minutes' and scheduled_at+interval '30 minutes'>starts) then return false; end if;
 insert into public.calendar_claims(appointment_id,starts_at,advisor_id) values(aid,starts,advisor);
 return true;
end $$;
revoke all on function public.claim_calendar_slot(uuid,timestamptz,uuid) from public;
grant execute on function public.claim_calendar_slot(uuid,timestamptz,uuid) to service_role;
grant all on public.calendar_claims to service_role;
create index on public.applications(student_id);
create index on public.tasks(student_id);
create index on public.documents(student_id);
create unique index document_version_unique on public.documents(student_id,coalesce(application_id,'00000000-0000-0000-0000-000000000000'::uuid),kind,version);
create index on public.appointments(student_id);
create unique index appointment_pending_time on public.appointments(student_id,preferred_at) where status='requested';
create unique index appointment_unique_meet on public.appointments(meet_url) where meet_url is not null;
-- Private authorization helpers. Definer functions only return booleans/role and use a fixed search path;
-- clients cannot write profiles/role assignments except an authenticated admin.
create or replace function public.my_role() returns text language sql stable security definer set search_path='' as $$
 select role from public.profiles where id=auth.uid()
$$;
create or replace function public.is_staff_for(sid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(public.my_role()='admin' or (public.my_role()='advisor' and exists(select 1 from public.advisor_assignments where student_id=sid and advisor_id=auth.uid())),false)
$$;
create or replace function public.can_read_student(sid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((public.my_role()='student' and auth.uid()=sid) or public.is_staff_for(sid),false)
$$;
create or replace function public.can_select_advisor(sid uuid,aid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select aid is null or exists(select 1 from public.advisor_assignments a join public.profiles p on p.id=a.advisor_id where a.student_id=sid and a.advisor_id=aid and p.role='advisor')
$$;
revoke all on function public.my_role(),public.is_staff_for(uuid),public.can_read_student(uuid),public.can_select_advisor(uuid,uuid) from public;
grant execute on function public.my_role(),public.is_staff_for(uuid),public.can_read_student(uuid),public.can_select_advisor(uuid,uuid) to authenticated;
alter table public.profiles enable row level security;
alter table public.students enable row level security;
alter table public.advisor_assignments enable row level security;
alter table public.programs enable row level security;
alter table public.applications enable row level security;
alter table public.tasks enable row level security;
alter table public.documents enable row level security;
alter table public.appointments enable row level security;
revoke all on public.profiles,public.students,public.advisor_assignments,public.programs,public.applications,public.tasks,public.documents,public.appointments from anon, authenticated;
grant select on public.profiles to authenticated;
grant select,update on public.students to authenticated;
grant select,insert,delete on public.advisor_assignments to authenticated;
grant select,insert on public.programs to authenticated;
grant select,insert,update on public.applications,public.tasks,public.documents,public.appointments to authenticated;
create policy profiles_read on public.profiles for select to authenticated using(id=auth.uid() or public.my_role()='admin' or (role='student' and public.is_staff_for(id)) or (role='advisor' and exists(select 1 from public.advisor_assignments a where a.advisor_id=profiles.id and public.can_read_student(a.student_id))));
create policy students_read on public.students for select to authenticated using(public.can_read_student(id));
create policy students_update on public.students for update to authenticated using(public.can_read_student(id)) with check(public.can_read_student(id));
create policy assignments_read on public.advisor_assignments for select to authenticated using(public.can_read_student(student_id));
create policy assignments_admin_insert on public.advisor_assignments for insert to authenticated with check(public.my_role()='admin' and exists(select 1 from public.profiles p where p.id=advisor_id and p.role='advisor'));
create policy assignments_admin_delete on public.advisor_assignments for delete to authenticated using(public.my_role()='admin');
create policy programs_read on public.programs for select to authenticated using(public.my_role() is not null);
create policy programs_staff_insert on public.programs for insert to authenticated with check(public.my_role() in ('admin','advisor'));
create policy apps_read on public.applications for select to authenticated using(public.can_read_student(student_id));
create policy apps_insert on public.applications for insert to authenticated with check(public.is_staff_for(student_id));
create policy apps_update on public.applications for update to authenticated using(public.is_staff_for(student_id)) with check(public.is_staff_for(student_id));
create policy tasks_read on public.tasks for select to authenticated using(public.can_read_student(student_id));
create policy tasks_insert on public.tasks for insert to authenticated with check(public.is_staff_for(student_id));
create policy tasks_update on public.tasks for update to authenticated using(public.can_read_student(student_id)) with check(public.can_read_student(student_id));
create policy docs_read on public.documents for select to authenticated using(public.can_read_student(student_id));
create policy docs_insert on public.documents for insert to authenticated with check(public.can_read_student(student_id) and status='uploaded' and feedback='');
create policy docs_update on public.documents for update to authenticated using(public.is_staff_for(student_id)) with check(public.is_staff_for(student_id));
create policy meetings_read on public.appointments for select to authenticated using(public.can_read_student(student_id));
create policy meetings_insert on public.appointments for insert to authenticated with check(public.can_read_student(student_id) and public.can_select_advisor(student_id,advisor_id) and status='requested' and scheduled_at is null and meet_url is null and calendar_event_id is null and summary='' and preferred_at>now() and created_at=now() and notification_accepted_at is null);
create policy meetings_update on public.appointments for update to authenticated using(public.can_read_student(student_id)) with check(public.can_read_student(student_id) and public.can_select_advisor(student_id,advisor_id));
-- Row ownership and sensitive fields remain server-controlled even via raw REST requests.
create or replace function public.guard_update() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='students' then
   if new.id<>old.id or new.email<>old.email then raise exception 'immutable student identity'; end if;
   if public.my_role()='student' and new.meeting_quota is distinct from old.meeting_quota then raise exception 'staff controls quota'; end if;
 elsif tg_table_name='tasks' then
   if new.id<>old.id or new.student_id<>old.student_id then raise exception 'immutable task identity'; end if;
   if public.my_role()='student' and (to_jsonb(new)-'status')<>(to_jsonb(old)-'status') then raise exception 'student can only update task status'; end if;
 elsif tg_table_name='applications' then
   if new.id<>old.id or new.student_id<>old.student_id or new.program_id<>old.program_id then raise exception 'immutable application identity'; end if;
 elsif tg_table_name='documents' then
   if (to_jsonb(new)-'status'-'feedback')<>(to_jsonb(old)-'status'-'feedback') then raise exception 'document versions are immutable'; end if;
 elsif tg_table_name='appointments' then
   if new.id<>old.id or new.student_id<>old.student_id then raise exception 'immutable appointment identity'; end if;
   if public.my_role()='student' and (old.status<>'requested' or new.status<>'cancelled' or (to_jsonb(new)-'status')<>(to_jsonb(old)-'status')) then raise exception 'student may only cancel pending requests'; end if;
   if old.calendar_event_id is not null and new.calendar_event_id is distinct from old.calendar_event_id then raise exception 'calendar event is immutable'; end if;
   if public.my_role() in ('advisor','admin') then
     if old.status='requested' and new.status='cancelled' and (to_jsonb(new)-'status')=(to_jsonb(old)-'status') then return new; end if;
     if old.status='confirmed' and new.status='completed' and (to_jsonb(new)-'status'-'summary')=(to_jsonb(old)-'status'-'summary') then return new; end if;
     raise exception 'use calendar integration to confirm or cancel confirmed appointment';
   end if;
 end if;
 return new;
end $$;
create trigger guard_students before update on public.students for each row execute function public.guard_update();
create trigger guard_tasks before update on public.tasks for each row execute function public.guard_update();
create trigger guard_applications before update on public.applications for each row execute function public.guard_update();
create trigger guard_documents before update on public.documents for each row execute function public.guard_update();
create trigger guard_appointments before update on public.appointments for each row execute function public.guard_update();
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('student-documents','student-documents',false,10485760,array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/msword','image/png','image/jpeg','text/plain']);
create or replace function public.storage_case(path text) returns uuid language plpgsql immutable set search_path='' as $$
begin return split_part(path,'/',1)::uuid; exception when invalid_text_representation then return null; end $$;
revoke all on function public.storage_case(text) from public;
grant execute on function public.storage_case(text) to authenticated;
create policy portal_storage_read on storage.objects for select to authenticated using(bucket_id='student-documents' and public.can_read_student(public.storage_case(name)));
create policy portal_storage_insert on storage.objects for insert to authenticated with check(bucket_id='student-documents' and public.can_read_student(public.storage_case(name)));
create policy portal_storage_delete_orphan on storage.objects for delete to authenticated using(bucket_id='student-documents' and public.can_read_student(public.storage_case(name)) and not exists(select 1 from public.documents d where d.storage_path=name));
commit;
