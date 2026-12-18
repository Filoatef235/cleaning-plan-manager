drop index if exists public.cleaning_schedules_no_exact_active_duplicates_idx;
drop function if exists public.canonical_schedule_days(smallint[]);

create function public.canonical_schedule_days(p_frequency text, p_days smallint[])
returns smallint[]
language sql
immutable
set search_path = ''
as $$
  select case
    when p_frequency = 'daily' then array[0, 1, 2, 3, 4, 5, 6]::smallint[]
    when p_days is null then array[]::smallint[]
    else array(
      select day_value
      from unnest(p_days) as weekdays(day_value)
      order by day_value
    )
  end;
$$;

create unique index cleaning_schedules_no_exact_active_duplicates_idx
  on public.cleaning_schedules (
    room_id,
    assigned_to,
    public.canonical_schedule_days(frequency, days_of_week),
    window_start,
    window_end
  )
  where is_active;
