-- Shares trade to the penny: the wallet's cents (0-99) on top of its whole dollars, and what
-- you've spent on each holding in cents.
alter table hunt_wallet add column if not exists cents integer not null default 0;
alter table hunt_shares add column if not exists spent_cents bigint;
update hunt_shares set spent_cents = spent * 100 where spent_cents is null;
alter table hunt_shares alter column spent_cents set default 0;
