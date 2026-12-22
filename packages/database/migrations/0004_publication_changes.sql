ALTER TABLE publication_jobs ADD COLUMN changes TEXT CHECK(changes IS NULL OR json_valid(changes));
