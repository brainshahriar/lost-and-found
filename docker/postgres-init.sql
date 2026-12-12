-- Runs once, the first time the local Postgres container starts with an empty volume.
-- The main database (lostfound) is created by POSTGRES_DB; this adds a separate
-- database for the automated integration tests so `npm test` never touches dev data.
CREATE DATABASE lostfound_test;
