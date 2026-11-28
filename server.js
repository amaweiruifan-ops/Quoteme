// Quote Me — Express API + static front end
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('./db');
const { seedIfEmpty, GENRES } = require('./seed');

seedIfEmpty();

const app = express();
const PORT = process.env.PORT || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const SESSION_DAYS = 30;

app.set('trust proxy', 1);
app.use(express.json({ limit: '20kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ---------- helpers ----------
const clean = (s, max) => (typeof s === 'string' ? s.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function setSessionCookie(res, token, maxAgeSec) {
  const parts = [`sid=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAgeSec}`];
  if (IS_PROD) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = Date.now() + SESSION_DAYS * 864e5;
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, expires);
  setSessionCookie(res, token, SESSION_DAYS * 86400);
}

// Attach req.user when a valid session cookie is present
app.use((req, _res, next) => {
  const token = parseCookies(req).sid;
  if (token) {
    const row = db.prepare(`SELECT u.id, u.email, u.display_name FROM sessions s JOIN users u ON u.id = s.user_id
                            WHERE s.token = ? AND s.expires_at > ?`).get(token, Date.now());
    if (row) req.user = row;
  }
  next();
});

const requireAuth = (req, res, next) => (req.user ? next() : res.status(401).json({ error: 'Please log in first.' }));

// Very small in-memory rate limiter for auth endpoints
const attempts = new Map();
function rateLimit(max, windowMs) {
  return (req, res, next) => {
    const key = req.ip + req.path, now = Date.now();
    const list = (attempts.get(key) || []).filter(t => now - t < windowMs);
    if (list.length >= max) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
    list.push(now); attempts.set(key, list); next();
  };
}

// Shared SELECT for quotes with book info, like count and whether the viewer liked it
const QUOTE_SELECT = `
  SELECT q.id, q.text, q.speaker, q.created_at, q.book_id,
         b.title, b.author, b.year, b.genre,
         u.display_name AS added_by, q.user_id,
         (SELECT COUNT(*) FROM likes l WHERE l.quote_id = q.id) AS likes,
         EXISTS(SELECT 1 FROM likes l WHERE l.quote_id = q.id AND l.user_id = @viewer) AS liked
  FROM quotes q JOIN books b ON b.id = q.book_id LEFT JOIN users u ON u.id = q.user_id`;
const viewer = req => ({ viewer: req.user ? req.user.id : -1 });
const fmt = q => ({ ...q, liked: !!q.liked, mine: false });
const withMine = (req, rows) => rows.map(q => ({ ...fmt(q), mine: !!req.user && q.user_id === req.user.id }));

// Turn user input into a safe FTS5 query: each word quoted, last word prefix-matched
function ftsQuery(q) {
  const words = q.toLowerCase().match(/[\p{L}\p{N}']+/gu) || [];
  if (!words.length) return null;
  return words.map((w, i) => `"${w.replace(/"/g, '')}"${i === words.length - 1 ? '*' : ''}`).join(' ');
}

// ---------- auth ----------
app.post('/api/auth/register', rateLimit(10, 15 * 60e3), (req, res) => {
  const email = clean(req.body.email, 200).toLowerCase();
  const name = clean(req.body.name, 60);
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (!name) return res.status(400).json({ error: 'Choose a display name.' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email))
    return res.status(409).json({ error: 'An account with that email already exists.' });
  const hash = bcrypt.hashSync(password, 12);
  const { lastInsertRowid } = db.prepare('INSERT INTO users (email, display_name, password_hash) VALUES (?, ?, ?)').run(email, name, hash);
  createSession(res, lastInsertRowid);
  res.status(201).json({ user: { id: lastInsertRowid, email, display_name: name } });
});

app.post('/api/auth/login', rateLimit(10, 15 * 60e3), (req, res) => {
  const email = clean(req.body.email, 200).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash))
    return res.status(401).json({ error: 'Email or password is incorrect.' });
  createSession(res, user.id);
  res.json({ user: { id: user.id, email: user.email, display_name: user.display_name } });
});

app.post('/api/auth/logout', (req, res) => {
  const token = parseCookies(req).sid;
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  setSessionCookie(res, '', 0);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => res.json({ user: req.user || null }));

// ---------- catalogue ----------
app.get('/api/genres', (_req, res) => res.json({ genres: GENRES }));

app.get('/api/stats', (_req, res) => {
  const s = db.prepare(`SELECT (SELECT COUNT(*) FROM quotes) AS quotes, (SELECT COUNT(*) FROM books) AS books,
                        (SELECT COUNT(*) FROM users) AS readers`).get();
  res.json(s);
});

app.get('/api/books', (req, res) => {
  const genre = clean(req.query.genre, 60);
  const q = clean(req.query.q, 100);
  const rows = db.prepare(`
    SELECT b.*, (SELECT COUNT(*) FROM quotes WHERE book_id = b.id) AS quote_count
    FROM books b
    WHERE (@genre = '' OR b.genre = @genre)
      AND (@q = '' OR b.title LIKE '%' || @q || '%' OR b.author LIKE '%' || @q || '%')
    ORDER BY b.title COLLATE NOCASE`).all({ genre, q });
  res.json({ books: rows });
});

app.get('/api/books/:id', (req, res) => {
  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(req.params.id);
  if (!book) return res.status(404).json({ error: 'Book not found.' });
  const quotes = db.prepare(`${QUOTE_SELECT} WHERE q.book_id = @id ORDER BY likes DESC, q.id ASC`)
    .all({ ...viewer(req), id: book.id });
  res.json({ book, quotes: withMine(req, quotes) });
});

app.post('/api/books', requireAuth, (req, res) => {
  const title = clean(req.body.title, 200);
  const author = clean(req.body.author, 120);
  const genre = clean(req.body.genre, 60);
  const year = Number.isInteger(+req.body.year) && +req.body.year > -3000 && +req.body.year <= new Date().getFullYear() + 1 ? +req.body.year : null;
  if (!title || !author) return res.status(400).json({ error: 'Title and author are required.' });
  if (!GENRES.includes(genre)) return res.status(400).json({ error: 'Pick a genre from the list.' });
  const existing = db.prepare('SELECT * FROM books WHERE title = ? COLLATE NOCASE AND author = ? COLLATE NOCASE').get(title, author);
  if (existing) return res.status(200).json({ book: existing, existed: true });
  const { lastInsertRowid } = db.prepare('INSERT INTO books (title, author, year, genre, created_by) VALUES (?, ?, ?, ?, ?)')
    .run(title, author, year, genre, req.user.id);
  res.status(201).json({ book: db.prepare('SELECT * FROM books WHERE id = ?').get(lastInsertRowid) });
});

// ---------- quotes ----------
app.post('/api/books/:id/quotes', requireAuth, (req, res) => {
  const book = db.prepare('SELECT id FROM books WHERE id = ?').get(req.params.id);
  if (!book) return res.status(404).json({ error: 'Book not found.' });
  const text = clean(req.body.text, 1000).replace(/^["“”']+|["“”']+$/g, '');
  const speaker = clean(req.body.speaker, 100) || null;
  if (text.length < 3) return res.status(400).json({ error: 'The quote is too short.' });
  const dup = db.prepare('SELECT id FROM quotes WHERE book_id = ? AND lower(text) = lower(?)').get(book.id, text);
  if (dup) return res.status(409).json({ error: 'That quote is already in the archive for this book.' });
  const { lastInsertRowid } = db.prepare('INSERT INTO quotes (book_id, text, speaker, user_id) VALUES (?, ?, ?, ?)')
    .run(book.id, text, speaker, req.user.id);
  const q = db.prepare(`${QUOTE_SELECT} WHERE q.id = @id`).get({ ...viewer(req), id: lastInsertRowid });
  res.status(201).json({ quote: withMine(req, [q])[0] });
});

app.delete('/api/quotes/:id', requireAuth, (req, res) => {
  const r = db.prepare('DELETE FROM quotes WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  if (!r.changes) return res.status(404).json({ error: 'You can only delete quotes you added.' });
  res.json({ ok: true });
});

app.post('/api/quotes/:id/like', requireAuth, (req, res) => {
  const id = +req.params.id;
  if (!db.prepare('SELECT 1 FROM quotes WHERE id = ?').get(id)) return res.status(404).json({ error: 'Quote not found.' });
  const del = db.prepare('DELETE FROM likes WHERE user_id = ? AND quote_id = ?').run(req.user.id, id);
  if (!del.changes) db.prepare('INSERT INTO likes (user_id, quote_id) VALUES (?, ?)').run(req.user.id, id);
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM likes WHERE quote_id = ?').get(id);
  res.json({ liked: !del.changes, likes: n });
});

app.get('/api/quotes/top', (req, res) => {
  const genre = clean(req.query.genre, 60);
  const rows = db.prepare(`${QUOTE_SELECT} WHERE (@genre = '' OR b.genre = @genre)
                           ORDER BY likes DESC, q.id DESC LIMIT 12`).all({ ...viewer(req), genre });
  res.json({ quotes: withMine(req, rows) });
});

app.get('/api/quotes/random', (req, res) => {
  const q = db.prepare(`${QUOTE_SELECT} ORDER BY RANDOM() LIMIT 1`).get(viewer(req));
  res.json({ quote: q ? withMine(req, [q])[0] : null });
});

app.get('/api/me/quotes', requireAuth, (req, res) => {
  const rows = db.prepare(`${QUOTE_SELECT} WHERE q.user_id = @viewer ORDER BY q.id DESC`).all(viewer(req));
  res.json({ quotes: withMine(req, rows) });
});

// Search quotes (full text) and books (title/author). For every book in the results,
// also return its other most-liked quotes so readers discover more from that book.
app.get('/api/search', (req, res) => {
  const q = clean(req.query.q, 200);
  const genre = clean(req.query.genre, 60);
  const fts = ftsQuery(q);
  if (!fts) return res.json({ quotes: [], related: {} });
  const params = { ...viewer(req), fts, genre, like: `%${q}%` };
  const rows = db.prepare(`
    ${QUOTE_SELECT}
    WHERE (@genre = '' OR b.genre = @genre) AND (
      q.id IN (SELECT rowid FROM quotes_fts WHERE quotes_fts MATCH @fts)
      OR b.title LIKE @like OR b.author LIKE @like)
    ORDER BY (q.id IN (SELECT rowid FROM quotes_fts WHERE quotes_fts MATCH @fts)) DESC, likes DESC
    LIMIT 50`).all(params);

  const matchedIds = new Set(rows.map(r => r.id));
  const related = {};
  const relStmt = db.prepare(`${QUOTE_SELECT} WHERE q.book_id = @book ORDER BY likes DESC, q.id ASC LIMIT 6`);
  for (const bookId of [...new Set(rows.map(r => r.book_id))].slice(0, 10)) {
    related[bookId] = withMine(req, relStmt.all({ ...viewer(req), book: bookId }))
      .filter(x => !matchedIds.has(x.id)).slice(0, 3);
  }
  res.json({ quotes: withMine(req, rows), related });
});

// Clean up expired sessions once an hour
setInterval(() => db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now()), 3600e3).unref();

app.listen(PORT, () => console.log(`Quote Me running at http://localhost:${PORT}`));