alter table proposal drop constraint proposal_status_check;
alter table proposal add constraint proposal_status_check
    check (status in ('PROPOSED','APPROVED','SENT','FAILED','REJECTED'));

alter table audit add column reason text;
alter table audit add constraint rejection_reason_required
    check (action <> 'REJECTED' or (reason is not null and length(trim(reason)) between 1 and 500));
