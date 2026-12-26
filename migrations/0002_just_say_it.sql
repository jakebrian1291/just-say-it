create table if not exists just_say_it_rooms (
  code text primary key,
  version integer not null default 1,
  state jsonb not null,
  secrets jsonb not null,
  presence jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
