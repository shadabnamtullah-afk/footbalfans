-- Futsal Pass — STAGING ONLY. Do NOT apply by hand.
-- Per this repo's AGENTS.md, database changes must be applied via Lovable.
-- This file is prepared so Lovable (or the DBA) can apply it as-is.
-- Idempotent: safe to run more than once.

-- 1) Pass columns on the existing players table, which is `users`
--    (avatar_url and jersey_number already exist there — only the new
--    columns are added; IF NOT EXISTS guards every statement).
alter table public.users
  add column if not exists futsal_position text
    check (futsal_position is null or futsal_position in ('goalkeeper', 'defender', 'winger', 'pivot')),
  add column if not exists preferred_foot text
    check (preferred_foot is null or preferred_foot in ('right', 'left', 'both')),
  add column if not exists selected_strengths text[] not null default array['teamwork'];

-- 2) Skill endorsements: one vote per voter, per player, per skill.
create table if not exists public.player_endorsements (
  id uuid primary key default gen_random_uuid(),
  voter_id uuid not null references public.users (id) on delete cascade,
  player_id uuid not null references public.users (id) on delete cascade,
  skill_key text not null check (skill_key in ('teamwork', 'shooting', 'passing', 'dribbling', 'defense', 'speed', 'stamina')),
  created_at timestamptz not null default now(),
  unique (voter_id, player_id, skill_key)
);
create index if not exists player_endorsements_player_id_idx
  on public.player_endorsements (player_id);
create index if not exists player_endorsements_voter_id_idx
  on public.player_endorsements (voter_id);

-- Same RLS model as the rest of the schema: the app uses custom phone+PIN
-- sessions and reaches the database only through the service-role client
-- inside server functions (see src/lib/team/session.server.ts). No
-- auth.uid() is assumed; direct anon/authenticated access is revoked.
grant all on public.player_endorsements to service_role;
alter table public.player_endorsements enable row level security;
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'player_endorsements'
      and policyname = 'service role only'
  ) then
    create policy "service role only" on public.player_endorsements
      for all to service_role using (true) with check (true);
  end if;
end $$;

-- 3) Public player-avatars storage bucket. Uploads go through signed upload
--    URLs created server-side (getPassUploadUrl), exactly like the existing
--    team-images flow; reads use signed URLs created server-side.
insert into storage.buckets (id, name, public)
values ('player-avatars', 'player-avatars', true)
on conflict (id) do nothing;

-- Storage object policies: service role only (same model as the tables).
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'player-avatars service role'
  ) then
    create policy "player-avatars service role" on storage.objects
      for all to service_role
      using (bucket_id = 'player-avatars')
      with check (bucket_id = 'player-avatars');
  end if;
end $$;
