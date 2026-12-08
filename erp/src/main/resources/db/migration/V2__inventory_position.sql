create table procurement_policy (
    sku text primary key references product,
    safety_stock integer not null check (safety_stock between 0 and 10000000),
    reserved_stock integer not null check (reserved_stock between 0 and 10000000)
);

-- A failed transmission keeps the expected receipt until reconciliation.
-- A receipt or cancellation workflow can eventually close these positions.
create table inbound_order (
    reference text primary key,
    sku text not null references procurement_policy,
    source_proposal uuid unique references proposal,
    expected_on date not null,
    ordered_quantity integer not null check (ordered_quantity > 0),
    received_quantity integer not null default 0
        check (received_quantity between 0 and ordered_quantity)
);
create index inbound_by_sku_date on inbound_order (sku, expected_on);

alter table proposal add column inventory_position jsonb;

insert into product (sku, name, supplier, on_hand, lead_days)
values ('PMP-450', 'Kühlmittelpumpe 450', 'Rhein Pumpentechnik', 140, 7);

insert into procurement_policy (sku, safety_stock, reserved_stock)
values ('PMP-450', 35, 25);

insert into inbound_order (reference, sku, expected_on, ordered_quantity, received_quantity)
values ('DEMO-EK-0001', 'PMP-450', '2025-11-27', 125, 25),
       ('DEMO-EK-0002', 'PMP-450', '2025-12-03', 80, 0);
