alter table cafe_review add column erp_reference text unique;
alter table cafe_review add constraint erp_requires_approval check (erp_reference is null or (not draft and decision is not distinct from 'APPROVED'));
