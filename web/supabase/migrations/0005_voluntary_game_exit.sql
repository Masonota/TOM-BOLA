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
