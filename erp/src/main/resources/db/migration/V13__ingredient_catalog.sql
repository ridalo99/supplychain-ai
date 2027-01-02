create table ingredient (
 sku text primary key, name text not null, profile text not null,
 unit text not null, purchase_unit text not null
);
insert into ingredient values
 ('coffee-beans','Kaffeebohnen','Café','g','kg'),
 ('milk','Milch','Café','ml','l'),
 ('croissants','Croissants','Café','Stk.','Stk.'),
 ('flour','Mehl','Pizzeria','g','kg'),
 ('mozzarella','Mozzarella','Pizzeria','g','kg'),
 ('tomato-sauce','Tomatensauce','Pizzeria','g','kg'),
 ('salami','Salami','Pizzeria','g','kg'),
 ('mushrooms','Champignons','Pizzeria','g','kg'),
 ('ham','Schinken','Pizzeria','g','kg');
create table ingredient_stock (
 sku text references ingredient, location text check(location in ('Nord','Sued')),
 quantity integer not null check(quantity between 0 and 999999999),
 version integer not null default 1, primary key(sku,location)
);
create table ingredient_offer (
 sku text references ingredient, supplier text references supplier_directory(name) on update cascade,
 unit_price_eur numeric(10,2) not null check(unit_price_eur>0),
 minimum_quantity integer not null check(minimum_quantity>0),
 lead_days integer not null check(lead_days between 1 and 365),
 primary key(sku,supplier)
);
alter table supplier_directory add column reliability integer check(reliability between 0 and 100);
