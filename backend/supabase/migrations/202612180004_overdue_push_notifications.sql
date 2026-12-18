create table if not exists public.staff_push_devices (
  user_id uuid not null references public.profiles(id) on delete cascade,
  device_id uuid not null,
  expo_push_token text not null unique,
  platform text not null check (platform in ('android', 'ios')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, device_id)
);

create table if not exists public.overdue_push_deliveries (
  id bigint generated always as identity primary key,
  schedule_id uuid not null references public.cleaning_schedules(id) on delete cascade,
  business_date date not null,
  assigned_to uuid not null references public.profiles(id) on delete cascade,
  device_id uuid not null,
  expo_push_token text not null,
  room_id uuid not null references public.rooms(id) on delete cascade,
  room_name text not null,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  expo_ticket_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  receipt_checked_at timestamptz,
  last_error text,
  unique (schedule_id, business_date, assigned_to, device_id)
);

create index if not exists overdue_push_pending_idx on public.overdue_push_deliveries(status, next_attempt_at);
alter table public.staff_push_devices enable row level security;
alter table public.overdue_push_deliveries enable row level security;
revoke all on public.staff_push_devices, public.overdue_push_deliveries from anon, authenticated;
grant all on public.staff_push_devices, public.overdue_push_deliveries to service_role;
grant usage, select on sequence public.overdue_push_deliveries_id_seq to service_role;
