-- =====================================================================
-- Tropyglot database (Supabase)
-- Paste this whole file into Supabase → SQL Editor → New query → Run.
-- It is safe to run more than once.
-- =====================================================================

-- Public profile (username shown on the leaderboard)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (char_length(username) between 2 and 24),
  native_lang text default 'en',
  created_at timestamptz not null default now()
);

-- Private learning data (settings, words, history, stats) as one JSON document
create table if not exists public.user_data (
  id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Every XP gain, used for the leaderboard
create table if not exists public.xp_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  language text not null check (char_length(language) <= 10),
  amount int not null check (amount between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists xp_events_lang_time on public.xp_events (language, created_at);
create index if not exists xp_events_user on public.xp_events (user_id);

-- Feedback from learners ("my answer is correct", translation fixes, messages).
-- Read it in Supabase → Table Editor → feedback.
create table if not exists public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  kind text not null check (char_length(kind) <= 40),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Row level security: everyone can read the leaderboard, people can
-- only change their own data.
-- ---------------------------------------------------------------------
alter table public.profiles  enable row level security;
alter table public.user_data enable row level security;
alter table public.xp_events enable row level security;
alter table public.feedback  enable row level security;

drop policy if exists "profiles are public"        on public.profiles;
drop policy if exists "update own profile"         on public.profiles;
drop policy if exists "read own data"              on public.user_data;
drop policy if exists "insert own data"            on public.user_data;
drop policy if exists "update own data"            on public.user_data;
drop policy if exists "xp is public"               on public.xp_events;
drop policy if exists "add own xp"                 on public.xp_events;
drop policy if exists "delete own xp"              on public.xp_events;
drop policy if exists "anyone can send feedback"   on public.feedback;

create policy "profiles are public" on public.profiles for select using (true);
create policy "update own profile"  on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

create policy "read own data"   on public.user_data for select using (auth.uid() = id);
create policy "insert own data" on public.user_data for insert with check (auth.uid() = id);
create policy "update own data" on public.user_data for update using (auth.uid() = id) with check (auth.uid() = id);

create policy "xp is public"  on public.xp_events for select using (true);
create policy "add own xp"    on public.xp_events for insert with check (auth.uid() = user_id);
create policy "delete own xp" on public.xp_events for delete using (auth.uid() = user_id);

-- Anyone may send feedback (only the project owner can read it, in the dashboard).
create policy "anyone can send feedback" on public.feedback for insert
  with check ((user_id is null or user_id = auth.uid()) and octet_length(payload::text) < 20000);

-- ---------------------------------------------------------------------
-- Create a profile automatically when someone signs up
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  wanted text := coalesce(nullif(trim(new.raw_user_meta_data ->> 'username'), ''), split_part(new.email, '@', 1));
  final  text;
begin
  wanted := left(regexp_replace(wanted, '[^[:alnum:]_.-]', '', 'g'), 20);
  if char_length(wanted) < 2 then wanted := 'learner'; end if;
  final := wanted;
  if exists (select 1 from public.profiles where lower(username) = lower(final)) then
    final := wanted || '_' || substr(new.id::text, 1, 3);
  end if;
  insert into public.profiles (id, username, native_lang)
  values (new.id, final, coalesce(new.raw_user_meta_data ->> 'native_lang', 'en'));
  insert into public.user_data (id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Lets a logged-in user delete their own account (and, through cascades, all their data)
create or replace function public.delete_my_account()
returns void language sql security definer set search_path = public as $$
  delete from auth.users where id = auth.uid();
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------------
-- Leaderboard views
-- ---------------------------------------------------------------------
create or replace view public.leaderboard with (security_invoker = true) as
select
  p.id as user_id,
  p.username,
  e.language,
  sum(e.amount)::int as xp_total,
  coalesce(sum(e.amount) filter (where e.created_at > now() - interval '7 days'), 0)::int as xp_week
from public.xp_events e
join public.profiles p on p.id = e.user_id
group by p.id, p.username, e.language;

create or replace view public.leaderboard_all with (security_invoker = true) as
select
  p.id as user_id,
  p.username,
  sum(e.amount)::int as xp_total,
  coalesce(sum(e.amount) filter (where e.created_at > now() - interval '7 days'), 0)::int as xp_week,
  count(distinct e.language)::int as languages
from public.xp_events e
join public.profiles p on p.id = e.user_id
group by p.id, p.username;

grant select on public.leaderboard, public.leaderboard_all to anon, authenticated;
