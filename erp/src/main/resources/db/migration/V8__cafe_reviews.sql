create table cafe_review (
 id uuid primary key,
 payload jsonb not null,
 submitted_by text not null,
 submitted_at timestamptz not null default now(),
 decision text check (decision in ('APPROVED','REJECTED')),
 decided_by text,
 decided_at timestamptz,
 check ((decision is null and decided_at is null and decided_by is null)
     or (decision is not null and decided_at is not null and decided_by is not null))
);
create index cafe_review_inbox on cafe_review ((decision is null) desc, submitted_at desc);
