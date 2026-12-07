-- Run once in Supabase SQL Editor after pushing the Drizzle schema.

-- 1. Database-enforced immutability trigger on append-only tables
create or replace function prevent_ledger_mutation()
returns trigger as $$
begin
  raise exception 'Table % is strictly append-only. UPDATE and DELETE are prohibited.', TG_TABLE_NAME;
end;
$$ language plpgsql;

drop trigger if exists trg_immutable_ledger_entries on ledger_entries;
create trigger trg_immutable_ledger_entries
  before update or delete on ledger_entries
  for each row execute function prevent_ledger_mutation();

drop trigger if exists trg_immutable_ledger_confirmations on ledger_entry_confirmations;
create trigger trg_immutable_ledger_confirmations
  before update or delete on ledger_entry_confirmations
  for each row execute function prevent_ledger_mutation();

drop trigger if exists trg_immutable_proposal_responses on proposal_responses;
create trigger trg_immutable_proposal_responses
  before update or delete on proposal_responses
  for each row execute function prevent_ledger_mutation();

-- 2. Enable Realtime replication
alter publication supabase_realtime add table ledger_entries;
alter publication supabase_realtime add table ledger_entry_confirmations;
alter publication supabase_realtime add table agent_proposals;
alter publication supabase_realtime add table proposal_responses;

-- 3. Enable RLS so browser Realtime only broadcasts authorized order events
alter table ledger_entries enable row level security;
alter table ledger_entry_confirmations enable row level security;
alter table agent_proposals enable row level security;
alter table proposal_responses enable row level security;

drop policy if exists "Users can view ledger entries for their own orders" on ledger_entries;
create policy "Users can view ledger entries for their own orders"
on ledger_entries for select
using (
  exists (
    select 1 from job_orders
    where job_orders.id = ledger_entries.order_id
      and (
        job_orders.jeweller_id = (select auth.jwt()->>'sub')
        or job_orders.karigar_id = (select auth.jwt()->>'sub')
      )
  )
);

drop policy if exists "Users can view confirmations for their own orders" on ledger_entry_confirmations;
create policy "Users can view confirmations for their own orders"
on ledger_entry_confirmations for select
using (
  exists (
    select 1 from ledger_entries
    join job_orders on job_orders.id = ledger_entries.order_id
    where ledger_entries.id = ledger_entry_confirmations.entry_id
      and (
        job_orders.jeweller_id = (select auth.jwt()->>'sub')
        or job_orders.karigar_id = (select auth.jwt()->>'sub')
      )
  )
);

drop policy if exists "Users can view proposals for their own orders" on agent_proposals;
create policy "Users can view proposals for their own orders"
on agent_proposals for select
using (
  exists (
    select 1 from job_orders
    where job_orders.id = agent_proposals.order_id
      and (
        job_orders.jeweller_id = (select auth.jwt()->>'sub')
        or job_orders.karigar_id = (select auth.jwt()->>'sub')
      )
  )
);

drop policy if exists "Users can view proposal responses for their own orders" on proposal_responses;
create policy "Users can view proposal responses for their own orders"
on proposal_responses for select
using (
  exists (
    select 1 from agent_proposals
    join job_orders on job_orders.id = agent_proposals.order_id
    where agent_proposals.id = proposal_responses.proposal_id
      and (
        job_orders.jeweller_id = (select auth.jwt()->>'sub')
        or job_orders.karigar_id = (select auth.jwt()->>'sub')
      )
  )
);
