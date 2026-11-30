// journalStore.js: where the phone journal reads and writes. Same tree as the Log app's Ctrl+G window:
//   journal/sections/{sid}      { name, color, order, created, deleted? }      sid = "YYYY-MM"
//   journal/pages/{sid}/{pid}   { title, date, created, modified, order, html, text, deleted? }
//   journal/history/{pid}/{ms}  { title, html }   (last 20 versions)
// The database rules let only Bao's account read or write /journal.
import { ref, onValue, update, set, get, push, remove } from 'firebase/database';
import { database } from '../firebase';
import { PALETTE, monthName, laParts, MON3, pad } from './journalModel';
import { toText } from './journalHtml';

export function firebaseStore() {
  return {
    onSections: (cb) => onValue(ref(database, 'journal/sections'), (s) => cb(s.val() || {})),
    onMonth: (sid, cb) => onValue(ref(database, `journal/pages/${sid}`), (s) => cb(s.val() || {})),
    getAllPages: async () => (await get(ref(database, 'journal/pages'))).val() || {},
    update: (path, obj) => update(ref(database, path), obj),
    set: (path, v) => set(ref(database, path), v),
    get: async (path) => (await get(ref(database, path))).val(),
    remove: (path) => remove(ref(database, path)),
    newKey: (sid) => push(ref(database, `journal/pages/${sid}`)).key,
  };
}

// ---- demo mode (localhost only, ?demo=1): made-up pages in memory, nothing leaves the browser ----
export const demoAllowed = () => /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname) && /[?&]demo=1\b/.test(window.location.search);

export function demoStore() {
  const t = laParts();
  const tree = { sections: {}, pages: {} };
  const lines = ['Coffee on the balcony, short walk before work.', 'Shipped the build. Gym: legs. Read 20 pages.',
    'Rainy, drew for two hours. Feeling good about the new style.', 'Dinner with friends downtown, long walk after.',
    'Quiet day, cleaned the desk, planned next week.'];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(t.y, t.m - 1 - i, 15));
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, sid = `${y}-${pad(m)}`;
    tree.sections[sid] = { name: monthName(sid), color: PALETTE[(i * 5) % 16], order: (6 - i) * 1000, created: Date.UTC(y, m - 1, 1) };
    tree.pages[sid] = {};
    const goals = '<div>Monthly goals:</div><ol><li>Exercise 3x a week</li><li>Write a little every day</li><li><span style="color:#538135">Finish the art study</span></li></ol>';
    tree.pages[sid][`g${sid}`] = { title: `${MON3[m - 1]} Goals`, date: null, created: Date.UTC(y, m - 1, 1, 17), modified: Date.UTC(y, m - 1, 1, 17), order: 500, html: goals, text: toText(goals) };
    const last = sid === t.month ? t.d - 1 : new Date(Date.UTC(y, m, 0)).getUTCDate();
    let order = 1000;
    for (let day = 3; day <= last; day += 4) {
      const html = `<div>${lines[(day + i) % lines.length]}</div>`;
      tree.pages[sid][`p${sid}${pad(day)}`] = { title: `${MON3[m - 1]} ${day}`, date: `${sid}-${pad(day)}`, created: Date.UTC(y, m - 1, day, 16, 25), modified: Date.UTC(y, m - 1, day, 16, 30), order, html, text: toText(html) };
      order += 1000;
    }
  }
  const subs = [];
  const at = (path) => path.split('/').filter(Boolean).slice(1).reduce((o, k) => (o ? o[k] : undefined), tree);
  const put = (path, v) => {
    const ks = path.split('/').filter(Boolean).slice(1); let o = tree;
    for (const k of ks.slice(0, -1)) { o[k] = o[k] || {}; o = o[k]; }
    if (v === null) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = JSON.parse(JSON.stringify(v));
  };
  const fire = () => setTimeout(() => subs.forEach(s => s.cb(JSON.parse(JSON.stringify(at(s.path) || {})))), 0);
  const on = (path, cb) => { const s = { path, cb }; subs.push(s); setTimeout(() => cb(JSON.parse(JSON.stringify(at(path) || {}))), 50); return () => subs.splice(subs.indexOf(s), 1); };
  return {
    demo: true,
    onSections: (cb) => on('journal/sections', cb),
    onMonth: (sid, cb) => on(`journal/pages/${sid}`, cb),
    getAllPages: async () => JSON.parse(JSON.stringify(tree.pages)),
    update: async (path, obj) => { for (const [k, v] of Object.entries(obj)) put(`${path}/${k}`, v); fire(); },
    set: async (path, v) => { put(path, v); fire(); },
    get: async (path) => JSON.parse(JSON.stringify(at(path) ?? null)),
    remove: async (path) => { put(path, null); fire(); },
    newKey: () => '-D' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
  };
}
