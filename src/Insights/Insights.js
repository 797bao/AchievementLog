// Insights - the advisor's insights (advisor/insights/<day>/<morning|evening>),
// written by the cloud "Advisor morning/evening insight" runs (6 AM / 8:30 PM,
// only when something matters). Each has a short title and one line of detail.
// Only two marks, from the kind: a warning sign for what needs attention
// (risk, drift, goal, sickness) and a thumbs up for good news (progress, streak).
//
// Opened on its own from the MyStats insight widget (no app bottom bar):
//   list   - one quiet row per insight (emoji, line, time), days as small labels.
//   detail - the insight large, its day below, newer / older at the bottom.
// Back (top-left arrow or the phone's back button) goes detail -> list -> close.
// The app asks window.__insightsBack() first; it returns true when it stepped
// back inside the page, false when the app should close the screen.
// Closing calls the app (window.MyStatsApp.close()); in a browser it goes back.
import React, { useEffect, useRef, useState } from 'react';
import { ref, onValue, query, orderByKey, limitToLast } from 'firebase/database';
import { database } from '../firebase';
import './Insights.css';

const GOOD = new Set(['progress', 'streak']);
const mark = (kind) => (GOOD.has(kind) ? '\u{1F44D}' : '\u26A0\uFE0F');
const clean = (t) => String(t || '').replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '').replace(/\s+/g, ' ').trim();
const titleOf = (r) => clean(r.title) || clean(r.text);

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
  const [open, setOpen] = useState(-1); // index into rows, -1 = list

  useEffect(() => {
    if (!isOwner) return undefined;
    const q = query(ref(database, 'advisor/insights'), orderByKey(), limitToLast(180));
    return onValue(q, (snap) => {
      const out = [];
      snap.forEach((day) => {
        day.forEach((slot) => {
          const v = slot.val() || {};
          if (v.text) out.push({ date: day.key, slot: slot.key, ...v });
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
    return (
      <div className="insights">
        <div className="ins-top">
          <button className="ins-ib" aria-label="Back to the list" onClick={() => setOpen(-1)}>&#8592;</button>
        </div>
        <div className="ins-detail">
          <div className={'ins-emoji' + (GOOD.has(r.kind) ? ' good' : '')}>{mark(r.kind)}</div>
          <div className="ins-title">{titleOf(r)}</div>
          {r.title && <div className="ins-full">{clean(r.text)}</div>}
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
    body = (
      <div className="ins-empty">
        <div className="ins-emoji">&#127769;</div>
        <p>Nothing yet. Insights only show up when something matters.</p>
      </div>
    );
  } else {
    let lastDay = null;
    body = rows.map((r, i) => {
      const label = dayLabel(r.date);
      const header = label !== lastDay ? <div className="ins-day" key={'d' + r.date}>{label}</div> : null;
      lastDay = label;
      return (
        <React.Fragment key={r.date + r.slot}>
          {header}
          <button className="ins-row" onClick={() => setOpen(i)}>
            <span className={'ins-row-emoji' + (GOOD.has(r.kind) ? ' good' : '')}>{mark(r.kind)}</span>
            <span className="ins-row-text">{titleOf(r)}</span>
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
