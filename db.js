// Database setup: Node's built-in SQLite (node:sqlite), with full-text search (FTS5) on quotes.
// Built in to Node 22.13+, so there is nothing to compile — it runs the same on Windows, Mac and hosting servers.
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'quotes.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const raw = new DatabaseSync(DB_PATH);
raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

// A small adapter so the rest of the app can use the familiar better-sqlite3 style:
//  - named values like @viewer can be passed as { viewer: 1 }, and extra keys are ignored
//  - db.transaction(fn) runs fn inside BEGIN / COMMIT, rolling back on error
function prepare(sql) {
  const stmt = raw.prepare(sql);
  const names = [...new Set((sql.match(/@\w+/g) || []).map(n => n.slice(1)))];
  const bind = args => {
    if (args.length === 1 && args[0] && typeof args[0] === 'object' && !Array.isArray(args[0])) {
      const picked = {};
      for (const n of names) picked[n] = args[0][n] === undefined ? null : args[0][n];
      return [picked];
    }
    return args;
  };
  return {
    run: (...args) => stmt.run(...bind(args)),
    get: (...args) => stmt.get(...bind(args)),
    all: (...args) => stmt.all(...bind(args)),
  };
}

function transaction(fn) {
  return (...args) => {
    raw.exec('BEGIN');
    try { const result = fn(...args); raw.exec('COMMIT'); return result; }
    catch (err) { raw.exec('ROLLBACK'); throw err; }
  };
}

const db = { prepare, transaction, exec: sql => raw.exec(sql) };

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name  TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS books (
  id         INTEGER PRIMARY KEY,
  title      TEXT NOT NULL,
  author     TEXT NOT NULL,
  year       INTEGER,
  genre      TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (title COLLATE NOCASE, author COLLATE NOCASE)
);

CREATE TABLE IF NOT EXISTS quotes (
  id         INTEGER PRIMARY KEY,
  book_id    INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  text       TEXT NOT NULL,
  speaker    TEXT,                -- optional: who says it / chapter
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_quotes_book ON quotes(book_id);

CREATE TABLE IF NOT EXISTS likes (
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quote_id INTEGER NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, quote_id)
);

-- Full-text index over quote text, kept in sync by triggers
CREATE VIRTUAL TABLE IF NOT EXISTS quotes_fts USING fts5(
  text, speaker, content='quotes', content_rowid='id', tokenize='porter unicode61'
);
CREATE TRIGGER IF NOT EXISTS quotes_ai AFTER INSERT ON quotes BEGIN
  INSERT INTO quotes_fts(rowid, text, speaker) VALUES (new.id, new.text, new.speaker);
END;
CREATE TRIGGER IF NOT EXISTS quotes_ad AFTER DELETE ON quotes BEGIN
  INSERT INTO quotes_fts(quotes_fts, rowid, text, speaker) VALUES ('delete', old.id, old.text, old.speaker);
END;
CREATE TRIGGER IF NOT EXISTS quotes_au AFTER UPDATE ON quotes BEGIN
  INSERT INTO quotes_fts(quotes_fts, rowid, text, speaker) VALUES ('delete', old.id, old.text, old.speaker);
  INSERT INTO quotes_fts(rowid, text, speaker) VALUES (new.id, new.text, new.speaker);
END;
`);

module.exports = db;
