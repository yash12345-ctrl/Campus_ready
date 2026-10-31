-- Run in Supabase SQL Editor. All data accessed only by trusted Node backend with service_role key.
create table if not exists public.cq_users (
 id uuid primary key default gen_random_uuid(), reg_no text not null unique,
 display_name text not null default '', role text not null default 'student' check (role in ('student','faculty')),
 password_hash text not null, must_change_password boolean not null default true,
 created_at timestamptz not null default now());
create table if not exists public.cq_progress (
 user_id uuid primary key references public.cq_users(id) on delete cascade,
 xp integer not null default 0 check (xp>=0), completed text[] not null default '{}',
 attempts integer not null default 0 check(attempts>=0), last_seen timestamptz default now());
create table if not exists public.cq_attempts (
 id bigint generated always as identity primary key,
 user_id uuid not null references public.cq_users(id) on delete cascade,
 activity_id text not null, kind text not null check(kind in ('quiz','maze','code')),
 answer text, source_code text, stdin text, stdout text, stderr text,
 result text not null, score integer not null default 0,
 paste_count integer not null default 0, created_at timestamptz not null default now());
create table if not exists public.cq_events (
 id bigint generated always as identity primary key,
 user_id uuid not null references public.cq_users(id) on delete cascade,
 type text not null, activity_id text, metadata jsonb not null default '{}',
 created_at timestamptz not null default now());
create table if not exists public.cq_questions (
 id bigint generated always as identity primary key,
 title text not null, type text not null, question text not null,
 code text, answer text, hint text, created_at timestamptz not null default now());
create index if not exists cq_attempts_user_date on public.cq_attempts(user_id,created_at desc);
create index if not exists cq_events_user_date on public.cq_events(user_id,created_at desc);
alter table public.cq_users enable row level security;
alter table public.cq_progress enable row level security;
alter table public.cq_attempts enable row level security;
alter table public.cq_events enable row level security;
alter table public.cq_questions enable row level security;
-- No public RLS policies. Never expose service_role key to browser.
