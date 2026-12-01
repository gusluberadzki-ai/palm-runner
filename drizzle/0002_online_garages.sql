CREATE TABLE online_garages (
  account TEXT NOT NULL,
  model INTEGER NOT NULL,
  color INTEGER NOT NULL DEFAULT 0,
  tune INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (account, model)
);
