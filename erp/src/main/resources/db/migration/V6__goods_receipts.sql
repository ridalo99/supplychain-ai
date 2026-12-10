alter table inbound_order drop constraint inbound_order_sku_fkey;
alter table inbound_order add constraint inbound_order_sku_fkey foreign key (sku) references product (sku);

-- Orders created before goods receiving already had a receipt position only on the policy-based path.
insert into inbound_order (reference, sku, source_proposal, expected_on, ordered_quantity)
select p.id::text, p.sku, p.id, coalesce((p.forecast->>'cutoff')::date, i.created_at::date) + p.lead_days, p.quantity
from proposal p join sales_import i on i.id = p.id
where p.status in ('APPROVED', 'SENT', 'FAILED') and p.quantity > 0
on conflict (source_proposal) do nothing;

create table goods_receipt (
    proposal_id uuid not null references inbound_order (source_proposal),
    id uuid not null,
    quantity integer not null check (quantity > 0),
    actor text not null,
    booked_at timestamptz not null default now(),
    primary key (proposal_id, id)
);
