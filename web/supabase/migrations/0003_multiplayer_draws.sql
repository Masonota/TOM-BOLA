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
