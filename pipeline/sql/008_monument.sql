-- Recorded monuments: the National Monuments Service's Sites and Monuments Record. Idempotent.
-- One point per record. The point is not the monument's extent, and about 7% of
-- records are published without one: those rows are kept, with no location, so that a
-- screen can say how many records in the county it could not place.

create table if not exists dw.monument (
    entity_id   text primary key,
    smr_number  text not null,          -- the public reference; one number is used twice
    class       text not null,          -- the Service's own wording, e.g. "Ringfort - rath"
    county      text not null,
    location    geometry(Point, 2157),  -- null: the record gives no location
    snapshot_id uuid not null references dw.snapshot (id)
);
create index if not exists monument_location_gix on dw.monument using gist (location);
