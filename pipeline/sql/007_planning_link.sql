-- The council's own page for each application (LinkAppDetails in the national dataset), so a brief can
-- link every counted application to its file. Dublin City Council publishes none. http(s) only.
alter table dw.planning_application add column if not exists link text;
