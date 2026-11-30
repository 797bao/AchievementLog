// Journal.js: Bao's Life Log on the phone (/AchievementLog/journal, opened from the MyStats widget).
// Same pages as the Log app's Ctrl+G window. One screen at a time: Today -> all months -> a month -> a page.
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { firebaseStore, demoStore, demoAllowed } from './journalStore';
import { sanitize, toText } from './journalHtml';
import { laParts, titleDate, monthName, nextColor, TZ } from './journalModel';
import './Journal.css';

const fmt = (ms, o) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...o }).format(new Date(ms));
const live = (obj) => Object.entries(obj || {}).filter(([, v]) => v && !v.deleted);
const byOrder = (a, b) => (a[1].order || 0) - (b[1].order || 0);
const HISTORY_GAP_MS = 10 * 60 * 1000;

// Dark page: colours too dark to read get lightened for display only (the saved colour never changes).
const colorCache = new Map();
function displayColor(c) {
  if (colorCache.has(c)) return colorCache.get(c);
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillStyle = c;
  const v = ctx.fillStyle;
  let [r, g, b] = v[0] === '#' ? [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16)) : (v.match(/\d+/g) || [255, 255, 255]).slice(0, 3).map(Number);
  const lum = (x) => { const f = (y) => { y /= 255; return y <= 0.03928 ? y / 12.92 : Math.pow((y + 0.055) / 1.055, 2.4); }; return 0.2126 * f(x[0]) + 0.7152 * f(x[1]) + 0.0722 * f(x[2]); };
  const bgL = lum([31, 31, 31]);
  for (let i = 0; i < 20 && (lum([r, g, b]) + 0.05) / (bgL + 0.05) < 4.5; i++) { r += (255 - r) * 0.18; g += (255 - g) * 0.18; b += (255 - b) * 0.18; }
  const out = `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
  colorCache.set(c, out);
  return out;
}
function adjustColors(root) {
  for (const el of root.querySelectorAll('[style*="color"]')) {
    if (el.dataset.c) continue;
    const m = (el.getAttribute('style') || '').match(/(?:^|;)\s*color\s*:\s*([^;]+)/i);
    if (!m) continue;
    el.dataset.c = m[1].trim();
    el.style.color = displayColor(m[1].trim());
  }
}
function editorHtml(el) {
  const clone = el.cloneNode(true);
  for (const x of clone.querySelectorAll('[data-c]')) { x.style.color = x.dataset.c; x.removeAttribute('data-c'); }
  return clone.innerHTML;
}

function Row({ title, sub, right, color, onClick, dim }) {
  return (
    <div className="jr-row" onClick={onClick}>
      {color && <span className="jr-tab" style={{ background: color }} />}
      <div className="jr-main">
        <div className={'jr-title' + (dim ? ' jr-dim' : '')}>{title}</div>
        {sub && <div className="jr-sub">{sub}</div>}
      </div>
      {right && <span className="jr-n">{right}</span>}
    </div>
  );
}

export default function Journal({ isOwner, onSignIn }) {
  const store = useMemo(() => (demoAllowed() ? demoStore() : firebaseStore()), []);
  const allowed = isOwner || store.demo;
  const [today, setToday] = useState(laParts());
  const [sections, setSections] = useState(null);
  const [pages, setPages] = useState({});          // sid -> { pid: page }
  const [stack, setStack] = useState([{ v: 'home' }]);
  const [query, setQuery] = useState('');
  const [allPages, setAllPages] = useState(null);
  const [status, setStatus] = useState('');
  const subs = useRef({});
  const view = stack[stack.length - 1];

  // ---- data ----
  useEffect(() => {
    if (!allowed) return undefined;
    return store.onSections(setSections);
  }, [store, allowed]);
  const watchMonth = useCallback((sid) => {
    if (!sid || subs.current[sid]) return;
    subs.current[sid] = store.onMonth(sid, (v) => setPages((p) => ({ ...p, [sid]: v })));
  }, [store]);
  useEffect(() => { if (allowed) watchMonth(today.month); }, [allowed, today.month, watchMonth]);
  useEffect(() => () => Object.values(subs.current).forEach((u) => typeof u === 'function' && u()), []);
  useEffect(() => { const t = setInterval(() => setToday(laParts()), 60000); return () => clearInterval(t); }, []);

  // ---- navigation (Android back = one screen back) ----
  const push = (entry) => {
    setStack((s) => { const n = [...s, entry]; window.history.pushState({ jv: n.length }, '', window.location.pathname + window.location.search); return n; });
  };
  useEffect(() => {
    const onPop = (e) => setStack((s) => (s.length > 1 ? s.slice(0, Math.max(1, (e.state && e.state.jv) || s.length - 1)) : s));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const back = () => { if (stack.length > 1) window.history.back(); };

  const secList = useMemo(() => live(sections).sort(byOrder), [sections]);
  const monthPages = (sid) => live(pages[sid]).sort(byOrder);
  const todayPage = monthPages(today.month).find(([, p]) => p.date === today.key);

  // ---- actions ----
  async function ensureSection(sid) {
    if (sections && sections[sid] && !sections[sid].deleted) return;
    const last = secList[secList.length - 1];
    const order = Math.max(0, ...Object.values(sections || {}).map((s) => s.order || 0)) + 1000;
    await store.set(`journal/sections/${sid}`, { name: monthName(sid), color: nextColor(last && last[1].color), order, created: Date.now() });
  }
  async function addPage(sid = today.month) {
    await ensureSection(sid);
    watchMonth(sid);
    const inThisMonth = sid === today.month;
    const title = inThisMonth ? today.short : '';
    const now = Date.now();
    const order = Math.max(0, ...Object.values(pages[sid] || {}).map((p) => p.order || 0)) + 1000;
    const pid = store.newKey(sid);
    const rec = { title, date: titleDate(title, sid), created: now, modified: now, order, html: '', text: '' };
    setPages((p) => ({ ...p, [sid]: { ...(p[sid] || {}), [pid]: rec } }));
    await store.set(`journal/pages/${sid}/${pid}`, rec);
    push({ v: 'page', sid, pid, fresh: true });
  }
  const openMonth = (sid) => { watchMonth(sid); push({ v: 'month', sid }); };
  const openPage = (sid, pid) => { watchMonth(sid); push({ v: 'page', sid, pid }); };
  async function openSearch() {
    push({ v: 'search' });
    if (!allPages) setAllPages(await store.getAllPages());
  }

  // ---- screens ----
  if (!allowed) {
    return (
      <div className="journal"><div className="jr-center">
        <div className="jr-lock">Life Log</div>
        <div className="jr-sub">Private: sign in with the owner Google account.</div>
        <button className="jr-btn" onClick={onSignIn}>Sign in with Google</button>
      </div></div>
    );
  }

  // Top-left is always navigation (☰ all months on the main screen, ‹ back everywhere else); top-right is search.
  const searchIcon = <svg viewBox="0 0 16 16"><path d="M10.7 9.6a5.5 5.5 0 1 0-1.1 1.1l3.9 3.9 1.1-1.1-3.9-3.9zM6.2 10.2a4 4 0 1 1 0-8 4 4 0 0 1 0 8z" /></svg>;
  const searchBtn = <div className="jr-ib" onClick={openSearch} aria-label="Search">{searchIcon}</div>;
  const header = (title, { home = false, search = true, small = false } = {}) => (
    <div className="jr-top">
      {home
        ? <div className="jr-ib" onClick={() => push({ v: 'months' })} aria-label="All months">☰</div>
        : <div className="jr-ib" onClick={back} aria-label="Back">‹</div>}
      <div className={'jr-t' + (small ? ' jr-t-small' : '')}>{home && <span className="jr-nb" />}{title}</div>
      {search && searchBtn}
    </div>
  );

  let screen;
  if (view.v === 'home') {
    const recent = monthPages(today.month).slice().sort((a, b) => (b[1].created || 0) - (a[1].created || 0));
    screen = (
      <section className="jr-screen">
        {header('Life Log', { home: true })}
        <div className="jr-scroll">
          {sections === null ? <div className="jr-note">Loading…</div> : (<>
            <div className="jr-today" onClick={() => (todayPage ? openPage(today.month, todayPage[0]) : addPage())}>
              <div className="jr-k">Today · {fmt(Date.now(), { weekday: 'long' })}</div>
              <div className="jr-big">{todayPage ? `Continue ${todayPage[1].title || today.short}` : `+ Write ${today.short}`}</div>
              <div className="jr-sub">{todayPage ? (todayPage[1].text || '').split('\n')[0].slice(0, 80) || 'Empty page' : `New page in ${monthName(today.month)}, cursor ready`}</div>
            </div>
            <div className="jr-sect">{monthName(today.month)}</div>
            {recent.length ? recent.map(([pid, p]) => (
              <Row key={pid} title={p.title || 'Untitled page'} dim={!p.title} sub={(p.text || '').split('\n').find((l) => l.trim()) || ''} onClick={() => openPage(today.month, pid)} />
            )) : <div className="jr-note">No pages this month yet.</div>}
            <Row title="All months" sub={`${secList.length} months, back to ${secList[0] ? secList[0][1].name : ''}`} onClick={() => push({ v: 'months' })} />
          </>)}
        </div>
      </section>
    );
  } else if (view.v === 'months') {
    screen = (
      <section className="jr-screen">
        {header('All months')}
        <div className="jr-scroll">
          {secList.slice().reverse().map(([sid, s]) => (
            <Row key={sid} title={s.name} color={s.color} onClick={() => openMonth(sid)} />
          ))}
        </div>
      </section>
    );
  } else if (view.v === 'month') {
    const s = sections && sections[view.sid];
    const list = monthPages(view.sid);
    screen = (
      <section className="jr-screen">
        {header(s ? s.name : view.sid)}
        <div className="jr-scroll">
          {!pages[view.sid] ? <div className="jr-note">Loading…</div> : list.length ? list.map(([pid, p]) => (
            <Row key={pid} title={p.title || 'Untitled page'} dim={!p.title} sub={(p.text || '').split('\n').find((l) => l.trim()) || ''} onClick={() => openPage(view.sid, pid)} />
          )) : <div className="jr-note">No pages yet.</div>}
          <div style={{ height: 80 }} />
        </div>
        <div className="jr-fab" onClick={() => addPage(view.sid)}>＋ Add page</div>
      </section>
    );
  } else if (view.v === 'search') {
    const q = query.trim().toLowerCase();
    const hits = [];
    if (q && allPages) for (const [sid, ps] of Object.entries(allPages)) for (const [pid, p] of live(ps)) {
      if (`${p.title || ''}\n${p.text || ''}`.toLowerCase().includes(q)) hits.push({ sid, pid, p });
    }
    hits.sort((a, b) => (b.p.created || 0) - (a.p.created || 0));
    const snip = (text) => { const t = (text || '').replace(/\s+/g, ' '); const i = t.toLowerCase().indexOf(q); if (i < 0) return t.slice(0, 80); const a = Math.max(0, i - 12); return <>{a ? '…' : ''}{t.slice(a, i)}<mark>{t.slice(i, i + q.length)}</mark>{t.slice(i + q.length, i + q.length + 60)}</>; };
    screen = (
      <section className="jr-screen">
        {header('Search', { search: false })}
        <div className="jr-search">{searchIcon}<input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search every page" /></div>
        <div className="jr-scroll">
          <div className="jr-sect">{!allPages ? 'Loading every page…' : q ? `${hits.length} page${hits.length === 1 ? '' : 's'}` : 'Type to search'}</div>
          {hits.slice(0, 200).map((h) => (
            <Row key={h.pid} title={h.p.title || 'Untitled page'} sub={<>{(sections && sections[h.sid] ? sections[h.sid].name : h.sid)} · {snip(h.p.text)}</>} onClick={() => openPage(h.sid, h.pid)} />
          ))}
        </div>
      </section>
    );
  } else if (view.v === 'page') {
    screen = <PageEditor key={view.pid} store={store} sid={view.sid} pid={view.pid} fresh={view.fresh}
      page={pages[view.sid] && pages[view.sid][view.pid]} section={sections && sections[view.sid]}
      back={back} status={status} setStatus={setStatus} />;
  }
  return <div className="journal">{screen}</div>;
}

function PageEditor({ store, sid, pid, fresh, page, section, back, status, setStatus }) {
  const bodyRef = useRef(null);
  const titleRef = useRef(null);
  const timer = useRef(null);
  const dirty = useRef(false);
  const shownMod = useRef(0);
  const lastSaved = useRef(0);
  const historyAt = useRef(0);
  const prev = useRef(page);

  // load into the editor (and again if the page changed somewhere else while you're not typing)
  useEffect(() => {
    if (!page || !bodyRef.current) return;
    if (shownMod.current && (dirty.current || page.modified <= lastSaved.current || page.modified === shownMod.current)) return;
    bodyRef.current.innerHTML = page.html || '';
    adjustColors(bodyRef.current);
    if (titleRef.current) titleRef.current.value = page.title || '';
    shownMod.current = page.modified || 1;
    prev.current = page;
  }, [page]);
  useEffect(() => {
    if (fresh && bodyRef.current) setTimeout(() => {
      const el = bodyRef.current; if (!el) return;
      el.focus();
      const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    }, 120);
  }, [fresh]);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    if (!dirty.current || !bodyRef.current) return;
    dirty.current = false;
    const html = sanitize(editorHtml(bodyRef.current)).slice(0, 400 * 1024);
    const title = (titleRef.current ? titleRef.current.value : '').replace(/[\r\n]+/g, ' ').slice(0, 200);
    const modified = Date.now();
    lastSaved.current = modified;
    const p0 = prev.current;
    try {
      if (p0 && (p0.html || p0.title) && Date.now() - historyAt.current > HISTORY_GAP_MS) {
        historyAt.current = Date.now();
        await store.set(`journal/history/${pid}/${p0.modified || modified}`, { title: p0.title || '', html: p0.html || '' });
        const h = await store.get(`journal/history/${pid}`);
        const keys = Object.keys(h || {}).sort((a, b) => +a - +b);
        for (const k of keys.slice(0, Math.max(0, keys.length - 20))) await store.remove(`journal/history/${pid}/${k}`);
      }
      await store.update(`journal/pages/${sid}/${pid}`, { title, html, text: toText(html), modified, date: titleDate(title, sid) });
      prev.current = { ...(p0 || {}), title, html, modified };
      setStatus('Saved');
    } catch (e) {
      dirty.current = true;
      setStatus('Not saved');
    }
  }, [store, sid, pid, setStatus]);
  const changed = () => { dirty.current = true; setStatus('Saving…'); clearTimeout(timer.current); timer.current = setTimeout(save, 700); };
  useEffect(() => {
    const flush = () => save();
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', flush); window.removeEventListener('pagehide', flush); save(); };
  }, [save]);

  const onPaste = (e) => {
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text/plain');
    if (text) document.execCommand('insertText', false, text.replace(/\r\n/g, '\n'));
  };
  const onClick = (e) => { const a = e.target.closest && e.target.closest('a[href]'); if (a) { e.preventDefault(); window.open(a.getAttribute('href'), '_blank', 'noopener'); } };

  return (
    <section className="jr-screen">
      <div className="jr-top">
        <div className="jr-ib" onClick={async () => { await save(); back(); }} aria-label="Back">‹</div>
        <div className="jr-t jr-t-small">{section ? section.name : sid}</div>
        <span className="jr-saved">{status}</span>
      </div>
      <div className="jr-scroll">
        {!page ? <div className="jr-note">Loading…</div> : (
          <div className="jr-page">
            <input ref={titleRef} className="jr-ptitle" defaultValue={page.title || ''} placeholder="Untitled page" onInput={changed} />
            <div className="jr-pline" />
            <div className="jr-pwhen"><span>{page.created ? fmt(page.created, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) : ''}</span><span>{page.created ? fmt(page.created, { hour: 'numeric', minute: '2-digit' }) : ''}</span></div>
            <div ref={bodyRef} className="jr-pbody" contentEditable suppressContentEditableWarning onInput={changed} onPaste={onPaste} onClick={onClick} />
          </div>
        )}
      </div>
    </section>
  );
}
