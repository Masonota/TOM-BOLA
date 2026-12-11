-- TOM-BOLA Web: database foundation, public lobby and anonymous player entry.
-- Apply with: supabase db push

create extension if not exists pgcrypto;

create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  mode text not null check (mode in ('single', 'multi')),
  status text not null default 'waiting'
    check (status in ('waiting', 'countdown', 'active', 'finished', 'cancelled')),
  player_count integer not null default 0 check (player_count >= 0),
  created_at timestamptz not null default now(),
  starts_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  current_draw_index integer not null default 0 check (current_draw_index between 0 and 90),
  drawn_numbers smallint[] not null default '{}'
);

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 32),
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (game_id, user_id),
  unique (game_id, id)
);

create table if not exists public.cards (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  player_id uuid not null,
  card_data jsonb not null,
  created_at timestamptz not null default now(),
  foreign key (game_id, player_id) references public.players(game_id, id) on delete cascade
);

create table if not exists public.game_events (
  id bigint generated always as identity primary key,
  game_id uuid not null references public.games(id) on delete cascade,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists games_lobby_idx
  on public.games (mode, status, created_at)
  where status in ('waiting', 'countdown');
create index if not exists players_game_idx on public.players (game_id);
create index if not exists cards_player_idx on public.cards (player_id);
create index if not exists game_events_game_idx on public.game_events (game_id, id);

-- A standard 90-number Italian tombola card: 3 rows x 9 columns, 15 numbers.
-- Columns represent 1-9, 10-19, ... 80-90; every row has 5 numbers.
create or replace function public.generate_tombola_card()
returns jsonb
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  mask integer[][];
  grid integer[][];
  col_counts integer[];
  nums integer[];
  selected_cols integer[];
  row_no integer;
  col_no integer;
  picked integer;
  low_n integer;
  high_n integer;
  idx integer;
  attempts integer := 0;
begin
  loop
    attempts := attempts + 1;
    if attempts > 10000 then
      raise exception 'Unable to generate a valid tombola card';
    end if;
    mask := array_fill(0, array[3,9]);
    col_counts := array_fill(0, array[9]);
    for row_no in 1..3 loop
      selected_cols := array[]::integer[];
      while coalesce(array_length(selected_cols, 1), 0) < 5 loop
        picked := 1 + floor(random() * 9)::integer;
        if not (picked = any(selected_cols)) then
          selected_cols := array_append(selected_cols, picked);
          mask[row_no][picked] := 1;
          col_counts[picked] := col_counts[picked] + 1;
        end if;
      end loop;
    end loop;
    exit when 0 <> all(col_counts);
  end loop;

  grid := array_fill(null::integer, array[3,9]);
  for col_no in 1..9 loop
    low_n := case when col_no = 1 then 1 else (col_no - 1) * 10 end;
    high_n := case when col_no = 1 then 9 when col_no = 9 then 90 else col_no * 10 - 1 end;
    select array_agg(v order by v)
      into nums
      from (
        select n as v
        from generate_series(low_n, high_n) as n
        order by random()
        limit col_counts[col_no]
      ) chosen;
    idx := 1;
    for row_no in 1..3 loop
      if mask[row_no][col_no] = 1 then
        grid[row_no][col_no] := nums[idx];
        idx := idx + 1;
      end if;
    end loop;
  end loop;
  return to_jsonb(grid);
end;
$$;

alter table public.games enable row level security;
alter table public.players enable row level security;
alter table public.cards enable row level security;
alter table public.game_events enable row level security;

drop policy if exists "Lobby games are readable" on public.games;
create policy "Lobby games are readable"
  on public.games for select to anon, authenticated
  using (status in ('waiting', 'countdown', 'active'));

drop policy if exists "Players can read their own player record" on public.players;
create policy "Players can read their own player record"
  on public.players for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Players can read their own cards" on public.cards;
create policy "Players can read their own cards"
  on public.cards for select to authenticated
  using (exists (
    select 1 from public.players p
    where p.id = cards.player_id and p.user_id = auth.uid()
  ));

drop policy if exists "Game events are readable by participants" on public.game_events;
create policy "Game events are readable by participants"
  on public.game_events for select to authenticated
  using (exists (
    select 1 from public.players p
    where p.game_id = game_events.game_id and p.user_id = auth.uid()
  ));

-- No direct client writes: all state transitions go through SECURITY DEFINER RPCs.
revoke all on public.games, public.players, public.cards, public.game_events from anon, authenticated;
grant select on public.games to anon, authenticated;
grant select on public.players, public.cards, public.game_events to authenticated;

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
  if v_user_id is null then
    raise exception 'Anonymous sign-in required';
  end if;
  if p_display_name is null or char_length(trim(p_display_name)) not between 1 and 32 then
    raise exception 'Display name must contain 1 to 32 characters';
  end if;

  -- Serialize joins/creation so two simultaneous requests cannot exceed 3 game slots.
  perform pg_advisory_xact_lock(hashtext('tom-bola-multi-lobby'));

  select p.* into v_existing
  from public.players p
  join public.games g on g.id = p.game_id
  where p.user_id = v_user_id
    and g.mode = 'multi'
    and g.status in ('waiting', 'countdown', 'active')
  order by p.joined_at desc
  limit 1;

  if found then
    select * into v_game from public.games where id = v_existing.game_id;
    select * into v_player from public.players where id = v_existing.id;
    select c.card_data into v_card from public.cards c
      where c.player_id = v_player.id order by c.created_at limit 1;
    return jsonb_build_object('game', to_jsonb(v_game), 'player', to_jsonb(v_player), 'card', v_card, 'reused_session', true);
  end if;

  select * into v_game
  from public.games
  where mode = 'multi' and status in ('waiting', 'countdown')
  order by created_at
  limit 1
  for update;

  if not found then
    select count(*) into v_active_slots
    from public.games
    where status in ('waiting', 'countdown', 'active');
    if v_active_slots >= 3 then
      raise exception 'All three game slots are currently occupied';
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
  insert into public.cards(game_id, player_id, card_data)
    values (v_game.id, v_player.id, v_card);

  update public.games
    set player_count = player_count + 1,
        status = case when status = 'waiting' and player_count + 1 >= 4 then 'countdown' else status end,
        starts_at = case when status = 'waiting' and player_count + 1 >= 4 then now() + interval '180 seconds' else starts_at end
    where id = v_game.id
    returning * into v_game;

  insert into public.game_events(game_id, event_type, payload)
    values (
      v_game.id,
      case when v_game.status = 'countdown' and v_game.player_count = 4 then 'countdown_started' else 'player_joined' end,
      jsonb_build_object('player_count', v_game.player_count, 'starts_at', v_game.starts_at)
    );

  return jsonb_build_object('game', to_jsonb(v_game), 'player', to_jsonb(v_player), 'card', v_card, 'reused_session', false);
end;
$$;

revoke all on function public.generate_tombola_card() from public, anon, authenticated;
revoke all on function public.join_multi_game(text) from public, anon;
grant execute on function public.join_multi_game(text) to authenticated;

-- Supabase Realtime: lobby clients subscribe to game row changes.
do $$
begin
  alter publication supabase_realtime add table public.games;
exception when duplicate_object then null;
when undefined_object then null;
end $$;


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
  v_active_slots integer;
begin
  if v_user_id is null then
    raise exception 'Anonymous sign-in required';
  end if;
  if p_display_name is null or char_length(trim(p_display_name)) not between 1 and 32 then
    raise exception 'Display name must contain 1 to 32 characters';
  end if;

  perform pg_advisory_xact_lock(hashtext('tom-bola-multi-lobby'));

  select p.* into v_player
  from public.players p
  join public.games g on g.id = p.game_id
  where p.user_id = v_user_id and g.mode = 'single' and g.status = 'active'
  order by p.joined_at desc
  limit 1;

  if found then
    select * into v_game from public.games where id = v_player.game_id;
    select c.card_data into v_card from public.cards c where c.player_id = v_player.id order by c.created_at limit 1;
    return jsonb_build_object('game', to_jsonb(v_game), 'player', to_jsonb(v_player), 'card', v_card, 'reused_session', true);
  end if;

  select count(*) into v_active_slots
  from public.games
  where status in ('waiting', 'countdown', 'active');
  if v_active_slots >= 3 then
    raise exception 'All three game slots are currently occupied';
  end if;

  insert into public.games(mode, status, started_at)
    values ('single', 'active', now())
    returning * into v_game;

  insert into public.players(game_id, user_id, display_name)
    values (v_game.id, v_user_id, trim(p_display_name))
    returning * into v_player;

  v_card := public.generate_tombola_card();
  insert into public.cards(game_id, player_id, card_data)
    values (v_game.id, v_player.id, v_card);

  insert into public.game_events(game_id, event_type, payload)
    values (v_game.id, 'single_game_created', jsonb_build_object('player_id', v_player.id));

  return jsonb_build_object('game', to_jsonb(v_game), 'player', to_jsonb(v_player), 'card', v_card, 'reused_session', false);
end;
$$;

revoke all on function public.create_single_game(text) from public, anon;
grant execute on function public.create_single_game(text) to authenticated;


-- Uses the database clock, not a browser timer, to start games whose countdown expired.
-- The lobby calls this RPC while open; a scheduled server invocation can be added for
-- deployments where games must advance even when every browser tab is closed.
create or replace function public.start_due_games()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_game_id uuid;
  v_started integer := 0;
begin
  for v_game_id in
    select id
    from public.games
    where status = 'countdown' and starts_at <= now()
    for update skip locked
  loop
    update public.games
      set status = 'active', started_at = now()
      where id = v_game_id and status = 'countdown' and starts_at <= now();

    if found then
      insert into public.game_events(game_id, event_type, payload)
        values (v_game_id, 'game_started', jsonb_build_object('started_at', now()));
      v_started := v_started + 1;
    end if;
  end loop;
  return v_started;
end;
$$;

revoke all on function public.start_due_games() from public;
grant execute on function public.start_due_games() to anon, authenticated;
