-- TOM-BOLA: randomized card generator integrity test.
-- Run after migrations 0001-0006 in Supabase SQL Editor.
do $$
declare
  v_card jsonb;
  v_row jsonb;
  v_number integer;
  v_prev integer;
  v_row_no integer;
  v_col_no integer;
  v_count integer;
  v_total integer;
  v_col_count integer;
  v_seen integer[];
  v_i integer;
begin
  for v_i in 1..500 loop
    v_card := public.generate_tombola_card();
    if jsonb_typeof(v_card) <> 'array' or jsonb_array_length(v_card) <> 3 then
      raise exception 'Card %: expected exactly 3 rows', v_i;
    end if;
    v_seen := array[]::integer[];
    v_total := 0;
    for v_row_no in 0..2 loop
      v_row := v_card -> v_row_no;
      if jsonb_typeof(v_row) <> 'array' or jsonb_array_length(v_row) <> 9 then
        raise exception 'Card % row %: expected 9 columns', v_i, v_row_no + 1;
      end if;
      select count(*) into v_count
      from jsonb_array_elements(v_row) as cell(value)
      where cell.value <> 'null'::jsonb;
      if v_count <> 5 then
        raise exception 'Card % row %: expected 5 numbers, got %', v_i, v_row_no + 1, v_count;
      end if;
      v_prev := 0;
      for v_col_no in 0..8 loop
        if v_row -> v_col_no <> 'null'::jsonb then
          v_number := (v_row ->> v_col_no)::integer;
          if v_number <= v_prev then
            raise exception 'Card % row %: numbers are not ascending', v_i, v_row_no + 1;
          end if;
          v_prev := v_number;
          if v_number < case when v_col_no = 0 then 1 else v_col_no * 10 end
             or v_number > case when v_col_no = 0 then 9 when v_col_no = 8 then 90 else (v_col_no + 1) * 10 - 1 end then
            raise exception 'Card %: number % outside its column range', v_i, v_number;
          end if;
          if v_number = any(v_seen) then
            raise exception 'Card %: duplicate number %', v_i, v_number;
          end if;
          v_seen := array_append(v_seen, v_number);
          v_total := v_total + 1;
        end if;
      end loop;
    end loop;
    if v_total <> 15 then
      raise exception 'Card %: expected 15 numbers, got %', v_i, v_total;
    end if;
    for v_col_no in 0..8 loop
      select count(*) into v_col_count
      from jsonb_array_elements(v_card) as row_data(value)
      where row_data.value -> v_col_no <> 'null'::jsonb;
      if v_col_count = 0 then
        raise exception 'Card %: empty column %', v_i, v_col_no + 1;
      end if;
    end loop;
  end loop;
  raise notice 'OK: 500 valid cards generated';
end;
$$;
