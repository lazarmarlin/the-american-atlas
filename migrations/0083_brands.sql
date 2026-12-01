-- Equipment brands (brands.ts): labels live in cryptid_bag ("brand:<kind>:<brand>"). A staged
-- photo remembers how good the costume was (better costumes get caught less).
alter table hoax_photos add column if not exists costume_q real not null default 1;
alter table cryptid_photos add column if not exists costume_q real not null default 1;
