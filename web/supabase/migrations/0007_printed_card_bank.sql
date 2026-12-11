-- TOM-BOLA Web: use the exact 100 printed cards from the December 2026 PDF.
-- Source: TOM-bola_100_nuove_cartelle_FRONTE_CMYK(1).pdf (100 pages).
-- One card per player. Templates are unique within each game; cards may be reused in later games.

create table if not exists public.card_templates (
  template_number smallint primary key check (template_number between 1 and 100),
  card_data jsonb not null
);

alter table public.card_templates enable row level security;
revoke all on public.card_templates from public, anon, authenticated;

alter table public.cards
  add column if not exists template_number smallint;

create unique index if not exists cards_game_template_unique
  on public.cards(game_id, template_number)
  where template_number is not null;

create or replace function public.build_tombola_card_grid(p_rows jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_result jsonb := '[]'::jsonb;
  v_row integer[];
  v_row_values jsonb;
  v_number integer;
  v_row_index integer;
  v_column integer;
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) <> 3 then
    raise exception 'A template must contain exactly three rows';
  end if;
  for v_row_index in 0..2 loop
    v_row_values := p_rows -> v_row_index;
    if jsonb_typeof(v_row_values) <> 'array' or jsonb_array_length(v_row_values) <> 5 then
      raise exception 'Each template row must contain exactly five numbers';
    end if;
    v_row := array_fill(null::integer, array[9]);
    for v_number in select value::integer from jsonb_array_elements_text(v_row_values) as row_numbers(value) loop
      if v_number < 1 or v_number > 90 then raise exception 'Invalid tombola number: %', v_number; end if;
      v_column := case when v_number < 10 then 0 when v_number = 90 then 8 else v_number / 10 end;
      if v_row[v_column + 1] is not null then
        raise exception 'Template row contains two numbers in the same column';
      end if;
      v_row[v_column + 1] := v_number;
    end loop;
    v_result := v_result || jsonb_build_array(to_jsonb(v_row));
  end loop;
  return v_result;
end;
$$;

