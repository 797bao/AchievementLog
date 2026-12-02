// Insights - the advisor's insights (advisor/insights/<day>/<morning|evening>),
// written by the cloud "Advisor morning/evening insight" runs (6 AM / 8:30 PM,
// only when there is something worth saying).
//
// Opened on its own from the MyStats insight widget (no app bottom bar). Two
// screens, like the Journal:
//   list   - every insight, newest first, grouped by day. Top-left x closes.
//   detail - one insight in full, with back and previous / next.
// Android back steps detail -> list -> close (history entries + the app's back).
// Closing calls the app (window.MyStatsApp.close()); in a browser it goes back.
import React, { useEffect, useState, useCallback } from 'react';
import { ref, onValue, query, orderByKey, limitToLast } from 'firebase/database';
import { database } from '../firebase';
import './Insights.css';

const KIND_LABEL = {
  risk: 'Risk', drift: 'Drift', goal: 'Goal', sickness: 'Health', streak: 'Streak', progress: 'Progress',
};
const KIND_COLOR = {
  risk: '#e07a66', drift: '#d9a55b', goal: '#c3b797', sickness: '#e0a35b', streak: '#7fbf7f', progress: '#7fbf7f',
};

function prettyDay(ymd, long) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US',
    long ? { weekday: 'long', month: 'long', day: 'numeric' } : { weekday: 'short', month: 'short', day: 'numeric' });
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

  // Detail screen = one history entry, so the phone's back returns to the list.
  const show = useCallback((i) => {
    if (open === -1) window.history.pushState({ insight: i }, '');
    else window.history.replaceState({ insight: i }, '');
    setOpen(i);
  }, [open]);
  useEffect(() => {
    const onPop = () => setOpen(-1);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  if (open >= 0 && rows && rows[open]) {
    const r = rows[open];
    return (
      <div className="insights">
        <div className="ins-top">
          <button className="ins-ib" aria-label="Back" onClick={() => window.history.back()}>&#8592;</button>
          <div className="ins-t">{prettyDay(r.date)}</div>
          <button className="ins-ib" aria-label="Newer" disabled={open === 0} onClick={() => show(open - 1)}>&#8249;</button>
          <button className="ins-ib" aria-label="Older" disabled={open === rows.length - 1} onClick={() => show(open + 1)}>&#8250;</button>
        </div>
        <div className="ins-detail">
          <div className="ins-meta">
            <span className="ins-kind" style={{ color: KIND_COLOR[r.kind] || '#c3b797', borderColor: KIND_COLOR[r.kind] || '#c3b797' }}>
              {KIND_LABEL[r.kind] || r.kind}
            </span>
            <span>{prettyDay(r.date, true)} &middot; {r.slot === 'morning' ? 'Morning' : 'Evening'} &middot; {r.time}</span>
          </div>
          <div className="ins-full">{r.text}</div>
          <div className="ins-pos">{open + 1} of {rows.length}</div>
        </div>
      </div>
    );
  }

  let body;
  if (!isOwner) {
    body = (
      <div className="ins-note">
        Sign in to see your insights.
        <button className="ins-btn" onClick={onSignIn}>Sign in with Google</button>
      </div>
    );
  } else if (error) {
    body = <div className="ins-note">Couldn't load insights: {error}</div>;
  } else if (!rows) {
    body = <div className="ins-note">Loading&hellip;</div>;
  } else if (rows.length === 0) {
    body = <div className="ins-note">No insights yet. The advisor checks at 6 AM and 8:30 PM, and most days it has nothing new to say.</div>;
  } else {
    let lastDay = null;
    body = rows.map((r, i) => {
      const header = r.date !== lastDay ? <div className="ins-sect" key={'d' + r.date}>{prettyDay(r.date)}</div> : null;
      lastDay = r.date;
      return (
        <React.Fragment key={r.date + r.slot}>
          {header}
          <div className="ins-row" onClick={() => show(i)}>
            <span className="ins-tab" style={{ background: KIND_COLOR[r.kind] || '#c3b797' }} />
            <div className="ins-rowtext">
              <div className="ins-line">{r.text}</div>
              <div className="ins-sub">{KIND_LABEL[r.kind] || r.kind} &middot; {r.slot === 'morning' ? 'Morning' : 'Evening'} &middot; {r.time}</div>
            </div>
            <span className="ins-chev">&#8250;</span>
          </div>
        </React.Fragment>
      );
    });
  }

  return (
    <div className="insights">
      <div className="ins-top">
        <button className="ins-ib" aria-label="Close" onClick={closeInsights}>&#10005;</button>
        <div className="ins-t"><span className="ins-star">&#10022;</span> Insights</div>
        {rows && rows.length > 0 && <span className="ins-count">{rows.length}</span>}
      </div>
      <div className="ins-list">{body}</div>
    </div>
  );
}
