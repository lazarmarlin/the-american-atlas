-- Your display case (graded photos friends can see) and the slab label look you bought.
alter table cryptid_photos add column if not exists shown boolean not null default false;
alter table cryptid_photos add column if not exists thumb text;
alter table hunt_wallet add column if not exists slab_look text;
