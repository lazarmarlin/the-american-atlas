-- Pets from Squatchslist come with a quirk (station.ts QUIRKS), for life.
alter table hunt_pets add column if not exists quirk text;