do $$
declare
  v_templates jsonb := '[[1,[[15,38,42,70,80],[20,58,61,75,87],[7,16,67,78,90]]],[2,[[39,59,60,71,82],[15,45,62,72,86],[5,29,63,75,88]]],[3,[[6,26,60,70,80],[44,58,62,71,81],[19,37,63,72,82]]],[4,[[7,58,60,70,80],[29,39,63,73,88],[17,49,64,76,89]]],[5,[[19,34,66,70,80],[21,57,67,71,81],[9,48,68,72,82]]],[6,[[23,56,60,72,81],[19,42,64,73,82],[4,32,65,76,87]]],[7,[[35,46,60,72,84],[2,21,62,74,87],[17,59,63,76,89]]],[8,[[26,49,61,71,80],[15,39,65,72,84],[6,58,69,74,85]]],[9,[[6,44,60,71,81],[39,53,61,75,82],[16,28,62,79,89]]],[10,[[3,48,60,72,83],[25,58,61,74,84],[14,39,65,76,88]]],[11,[[18,33,62,73,80],[42,57,66,75,81],[9,29,69,78,84]]],[12,[[9,37,63,72,81],[25,48,64,75,82],[12,56,68,77,86]]],[13,[[48,53,61,71,80],[2,31,62,73,82],[19,25,64,79,90]]],[14,[[9,35,62,70,80],[27,43,64,74,82],[18,55,68,78,88]]],[15,[[8,39,61,75,81],[44,52,66,77,84],[13,29,69,78,85]]],[16,[[46,55,60,71,84],[2,11,64,73,86],[25,37,65,76,90]]],[17,[[8,20,60,73,85],[15,44,61,77,86],[37,57,62,79,88]]],[18,[[35,56,60,70,81],[1,29,63,71,82],[13,48,67,74,90]]],[19,[[19,37,61,73,83],[28,58,62,74,84],[5,41,64,78,85]]],[20,[[35,54,63,70,83],[10,22,66,71,84],[8,44,69,72,89]]],[21,[[24,54,60,70,83],[18,49,64,72,85],[8,31,68,77,88]]],[22,[[42,50,65,74,80],[5,25,67,76,82],[12,35,68,77,84]]],[23,[[3,46,66,73,81],[38,58,68,75,82],[11,28,69,79,85]]],[24,[[37,45,60,70,86],[28,59,61,75,89],[3,19,66,78,90]]],[25,[[48,57,63,75,82],[12,38,64,76,84],[7,26,66,78,85]]],[26,[[17,44,63,70,85],[24,36,64,72,86],[6,54,67,73,88]]],[27,[[15,28,60,71,83],[6,36,61,74,84],[44,52,69,75,86]]],[28,[[37,46,63,70,85],[10,55,64,71,87],[9,20,65,72,88]]],[29,[[17,33,63,70,80],[6,25,65,74,81],[47,54,68,78,82]]],[30,[[27,44,61,70,82],[19,55,62,72,85],[5,36,63,79,87]]],[31,[[7,23,63,71,81],[14,37,66,74,83],[49,52,68,79,88]]],[32,[[49,59,64,73,86],[5,18,67,74,87],[26,35,69,78,89]]],[33,[[16,27,60,70,81],[9,37,62,73,83],[49,54,67,76,87]]],[34,[[6,50,63,74,81],[16,34,52,65,82],[27,49,53,77,85]]],[35,[[4,41,50,75,83],[31,42,52,62,84],[19,29,43,55,90]]],[36,[[6,37,42,50,83],[19,46,51,66,84],[29,47,55,71,85]]],[37,[[19,30,40,50,80],[1,41,52,70,83],[20,43,56,60,85]]],[38,[[10,24,43,51,80],[46,52,63,78,82],[4,38,48,53,83]]],[39,[[11,38,40,53,83],[7,25,43,54,86],[45,58,68,73,88]]],[40,[[29,40,50,67,80],[16,41,51,76,84],[2,36,43,55,85]]],[41,[[37,44,52,79,87],[14,28,46,54,89],[8,39,47,57,67]]],[42,[[19,36,45,50,72],[8,37,47,56,87],[22,38,49,59,66]]],[43,[[27,30,41,50,69],[7,34,45,55,90],[18,38,47,57,70]]],[44,[[8,20,30,57,64],[13,21,34,46,59],[22,35,49,77,87]]],[45,[[8,23,31,42,50],[32,44,52,68,76],[17,35,46,55,81]]],[46,[[33,45,50,66,88],[6,26,38,46,51],[19,39,48,52,77]]],[47,[[2,31,41,50,73],[11,26,34,44,51],[36,46,52,68,90]]],[48,[[16,30,41,51,60],[28,31,43,53,82],[9,33,46,56,76]]],[49,[[8,28,31,40,50],[17,35,42,53,87],[38,49,55,66,72]]],[50,[[6,31,40,52,74],[17,32,41,53,67],[29,36,42,58,86]]],[51,[[10,30,40,50,85],[27,38,42,51,69],[7,39,45,52,78]]],[52,[[14,31,42,53,68],[33,47,56,77,81],[5,27,35,48,59]]],[53,[[9,28,30,43,54],[32,46,57,66,78],[19,33,47,58,90]]],[54,[[1,11,31,40,53],[32,45,54,68,88],[29,37,48,56,73]]],[55,[[27,32,45,50,90],[3,18,34,47,54],[35,49,58,66,71]]],[56,[[18,24,30,45,55],[5,25,33,47,78],[27,36,48,61,88]]],[57,[[9,31,40,54,78],[26,32,43,55,68],[10,34,44,59,89]]],[58,[[11,20,33,48,67],[14,23,34,76,86],[1,16,27,38,59]]],[59,[[7,11,20,30,56],[16,21,35,62,76],[18,22,37,45,83]]],[60,[[11,27,41,51,66],[12,49,53,68,90],[3,17,33,55,79]]],[61,[[12,20,31,59,78],[14,21,34,48,90],[8,17,27,36,68]]],[62,[[10,25,30,79,88],[16,27,32,47,69],[5,18,28,35,59]]],[63,[[24,30,40,51,79],[31,41,58,61,86],[9,17,36,42,59]]],[64,[[16,25,31,40,50],[32,41,56,69,90],[2,38,47,57,77]]],[65,[[20,30,40,51,65],[18,31,41,55,73],[5,33,43,58,86]]],[66,[[21,30,43,51,69],[9,33,45,52,83],[19,34,47,53,74]]],[67,[[33,42,51,74,83],[24,34,43,52,62],[7,15,36,49,57]]],[68,[[30,41,52,78,89],[28,32,42,57,67],[7,16,36,46,59]]],[69,[[4,32,40,50,65],[18,24,34,41,51],[35,47,54,75,86]]],[70,[[11,29,31,40,51],[2,33,41,54,75],[34,46,56,65,89]]],[71,[[15,26,30,42,51],[33,44,53,64,88],[9,39,45,59,76]]],[72,[[10,23,30,59,87],[14,27,32,43,70],[6,15,28,34,64]]],[73,[[10,21,32,54,62],[3,11,23,33,79],[18,27,35,49,84]]],[74,[[7,15,34,40,54],[22,36,41,55,67],[39,43,56,77,89]]],[75,[[6,10,22,30,45],[13,24,34,75,89],[19,38,48,57,69]]],[76,[[1,12,21,76,88],[5,16,22,47,51],[8,17,28,38,67]]],[77,[[2,10,24,79,87],[5,13,27,54,64],[9,16,29,33,48]]],[78,[[2,11,20,47,74],[5,12,23,38,68],[7,16,29,53,83]]],[79,[[2,11,21,39,58],[4,13,23,42,80],[6,14,25,69,72]]],[80,[[3,13,21,57,63],[4,14,24,44,77],[9,18,27,35,90]]],[81,[[4,11,21,32,86],[7,13,23,53,65],[8,15,24,42,76]]],[82,[[1,12,21,46,78],[2,13,23,57,90],[3,17,24,32,65]]],[83,[[6,11,23,56,79],[7,13,24,47,87],[9,15,25,36,67]]],[84,[[2,13,22,49,58],[4,14,24,62,88],[5,16,26,38,71]]],[85,[[1,10,21,32,60],[6,14,26,54,90],[9,15,29,46,73]]],[86,[[1,12,22,44,87],[7,14,25,39,51],[8,17,26,65,77]]],[87,[[2,15,22,61,87],[4,17,23,38,77],[5,19,24,47,56]]],[88,[[2,10,21,33,80],[3,11,22,53,71],[4,12,24,44,65]]],[89,[[4,12,23,61,89],[8,15,26,43,58],[9,18,29,39,71]]],[90,[[1,12,20,79,89],[4,14,21,56,64],[8,15,25,35,43]]],[91,[[1,10,22,31,57],[4,12,23,67,72],[6,14,25,40,83]]],[92,[[3,11,20,67,80],[5,13,22,36,50],[6,16,23,40,77]]],[93,[[1,10,20,56,84],[3,12,22,65,75],[5,13,26,34,44]]],[94,[[2,10,20,66,87],[3,12,22,39,56],[4,13,28,45,77]]],[95,[[3,13,23,49,61],[4,14,28,37,57],[5,18,29,73,80]]],[96,[[1,11,20,45,69],[3,17,25,76,81],[8,19,26,30,59]]],[97,[[1,10,20,39,79],[4,13,21,59,65],[7,17,23,48,85]]],[98,[[1,12,21,69,89],[2,13,28,37,75],[3,14,29,49,58]]],[99,[[1,15,22,55,86],[2,17,26,37,69],[3,18,28,45,74]]],[100,[[1,10,22,57,79],[3,16,24,43,89],[4,18,26,36,61]]]]'::jsonb;
  v_template jsonb;
