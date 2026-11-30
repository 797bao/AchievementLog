// journalHtml.js: COPY of Todoist Electron/journal/html.js (the Log app). Keep the two in sync.
// Pages are stored as a small, safe subset of HTML. Everything else is unwrapped (kept as text) or dropped.
//   blocks: div, blockquote (indent), ol[type,start], ul, li[value], table/tbody/tr/td, br
//   inline: b, i, u, s, sub, sup, span[style=color|font-size], a[href=http(s)|mailto]

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, e) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    }
    const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
    return named[e] !== undefined ? named[e] : m;
  });
}

function parseAttrs(src) {
  const attrs = {};
  const re = /([\w:.-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m;
  while ((m = re.exec(src))) attrs[m[1].toLowerCase()] = decodeEntities(m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : '');
  return attrs;
}

const VOID = new Set(['br', 'img', 'hr', 'wbr', 'input', 'meta', 'link']);
const DROP_WITH_CONTENT = new Set(['script', 'style', 'iframe', 'object', 'embed', 'noscript', 'template', 'head', 'title', 'svg', 'math', 'textarea', 'select', 'button']);

/** Forgiving HTML fragment parser -> { tag, attrs, children } / { text } */
function parseHtml(html) {
  const root = { tag: '#root', attrs: {}, children: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s"'>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>|([^<]+|<)/g;
  let m;
  while ((m = re.exec(String(html || '')))) {
    const top = stack[stack.length - 1];
    if (m[1]) {
      const t = m[1].toLowerCase();
      for (let i = stack.length - 1; i > 0; i--) if (stack[i].tag === t) { stack.length = i; break; }
    } else if (m[2]) {
      const el = { tag: m[2].toLowerCase(), attrs: parseAttrs(m[3] || ''), children: [] };
      top.children.push(el);
      if (!m[4] && !VOID.has(el.tag)) stack.push(el);
    } else if (m[5] !== undefined) {
      top.children.push({ text: decodeEntities(m[5]) });
    }
  }
  return root;
}

function parseStyle(s) {
  const out = {};
  for (const part of String(s || '').split(';')) {
    const i = part.indexOf(':');
    if (i > 0) out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
  }
  return out;
}

const COLOR_RE = /^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|[a-zA-Z]{3,20}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/;
const SIZE_RE = /^\d{1,2}(\.\d)?pt$/;
// Colours that mean "normal text": shown in the theme's text colour instead (dark mode stays readable).
const DEFAULT_COLORS = new Set(['black', '#000', '#000000', '#201f1e', 'windowtext', 'automatic', 'inherit', 'initial', 'currentcolor', 'rgb(0, 0, 0)', 'rgb(0,0,0)']);
const isDefaultColor = (c) => DEFAULT_COLORS.has(String(c).trim().toLowerCase());
const DEFAULT_SIZE = '11pt';

/** One spelling per colour, so a page read back from the browser (which writes rgb()) is byte-identical. */
function canonColor(c) {
  const s = String(c).trim().toLowerCase();
  const m = s.match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/);
  if (m) return '#' + [m[1], m[2], m[3]].map(n => Math.min(255, +n).toString(16).padStart(2, '0')).join('');
  if (/^#[0-9a-f]{3}$/.test(s)) return '#' + s.slice(1).split('').map(ch => ch + ch).join('');
  return s;
}

function cleanSpanStyle(style) {
  const st = parseStyle(style);
  const keep = [];
  if (st.color && COLOR_RE.test(st.color) && !isDefaultColor(st.color)) keep.push('color:' + canonColor(st.color));
  if (st['font-size']) {
    const fs = st['font-size'].toLowerCase().replace(/^(\d+)\.0pt$/, '$1pt');
    if (SIZE_RE.test(fs) && fs !== DEFAULT_SIZE) keep.push('font-size:' + fs);
  }
  return keep.join(';');
}

const SAFE_HREF = /^(https?:|mailto:)/i;

/** Sanitize any HTML into the stored dialect. Returns an HTML string. */
function sanitize(html) {
  const out = [];
  const walk = (nodes) => {
    for (const n of nodes) {
      if (n.text !== undefined) { out.push(esc(n.text)); continue; }
      const t = n.tag;
      if (DROP_WITH_CONTENT.has(t)) continue;
      const kids = () => walk(n.children || []);
      const wrap = (tag, attrs = '') => { out.push('<' + tag + attrs + '>'); kids(); out.push('</' + tag + '>'); };
      switch (t) {
        case 'br': out.push('<br>'); break;
        case 'div': case 'p': case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6': case 'pre': case 'section': case 'article': case 'header': case 'footer':
          wrap('div'); break;
        case 'blockquote': wrap('blockquote'); break;
        case 'b': case 'strong': wrap('b'); break;
        case 'i': case 'em': wrap('i'); break;
        case 'u': case 'ins': wrap('u'); break;
        case 's': case 'strike': case 'del': wrap('s'); break;
        case 'sub': wrap('sub'); break;
        case 'sup': wrap('sup'); break;
        case 'ul': wrap('ul'); break;
        case 'ol': {
          let a = '';
          if (/^[aAiI1]$/.test(n.attrs.type || '')) a += ' type="' + n.attrs.type + '"';
          if (/^\d{1,4}$/.test(n.attrs.start || '') && n.attrs.start !== '1') a += ' start="' + n.attrs.start + '"';
          wrap('ol', a); break;
        }
        case 'li': wrap('li', /^\d{1,4}$/.test(n.attrs.value || '') ? ' value="' + n.attrs.value + '"' : ''); break;
        case 'table': out.push('<table>'); walk(n.children || []); out.push('</table>'); break;
        case 'thead': case 'tbody': case 'tfoot': wrap('tbody'); break;
        case 'tr': wrap('tr'); break;
        case 'td': case 'th': wrap('td'); break;
        case 'a': {
          const href = (n.attrs.href || '').trim();
          if (SAFE_HREF.test(href)) wrap('a', ' href="' + esc(href) + '"'); else kids();
          break;
        }
        case 'span': case 'font': {
          let style = n.attrs.style || '';
          if (t === 'font' && n.attrs.color) style = 'color:' + n.attrs.color + ';' + style;
          const st = parseStyle(style);
          // inline formatting expressed as styles (pasted content, OneNote spans) becomes real tags
          const tags = [];
          if (/^(bold|[6-9]00)$/i.test(st['font-weight'] || '')) tags.push('b');
          if (/italic/i.test(st['font-style'] || '')) tags.push('i');
          if (/underline/i.test(st['text-decoration'] || '')) tags.push('u');
          if (/line-through/i.test(st['text-decoration'] || '')) tags.push('s');
          if (/^sub$/i.test(st['vertical-align'] || '')) tags.push('sub');
          if (/^super$/i.test(st['vertical-align'] || '')) tags.push('sup');
          const clean = cleanSpanStyle(style);
          if (clean) out.push('<span style="' + clean + '">');
          for (const g of tags) out.push('<' + g + '>');
          kids();
          for (const g of tags.slice().reverse()) out.push('</' + g + '>');
          if (clean) out.push('</span>');
          break;
        }
        default: kids(); // unknown tag: keep its text
      }
    }
  };
  walk(parseHtml(html).children);
  return out.join('').replace(/<(b|i|u|s|sub|sup)><\/\1>/g, '');
}

/** Plain text of stored HTML: one line per block, list markers, table cells joined with " | ". */
function toText(html) {
  const lines = [];
  let cur = '';
  const flush = () => { if (cur !== '' || lines.length) lines.push(cur); cur = ''; };
  const letter = (n) => { let s = ''; while (n > 0) { n--; s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26); } return s; };
  const walk = (nodes, ctx) => {
    for (const n of nodes) {
      if (n.text !== undefined) { cur += n.text; continue; }
      switch (n.tag) {
        case 'br': flush(); break;
        case 'div': case 'p': if (cur) flush(); walk(n.children, ctx); flush(); break;
        case 'blockquote': if (cur) flush(); walk(n.children, { ...ctx, indent: ctx.indent + 1 }); break;
        case 'ul': case 'ol': {
          if (cur) flush();
          let num = parseInt(n.attrs.start || '1', 10);
          for (const li of n.children.filter(c => c.tag === 'li')) {
            if (li.attrs.value) num = parseInt(li.attrs.value, 10);
            const marker = n.tag === 'ul' ? '• ' : (n.attrs.type === 'a' ? letter(num) : String(num)) + '. ';
            cur = '  '.repeat(ctx.indent) + marker;
            const blocks = li.children.filter(c => c.tag === 'ul' || c.tag === 'ol');
            walk(li.children.filter(c => !blocks.includes(c)), ctx);
            flush();
            walk(blocks, { ...ctx, indent: ctx.indent + 1 });
            num++;
          }
          // lists nested directly inside lists (what Chromium's indent produces)
          walk(n.children.filter(c => c.tag === 'ul' || c.tag === 'ol'), { ...ctx, indent: ctx.indent + 1 });
          break;
        }
        case 'table': if (cur) flush(); walk(n.children, ctx); break;
        case 'tbody': walk(n.children, ctx); break;
        case 'tr': {
          const cells = n.children.filter(c => c.tag === 'td').map(td => toText(serialize(td.children)).replace(/\n/g, ' ').trim());
          cur = '  '.repeat(ctx.indent) + cells.join(' | '); flush(); break;
        }
        default: walk(n.children || [], ctx);
      }
    }
  };
  walk(parseHtml(html).children, { indent: 0 });
  if (cur) flush();
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  return lines.join('\n').replace(/ /g, ' ');
}

function serialize(nodes) {
  return nodes.map(n => n.text !== undefined ? esc(n.text)
    : '<' + n.tag + Object.entries(n.attrs).map(([k, v]) => ' ' + k + '="' + esc(v) + '"').join('') + '>' +
      (VOID.has(n.tag) ? '' : serialize(n.children) + '</' + n.tag + '>')).join('');
}

/** Characters of the visible text only (no markers, no whitespace): used to prove nothing was lost. */
function textChars(html) {
  const parts = [];
  const walk = (nodes) => { for (const n of nodes) n.text !== undefined ? parts.push(n.text) : walk(n.children || []); };
  walk(parseHtml(html).children);
  return parts.join('').replace(/[\s ​]+/g, '');
}

function countTags(html) {
  const c = {};
  const walk = (nodes) => { for (const n of nodes) if (n.tag) { c[n.tag] = (c[n.tag] || 0) + 1; walk(n.children); } };
  walk(parseHtml(html).children);
  return c;
}

export { sanitize, toText, textChars, countTags, parseHtml, parseStyle, decodeEntities, esc, isDefaultColor };
