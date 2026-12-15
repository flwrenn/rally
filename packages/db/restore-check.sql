SELECT string_agg(name, ',' ORDER BY id) = :'expected' AS current_schema
FROM drizzle.__drizzle_migrations
\gset
\if :current_schema
SELECT
  (SELECT count(*) FROM public.planned_sessions) AS planned,
  (SELECT count(*) FROM public.logged_sessions) AS logged,
  (SELECT count(*) FROM public.health_samples) AS samples,
  (SELECT count(*) FROM public.health_reads) AS reads,
  (SELECT count(*) FROM public.daily_totals) AS totals;
\endif
