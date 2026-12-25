PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS cases (tenant TEXT NOT NULL, id TEXT NOT NULL, profile TEXT NOT NULL, PRIMARY KEY(tenant,id));
CREATE TABLE IF NOT EXISTS events (tenant TEXT NOT NULL, case_id TEXT NOT NULL, rev INTEGER NOT NULL, key TEXT NOT NULL, actor TEXT NOT NULL, body TEXT NOT NULL, state TEXT NOT NULL, note TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY(tenant,case_id,rev), UNIQUE(tenant,case_id,key), FOREIGN KEY(tenant,case_id) REFERENCES cases(tenant,id));
CREATE TABLE IF NOT EXISTS capabilities (token TEXT PRIMARY KEY, tenant TEXT NOT NULL, case_id TEXT NOT NULL, role TEXT NOT NULL, FOREIGN KEY(tenant,case_id) REFERENCES cases(tenant,id));
CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, name TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(day,name));
