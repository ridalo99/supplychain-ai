create table supplier_directory (
    id uuid primary key default gen_random_uuid(),
    name text not null unique,
    email text not null default '',
    phone text not null default '',
    version integer not null default 1
);
create unique index supplier_directory_name on supplier_directory(lower(name));
insert into supplier_directory(name)
select supplier from product union select supplier from supplier_offer;
alter table supplier_offer add constraint offer_directory foreign key (supplier)
    references supplier_directory(name) on update cascade;
