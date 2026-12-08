create table product (
    sku text primary key,
    name text not null,
    supplier text not null,
    on_hand integer not null check (on_hand >= 0),
    lead_days integer not null check (lead_days between 1 and 28)
);

create table sales_import (
    id uuid primary key,
    sku text not null references product,
    series jsonb not null,
    created_at timestamptz not null default now()
);

create table proposal (
    id uuid primary key references sales_import,
    sku text not null references product,
    supplier text not null,
    on_hand integer not null check (on_hand >= 0),
    lead_days integer not null check (lead_days between 1 and 28),
    quantity integer not null check (quantity >= 0),
    forecast jsonb not null,
    status text not null check (status in ('PROPOSED','APPROVED','SENT','FAILED')),
    external_reference text unique,
    check ((external_reference is not null) = (status = 'SENT'))
);

create table outbox (
    proposal_id uuid primary key references proposal,
    attempts integer not null default 0 check (attempts between 0 and 5),
    due_at timestamptz not null default now(),
    completed boolean not null default false,
    last_error text
);
create index outbox_pending on outbox (due_at) where not completed;

create table audit (
    id bigint generated always as identity primary key,
    proposal_id uuid not null references proposal,
    action text not null,
    actor text not null,
    occurred_at timestamptz not null default now()
);
create index audit_by_proposal on audit (proposal_id, id);

insert into product (sku, name, supplier, on_hand, lead_days)
values ('BRG-6205', 'Rillenkugellager 6205', 'Nord Industriebedarf', 45, 7),
       ('FLT-084', 'Hydraulikfilter 84 mm', 'Hanse Filtertechnik', 800, 5);
