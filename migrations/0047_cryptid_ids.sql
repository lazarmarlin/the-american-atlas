-- Cryptid Hunt: two creatures got the wrong id when the full catalog came in.
-- "Bigfoot (Bluff Creek)" (the legendary) took "bigfoot", which already meant the regional Bigfoot,
-- and that one became "bigfoot-wa-or-ca-id". The wild Jackalope got a clumsy one.
-- 1. Bigfoot catches at Bluff Creek (the legendary shows up within about 1.5 miles of it) are the legendary.
update cryptid_specimens set kind = 'bigfoot-bluff-creek'
where kind = 'bigfoot' and abs(lat - 41.2394) < 0.03 and abs(lon - (-123.6522)) < 0.04;
-- 2. The regional Bigfoot gets its id back.
update cryptid_specimens set kind = 'bigfoot' where kind = 'bigfoot-wa-or-ca-id';
-- 3. The wild Jackalope's new id.
update cryptid_specimens set kind = 'jackalope-wild' where kind = 'jackalope-wy-co-ne-sd-tx';
