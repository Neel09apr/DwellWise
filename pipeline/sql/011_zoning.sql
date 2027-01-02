-- The Department of Housing's Generalised Zoning Types, current plans. Idempotent.
-- Non-statutory: a generalised copy of each council's zoning; the council's own plan is the record.

-- One row per zone of a plan. Some 3,000 of these describe 87,000 areas, so their text is kept once.
create table if not exists dw.zoning (
    id          integer primary key,         -- numbered afresh on each load
    authority   text not null,               -- as published, e.g. Cork County
    plan        text not null,
    plan_level  text not null check (plan_level in ('DP', 'LAP')), -- development plan, local area plan
    plan_from   date not null,
    plan_to     date not null,               -- may have passed: the layer keeps plans until replaced
    zone        text not null,               -- the council's own name or code
    objective   text,                        -- the council's own words, cut at 255 characters by the source
    category    text not null,               -- the national type, e.g. Existing residential
    link        text,                        -- the council's plan; http(s) only
    snapshot_id uuid not null references dw.snapshot (id)
);

create table if not exists dw.zoning_area (
    zoning_id   integer not null references dw.zoning (id),
    boundary    geometry(MultiPolygon, 2157) not null, -- simplified to about 2 m by the service
    snapshot_id uuid not null references dw.snapshot (id)
);
create index if not exists zoning_area_boundary_gix on dw.zoning_area using gist (boundary);
