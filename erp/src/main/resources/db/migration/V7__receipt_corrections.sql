alter table goods_receipt add column delivery_note text
    check (delivery_note is null or char_length(btrim(delivery_note)) between 1 and 80);

create table goods_receipt_reversal (
    proposal_id uuid not null,
    id uuid not null,
    receipt_id uuid not null,
    quantity integer not null check (quantity > 0),
    reason text not null check (char_length(btrim(reason)) between 1 and 300),
    actor text not null,
    booked_at timestamptz not null default now(),
    primary key (proposal_id, id),
    foreign key (proposal_id, receipt_id) references goods_receipt (proposal_id, id)
);

create index receipt_reversal_by_booking on goods_receipt_reversal (proposal_id, receipt_id);

create view goods_receipt_movement as
    select id, proposal_id, quantity, actor, booked_at, delivery_note,
           null::uuid as receipt_id, null::text as reason
    from goods_receipt
    union all
    select r.id, r.proposal_id, -r.quantity, r.actor, r.booked_at, original.delivery_note, r.receipt_id, r.reason
    from goods_receipt_reversal r
    join goods_receipt original on (original.proposal_id, original.id) = (r.proposal_id, r.receipt_id);
