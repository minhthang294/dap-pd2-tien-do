// Dùng chung cho dashboard (index.html) và form nhập (nhap.html). Chạy được cả trong Node để test bộ đọc tin.

// Công tác lớn theo loại cấu kiện, đúng thứ tự thi công. Mã công tác giống nhau giữa cọc và dầm khi cùng bản chất.
// Phải khớp với STAGES trong apps-script/Code.gs.
const STAGES = {
  'Cọc': [['DUC','Đục BT, tẩy gỉ, vệ sinh'],['EPOXY','Lăn keo epoxy, xoa cát'],['BOCVO','Bọc vỏ composite'],['VUA','Đổ vữa'],
          ['TRAMVA','Trám vá cổ cọc'],['DANSOI','Dán sợi carbon'],['UV','Sơn UV']],
  'Dầm': [['DUC','Đục BT, xử lý cốt thép'],['EPOXY','Quét keo epoxy liên kết'],['VANKHUON','Lắp ván khuôn, hệ đỡ'],['VUA','Bơm vữa'],
          ['THAOVK','Tháo ván khuôn, trám vá lỗ vữa'],['MAI','Mài vệ sinh trước dán sợi'],['DANSOI','Dán sợi'],['EPOXYBV','Quét epoxy bảo vệ'],['UV','Sơn UV']],
};
const stageName = (loai, k) => (STAGES[loai].find(s => s[0] === k) || [k, k])[1];
const stageIdx = (loai, k) => STAGES[loai].findIndex(s => s[0] === k);

// Đủ điều kiện ghi công tác ct: bước trước đã xong (hoặc đã qua bước sau) và bước này chưa xong.
function stageEligible(it, ct) {
  const sts = STAGES[it.loai] || [];
  const i = stageIdx(it.loai, ct);
  if (i < 0) return false;
  const last = sts.reduce((m, [k], j) => (it.st && it.st[k] && it.st[k].done ? j : m), -1);
  return last === i - 1;
}

// Vị trí trên sơ đồ mặt bằng. Cọc: {row, num}. Dầm: 2 đầu {r1,c1,r2,c2}; null nếu không đủ 2 đầu.
function pilePos(ma) {
  const m = /^([A-K])(\d{1,3})$/.exec(String(ma).toUpperCase());
  return m ? { row: m[1], num: +m[2] } : null;
}
function beamPos(ma) {
  const m = /^([A-K])-?([A-K])?-(\d{1,3})(?:-(\d{1,3}))?$/.exec(String(ma).toUpperCase());
  if (!m) return null;
  const [, r1, r2, n1, n2] = m;
  if (!n2 && !r2) return null;
  const c1 = +n1;
  if (!r2) return { r1, c1, r2: r1, c2: +n2 };
  return { r1, c1, r2, c2: n2 ? +n2 : c1 };
}

// ---------- đọc Google Sheet ----------
const DEFAULT_SHEET = '1iNGqhFO9pOiI1bonv1xwJd6KA9c-5ouiHQ4qN7wF9QA';
const SHEET_ID = (typeof location !== 'undefined' && new URLSearchParams(location.search).get('sheet')) || DEFAULT_SHEET;

