alter table public.users
  add column if not exists futsal_position text
    check (futsal_position is null or futsal_position in ('goalkeeper', 'defender', 'winger', 'pivot')),
  add column if not exists preferred_foot text
    check (preferred_foot is null or preferred_foot in ('right', 'left', 'both')),
  add column if not exists selected_strengths text[] not null default array['teamwork'];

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