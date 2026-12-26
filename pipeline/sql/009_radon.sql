-- The EPA's Radon Risk Map of Ireland, from one dated copy. Idempotent.
-- One row per piece: an area is cut into pieces of at most 128 points, so that finding the
-- piece under a point stays fast. A prediction for an area, never a reading for a site.

create table if not exists dw.radon_area (
    one_in      integer not null check (one_in in (5, 10, 20)), -- "About 1 in N homes in this area is likely ..."
    boundary    geometry(Polygon, 2157) not null,               -- simplified to about 20 m
    snapshot_id uuid not null references dw.snapshot (id)
);
create index if not exists radon_area_boundary_gix on dw.radon_area using gist (boundary);
