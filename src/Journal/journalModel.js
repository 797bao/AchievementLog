// journalModel.js: COPY of Todoist Electron/journal/model.js (the Log app). Keep the two in sync.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON3 = MONTHS.map(m => m.slice(0, 3));
const TZ = 'America/Los_Angeles';
// OneNote's section colours, in the order they first appear in the Life Log notebook.
const PALETTE = ['#F6B078', '#8AA8E4', '#D5A4BB', '#9BBBD2', '#AB9CB7', '#E8D199', '#F5F96F', '#ADE792',
  '#4DBCCA', '#BA7575', '#9595AA', '#FFD869', '#B7C997', '#EE9597', '#B49EDE', '#91BAAE'];
const pad = (n) => String(n).padStart(2, '0');

/** "2026 November" -> "2026-11"; null if it isn't a month section name */
function monthKey(name) {
  const m = String(name).match(/^(\d{4}) ([A-Za-z]+)$/);
  if (!m) return null;
  const i = MONTHS.indexOf(m[2]);
  return i < 0 ? null : m[1] + '-' + pad(i + 1);
}
const monthName = (key) => { const [y, m] = key.split('-').map(Number); return `${y} ${MONTHS[m - 1]}`; };

/** "Nov 27" / "November 27" in section "2026-11" -> "2026-11-27"; anything else -> null */
function titleDate(title, sectionMonth) {
  if (!sectionMonth) return null;
  const t = String(title || '').trim();
  const m = t.match(/^([A-Za-z]+)\.? (\d{1,2})$/);
  if (!m) return null;
  let mi = MONTHS.findIndex(x => x.toLowerCase() === m[1].toLowerCase());
  if (mi < 0) mi = MON3.findIndex(x => x.toLowerCase() === m[1].slice(0, 3).toLowerCase() && (m[1].length === 3 || m[1].toLowerCase() === 'sept'));
  if (mi < 0) return null;
  const [y, sm] = sectionMonth.split('-').map(Number);
  if (mi + 1 !== sm) return null;
  const d = +m[2];
  if (d < 1 || d > new Date(Date.UTC(y, sm, 0)).getUTCDate()) return null;
  return `${y}-${pad(sm)}-${pad(d)}`;
}

/** Parts of "now" (or a ms time) in Pacific time: { y, m, d, key:'YYYY-MM-DD', month:'YYYY-MM', short:'Nov 30' } */
function laParts(ms = Date.now()) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric' });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).filter(x => x.type !== 'literal').map(x => [x.type, +x.value]));
  return { y: p.year, m: p.month, d: p.day, key: `${p.year}-${pad(p.month)}-${pad(p.day)}`, month: `${p.year}-${pad(p.month)}`, short: `${MON3[p.month - 1]} ${p.day}` };
}

function nextColor(lastColor) {
  const i = PALETTE.indexOf(String(lastColor || '').toUpperCase());
  return PALETTE[(i + 1) % PALETTE.length];
}

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export { MONTHS, MON3, TZ, PALETTE, monthKey, monthName, titleDate, laParts, nextColor, ID_RE, pad };
