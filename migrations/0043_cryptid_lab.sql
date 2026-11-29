-- Cryptid Hunt: catches made in the test app's lab (a practice trail by you, every creature).
-- They show only in the test app and never count toward the real field guide or badges.
alter table cryptid_specimens add column if not exists test boolean not null default false;
