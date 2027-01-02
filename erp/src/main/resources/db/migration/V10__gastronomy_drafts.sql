alter table cafe_review add column draft boolean not null default false;
alter table cafe_review add constraint draft_without_decision check (not draft or decision is null);