begin
  for v_template in select value from jsonb_array_elements(v_templates) as entries(value) loop
    insert into public.card_templates(template_number, card_data)
    values ((v_template ->> 0)::smallint, public.build_tombola_card_grid(v_template -> 1))
    on conflict (template_number) do update set card_data = excluded.card_data;
  end loop;
end;
$;

do $
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'cards_template_number_fkey'
      and conrelid = 'public.cards'::regclass
  ) then
    alter table public.cards
      add constraint cards_template_number_fkey
      foreign key (template_number)
      references public.card_templates(template_number);
  end if;
end;
$;

create or replace function public.assign_card_template(p_game_id uuid, p_player_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_template_number smallint;
  v_card jsonb;
begin
  select t.template_number, t.card_data
  into v_template_number, v_card
  from public.card_templates t
  where not exists (
    select 1 from public.cards c
    where c.game_id = p_game_id and c.template_number = t.template_number
  )
  order by random()
  limit 1;

  if not found then
    raise exception 'All 100 printed cards are already assigned to this game';
  end if;

  insert into public.cards(game_id, player_id, card_data, template_number)
  values (p_game_id, p_player_id, v_card, v_template_number);

  return v_card;
end;
$$;

revoke all on function public.build_tombola_card_grid(jsonb) from public, anon, authenticated;
revoke all on function public.assign_card_template(uuid, uuid) from public, anon, authenticated;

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
  v_template_number smallint;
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
    select c.card_data, c.template_number into v_card, v_template_number from public.cards c
      where c.player_id = v_player.id order by c.created_at limit 1;
    update public.games set conductor_user_id = case when conductor_user_id is null then v_user_id else conductor_user_id end where id = v_game.id returning * into v_game;
    return jsonb_build_object('game', to_jsonb(v_game), 'player', to_jsonb(v_player), 'card', v_card, 'card_number', v_template_number, 'reused_session', true);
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

  v_card := public.assign_card_template(v_game.id, v_player.id);
  select template_number into v_template_number from public.cards where player_id = v_player.id;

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

  return jsonb_build_object('game', to_jsonb(v_game), 'player', to_jsonb(v_player), 'card', v_card, 'card_number', v_template_number, 'reused_session', false);
end;
$$;


revoke all on function public.join_multi_game(text) from public, anon;
grant execute on function public.join_multi_game(text) to authenticated;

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
  v_template_number smallint;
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
    select c.card_data, c.template_number into v_card, v_template_number from public.cards c
      where c.player_id = v_player.id order by c.created_at limit 1;
    return jsonb_build_object('game', to_jsonb(v_game), 'player', to_jsonb(v_player), 'card', v_card, 'card_number', v_template_number, 'reused_session', true);
  end if;

  -- Individual games are not constrained by the public multi-game lobby slots.
  insert into public.games(mode, status, started_at)
    values ('single', 'active', now()) returning * into v_game;
  insert into public.players(game_id, user_id, display_name)
    values (v_game.id, v_user_id, trim(p_display_name)) returning * into v_player;

  v_card := public.assign_card_template(v_game.id, v_player.id);
  select template_number into v_template_number from public.cards where player_id = v_player.id;
  insert into public.game_events(game_id, event_type, payload)
    values (v_game.id, 'single_game_created', jsonb_build_object('player_id', v_player.id));

  return jsonb_build_object('game', to_jsonb(v_game), 'player', to_jsonb(v_player), 'card', v_card, 'card_number', v_template_number, 'reused_session', false);
end;
$$;

revoke all on function public.join_multi_game(text) from public, anon;
grant execute on function public.join_multi_game(text) to authenticated;


revoke all on function public.create_single_game(text) from public, anon;
grant execute on function public.create_single_game(text) to authenticated;
