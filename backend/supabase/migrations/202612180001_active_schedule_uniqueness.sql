create or replace function public.canonical_schedule_days(p_days smallint[])
returns smallint[]
language sql
immutable
strict
set search_path = ''
as $$
  select array(
    select day_value
    from unnest(p_days) as weekdays(day_value)
    order by day_value
  );
$$;

create unique index if not exists cleaning_schedules_no_exact_active_duplicates_idx
  on public.cleaning_schedules (
    room_id,
    assigned_to,
    frequency,
    coalesce(public.canonical_schedule_days(days_of_week), array[]::smallint[]),
    window_start,
    window_end
  )
  where is_active;
