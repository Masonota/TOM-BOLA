-- Verify the seeded 100 printed TOM-BOLA cards.
do $$
declare
  v_card record;
  v_row jsonb;
  v_number integer;
  v_prev integer;
  v_count integer;
  v_total integer;
  v_col_count integer;
  v_row_no integer;
  v_col_no integer;
  v_seen integer[];
begin
  if (select count(*) from public.card_templates) <> 100 then
    raise exception 'Expected 100 printed card templates';
  end if;
  if (select count(distinct template_number) from public.card_templates) <> 100
     or (select min(template_number) from public.card_templates) <> 1
     or (select max(template_number) from public.card_templates) <> 100 then
    raise exception 'Printed card numbers must run from 001 to 100';
  end if;
  if (select count(distinct card_data) from public.card_templates) <> 100 then
    raise exception 'Printed card templates are not all unique';
  end if;
  for v_card in select template_number, card_data from public.card_templates order by template_number loop
    if jsonb_array_length(v_card.card_data) <> 3 then raise exception 'Card %: expected 3 rows', v_card.template_number; end if;
    v_seen := array[]::integer[];
    v_total := 0;
    for v_row_no in 0..2 loop
      v_row := v_card.card_data -> v_row_no;
      if jsonb_array_length(v_row) <> 9 then raise exception 'Card %: expected 9 columns', v_card.template_number; end if;
      select count(*) into v_count from jsonb_array_elements(v_row) as cells(value) where value <> 'null'::jsonb;
      if v_count <> 5 then raise exception 'Card % row %: expected 5 numbers', v_card.template_number, v_row_no + 1; end if;
      v_prev := 0;
      for v_col_no in 0..8 loop
        if v_row -> v_col_no <> 'null'::jsonb then
          v_number := (v_row ->> v_col_no)::integer;
          if v_number <= v_prev then raise exception 'Card % row % is not ordered', v_card.template_number, v_row_no + 1; end if;
          if v_number < case when v_col_no = 0 then 1 else v_col_no * 10 end
             or v_number > case when v_col_no = 0 then 9 when v_col_no = 8 then 90 else (v_col_no + 1) * 10 - 1 end then
            raise exception 'Card %: number % is in the wrong column %', v_card.template_number, v_number, v_col_no + 1;
          end if;
          v_prev := v_number;
          if v_number = any(v_seen) then raise exception 'Card % repeats number %', v_card.template_number, v_number; end if;
          v_seen := array_append(v_seen, v_number);
          v_total := v_total + 1;
        end if;
      end loop;
    end loop;
    if v_total <> 15 then raise exception 'Card % does not contain 15 numbers', v_card.template_number; end if;
    for v_col_no in 0..8 loop
      select count(*) into v_col_count from jsonb_array_elements(v_card.card_data) as rows(value)
      where rows.value -> v_col_no <> 'null'::jsonb;
      if v_col_count = 0 then raise exception 'Card % has an empty column %', v_card.template_number, v_col_no + 1; end if;
    end loop;
  end loop;
  raise notice 'OK: 100 printed TOM-BOLA cards imported and validated';
end;
$$;
