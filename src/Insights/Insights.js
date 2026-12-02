// Insights - the advisor's insights (advisor/insights/<day>/<morning|evening>),
// written by the cloud "Advisor morning/evening insight" runs (6 AM / 8:30 PM,
// only when something matters).
//
// Each insight: a title (all the list shows), optional detail text, and a level
// that picks the mark - neutral: a dash (most of them), good: thumbs up (only
// when something is genuinely good), warning: off track, critical: act now.
// A rare custom emoji replaces the mark. A title with more detail ends in "...".
//
// Opened on its own from the MyStats insight widget (no app bottom bar):
//   list   - mark + title (+ ...) + time, days as small labels.
//   detail - title large, detail below, newer / older at the bottom.
// Back (top-left arrow or the phone's back button) goes detail -> list -> close.
// The app asks window.__insightsBack() first; it returns true when it stepped
// back inside the page, false when the app should close the screen.
// Closing calls the app (window.MyStatsApp.close()); in a browser it goes back.
import React, { useEffect, useRef, useState } from 'react';
import { ref, onValue, query, orderByKey, limitToLast } from 'firebase/database';
import { database } from '../firebase';
import './Insights.css';

const MARKS = { good: '\u{1F44D}', warning: '⚠️', critical: '\u{1F6D1}' };
// Older insights had a kind instead of a level.
const LEVEL_FROM_KIND = { progress: 'good', streak: 'good', risk: 'warning', drift: 'warning', goal: 'warning', sickness: 'warning' };
const levelOf = (r) => r.level || LEVEL_FROM_KIND[r.kind] || 'neutral';
const clean = (t) => String(t || '').replace(/[\p{Extended_Pictographic}️‍]/gu, '').replace(/\s+/g, ' ').trim();
const titleOf = (r) => clean(r.title) || clean(r.text);
const detailOf = (r) => (r.title ? clean(r.text) : '');

function Mark({ r, big }) {
  const level = levelOf(r);
  const glyph = r.emoji || MARKS[level];
  if (!glyph) return <span className={'ins-mark dash' + (big ? ' big' : '')}>&ndash;</span>;
  return <span className={'ins-mark ' + (r.emoji ? 'custom' : level) + (big ? ' big' : '')}>{glyph}</span>;
}

function dayLabel(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const that = new Date(y, m - 1, d);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((today - that) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return that.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

function closeInsights() {
  if (window.MyStatsApp && window.MyStatsApp.close) window.MyStatsApp.close();
  else window.history.back();
}

export default function Insights({ isOwner, onSignIn }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  // The open insight, by key ("<date>/<slot>"), so a new insight landing while
  // one is open doesn't shift it to another; null = list.
  const [openKey, setOpenKey] = useState(null);
  const keyOf = (r) => r.date + '/' + r.slot;
  const open = openKey && rows ? rows.findIndex((r) => keyOf(r) === openKey) : -1;
  const setOpen = (i) => setOpenKey(i >= 0 && rows && rows[i] ? keyOf(rows[i]) : null);

  useEffect(() => {
    if (!isOwner) return undefined;
    const q = query(ref(database, 'advisor/insights'), orderByKey(), limitToLast(200));
    return onValue(q, (snap) => {
      const out = [];
      snap.forEach((day) => {
        day.forEach((slot) => {
          const v = slot.val() || {};
          if (v.title || v.text) out.push({ date: day.key, slot: slot.key, ...v });
        });
      });
      out.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
      setRows(out);
    }, (e) => setError(e.message));
  }, [isOwner]);

  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    window.__insightsBack = () => {
      if (openRef.current >= 0) { setOpen(-1); return true; }
      return false;
    };
    return () => { delete window.__insightsBack; };
  }, []);

  // ── one insight ──
  if (open >= 0 && rows && rows[open]) {
    const r = rows[open];
    const detail = detailOf(r);
    return (
      <div className="insights">
        <div className="ins-top">
          <button className="ins-ib" aria-label="Back to the list" onClick={() => setOpen(-1)}>&#8592;</button>
        </div>
        <div className="ins-detail">
          <Mark r={r} big />
          <div className="ins-title">{titleOf(r)}</div>
          {detail && <div className="ins-full">{detail}</div>}
          <div className="ins-when">{dayLabel(r.date)} &middot; {r.time}</div>
        </div>
        <div className="ins-bottom">
          <button className="ins-nav" aria-label="Newer" disabled={open === 0} onClick={() => setOpen(open - 1)}>&#8249;</button>
          <span className="ins-pos">{open + 1} / {rows.length}</span>
          <button className="ins-nav" aria-label="Older" disabled={open === rows.length - 1} onClick={() => setOpen(open + 1)}>&#8250;</button>
        </div>
      </div>
    );
  }

  // ── list ──
  let body;
  if (!isOwner) {
    body = (
      <div className="ins-empty">
        <p>Sign in to see your insights.</p>
        <button className="ins-btn" onClick={onSignIn}>Sign in with Google</button>
      </div>
    );
  } else if (error) {
    body = <div className="ins-empty"><p>Couldn't load insights.</p></div>;
  } else if (!rows) {
    body = null;
  } else if (rows.length === 0) {
    body = <div className="ins-empty"><p>Nothing yet. Insights only show up when something matters.</p></div>;
  } else {
    let lastDay = null;
    body = rows.map((r, i) => {
      const label = dayLabel(r.date);
      const header = label !== lastDay ? <div className="ins-day" key={'d' + r.date}>{label}</div> : null;
      lastDay = label;
      const more = !!detailOf(r);
      return (
        <React.Fragment key={r.date + r.slot}>
          {header}
          <button className={'ins-row lvl-' + levelOf(r)} onClick={() => setOpen(i)}>
            <Mark r={r} />
            <span className="ins-row-text">{titleOf(r)}{more && <span className="ins-more">&nbsp;&hellip;</span>}</span>
            <span className="ins-row-time">{r.time}</span>
          </button>
        </React.Fragment>
      );
    });
  }

  return (
    <div className="insights">
      <div className="ins-top">
        <button className="ins-ib" aria-label="Close" onClick={closeInsights}>&#10005;</button>
        <div className="ins-t">Insights</div>
        {rows && rows.length > 0 && <span className="ins-count">{rows.length}</span>}
      </div>
      <div className="ins-list">{body}</div>
    </div>
  );
}
