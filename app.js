// Quote Me front end — plain JavaScript, hash routing, talks to /api.
{
  const $ = s => document.querySelector(s);
  const view = $('#view');
  const state = { user: null, genres: [], genre: '' };

  const GENRE_COLORS = {
    'Classic': '#8a5a2b', 'Gothic & Horror': '#4a3b2a', 'Romance': '#a85a52', "Children's & Fairy Tale": '#c0912a',
    'Fantasy': '#5f6d34', 'YA Fantasy': '#3f6b5a', 'Literary Fiction': '#7a5c3e', 'Science Fiction': '#4f6470', 'Mystery': '#4d4a44',
  };
  const tab = g => GENRE_COLORS[g] || '#8a5a2b';

  // Everything from the server is text, never markup
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const paragraphs = s => String(s || '').split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

  function highlight(text, query) {
    const words = (query || '').toLowerCase().match(/[\p{L}\p{N}']{2,}/gu);
    if (!words) return esc(text);
    const re = new RegExp(`(${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'giu');
    return String(text).split(re).map((part, i) => (i % 2 ? `<mark>${esc(part)}</mark>` : esc(part))).join('');
  }

  // Dates from the server are UTC, like "2026-11-28 12:01:29"
  const toDate = s => new Date(String(s).replace(' ', 'T') + 'Z');
  const fmtDate = s => toDate(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const monthName = m => new Date(m + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const currentMonth = () => new Date().toISOString().slice(0, 7);
  const shorten = (s, n) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s);

  // Profile picture, or the reader's first initial on a wax-coloured circle
  function avatar(userId, name, version, size = '') {
    if (version) return `<img class="av ${size}" src="/avatars/${+userId}.jpg?v=${+version}" alt="">`;
    return `<span class="av av-initial ${size}" aria-hidden="true">${esc((name || '?').trim().charAt(0).toUpperCase() || '?')}</span>`;
  }

  async function api(path, opts = {}) {
    const res = await fetch('/api' + path, {
      method: opts.method || 'GET',
      headers: opts.body ? { 'Content-Type': 'application/json' } : {},
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      credentials: 'same-origin',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: res.status });
    return data;
  }

  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
  }

  // A little five-petal flower — liking a quote presses it
  const flower = `<svg viewBox="0 0 24 24" aria-hidden="true"><g class="petals">${[0, 72, 144, 216, 288].map(a => `<ellipse cx="12" cy="6.5" rx="3.6" ry="5" transform="rotate(${a} 12 12)"/>`).join('')}</g><circle cx="12" cy="12" r="2.6" fill="#e9c46a"/></svg>`;
  // A wax seal — voting for the quote of the month stamps it
  const seal = `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="wax" d="M12 2.5c1.6 0 2 1.3 3.4 1.6 1.4.3 2.6-.5 3.5.6.9 1.1.1 2.3.5 3.7.4 1.4 1.7 1.9 1.6 3.4s-1.4 2-1.8 3.3c-.4 1.4.3 2.7-.7 3.7-1 1-2.3.2-3.7.6-1.4.4-1.8 1.7-3.3 1.7s-2-1.3-3.3-1.7c-1.4-.4-2.7.4-3.7-.6s-.3-2.3-.7-3.7C3.4 14 2.1 13.5 2 12s1.2-2 1.6-3.4c.4-1.4-.4-2.6.5-3.7.9-1.1 2.1-.3 3.5-.6C9 4.5 10.4 2.5 12 2.5z"/><path d="M8.5 12.2l2.3 2.3 4.7-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="tick"/></svg>`;

  const likeBtn = q => `<button class="like" data-like="${+q.id}" aria-pressed="${!!q.liked}" aria-label="Press this flower (like)">${flower}<span>${+q.likes}</span></button>`;
  const voteBtn = q => `<button class="vote" data-vote="${+q.id}" data-genre="${esc(q.genre)}" aria-pressed="${!!q.voted}"
      title="Vote for this as ${esc(monthName(currentMonth()).split(' ')[0])}'s quote of the month in ${esc(q.genre)}">${seal}<span>${q.voted ? 'Voted' : 'Vote'}</span></button>`;
  const discussLink = q => `<a class="icon-btn" href="#/quote/${+q.id}">Discuss${+q.posts ? ` · ${+q.posts}` : ''}</a>`;
  const reportBtn = (type, id) => state.user ? `<button class="icon-btn" data-report="${type}:${+id}">Report</button>` : '';
  const byLine = q => q.added_by
    ? `<a class="added" href="#/reader/${+q.user_id}">${avatar(q.user_id, q.added_by, q.added_by_avatar, 'xs')}<span>underlined by ${esc(q.added_by)}</span></a>`
    : `<span class="added"><span>from the old shelf</span></span>`;

  // ---------- quote card ----------
  function quoteCard(q, { query = '', showBook = true } = {}) {
    return `<article class="card" style="--tab:${tab(q.genre)}">
      <blockquote>“${highlight(q.text, query)}”</blockquote>
      <div class="cite">
        ${q.speaker ? `<span class="speaker">— ${esc(q.speaker)}</span>` : ''}
        ${showBook ? `<span><a href="#/book/${+q.book_id}">${esc(q.title)}</a> · ${esc(q.author)}${q.year ? `, ${+q.year}` : ''}</span>` : ''}
      </div>
      ${byLine(q)}
      <div class="card-foot">
        ${discussLink(q)}
        <span class="actions">
          ${q.mine || state.user?.is_admin ? `<button class="icon-btn" data-del="${+q.id}" aria-label="Delete quote">Delete</button>` : ''}
          ${voteBtn(q)}
          ${likeBtn(q)}
        </span>
      </div>
    </article>`;
  }

  // Remember quotes on screen so Copy can find their text
  const onScreen = new Map();
  const remember = list => list.forEach(q => onScreen.set(q.id, q));

  // ---------- home ----------
  async function home() {
    view.innerHTML = `<div class="skeleton"></div>`;
    const g = state.genre ? `?genre=${encodeURIComponent(state.genre)}` : '';
    const [{ quote }, { quotes }, { books }] = await Promise.all([api('/quotes/random'), api('/quotes/top' + g), api('/books' + g)]);
    remember(quotes); if (quote) remember([quote]);
    const month = monthName(currentMonth()).split(' ')[0];
    view.innerHTML = `
      ${quote ? `<section class="feature" style="--tab:${tab(quote.genre)}">
        <svg class="bow" aria-hidden="true"><use href="#bow"/></svg>
        <p class="eyebrow">a line pulled at random from the archive</p>
        <blockquote>“${esc(quote.text)}”</blockquote>
        <div class="cite">${quote.speaker ? `<span>— ${esc(quote.speaker)}</span>` : ''}
          <span><a href="#/book/${+quote.book_id}">${esc(quote.title)}</a> · ${esc(quote.author)}</span></div>
        <p class="feature-links"><a href="#/quote/${+quote.id}">What does this line mean to you? →</a></p>
        <svg class="rose" aria-hidden="true"><use href="#rose"/></svg>
      </section>` : ''}
      <div class="doors">
        <a class="door" href="#/monthly"><span class="door-icon">${seal}</span><span><strong>Quote of the Month</strong>
          <span>Voting is open for ${esc(month)}'s best line in every genre.</span></span></a>
        <a class="door" href="#/salon"><span class="door-icon">❦</span><span><strong>The Salon</strong>
          <span>Share how you read a line, and see how others read it.</span></span></a>
      </div>
      <div class="section-head"><h2>Most cherished${state.genre ? ` in ${esc(state.genre)}` : ''}</h2></div>
      ${quotes.length ? `<div class="grid">${quotes.map(q => quoteCard(q)).join('')}</div>`
        : `<div class="empty">No lines have been gathered in this genre yet. Open a book below and add the first.</div>`}
      <div class="section-head"><h2>On the shelves</h2><a href="#/books" class="muted"><i>Wander all the shelves →</i></a></div>
      ${bookGrid(books.slice(0, 8))}`;
  }

  function bookGrid(books) {
    if (!books.length) return `<div class="empty">No books by that name on these shelves. Sign in to add one.</div>`;
    return `<div class="books">${books.map(b => `
      <a class="book" href="#/book/${+b.id}" style="--tab:${tab(b.genre)}">
        <span class="tag">${esc(b.genre)}</span>
        <strong>${esc(b.title)}</strong>
        <span class="meta">${esc(b.author)}${b.year ? ` · ${+b.year}` : ''}</span>
        <span class="count">${+b.quote_count ? `${+b.quote_count} line${+b.quote_count === 1 ? '' : 's'} gathered` : 'awaiting its first underline…'}</span>
      </a>`).join('')}</div>`;
  }

  // ---------- shelves ----------
  async function books(filter = '') {
    const params = new URLSearchParams(); if (state.genre) params.set('genre', state.genre); if (filter) params.set('q', filter);
    const { books } = await api('/books?' + params);
    view.innerHTML = `
      <div class="section-head"><h2>The shelves${state.genre ? ` · ${esc(state.genre)}` : ''}</h2>
        <div class="toolbar">
          <label class="sr" for="book-filter">Filter books</label>
          <input id="book-filter" placeholder="Find a title or author…" value="${esc(filter)}">
          <button class="btn ink" id="add-book">Shelve a new book</button>
        </div></div>
      <div id="book-list">${bookGrid(books)}</div>`;
    let t; $('#book-filter').addEventListener('input', e => {
      clearTimeout(t); t = setTimeout(async () => {
        const p = new URLSearchParams(); if (state.genre) p.set('genre', state.genre); if (e.target.value) p.set('q', e.target.value);
        $('#book-list').innerHTML = bookGrid((await api('/books?' + p)).books);
      }, 200);
    });
    $('#add-book').addEventListener('click', () => state.user ? openAddBook() : openAuth('signup', 'Join the reading room to shelve new books.'));
  }

  // ---------- search ----------
  async function search(q) {
    $('#q').value = q;
    view.innerHTML = `<div class="skeleton"></div>`;
    const params = new URLSearchParams({ q }); if (state.genre) params.set('genre', state.genre);
    const { quotes, related } = await api('/search?' + params);
    remember(quotes); Object.values(related).forEach(remember);
    if (!quotes.length) {
      view.innerHTML = `<div class="empty"><h2>Nothing found for “${esc(q)}”</h2><p>Try fewer words or a character's name, or wander <a href="#/books">the shelves</a>. If you know the line, add it to its book.</p></div>`;
      return;
    }
    // Group hits by book; under each, show that book's other notable quotes
    const groups = new Map();
    quotes.forEach(x => { if (!groups.has(x.book_id)) groups.set(x.book_id, []); groups.get(x.book_id).push(x); });
    view.innerHTML = `<div class="section-head"><h2>${quotes.length} result${quotes.length === 1 ? '' : 's'} for “${esc(q)}”${state.genre ? ` in ${esc(state.genre)}` : ''}</h2></div>
      ${[...groups.values()].map(list => {
        const b = list[0], more = related[b.book_id] || [];
        return `<section class="group" style="--tab:${tab(b.genre)}">
          <div class="group-head"><h3><a href="#/book/${+b.book_id}">${esc(b.title)}</a></h3>
            <span class="muted">${esc(b.author)}${b.year ? ` · ${+b.year}` : ''} · <span class="tag" style="--tab:${tab(b.genre)}">${esc(b.genre)}</span></span></div>
          ${list.map(x => `<div class="hit"><blockquote>“${highlight(x.text, q)}”</blockquote>
            <div class="card-foot"><span class="muted"><i>${x.speaker ? '— ' + esc(x.speaker) : ''}</i></span>
            <span class="actions">${discussLink(x)}<button class="icon-btn" data-copy="${+x.id}">Copy</button>${voteBtn(x)}${likeBtn(x)}</span></div></div>`).join('')}
          ${more.length ? `<div class="more"><h4>more lines worth keeping from this book…</h4>
            <ul>${more.map(m => `<li><a href="#/quote/${+m.id}">“${esc(m.text)}”</a>${m.speaker ? ` <span class="muted">— ${esc(m.speaker)}</span>` : ''}</li>`).join('')}</ul></div>` : ''}
          <p class="read-on"><a href="#/book/${+b.book_id}">Turn to every line from ${esc(b.title)} →</a></p>
        </section>`;
      }).join('')}`;
  }

  // ---------- one book ----------
  async function bookPage(id) {
    view.innerHTML = `<div class="skeleton"></div>`;
    let data;
    try { data = await api('/books/' + id); } catch { view.innerHTML = `<div class="empty">That book isn't on these shelves.</div>`; return; }
    const { book, quotes } = data; remember(quotes);
    view.innerHTML = `
      <a href="#/books" class="back">← back to the shelves</a>
      <div class="book-hero">
        <div>
          <span class="tag" style="--tab:${tab(book.genre)}">${esc(book.genre)}</span>
          <h1 class="book-title">${esc(book.title)}</h1>
          <p class="muted book-sub">by ${esc(book.author)}${book.year ? `, ${+book.year}` : ''} · ${quotes.length} line${quotes.length === 1 ? '' : 's'} gathered, most cherished first</p>
          ${quotes.length ? `<div class="grid">${quotes.map(q => quoteCard(q, { showBook: false })).join('')}</div>`
            : `<div class="empty">No lines from this book yet. Add the one you can't stop thinking about.</div>`}
        </div>
        <aside class="panel" id="add-panel">
          <h3>leave a line here ✎</h3>
          ${state.user ? `<form id="add-quote" novalidate>
              <div class="field"><label for="qt">Quote</label><textarea id="qt" maxlength="1000" required placeholder="Copy the line just as it appears on the page"></textarea></div>
              <div class="field"><label for="qs">Who says it, or where <span class="hint">(optional)</span></label><input id="qs" maxlength="100" placeholder="e.g. Kaz Brekker, or Chapter 12"></div>
              <p class="hint">A line or two, not a whole passage.</p>
              <p class="err" id="add-err"></p>
              <button class="btn rose" type="submit">Tuck it into the book</button>
            </form>`
          : `<p class="muted">Join the reading room with your email to leave lines and press flowers beside your favourites.</p>
             <button class="btn rose" data-auth="signup">Join</button> <button class="btn ghost" data-auth="login">Log in</button>`}
        </aside>
      </div>`;
    const form = $('#add-quote');
    if (form) form.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = form.querySelector('button'); btn.disabled = true; $('#add-err').textContent = '';
      try {
        await api(`/books/${book.id}/quotes`, { method: 'POST', body: { text: $('#qt').value, speaker: $('#qs').value } });
        toast('Tucked into the book ❦'); bookPage(id); loadStats();
      } catch (err) { $('#add-err').textContent = err.message; btn.disabled = false; }
    });
  }

  // ---------- one quote and its discussion ----------
  function postHtml(p, quoteId, isReply = false) {
    const canDelete = p.mine || state.user?.is_admin;
    return `<article class="post${isReply ? ' reply' : ''}${p.hidden ? ' is-hidden' : ''}" id="post-${+p.id}">
      <header class="post-head">
        <a href="#/reader/${+p.user_id}" class="post-author">${avatar(p.user_id, p.author, p.avatar, 'sm')}<span>${esc(p.author)}</span></a>
        <time class="muted" datetime="${esc(p.created_at)}">${esc(fmtDate(p.created_at))}</time>
      </header>
      ${p.hidden ? `<p class="hidden-note">Hidden after several reports. Only you and the admins can see this until it is reviewed.</p>` : ''}
      <div class="post-body">${paragraphs(p.body)}</div>
      <footer class="post-actions">
        ${!isReply && state.user ? `<button class="icon-btn" data-reply="${+p.id}">Reply</button>` : ''}
        ${!p.mine ? reportBtn('post', p.id) : ''}
        ${canDelete ? `<button class="icon-btn" data-del-post="${+p.id}">Delete</button>` : ''}
      </footer>
      ${!isReply ? `<form class="reply-form" data-parent="${+p.id}" data-quote="${+quoteId}" hidden>
        <label class="sr" for="reply-${+p.id}">Your reply</label>
        <textarea id="reply-${+p.id}" maxlength="2000" placeholder="Reply to ${esc(p.author)}…"></textarea>
        <p class="err"></p>
        <div class="row"><button class="btn ghost" type="button" data-cancel-reply>Cancel</button><button class="btn rose" type="submit">Reply</button></div>
      </form>` : ''}
    </article>`;
  }

  async function quotePage(id) {
    view.innerHTML = `<div class="skeleton"></div>`;
    let data;
    try { data = await api('/quotes/' + id); } catch { view.innerHTML = `<div class="empty">That quote isn't in the archive any more.</div>`; return; }
    const { quote: q, posts } = data; remember([q]);
    const top = posts.filter(p => !p.parent_id);
    const replies = id => posts.filter(p => p.parent_id === id);
    view.innerHTML = `
      <a href="#/book/${+q.book_id}" class="back">← ${esc(q.title)}</a>
      <section class="feature quote-feature" style="--tab:${tab(q.genre)}">
        <span class="tag" style="--tab:${tab(q.genre)}">${esc(q.genre)}</span>
        <blockquote>“${esc(q.text)}”</blockquote>
        <div class="cite">${q.speaker ? `<span>— ${esc(q.speaker)}</span>` : ''}
          <span><a href="#/book/${+q.book_id}">${esc(q.title)}</a> · ${esc(q.author)}${q.year ? `, ${+q.year}` : ''}</span></div>
        ${byLine(q)}
        <div class="card-foot">
          <span class="actions">
            <button class="icon-btn" data-copy="${+q.id}">Copy</button>
            ${!q.mine ? reportBtn('quote', q.id) : ''}
            ${q.mine || state.user?.is_admin ? `<button class="icon-btn" data-del="${+q.id}">Delete</button>` : ''}
          </span>
          <span class="actions">${voteBtn(q)}${likeBtn(q)}</span>
        </div>
      </section>

      <div class="section-head"><h2>Interpretations${top.length ? ` · ${top.length}` : ''}</h2></div>
      <div class="salon">
        ${state.user ? `<form id="new-post" class="post composer" novalidate>
            <header class="post-head"><span class="post-author">${avatar(state.user.id, state.user.display_name, state.user.avatar, 'sm')}<span>How do you read this line?</span></span></header>
            <label class="sr" for="post-body">Your interpretation</label>
            <textarea id="post-body" maxlength="2000" placeholder="What does it mean to you? What do you think the author meant? Be kind: others will read this too."></textarea>
            <p class="err" id="post-err"></p>
            <div class="row"><span class="hint">Swear words are blurred automatically.</span><button class="btn rose" type="submit">Share it</button></div>
          </form>`
        : `<div class="empty">Join the reading room to share how you read this line. <br><br>
             <button class="btn rose" data-auth="signup">Join</button> <button class="btn ghost" data-auth="login">Log in</button></div>`}
        ${top.length ? top.map(p => `<div class="thread">${postHtml(p, q.id)}${replies(p.id).map(r => postHtml(r, q.id, true)).join('')}</div>`).join('')
          : `<p class="muted quiet-note">No one has shared an interpretation yet. Yours could be the first.</p>`}
      </div>`;
    const form = $('#new-post');
    if (form) form.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = form.querySelector('button[type=submit]'); btn.disabled = true; $('#post-err').textContent = '';
      try { await api(`/quotes/${q.id}/posts`, { method: 'POST', body: { body: $('#post-body').value } }); toast('Your interpretation is shared ❦'); quotePage(id); }
      catch (err) { $('#post-err').textContent = err.message; btn.disabled = false; }
    });
  }

  // ---------- the salon (forum front page) ----------
  async function salon() {
    view.innerHTML = `<div class="skeleton"></div>`;
    const { threads, quiet } = await api('/forum'); remember(quiet);
    view.innerHTML = `
      <div class="section-head"><h2>The Salon</h2></div>
      <p class="lede">Every quote has its own discussion. Share what a line means to you, argue gently, and read how others hear it.</p>
      ${threads.length ? `<div class="threads">${threads.map(t => `
        <a class="thread-card" href="#/quote/${+t.quote_id}" style="--tab:${tab(t.genre)}">
          <blockquote>“${esc(shorten(t.text, 180))}”</blockquote>
          <span class="muted">${esc(t.title)} · ${esc(t.author)}</span>
          <span class="thread-meta">
            ${t.last ? `${avatar(t.last.user_id, t.last.author, t.last.avatar, 'xs')}<span><b>${esc(t.last.author)}:</b> ${esc(shorten(t.last.body, 110))}</span>` : ''}
            <span class="count-pill">${+t.posts} ${+t.posts === 1 ? 'post' : 'posts'}</span>
          </span>
        </a>`).join('')}</div>`
      : `<div class="empty">The salon is quiet for now. Open any quote and be the first to say what it means to you.</div>`}
      ${quiet.length ? `<div class="section-head"><h2>Lines waiting for an interpretation</h2></div>
        <div class="grid">${quiet.map(q => quoteCard(q)).join('')}</div>` : ''}`;
  }

  // ---------- quote of the month ----------
  async function monthly() {
    view.innerHTML = `<div class="skeleton"></div>`;
    const [{ month, genres }, { months }] = await Promise.all([api('/monthly'), api('/monthly/winners')]);
    const [y, m] = month.split('-').map(Number);
    const end = Date.UTC(y, m, 1), daysLeft = Math.max(0, Math.ceil((end - Date.now()) / 864e5));
    const lastDay = new Date(end - 1).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
    view.innerHTML = `
      <div class="section-head"><h2>Quote of the Month · ${esc(monthName(month))}</h2></div>
      <p class="lede">You have one vote in every genre. Change your mind as often as you like: voting closes in
        <b>${daysLeft} day${daysLeft === 1 ? '' : 's'}</b>, at the end of ${esc(lastDay)}. Can't see your favourite below? Press <i>Vote</i> on any quote in that genre.</p>
      <div class="ballots">
        ${genres.map(g => {
          const max = Math.max(1, ...g.candidates.map(c => c.votes));
          return `<section class="ballot" style="--tab:${tab(g.genre)}">
            <header class="ballot-head"><h3>${esc(g.genre)}</h3><span class="muted">${+g.total} vote${g.total === 1 ? '' : 's'}</span></header>
            <ol class="candidates">${g.candidates.map((c, i) => {
              const mine = g.myVote === c.id;
              return `<li class="candidate${i === 0 && c.votes ? ' leading' : ''}">
                <div class="cand-text"><a href="#/quote/${+c.id}">“${esc(shorten(c.text, 140))}”</a>
                  <span class="muted">${esc(c.title)} · ${esc(c.author)}</span>
                  <span class="bar"><span style="width:${(c.votes / max) * 100}%"></span></span></div>
                <div class="cand-side"><span class="votes-n">${+c.votes}</span>
                  ${voteBtn({ id: c.id, genre: g.genre, voted: mine })}</div>
              </li>`;
            }).join('')}</ol>
          </section>`;
        }).join('')}
      </div>
      <div class="section-head"><h2>Past winners</h2></div>
      ${months.length ? months.map(mo => `
        <h3 class="winners-month">${esc(monthName(mo.month))}</h3>
        <div class="grid winners">${mo.winners.map(w => `
          <article class="card winner" style="--tab:${tab(w.genre)}">
            <span class="tag">${esc(w.genre)} · ${+w.votes} vote${w.votes === 1 ? '' : 's'}</span>
            <blockquote>“${esc(w.text)}”</blockquote>
            <div class="cite"><span><a href="#/book/${+w.book_id}">${esc(w.title)}</a> · ${esc(w.author)}</span></div>
            <div class="card-foot"><a class="icon-btn" href="#/quote/${+w.id}">Discuss</a><span class="crown">✶ Quote of the Month</span></div>
          </article>`).join('')}</div>`).join('')
      : `<div class="empty">The first winners will be crowned when ${esc(monthName(month).split(' ')[0])} ends.</div>`}`;
  }

  // ---------- reader profiles ----------
  async function profile(id) {
    view.innerHTML = `<div class="skeleton"></div>`;
    let data;
    try { data = await api('/users/' + id); } catch { view.innerHTML = `<div class="empty">That reader could not be found.</div>`; return; }
    const { user: u, quotes, posts, mine } = data; remember(quotes);
    view.innerHTML = `
      <section class="profile">
        <div class="profile-pic">${avatar(u.id, u.display_name, u.avatar, 'xl')}
          ${mine ? `<label class="btn ghost small" for="avatar-file">Change picture</label>
            <input id="avatar-file" type="file" accept="image/*" class="sr">
            ${u.avatar ? `<button class="icon-btn" id="avatar-remove">Remove picture</button>` : ''}` : ''}
        </div>
        <div class="profile-text">
          <h1 class="book-title">${esc(u.display_name)}</h1>
          <p class="muted">Reader since ${esc(fmtDate(u.created_at))} · ${quotes.length} line${quotes.length === 1 ? '' : 's'} added · ${posts.length} recent interpretation${posts.length === 1 ? '' : 's'}</p>
          ${u.bio ? `<p class="bio">${esc(u.bio)}</p>` : mine ? `<p class="muted"><i>Add a line about yourself, perhaps your favourite book.</i></p>` : ''}
          ${mine ? `<details class="edit-profile"><summary>Edit name and bio</summary>
              <form id="profile-form" novalidate>
                <div class="field"><label for="p-name">Name</label><input id="p-name" maxlength="60" value="${esc(u.display_name)}"></div>
                <div class="field"><label for="p-bio">About you <span class="hint">(up to 200 characters)</span></label><textarea id="p-bio" maxlength="200">${esc(u.bio)}</textarea></div>
                <p class="err" id="p-err"></p>
                <button class="btn rose" type="submit">Save</button>
              </form></details>`
            : reportBtn('user', u.id)}
        </div>
      </section>
      <p class="err" id="avatar-err"></p>
      <div class="section-head"><h2>${mine ? 'Your' : 'Their'} interpretations</h2></div>
      ${posts.length ? `<div class="threads">${posts.map(p => `
        <a class="thread-card" href="#/quote/${+p.quote_id}#post-${+p.id}">
          <blockquote>“${esc(shorten(p.quote_text, 140))}”</blockquote><span class="muted">${esc(p.title)} · ${esc(fmtDate(p.created_at))}</span>
          <span class="thread-meta"><span>${esc(shorten(p.body, 200))}</span></span></a>`).join('')}</div>`
        : `<div class="empty">No interpretations yet.${mine ? ' Visit <a href="#/salon">the Salon</a> to share one.' : ''}</div>`}
      <div class="section-head"><h2>Lines ${mine ? 'you have' : 'they have'} underlined</h2></div>
      ${quotes.length ? `<div class="grid">${quotes.map(q => quoteCard(q)).join('')}</div>` : `<div class="empty">No lines added yet.</div>`}`;

    if (!mine) return;
    $('#avatar-file').addEventListener('change', async e => {
      const file = e.target.files[0]; if (!file) return;
      $('#avatar-err').textContent = '';
      try {
        const image = await squareJpeg(file, 256);
        const { avatar: v } = await api('/me/avatar', { method: 'POST', body: { image } });
        state.user.avatar = v; setUser(state.user); toast('A fine likeness ❦'); profile(id);
      } catch (err) { $('#avatar-err').textContent = err.message || 'That picture could not be used. Try a JPEG or PNG.'; }
    });
    $('#avatar-remove')?.addEventListener('click', async () => {
      await api('/me/avatar', { method: 'DELETE' }); state.user.avatar = null; setUser(state.user); profile(id);
    });
    $('#profile-form').addEventListener('submit', async e => {
      e.preventDefault(); $('#p-err').textContent = '';
      try {
        const { user } = await api('/me', { method: 'PUT', body: { display_name: $('#p-name').value, bio: $('#p-bio').value } });
        state.user = { ...state.user, ...user }; setUser(state.user); toast('Saved ✎'); profile(id);
      } catch (err) { $('#p-err').textContent = err.message; }
    });
  }

  // Crop the chosen picture to a centred square and shrink it, so uploads stay small
  function squareJpeg(file, size) {
    return new Promise((resolve, reject) => {
      if (!file.type.startsWith('image/')) return reject(new Error('Please choose a picture file.'));
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const s = Math.min(img.naturalWidth, img.naturalHeight);
        const c = document.createElement('canvas'); c.width = c.height = size;
        c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
        URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.86));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That picture could not be opened. Try a JPEG or PNG.')); };
      img.src = url;
    });
  }

  async function mine() {
    if (!state.user) { view.innerHTML = `<div class="empty">Log in to open your commonplace book.</div>`; return; }
    location.hash = '#/reader/' + state.user.id;
  }

  // ---------- admin: reports ----------
  async function reports() {
    if (!state.user?.is_admin) { view.innerHTML = `<div class="empty">Only admins can see reports.</div>`; return; }
    view.innerHTML = `<div class="skeleton"></div>`;
    const { items } = await api('/admin/reports');
    const label = { post: 'Forum post', quote: 'Quote', user: 'Profile' };
    const link = it => it.content ? (it.target_type === 'user' ? `#/reader/${+it.target_id}` : `#/quote/${+(it.content.quote_id || it.target_id)}`) : '';
    view.innerHTML = `
      <div class="section-head"><h2>Reports</h2></div>
      <p class="lede">Readers can report posts, quotes and profiles. A post reported by three people is hidden until you review it.
        <b>Remove</b> deletes the post or quote, or clears a profile's name, bio and picture. <b>Dismiss</b> keeps it and brings a hidden post back.</p>
      ${items.length ? items.map(it => `
        <article class="report">
          <header class="report-head"><span class="tag">${label[it.target_type]}</span>
            <span>${it.reasons.map(r => `<b>${esc(r)}</b>`).join(', ')} · reported by ${+it.count} reader${it.count === 1 ? '' : 's'}</span>
            ${it.content?.hidden ? `<span class="tag hidden-tag">hidden</span>` : ''}</header>
          ${it.content ? `<blockquote class="report-content">${it.target_type === 'user' ? `<b>${esc(it.content.author)}</b>${it.content.text ? ': ' + esc(it.content.text) : ''}` : esc(it.content.text)}</blockquote>
            <p class="muted">${it.target_type !== 'user' && it.content.author ? `Written by <a href="#/reader/${+it.content.author_id}">${esc(it.content.author)}</a> · ` : ''}<a href="${link(it)}">See it on the site →</a></p>`
          : `<p class="muted">This has already been deleted.</p>`}
          <ul class="report-notes">${it.reports.map(r => `<li><b>${esc(r.reporter)}</b> · ${esc(r.reason)}${r.details ? `: “${esc(r.details)}”` : ''}</li>`).join('')}</ul>
          <div class="row">
            <button class="btn ghost" data-resolve="dismiss" data-type="${esc(it.target_type)}" data-id="${+it.target_id}">Dismiss</button>
            <button class="btn rose" data-resolve="remove" data-type="${esc(it.target_type)}" data-id="${+it.target_id}">Remove</button>
          </div>
        </article>`).join('')
      : `<div class="empty">No open reports. The salon is at peace.</div>`}`;
  }

  // ---------- dialogs: auth, add book, report ----------
  const dlg = $('#dlg');
  let dlgSubmit = null;
  function openDialog({ title, body, submit, onSubmit, switchHtml = '' }) {
    $('#dlg-title').textContent = title; $('#dlg-body').innerHTML = body; $('#dlg-submit').textContent = submit;
    $('#dlg-error').textContent = ''; $('#dlg-switch').innerHTML = switchHtml; dlgSubmit = onSubmit;
    dlg.showModal(); dlg.querySelector('input:not([type=radio]), select, textarea, input')?.focus();
  }
  $('#dlg-cancel').addEventListener('click', () => dlg.close());
  $('#dlg-form').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('#dlg-submit'); btn.disabled = true; $('#dlg-error').textContent = '';
    try { await dlgSubmit(); dlg.close(); } catch (err) { $('#dlg-error').textContent = err.message; } finally { btn.disabled = false; }
  });
  $('#dlg-switch').addEventListener('click', e => { const m = e.target.dataset.switch; if (m) openAuth(m); });

  function openAuth(mode, note = '') {
    const signup = mode === 'signup';
    openDialog({
      title: signup ? 'Join the reading room' : 'Welcome back, reader',
      submit: signup ? 'Take a seat' : 'Come in',
      body: `${note ? `<p class="muted">${esc(note)}</p>` : ''}
        ${signup ? `<div class="field"><label for="a-name">What shall we call you?</label><input id="a-name" maxlength="60" autocomplete="nickname" required></div>` : ''}
        <div class="field"><label for="a-email">Email</label><input id="a-email" type="email" autocomplete="email" required></div>
        <div class="field"><label for="a-pass">Password ${signup ? '<span class="hint">(at least 8 characters)</span>' : ''}</label>
          <input id="a-pass" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" required></div>`,
      switchHtml: signup ? `Already have an account? <button type="button" data-switch="login">Log in</button>`
                         : `New here? <button type="button" data-switch="signup">Join the reading room</button>`,
      onSubmit: async () => {
        const body = { email: $('#a-email').value, password: $('#a-pass').value };
        if (signup) body.name = $('#a-name').value;
        const { user } = await api('/auth/' + (signup ? 'register' : 'login'), { method: 'POST', body });
        setUser(user); toast(signup ? `Welcome to the reading room, ${user.display_name} ❦` : `Welcome back, ${user.display_name} ❦`);
        route(); loadStats();
      },
    });
  }

  function openAddBook() {
    openDialog({
      title: 'Shelve a new book', submit: 'Place it on the shelf',
      body: `<div class="field"><label for="b-title">Title</label><input id="b-title" maxlength="200" required></div>
        <div class="field"><label for="b-author">Author</label><input id="b-author" maxlength="120" required></div>
        <div class="field"><label for="b-year">Year published <span class="hint">(optional)</span></label><input id="b-year" type="number" inputmode="numeric"></div>
        <div class="field"><label for="b-genre">Genre</label><select id="b-genre">${state.genres.map(g => `<option ${g === state.genre ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></div>`,
      onSubmit: async () => {
        const { book, existed } = await api('/books', { method: 'POST', body: {
          title: $('#b-title').value, author: $('#b-author').value, year: $('#b-year').value, genre: $('#b-genre').value } });
        toast(existed ? 'Already on the shelf — opening it.' : 'Shelved! Now leave its first line.');
        location.hash = '#/book/' + book.id;
      },
    });
  }

  function openReport(type, id) {
    const what = { post: 'this post', quote: 'this quote', user: 'this profile' }[type];
    const reasons = ['Hate speech', 'Harassment or bullying', 'Spam', 'Something else'];
    openDialog({
      title: 'Report ' + what, submit: 'Send report',
      body: `<p class="muted">Reports go to the site's admins. The person you report won't see who reported them.</p>
        <fieldset class="field reasons"><legend>What's wrong?</legend>
          ${reasons.map((r, i) => `<label class="radio"><input type="radio" name="reason" value="${esc(r)}" ${i === 0 ? 'checked' : ''}> ${esc(r)}</label>`).join('')}
        </fieldset>
        <div class="field"><label for="r-details">Anything else we should know? <span class="hint">(optional)</span></label><textarea id="r-details" maxlength="500"></textarea></div>`,
      onSubmit: async () => {
        const reason = dlg.querySelector('input[name=reason]:checked').value;
        const { hidden } = await api('/reports', { method: 'POST', body: { target_type: type, target_id: id, reason, details: $('#r-details').value } });
        toast(hidden ? 'Thank you. That post is now hidden while an admin looks at it.' : 'Thank you. An admin will look at it.');
        if (hidden) route();
      },
    });
  }

  // ---------- global events ----------
  const needAccount = note => { openAuth('signup', note); };
  document.addEventListener('click', async e => {
    const t = e.target;
    const like = t.closest('[data-like]'), copy = t.closest('[data-copy]'), del = t.closest('[data-del]'), vote = t.closest('[data-vote]');
    const report = t.closest('[data-report]'), reply = t.closest('[data-reply]'), delPost = t.closest('[data-del-post]');
    const auth = t.closest('[data-auth]'), resolve = t.closest('[data-resolve]'), cancelReply = t.closest('[data-cancel-reply]');

    if (auth) return openAuth(auth.dataset.auth);
    if (like) {
      if (!state.user) return needAccount('Join the reading room to press flowers beside your favourite lines.');
      try {
        const r = await api(`/quotes/${like.dataset.like}/like`, { method: 'POST' });
        document.querySelectorAll(`[data-like="${like.dataset.like}"]`).forEach(b => { b.setAttribute('aria-pressed', r.liked); b.querySelector('span').textContent = r.likes; });
      } catch (err) { toast(err.message); }
    }
    if (vote) {
      if (!state.user) return needAccount('Join the reading room to vote for the quote of the month.');
      try {
        const r = await api('/monthly/vote', { method: 'POST', body: { quote_id: +vote.dataset.vote } });
        document.querySelectorAll('[data-vote]').forEach(b => {
          if (b.dataset.genre !== r.genre) return;
          const on = r.voted && +b.dataset.vote === r.quote_id;
          b.setAttribute('aria-pressed', on); b.querySelector('span').textContent = on ? 'Voted' : 'Vote';
        });
        const month = monthName(r.month).split(' ')[0];
        toast(r.voted ? `Your ${r.genre} vote for ${month} is sealed ✶` : `Vote withdrawn`);
        if (location.hash.startsWith('#/monthly')) monthly();
      } catch (err) { toast(err.message); }
    }
    if (copy) {
      const q = onScreen.get(+copy.dataset.copy);
      try { await navigator.clipboard.writeText(`“${q.text}” — ${q.author}, ${q.title}`); toast('Copied, ready to share ✎'); }
      catch { toast('Could not copy — select the text instead.'); }
    }
    if (del || delPost) {
      const b = del || delPost;
      if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Truly?'; setTimeout(() => { b.dataset.confirm = ''; b.textContent = 'Delete'; }, 3000); return; }
      try {
        if (del) { await api('/quotes/' + del.dataset.del, { method: 'DELETE' }); loadStats(); if (location.hash.startsWith('#/quote/')) { history.back(); return; } }
        else await api('/posts/' + delPost.dataset.delPost, { method: 'DELETE' });
        toast('Gently removed'); route();
      } catch (err) { toast(err.message); }
    }
    if (report) { const [type, id] = report.dataset.report.split(':'); openReport(type, +id); }
    if (reply) {
      const form = document.querySelector(`.reply-form[data-parent="${reply.dataset.reply}"]`);
      form.hidden = !form.hidden; if (!form.hidden) form.querySelector('textarea').focus();
    }
    if (cancelReply) cancelReply.closest('form').hidden = true;
    if (resolve) {
      if (resolve.dataset.resolve === 'remove' && resolve.dataset.confirm !== '1') {
        resolve.dataset.confirm = '1'; resolve.textContent = 'Truly remove?'; setTimeout(() => { resolve.dataset.confirm = ''; resolve.textContent = 'Remove'; }, 3000); return;
      }
      try {
        await api('/admin/reports/resolve', { method: 'POST', body: { target_type: resolve.dataset.type, target_id: +resolve.dataset.id, action: resolve.dataset.resolve } });
        toast(resolve.dataset.resolve === 'remove' ? 'Removed' : 'Dismissed'); reports(); loadReportCount();
      } catch (err) { toast(err.message); }
    }
  });

  // Reply forms are created with each discussion, so listen on the whole page
  document.addEventListener('submit', async e => {
    const form = e.target.closest('.reply-form'); if (!form) return;
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]'), err = form.querySelector('.err');
    btn.disabled = true; err.textContent = '';
    try {
      await api(`/quotes/${form.dataset.quote}/posts`, { method: 'POST', body: { body: form.querySelector('textarea').value, parent_id: +form.dataset.parent } });
      toast('Reply posted ❦'); quotePage(+form.dataset.quote);
    } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
  });

  $('#search-form').addEventListener('submit', e => {
    e.preventDefault(); const q = $('#q').value.trim();
    location.hash = q ? '#/search/' + encodeURIComponent(q) : '#/';
  });
  $('#btn-login').addEventListener('click', () => openAuth('login'));
  $('#btn-signup').addEventListener('click', () => openAuth('signup'));
  $('#btn-logout').addEventListener('click', async () => { await api('/auth/logout', { method: 'POST' }); setUser(null); toast('Until the next letter ❦'); route(); });

  function setUser(u) {
    state.user = u;
    $('#btn-login').hidden = $('#btn-signup').hidden = !!u;
    $('#btn-logout').hidden = $('#nav-user').hidden = !u;
    $('#nav-reports').hidden = !(u && u.is_admin);
    if (u) {
      $('#nav-user').href = '#/reader/' + u.id;
      $('#nav-user').innerHTML = `${avatar(u.id, u.display_name, u.avatar, 'sm')}<span>${esc(u.display_name)}</span>`;
      loadReportCount();
    }
  }

  async function loadReportCount() {
    if (!state.user?.is_admin) return;
    try { const { open } = await api('/admin/summary'); $('#nav-reports').textContent = open ? `Reports (${open})` : 'Reports'; } catch {}
  }

  function renderGenres() {
    $('#genres').innerHTML = ['All', ...state.genres].map(g =>
      `<button class="chip" data-genre="${esc(g === 'All' ? '' : g)}" aria-pressed="${(g === 'All' ? '' : g) === state.genre}">${esc(g)}</button>`).join('');
  }
  $('#genres').addEventListener('click', e => {
    const c = e.target.closest('[data-genre]'); if (!c) return;
    state.genre = c.dataset.genre; renderGenres(); route();
  });

  async function loadStats() {
    try { const s = await api('/stats'); $('#stats').textContent = `${s.quotes} lines gathered from ${s.books} books by ${s.readers} reader${s.readers === 1 ? '' : 's'}`; } catch {}
  }

  async function route() {
    const [, page, arg] = location.hash.split('/');
    document.querySelectorAll('.nav a[data-page]').forEach(a => a.classList.toggle('current', a.dataset.page === page));
    try {
      if (page === 'search' && arg) await search(decodeURIComponent(arg));
      else if (page === 'book' && arg) await bookPage(+arg);
      else if (page === 'quote' && arg) await quotePage(parseInt(arg, 10));
      else if (page === 'reader' && arg) await profile(+arg);
      else if (page === 'books') await books();
      else if (page === 'monthly') await monthly();
      else if (page === 'salon') await salon();
      else if (page === 'reports') await reports();
      else if (page === 'mine') await mine();
      else { $('#q').value = ''; await home(); }
    } catch (err) { view.innerHTML = `<div class="empty">Couldn't load this page: ${esc(err.message)}</div>`; }
  }
  window.addEventListener('hashchange', () => { route(); view.focus({ preventScroll: true }); });

  (async () => {
    const [{ user }, { genres }] = await Promise.all([api('/auth/me'), api('/genres')]);
    state.genres = genres; setUser(user); renderGenres(); loadStats(); route();
  })();
}