function cellStr(c) {
  if (!c) return '';
  if (typeof c.v === 'string' && /^Date\(/.test(c.v)) {
    const m = c.v.match(/Date\((\d+),(\d+),(\d+)/);
    return `${m[1]}-${String(+m[2] + 1).padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  if (c.v != null && typeof c.v !== 'string' && c.f != null && /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(c.f)) return toIso(c.f);
  if (c.f != null) return String(c.f).trim();
  return c.v == null ? '' : String(c.v).trim();
}
function toIso(s) {
  if (!s) return '';
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return s.slice(0, 10);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}
async function gviz(sheet, cols) {
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&headers=1&sheet=${encodeURIComponent(sheet)}&_=${Date.now()}`;
  const txt = await (await fetch(url, { cache: 'no-store' })).text();
  const j = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
  if (j.status === 'error') throw new Error('Không đọc được tab ' + sheet);
  return j.table.rows.map(r => Array.from({ length: cols }, (_, i) => cellStr(r.c[i])));
}
async function loadAll() {
  const [cfg, dm, nk] = await Promise.all([gviz('Cấu hình', 2), gviz('Danh mục', 7), gviz('Nhật ký', 12)]);
  return {
    cfg: Object.fromEntries(cfg.filter(r => r[0])),
    items: dm.filter(r => r[0] && STAGES[r[1]]).map(([ma, loai, nhom, t, khu, nguon, ghichu]) => ({ ma, loai, nhom, t, khu, nguon, ghichu })),
    log: nk.filter(r => r[0] && r[3] && !r[11]).map(([id, , ngay, ma, loai, ct, , tt, bbnt, nguoi, ghichu]) => ({ id, ngay: toIso(ngay) || ngay, ma, loai, ct, tt, bbnt, nguoi, ghichu })),
  };
}

// ---------- tính trạng thái từng cấu kiện từ nhật ký ----------
// Mỗi cấu kiện: st[ct] = {bd, xong, done, bbnt}; buoc = số thứ tự công tác cao nhất đã xong (0 = chưa làm).
function derive(items, log) {
  const by = new Map(items.map(it => [it.ma, { ...it, st: {}, buoc: 0, lastDate: '' }]));
  for (const r of log) {
    const it = by.get(r.ma); if (!it) continue;
    const s = it.st[r.ct] || (it.st[r.ct] = { bd: '', xong: '', done: false, bbnt: '' });
    if (r.tt === 'Bắt đầu' && r.ngay && (!s.bd || r.ngay < s.bd)) s.bd = r.ngay;
    if (r.tt === 'Xong') { s.done = true; if (r.ngay > s.xong) s.xong = r.ngay; }
    if (r.tt === 'Nghiệm thu') s.bbnt = [s.bbnt, r.bbnt || 'Đã NT'].filter(Boolean).join(', ');
    if (r.ngay > it.lastDate && r.tt !== 'Nghiệm thu') it.lastDate = r.ngay;
  }
  for (const it of by.values()) {
    STAGES[it.loai].forEach(([k], i) => { const s = it.st[k]; if (s && s.done) { it.buoc = i + 1; if (!s.bd) s.bd = s.xong; } });
    it.dang = STAGES[it.loai].filter(([k]) => it.st[k] && it.st[k].bd && !it.st[k].done).map(([k]) => k);
  }
  return [...by.values()];
}

// ---------- bộ đọc tin nhắn tự nhiên ----------
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();

// [regex trên chữ đã bỏ dấu, mã công tác nếu là cọc, mã công tác nếu là dầm]. null = không áp dụng.
const RULES = [
  [/\bson(?: bao ve)?(?: chong tia)?(?: uv)?\b|\buv\b/g, 'UV', 'UV'],
  [/\bthao(?: do)?(?: van)?(?: khuon)?\b/g, null, 'THAOVK'],
  [/(?:lap(?: dung| dat)? )?van khuon|\blap van\b|\bhe do\b/g, null, 'VANKHUON'],
  [/(?:(?:quet|lan) )?(?:keo )?epoxy bao ve|\bbao ve\b/g, null, 'EPOXYBV'],
  [/\bdan(?: uot)? (?:soi|vai)(?: carbon| cacbon| thuy tinh)?|\bsoi (?:carbon|cacbon|thuy tinh)|\bcarbon\b|\bcacbon\b/g, 'DANSOI', 'DANSOI'],
  [/\btram va\b/g, 'TRAMVA', 'THAOVK'],
  [/\bboc(?: vo)?(?: composite)?\b|\blap vo\b|\bcomposite\b/g, 'BOCVO', null],
  [/\b(?:do|bom) vua\b|\bgrout\b/g, 'VUA', 'VUA'],
  [/\b(?:lan|quet) keo(?: epoxy)?|\bepoxy\b|\bxoa cat\b|\bcat nham\b|\brac cat\b/g, 'EPOXY', 'EPOXY'],
  [/\bmai(?: tao phang)?(?: (?:va )?ve sinh)?\b/g, 'DUC', 'MAI'],
  [/\bduc\b(?! ha\b)(?: (?:bo )?be tong| bt)?/g, 'DUC', 'DUC'],
  [/\btay gi\b|\bve sinh\b/g, 'DUC', 'DUC'],
  [/\bnghiem thu\b|\bbbnt\b/g, 'NT', 'NT'],
];

function findKeywords(t) {
  const hits = [];
  RULES.forEach((r, ri) => { for (const m of t.matchAll(r[0])) hits.push({ s: m.index, e: m.index + m[0].length, ri }); });
  hits.sort((a, b) => a.s - b.s || (b.e - b.s) - (a.e - a.s) || a.ri - b.ri);
  const out = []; let end = -1;
  for (const h of hits) if (h.s >= end) { out.push(h); end = h.e; }
  return out;
}

const ROW = '[a-k]';
// Tách mã cấu kiện trong một đoạn. ctx: {beam:boolean}. Trả về [{type:'pile'|'beam'|'row', ...}]
function tokenize(seg) {
  const out = []; let beam = /\bdam\b/.test(seg) && !/\bcoc\b/.test(seg.slice(0, seg.search(/\bdam\b/))), last = null;
  const re = new RegExp(`\\b(dam|coc)\\b|\\bhang ?(${ROW})(?: ?- ?(?:${ROW})? ?(\\d{1,3}))?\\b|\\b(${ROW})(?: ?- ?(${ROW}))?(?: ?- ?| ?)(\\d{1,3})(?: ?- ?(${ROW})? ?(\\d{1,3}))?\\b|\\b(\\d{1,3})(?: ?- ?(\\d{1,3}))?\\b`, 'g');
  for (const m of seg.matchAll(re)) {
    const [, word, hRow, hTo, L1, L2, n1, L3, n2, b1, b2] = m;
    if (word) { beam = word === 'dam'; continue; }
    if (hRow) { out.push({ type: 'row', row: hRow.toUpperCase(), from: 0, to: hTo ? +hTo : 9999 }); last = { row: hRow }; continue; }
    if (L1) {
      if (beam) { out.push({ type: 'beam', key: (L1 + (L2 || '') + n1 + (n2 || '')).toUpperCase(), raw: { L1, L2, n1, n2 } }); last = { row: L1, row2: L2 }; }
      else if (L2) { out.push({ type: 'beam', key: (L1 + L2 + n1 + (n2 || '')).toUpperCase(), raw: { L1, L2, n1, n2 } }); last = { row: L1, row2: L2 }; } // "A-B-153" chắc chắn là dầm
      else if (n2 && (!L3 || L3 === L1)) { out.push({ type: 'row', row: L1.toUpperCase(), from: +n1, to: +n2 }); last = { row: L1 }; }
      else { out.push({ type: 'pile', ma: (L1 + n1).toUpperCase() }); if (n2 && L3) out.push({ type: 'pile', ma: (L3 + n2).toUpperCase() }); last = { row: L3 || L1 }; }
      continue;
    }
    if (b1 && last) {
      if (beam) out.push({ type: 'beam', key: (last.row + (last.row2 || '') + b1 + (b2 || '')).toUpperCase(), raw: { L1: last.row, L2: last.row2, n1: b1, n2: b2 } });
      else if (b2) out.push({ type: 'row', row: last.row.toUpperCase(), from: +b1, to: +b2 });
      else out.push({ type: 'pile', ma: (last.row + b1).toUpperCase() });
    }
  }
  return out;
}
const compact = ma => ma.toUpperCase().replace(/[^A-Z0-9]/g, '');
const beamName = ({ L1, L2, n1, n2 }) => [L1, L2, n1, n2].filter(Boolean).join('-').toUpperCase();

// text: tin nhắn; items: danh mục (đã derive, có st); today: 'yyyy-mm-dd'.
// Trả về {date, rows:[{ma,loai,ct,tt,bbnt,known,warn}], warnings:[]}
function parseMessage(text, items, today) {
  const warnings = [], rows = [];
  let t = ' ' + norm(text).replace(/[,;:+&\n\r\t()]/g, ' ').replace(/\s*(?:->|~|–|—)\s*/g, ' - ').replace(/\s+(?:den|toi)\s+/g, ' - ') + ' ';
  let date = null;
  t = t.replace(/(?:ngay\s*)?\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g, (m, d, mo, y) => {
    if (!date) date = `${y ? (y.length === 2 ? '20' + y : y) : today.slice(0, 4)}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
    return ' '.repeat(m.length);
  });
  if (/\bhom qua\b/.test(t) && !date) {
    const d = new Date(today + 'T00:00:00');
    d.setDate(d.getDate() - 1);
    date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  date = date || today;
  t = t.replace(/\s+/g, ' ');

  const byMa = new Map(items.map(it => [it.ma.toUpperCase(), it]));
  const byCompact = new Map(items.filter(it => it.loai === 'Dầm').map(it => [compact(it.ma), it]));
  const kws = findKeywords(t);
  if (!kws.length) { warnings.push('Không thấy tên công tác nào (đục, lăn keo, bọc vỏ, đổ vữa, trám vá, dán sợi, sơn UV…).'); return { date, rows, warnings }; }
  if (tokenize(t.slice(0, kws[0].s)).length) warnings.push('Có mã viết trước tên công tác, hãy viết công tác trước: "đục I49, I51".');

  let pending = [], chainStart = 0, pendingStart = false;
  const START = /\bbat dau\b|\bdang (?:lam|thi cong)\b/;
  kws.forEach((k, i) => {
    const lead = t.slice(i === 0 ? 0 : kws[i - 1].e, k.s);
    if (!pending.length) {
      // lấy cả chữ trạng thái đứng trước công tác ("bắt đầu dán sợi…")
      chainStart = i === 0 ? 0 : kws[i - 1].e;
      pendingStart = false;
    }
    if (START.test(lead)) pendingStart = true;
    pending.push(RULES[k.ri]);
    const seg = t.slice(k.e, i + 1 < kws.length ? kws[i + 1].s : t.length);
    const toks = tokenize(seg);
    if (!toks.length && i + 1 < kws.length) return; // công tác chưa có mã: gộp với công tác kế tiếp
    const chain = t.slice(chainStart, i + 1 < kws.length ? kws[i + 1].s : t.length);
    const isNT = pending.some(r => r[1] === 'NT');
    const tt = isNT ? 'Nghiệm thu' : pendingStart ? 'Bắt đầu' : 'Xong';
    const nt = (chain.match(/\b(?:bb)?nt ?[-.#]? ?(\d+)\b/) || [])[1];
    const stages = pending.filter(r => r[1] !== 'NT');
    pending = [];
    if (!toks.length) { warnings.push(`"${chain.trim()}": chưa có mã cọc/dầm.`); return; }
    if (!stages.length) { warnings.push(`"${chain.trim()}": nghiệm thu công tác nào? Ví dụ "nghiệm thu đục NT-29 I49".`); return; }
    const codes = [];
    for (const tk of toks) {
      if (tk.type === 'pile') codes.push(byMa.get(tk.ma) ? { it: byMa.get(tk.ma) } : { ma: tk.ma, loai: 'Cọc' });
      else if (tk.type === 'beam') { const it = byCompact.get(tk.key); codes.push(it ? { it } : { ma: beamName(tk.raw), loai: 'Dầm' }); }
      // "I-84-85" không ghi chữ dầm: nếu trùng mã dầm trong danh mục thì là dầm, không phải dải cọc
      else if (tk.from && byCompact.has(tk.row + tk.from + tk.to)) codes.push({ it: byCompact.get(tk.row + tk.from + tk.to) });
      else {
        const inRow = items.filter(it => it.loai === 'Cọc' && /^[A-K]\d+$/.test(it.ma) && it.ma[0] === tk.row && +it.ma.slice(1) >= tk.from && +it.ma.slice(1) <= tk.to);
        // dải "hàng I đến I88": chỉ lấy cọc chưa xong công tác đó
        const todo = inRow.filter(it => stages.some(r => { const ct = r[1]; return ct && !(it.st && it.st[ct] && (tt === 'Nghiệm thu' ? it.st[ct].bbnt : it.st[ct].done)); }));
        if (!todo.length) warnings.push(`Hàng ${tk.row} ${tk.from || ''}–${tk.to < 9999 ? tk.to : ''}: không còn cọc nào cần ghi.`);
        todo.forEach(it => codes.push({ it }));
      }
    }
    const seen = new Set();
    for (const c of codes) for (const r of stages) {
      const loai = c.it ? c.it.loai : c.loai, ma = c.it ? c.it.ma : c.ma, ct = loai === 'Cọc' ? r[1] : r[2];
      if (!ct) { warnings.push(`${ma}: công tác này không áp dụng cho ${loai.toLowerCase()}.`); continue; }
      if (seen.has(ma + ct)) continue; seen.add(ma + ct);
      let warn = '';
      if (c.it && c.it.st) {
        const s = c.it.st[ct], idx = stageIdx(loai, ct);
        if (tt === 'Xong' && s && s.done) warn = `đã ghi xong ${s.xong ? 'ngày ' + s.xong.split('-').reverse().join('/') : 'trước đó'}`;
        else if (tt === 'Nghiệm thu' && !(s && s.done)) warn = 'chưa ghi thi công xong';
        else if (tt !== 'Nghiệm thu' && idx > 0 && c.it.buoc < idx) warn = `chưa xong bước trước (${stageName(loai, STAGES[loai][idx - 1][0])})`;
      }
      rows.push({ ma, loai, ct, tt, bbnt: tt === 'Nghiệm thu' && nt ? 'NT-' + nt : '', known: !!c.it, warn });
    }
  });
  return { date, rows, warnings };
}

if (typeof module !== 'undefined') module.exports = { STAGES, parseMessage, derive, tokenize, norm, toIso, findKeywords, stageName, stageIdx, stageEligible, pilePos, beamPos, loadAll };
