-- TOM-BOLA Web: persistent scheduler for countdown transitions.
-- Apply after 0003_multiplayer_draws.sql.
--
-- Supabase must have the pg_cron extension available. The job runs once per
-- minute, so a game whose countdown expires with no connected browser starts
-- on the next scheduler tick (at most about one minute later).

create extension if not exists pg_cron with schema pg_catalog;

do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'tom-bola-start-due-games';

  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;

  perform cron.schedule(
    'tom-bola-start-due-games',
    '* * * * *',
    'select public.start_due_games();'
  );
end;
$$;
