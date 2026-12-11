-- TOM-BOLA Web: email registration, privacy acceptance and optional newsletter consent.
-- Apply after 0001_game_lobby.sql.

create table if not exists public.player_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 32),
  privacy_notice_acknowledged_at timestamptz not null,
  terms_accepted_at timestamptz not null,
  terms_version text not null,
  newsletter_opt_in boolean not null default false,
  newsletter_consent_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint newsletter_consent_consistent check (
    (newsletter_opt_in = false and newsletter_consent_at is null)
    or (newsletter_opt_in = true and newsletter_consent_at is not null)
  )
);

alter table public.player_profiles enable row level security;
revoke all on public.player_profiles from anon, authenticated;
grant select, insert, update on public.player_profiles to authenticated;

drop policy if exists "Players manage their own profile" on public.player_profiles;
create policy "Players manage their own profile"
  on public.player_profiles for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- The three-slot cap applies only to collective games. Individual games are not
-- counted against the public lobby capacity.
create or replace function public.join_multi_game(p_display_name text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_game public.games%rowtype;
  v_player public.players%rowtype;
  v_card jsonb;
  v_existing public.players%rowtype;
  v_active_slots integer;
begin
  if v_user_id is null then raise exception 'Email registration required'; end if;
  if not exists (
    select 1 from public.player_profiles pp
    where pp.user_id = v_user_id and pp.privacy_notice_acknowledged_at is not null and pp.terms_accepted_at is not null
  ) then raise exception 'Complete registration before playing'; end if;
  if p_display_name is null or char_length(trim(p_display_name)) not between 1 and 32 then
    raise exception 'Display name must contain 1 to 32 characters';
  end if;

  perform pg_advisory_xact_lock(hashtext('tom-bola-multi-lobby'));

  select p.* into v_existing
  from public.players p
  join public.games g on g.id = p.game_id
  where p.user_id = v_user_id and g.mode = 'multi'
    and g.status in ('waiting', 'countdown', 'active')
  order by p.joined_at desc limit 1;

  if found then
    select * into v_game from public.games where id = v_existing.game_id;
    select * into v_player from public.players where id = v_existing.id;
    select c.card_data into v_card from public.cards c
      where c.player_id = v_player.id order by c.created_at limit 1;
    return jsonb_build_object('game', to_jsonb(v_game), 'player', to_jsonb(v_player), 'card', v_card, 'reused_session', true);
  end if;

  select * into v_game from public.games
    where mode = 'multi' and status in ('waiting', 'countdown')
    order by created_at limit 1 for update;

  if not found then
    select count(*) into v_active_slots from public.games
      where mode = 'multi' and status in ('waiting', 'countdown', 'active');
    if v_active_slots >= 3 then
      raise exception 'All three collective game slots are currently occupied';
    end if;
    insert into public.games(mode, status) values ('multi', 'waiting')
      returning * into v_game;
    insert into public.game_events(game_id, event_type, payload)
      values (v_game.id, 'game_created', jsonb_build_object('mode', 'multi'));
  end if;

  insert into public.players(game_id, user_id, display_name)
    values (v_game.id, v_user_id, trim(p_display_name))
    returning * into v_player;

  v_card := public.generate_tombola_card();
  insert into public.cards(game_id, player_id, card_data) values (v_game.id, v_player.id, v_card);

  update public.games
    set player_count = player_count + 1,
        status = case when status = 'waiting' and player_count + 1 >= 4 then 'countdown' else status end,
        starts_at = case when status = 'waiting' and player_count + 1 >= 4 then now() + interval '180 seconds' else starts_at end
    where id = v_game.id returning * into v_game;

  insert into public.game_events(game_id, event_type, payload)
    values (v_game.id,
      case when v_game.status = 'countdown' and v_game.player_count = 4 then 'countdown_started' else 'player_joined' end,
      jsonb_build_object('player_count', v_game.player_count, 'starts_at', v_game.starts_at));

  return jsonb_build_object('game', to_jsonb(v_game), 'player', to_jsonb(v_player), 'card', v_card, 'reused_session', false);
end;
$$;

create or replace function public.create_single_game(p_display_name text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_game public.games%rowtype;
  v_player public.players%rowtype;
  v_card jsonb;
begin
  if v_user_id is null then raise exception 'Email registration required'; end if;
  if not exists (
    select 1 from public.player_profiles pp
    where pp.user_id = v_user_id and pp.privacy_notice_acknowledged_at is not null and pp.terms_accepted_at is not null
  ) then raise exception 'Complete registration before playing'; end if;
  if p_display_name is null or char_length(trim(p_display_name)) not between 1 and 32 then
    raise exception 'Display name must contain 1 to 32 characters';
  end if;

  -- Reuse an ongoing individual game if the same player retries the request.
  select p.* into v_player
  from public.players p
  join public.games g on g.id = p.game_id
  where p.user_id = v_user_id and g.mode = 'single' and g.status = 'active'
  order by p.joined_at desc limit 1;

  if found then
    select * into v_game from public.games where id = v_player.game_id;
    select c.card_data into v_card from public.cards c
      where c.player_id = v_player.id order by c.created_at limit 1;
    return jsonb_build_object('game', to_jsonb(v_game), 'player', to_jsonb(v_player), 'card', v_card, 'reused_session', true);
  end if;

  -- Individual games are not constrained by the public multi-game lobby slots.
  insert into public.games(mode, status, started_at)
    values ('single', 'active', now()) returning * into v_game;
  insert into public.players(game_id, user_id, display_name)
    values (v_game.id, v_user_id, trim(p_display_name)) returning * into v_player;

  v_card := public.generate_tombola_card();
  insert into public.cards(game_id, player_id, card_data) values (v_game.id, v_player.id, v_card);
  insert into public.game_events(game_id, event_type, payload)
    values (v_game.id, 'single_game_created', jsonb_build_object('player_id', v_player.id));

  return jsonb_build_object('game', to_jsonb(v_game), 'player', to_jsonb(v_player), 'card', v_card, 'reused_session', false);
end;
$$;

revoke all on function public.join_multi_game(text) from public, anon;
grant execute on function public.join_multi_game(text) to authenticated;
revoke all on function public.create_single_game(text) from public, anon;
grant execute on function public.create_single_game(text) to authenticated;
