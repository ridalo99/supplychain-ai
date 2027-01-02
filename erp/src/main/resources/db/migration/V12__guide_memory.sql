create table guide_memory(
 account text primary key,
 turns jsonb not null,
 saved_at timestamptz not null default now()
);
