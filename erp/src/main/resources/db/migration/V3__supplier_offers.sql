create table supplier_offer (
    sku text not null references product,
    supplier text not null,
    unit_price_eur numeric(10, 2) not null check (unit_price_eur > 0),
    minimum_quantity integer not null check (minimum_quantity > 0),
    lead_days integer not null check (lead_days between 1 and 365),
    primary key (sku, supplier)
);

insert into supplier_offer (sku, supplier, unit_price_eur, minimum_quantity, lead_days)
values ('PMP-450', 'Rhein Pumpentechnik', 12.40, 50, 7),
       ('PMP-450', 'Elbe Pumpenservice', 12.05, 100, 6),
       ('PMP-450', 'Neckar Industriebedarf', 11.90, 200, 4),
       ('PMP-450', 'Baltik Versorgung', 9.40, 50, 10);
