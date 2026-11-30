-- Your field station's look (a tent to start; the rest from the outfitters).
alter table hunt_wallet add column if not exists station text;
