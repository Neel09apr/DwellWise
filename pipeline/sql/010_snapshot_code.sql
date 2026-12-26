-- What loaded a snapshot, so a later run with the same data and the same code can keep its rows.
-- Null on runs before this column: their sources load once more.
alter table dw.snapshot add column if not exists code_sha256 text;
-- True when the run found nothing new and kept the rows of an earlier snapshot.
alter table dw.snapshot add column if not exists unchanged boolean not null default false;
