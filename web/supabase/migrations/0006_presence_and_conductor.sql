-- TOM-BOLA Web: connection heartbeats, stale-session cleanup and conductor controls.
-- Apply after 0005_voluntary_game_exit.sql.

alter table public.players
  add column if not exists is_connected boolean not null default true;

alter table public.games
  add column if not exists conductor_user_id uuid references auth.users(id) on delete set null,
  add column if not exists auto_draw_enabled boolean not null default false,
  add column if not exists auto_draw_interval_seconds integer not null default 8
    check (auto_draw_interval_seconds between 5 and 30);

create index if not exists players_presence_idx
  on public.players (game_id, is_connected, last_seen_at);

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
    update public.players set last_seen_at = now(), is_connected = true where id = v_existing.id;
    select * into v_player from public.players where id = v_existing.id;
    select c.card_data into v_card from public.cards c
      where c.player_id = v_player.id order by c.created_at limit 1;
    update public.games set conductor_user_id = case when conductor_user_id is null then v_user_id else conductor_user_id end where id = v_game.id returning * into v_game;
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
        conductor_user_id = coalesce(conductor_user_id, v_user_id),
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

-- TOM-BOLA Web: voluntary exit from a collective game.
-- Apply after 0004_persistent_scheduler.sql.

create or replace function public.leave_multi_game(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_game public.games%rowtype;
  v_player public.players%rowtype;
  v_remaining integer;
  v_new_status text;
  v_countdown_cancelled boolean := false;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  -- Lock the game row so an exit cannot race with another exit or a join.
  select g.* into v_game
  from public.games g
  join public.players p on p.game_id = g.id
  where g.id = p_game_id and p.user_id = v_user_id
  for update of g;

  if not found then
    raise exception 'Player is not part of this game';
  end if;

  -- Once a game has started, keep the player and card so they can return.
  if v_game.status not in ('waiting', 'countdown') then
    return jsonb_build_object(
      'left', false,
      'retained', true,
      'status', v_game.status
    );
  end if;

  delete from public.players
  where game_id = p_game_id and user_id = v_user_id
  returning * into v_player;

  if v_game.conductor_user_id = v_user_id then
    update public.games
    set conductor_user_id = (
      select p.user_id from public.players p
      where p.game_id = p_game_id
      order by p.joined_at asc limit 1
    )
    where id = p_game_id;
  end if;

  select count(*) into v_remaining
  from public.players
  where game_id = p_game_id;

  v_countdown_cancelled := v_game.status = 'countdown' and v_remaining < 4;

  v_new_status := case
    when v_remaining = 0 then 'cancelled'
    when v_countdown_cancelled then 'waiting'
    else v_game.status
  end;

  update public.games
  set player_count = v_remaining,
      status = v_new_status,
      starts_at = case
        when v_remaining = 0 or v_countdown_cancelled then null
        else starts_at
      end
  where id = p_game_id;

  insert into public.game_events(game_id, event_type, payload)
  values (
    p_game_id,
    'player_left',
    jsonb_build_object(
      'player_id', v_player.id,
      'player_count', v_remaining,
      'countdown_cancelled', v_countdown_cancelled,
      'game_cancelled', v_remaining = 0
    )
  );

  return jsonb_build_object(
    'left', true,
    'retained', false,
    'player_count', v_remaining,
    'status', v_new_status,
    'countdown_cancelled', v_countdown_cancelled
  );
end;
$$;

revoke all on function public.leave_multi_game(uuid) from public, anon;
grant execute on function public.leave_multi_game(uuid) to authenticated;

-- TOM-BOLA Web: shared multiplayer draws and prize announcements.
-- Apply after 0002_email_registration.sql.

create or replace function public.draw_multi_number(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_game public.games%rowtype;
  v_number integer;
  v_drawn smallint[];
  v_winners jsonb := '[]'::jsonb;
  v_player record;
  v_card jsonb;
  v_row jsonb;
  v_row_no integer;
  v_hits integer;
  v_total_hits integer;
  v_prize text;
  v_finished boolean := false;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;

  select * into v_game
  from public.games
  where id = p_game_id and mode = 'multi'
  for update;

  if not found then raise exception 'Collective game not found'; end if;

  if not exists (
    select 1 from public.players
    where game_id = p_game_id and user_id = v_user_id
  ) then raise exception 'You are not a participant in this game'; end if;

  if v_game.conductor_user_id is distinct from v_user_id then
    raise exception 'Only the game conductor can draw numbers';
  end if;

  if v_game.status <> 'active' then
    raise exception 'The game is not active';
  end if;

  if v_game.current_draw_index >= 90 then
    raise exception 'All numbers have already been drawn';
  end if;

  select n into v_number
  from generate_series(1, 90) as n
  where not (n = any(v_game.drawn_numbers))
  order by random()
  limit 1;

  if v_number is null then raise exception 'No numbers remain'; end if;

  v_drawn := array_append(v_game.drawn_numbers, v_number::smallint);

  update public.games
  set drawn_numbers = v_drawn,
      current_draw_index = cardinality(v_drawn)
  where id = p_game_id;

  insert into public.game_events(game_id, event_type, payload)
  values (
    p_game_id,
    'number_drawn',
    jsonb_build_object(
      'number', v_number,
      'draw_index', cardinality(v_drawn),
      'drawn_numbers', to_jsonb(v_drawn)
    )
  );

  for v_player in
    select p.id, p.display_name, c.card_data
    from public.players p
    join public.cards c on c.player_id = p.id and c.game_id = p.game_id
    where p.game_id = p_game_id
  loop
    v_card := v_player.card_data;
    v_total_hits := 0;

    for v_row_no in 0..2 loop
      v_row := v_card -> v_row_no;
      select count(*) into v_hits
      from jsonb_array_elements(v_row) as cell(value)
      where cell.value <> 'null'::jsonb
        and (cell.value #>> '{}')::integer = any(v_drawn);

      v_total_hits := v_total_hits + v_hits;
      v_prize := case v_hits
        when 2 then 'Ambo'
        when 3 then 'Terno'
        when 4 then 'Quaterna'
        when 5 then 'Cinquina'
        else null
      end;

      if v_prize is not null then
        insert into public.game_events(game_id, event_type, payload)
        values (
          p_game_id,
          'prize_won',
          jsonb_build_object(
            'player_id', v_player.id,
            'display_name', v_player.display_name,
            'prize', v_prize,
            'row', v_row_no + 1,
            'number', v_number
          )
        );
        v_winners := v_winners || jsonb_build_array(jsonb_build_object(
          'player_id', v_player.id,
          'display_name', v_player.display_name,
          'prize', v_prize,
          'row', v_row_no + 1
        ));
      end if;
    end loop;

    if v_total_hits = 15 then
      insert into public.game_events(game_id, event_type, payload)
      values (
        p_game_id,
        'prize_won',
        jsonb_build_object(
          'player_id', v_player.id,
          'display_name', v_player.display_name,
          'prize', 'Tombola',
          'row', null,
          'number', v_number
        )
      );
      v_winners := v_winners || jsonb_build_array(jsonb_build_object(
        'player_id', v_player.id,
        'display_name', v_player.display_name,
        'prize', 'Tombola',
        'row', null
      ));
      v_finished := true;
    end if;
  end loop;

  if cardinality(v_drawn) >= 90 or v_finished then
    update public.games
    set status = 'finished', finished_at = now()
    where id = p_game_id;
    insert into public.game_events(game_id, event_type, payload)
    values (p_game_id, 'game_finished', jsonb_build_object('reason', case when v_finished then 'tombola' else 'all_numbers_drawn' end));
  end if;

  return jsonb_build_object(
    'number', v_number,
    'draw_index', cardinality(v_drawn),
    'drawn_numbers', to_jsonb(v_drawn),
    'winners', v_winners,
    'finished', v_finished or cardinality(v_drawn) >= 90
  );
end;
$$;

revoke all on function public.draw_multi_number(uuid) from public, anon;
grant execute on function public.draw_multi_number(uuid) to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.game_events;
exception when duplicate_object then null;
when undefined_object then null;
end $$;

create or replace function public.heartbeat_multi_game(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_game public.games%rowtype;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;

  select g.* into v_game
  from public.games g
  join public.players p on p.game_id = g.id
  where g.id = p_game_id and p.user_id = v_user_id
  for update of g;

  if not found then raise exception 'Player is not part of this game'; end if;

  update public.players
  set last_seen_at = now(), is_connected = true
  where game_id = p_game_id and user_id = v_user_id;

  update public.games
  set conductor_user_id = case
    when conductor_user_id is null or not exists (
      select 1 from public.players p
      where p.game_id = p_game_id
        and p.user_id = conductor_user_id
        and p.is_connected = true
        and p.last_seen_at > now() - interval '90 seconds'
    ) then v_user_id
    else conductor_user_id
  end
  where id = p_game_id
  returning * into v_game;

  return jsonb_build_object(
    'connected', true,
    'is_conductor', v_game.conductor_user_id = v_user_id,
    'conductor_user_id', v_game.conductor_user_id
  );
end;
$$;

create or replace function public.set_multi_auto_draw(
  p_game_id uuid,
  p_enabled boolean,
  p_interval_seconds integer default 8
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_game public.games%rowtype;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_interval_seconds not between 5 and 30 then
    raise exception 'Automatic draw interval must be between 5 and 30 seconds';
  end if;

  select * into v_game
  from public.games
  where id = p_game_id and mode = 'multi'
  for update;

  if not found then raise exception 'Collective game not found'; end if;
  if v_game.conductor_user_id is distinct from v_user_id then
    raise exception 'Only the game conductor can control automatic draws';
  end if;
  if v_game.status <> 'active' then
    raise exception 'The game is not active';
  end if;

  update public.games
  set auto_draw_enabled = p_enabled,
      auto_draw_interval_seconds = p_interval_seconds
  where id = p_game_id
  returning * into v_game;

  insert into public.game_events(game_id, event_type, payload)
  values (
    p_game_id,
    case when p_enabled then 'auto_draw_started' else 'auto_draw_stopped' end,
    jsonb_build_object('interval_seconds', v_game.auto_draw_interval_seconds)
  );

  return jsonb_build_object(
    'auto_draw_enabled', v_game.auto_draw_enabled,
    'auto_draw_interval_seconds', v_game.auto_draw_interval_seconds
  );
end;
$$;

create or replace function public.cleanup_stale_multi_players()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_game record;
  v_removed integer := 0;
  v_count integer;
  v_new_status text;
begin
  for v_game in
    select id, status, conductor_user_id
    from public.games
    where mode = 'multi' and status in ('waiting', 'countdown', 'active')
    for update skip locked
  loop
    if v_game.status in ('waiting', 'countdown') then
      with deleted as (
        delete from public.players
        where game_id = v_game.id
          and last_seen_at < now() - interval '120 seconds'
        returning id
      )
      select count(*) into v_count from deleted;
      v_removed := v_removed + v_count;

      select count(*) into v_count
      from public.players where game_id = v_game.id;

      v_new_status := case
        when v_count = 0 then 'cancelled'
        when v_game.status = 'countdown' and v_count < 4 then 'waiting'
        else v_game.status
      end;

      update public.games
      set player_count = v_count,
          status = v_new_status,
          starts_at = case
            when v_new_status <> 'countdown' then null
            else starts_at
          end,
          conductor_user_id = case
            when not exists (
              select 1 from public.players p
              where p.game_id = v_game.id and p.user_id = conductor_user_id
            ) then (
              select p.user_id from public.players p
              where p.game_id = v_game.id
              order by p.joined_at asc limit 1
            )
            else conductor_user_id
          end
      where id = v_game.id;

      if v_count < 4 and v_game.status = 'countdown' then
        insert into public.game_events(game_id, event_type, payload)
        values (v_game.id, 'countdown_cancelled', jsonb_build_object('reason', 'stale_players', 'player_count', v_count));
      end if;
      if v_count = 0 then
        insert into public.game_events(game_id, event_type, payload)
        values (v_game.id, 'game_cancelled', jsonb_build_object('reason', 'all_players_timed_out'));
      end if;
    else
      update public.players
      set is_connected = false
      where game_id = v_game.id
        and is_connected = true
        and last_seen_at < now() - interval '90 seconds';

      update public.games
      set conductor_user_id = case
        when conductor_user_id is null or not exists (
          select 1 from public.players p
          where p.game_id = v_game.id
            and p.user_id = conductor_user_id
            and p.is_connected = true
            and p.last_seen_at > now() - interval '90 seconds'
        ) then (
          select p.user_id from public.players p
          where p.game_id = v_game.id
            and p.is_connected = true
            and p.last_seen_at > now() - interval '90 seconds'
          order by p.joined_at asc limit 1
        )
        else conductor_user_id
      end,
      auto_draw_enabled = case
        when conductor_user_id is null or not exists (
          select 1 from public.players p
          where p.game_id = v_game.id
            and p.user_id = conductor_user_id
            and p.is_connected = true
            and p.last_seen_at > now() - interval '90 seconds'
        ) then false
        else auto_draw_enabled
      end
      where id = v_game.id;
    end if;
  end loop;

  return v_removed;
end;
$$;

revoke all on function public.heartbeat_multi_game(uuid) from public, anon;
grant execute on function public.heartbeat_multi_game(uuid) to authenticated;
revoke all on function public.set_multi_auto_draw(uuid, boolean, integer) from public, anon;
grant execute on function public.set_multi_auto_draw(uuid, boolean, integer) to authenticated;
revoke all on function public.cleanup_stale_multi_players() from public, anon, authenticated;

do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id from cron.job where jobname = 'tom-bola-cleanup-stale-players';
  if v_job_id is not null then perform cron.unschedule(v_job_id); end if;
  perform cron.schedule(
    'tom-bola-cleanup-stale-players',
    '* * * * *',
    'select public.cleanup_stale_multi_players();'
  );
end;
$$;
