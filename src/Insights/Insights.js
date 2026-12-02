// Insights - the advisor's insights (advisor/insights/<day>/<morning|evening>),
// newest first. Written by the cloud "Advisor morning/evening insight" runs
// (6 AM / 8:30 PM, only when there is something worth saying). Opened from the
// MyStats insight widget and from the app's bottom nav (/AchievementLog/insights).
// Read-only; owner only (the database rules require his sign-in).
import React, { useEffect, useState } from 'react';
import { ref, onValue, query, orderByKey, limitToLast } from 'firebase/database';
import { database } from '../firebase';
import './Insights.css';

const KIND_LABEL = {
  risk: 'Risk', drift: 'Drift', goal: 'Goal', sickness: 'Health', streak: 'Streak', progress: 'Progress',
};

function prettyDay(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export default function Insights({ isOwner, onSignIn }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!isOwner) return undefined;
    const q = query(ref(database, 'advisor/insights'), orderByKey(), limitToLast(120));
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
    body = (
      <div className="ins-note">
        No insights yet. The advisor checks at 6 AM and 8:30 PM, and most days it has nothing new to say.
      </div>
    );
  } else {
    let lastDay = null;
    body = rows.map((r) => {
      const header = r.date !== lastDay ? <div className="ins-day" key={'d' + r.date}>{prettyDay(r.date)}</div> : null;
      lastDay = r.date;
      return (
        <React.Fragment key={r.date + r.slot}>
          {header}
          <div className="ins-card">
            <div className="ins-meta">
              <span className={'ins-kind ins-' + (r.kind || 'progress')}>{KIND_LABEL[r.kind] || r.kind}</span>
              <span>{r.slot === 'morning' ? 'Morning' : 'Evening'} &middot; {r.time}</span>
            </div>
            <div className="ins-text">{r.text}</div>
          </div>
        </React.Fragment>
      );
    });
  }

  return (
    <div className="insights">
      <div className="ins-top">
        <span className="ins-star">&#10022;</span>
        <span className="ins-title">Advisor insights</span>
      </div>
      <div className="ins-list">{body}</div>
    </div>
  );
}
