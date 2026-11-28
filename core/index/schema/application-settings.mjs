export const applicationSettingsSchema = `
  CREATE TABLE IF NOT EXISTS application_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    revision INTEGER NOT NULL CHECK (revision >= 0),
    providers TEXT NOT NULL CHECK (json_valid(providers))
  ) STRICT;
`
