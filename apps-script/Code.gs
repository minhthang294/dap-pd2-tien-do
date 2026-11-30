// Apps Script cho form nhập tiến độ. Deploy: Web app, Execute as me, Anyone.
// STAGES phải giống hệt common.js.

const STAGES = {
  'Cọc': [['DUC','Đục BT, tẩy gỉ, vệ sinh'],['EPOXY','Lăn keo epoxy, xoa cát'],['BOCVO','Bọc vỏ composite'],['VUA','Đổ vữa'],
          ['TRAMVA','Trám vá cổ cọc'],['DANSOI','Dán sợi carbon'],['UV','Sơn UV']],
  'Dầm': [['DUC','Đục BT, xử lý cốt thép'],['EPOXY','Quét keo epoxy liên kết'],['VANKHUON','Lắp ván khuôn, hệ đỡ'],['VUA','Bơm vữa'],
          ['THAOVK','Tháo ván khuôn, trám vá lỗ vữa'],['MAI','Mài vệ sinh trước dán sợi'],['DANSOI','Dán sợi'],['EPOXYBV','Quét epoxy bảo vệ'],['UV','Sơn UV']],
};

const HEADERS = {
  'Danh mục': ['Mã', 'Loại', 'Nhóm', 't (cm)', 'Khu vực', 'Nguồn', 'Ghi chú'],
  'Nhật ký': ['ID lần nhập', 'Thời điểm nhập', 'Ngày', 'Mã', 'Loại', 'Mã CT', 'Công tác', 'Trạng thái', 'Số BBNT', 'Người nhập', 'Ghi chú', 'Hủy'],
};

function setup() {
  const ss = SpreadsheetApp.getActive();
  setupStructure(ss);
  rebuild();
  return 'Đã tạo đủ các tab và dựng lại Bảng tiến độ.';
}

function setupStructure(ss) {
  const cfg = ensureSheet(ss, 'Cấu hình', ['Khóa', 'Giá trị']);
  ensureSheet(ss, 'Danh mục', HEADERS['Danh mục']);
  ensureSheet(ss, 'Nhật ký', HEADERS['Nhật ký']);
  ensureSheet(ss, 'Bảng tiến độ', []);

  const defaults = {
    'Tên công trình': ss.getName(),
    'Mô tả': 'Báo cáo tiến độ thi công',
    'Link Apps Script': getWebAppUrl(),
    'Hạn hoàn thành': '2026-12-31',
  };
  const last = cfg.getLastRow();
  const have = new Set(last > 1 ? cfg.getRange(2, 1, last - 1, 1).getValues().flat() : []);
  Object.keys(defaults).forEach(k => { if (!have.has(k)) cfg.appendRow([k, defaults[k]]); });
  // Tự điền link web app vào Cấu hình nếu ô còn trống
  const url = getWebAppUrl();
  if (url && last > 1) cfg.getRange(2, 1, last - 1, 2).getValues().forEach((r, i) => { if (r[0] === 'Link Apps Script' && !r[1]) cfg.getRange(i + 2, 2).setValue(url); });
}

function ensureSheet(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (headers && headers.length && sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function getWebAppUrl() {
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}

function doGet() {
  return json({ ok: true, service: 'nhap-tien-do' });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const ss = SpreadsheetApp.getActive();
    setupStructure(ss);

    if (req.action === 'undo') {
      if (!req.id) return json({ ok: false, error: 'Thiếu ID lần nhập cần hủy.' });
      undo(ss, String(req.id));
      rebuild();
      return json({ ok: true });
    }
    if (req.action !== 'add') return json({ ok: false, error: 'action không hợp lệ.' });

    const err = validateAdd(ss, req);
    if (err) return json({ ok: false, error: err });

    const nk = ss.getSheetByName('Nhật ký');
    if (findIdRow(nk, req.id) > 0) {
      rebuild();
      return json({ ok: true, dup: true });
    }

    addNewItems(ss, req.newItems);
    appendLog(ss, req);
    rebuild();
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- kiểm tra đầu vào ----------
function validateAdd(ss, req) {
  if (!req.id || typeof req.id !== 'string' || req.id.length > 100) return 'ID lần nhập không hợp lệ.';
  if (!Array.isArray(req.rows) || !req.rows.length) return 'Không có dòng nào để lưu.';
  if (req.rows.length > 500) return 'Tối đa 500 dòng mỗi lần nhập.';

  const items = readItems(ss);
  const known = new Map(items.map(it => [it.ma, it.loai]));
  const news = new Map();
  (Array.isArray(req.newItems) ? req.newItems : []).forEach(n => {
    const ma = String(n && n.ma || '').trim().toUpperCase();
    const loai = n && n.loai;
    if (!/^[A-K][A-K0-9-]{1,12}$/.test(ma)) throw new Error('Mã mới không hợp lệ: ' + ma);
    if (!STAGES[loai]) throw new Error('Loại của mã mới không hợp lệ: ' + ma);
    news.set(ma, loai);
  });

  for (let i = 0; i < req.rows.length; i++) {
    const r = req.rows[i] || {}, at = 'Dòng ' + (i + 1) + ': ';
    const ma = String(r.ma || '').trim().toUpperCase();
    if (!/^[A-K][A-K0-9-]{1,12}$/.test(ma)) return at + 'mã không hợp lệ.';
    if (!STAGES[r.loai]) return at + 'loại phải là Cọc hoặc Dầm.';
    if (!STAGES[r.loai].some(s => s[0] === r.ct)) return at + 'công tác không thuộc ' + r.loai + '.';
    if (!['Bắt đầu', 'Xong', 'Nghiệm thu'].includes(r.tt)) return at + 'trạng thái không hợp lệ.';
    if (!validDate(r.ngay)) return at + 'ngày phải có dạng yyyy-mm-dd.';
    const daCo = known.get(ma);
    if (daCo && daCo !== r.loai) return at + 'mã ' + ma + ' đang là ' + daCo + '.';
    if (!daCo && news.get(ma) !== r.loai) return at + 'mã ' + ma + ' chưa được xác nhận là phát sinh.';
  }
  return '';
}

function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function findIdRow(sheet, id) {
  const last = sheet.getLastRow();
  if (last < 2) return -1;
  const ids = sheet.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return -1;
}

// ---------- ghi dữ liệu ----------
function addNewItems(ss, newItems) {
  if (!Array.isArray(newItems) || !newItems.length) return;
  const sh = ss.getSheetByName('Danh mục');
  const items = readItems(ss);
  const have = new Set(items.map(it => it.ma));
  newItems.forEach(n => {
    const ma = String(n && n.ma || '').trim().toUpperCase();
    if (!ma || have.has(ma)) return;
    have.add(ma);
    const loai = n.loai;
    const khu = /^[A-E]/.test(ma) ? 'Bunke' : 'Cầu chính';
    sh.appendRow([ma, loai, 'Không phân nhóm', '', khu, 'Phát sinh ngoài thiết kế', '']);
  });
}

function appendLog(ss, req) {
  const sh = ss.getSheetByName('Nhật ký');
  const tz = Session.getScriptTimeZone();
  const stamp = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm:ss');
  const nguoi = String(req.nguoi || '').slice(0, 100);
  const ghichu = String(req.ghichu || '').slice(0, 500);
  const rows = req.rows.map(r => {
    const ten = STAGES[r.loai].find(s => s[0] === r.ct)[1];
    return [String(req.id), stamp, r.ngay, String(r.ma).trim().toUpperCase(), r.loai, r.ct, ten, r.tt,
            String(r.bbnt || '').slice(0, 40), nguoi, ghichu, ''];
  });
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, 12).setValues(rows);
}

function undo(ss, id) {
  const sh = ss.getSheetByName('Nhật ký');
  const last = sh.getLastRow();
  if (last < 2) return;
  const ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === id && !sh.getRange(i + 2, 12).getValue()) sh.getRange(i + 2, 12).setValue('Đã hủy');
  }
}

// ---------- dựng lại Bảng tiến độ ----------
function readItems(ss) {
  const sh = ss.getSheetByName('Danh mục');
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues()
    .filter(r => r[0] && STAGES[r[1]])
    .map(r => ({ ma: String(r[0]).trim().toUpperCase(), loai: r[1], nhom: r[2] || '', khu: r[4] || '', nguon: r[5] || '' }));
}

function iso(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : '';
}

function rebuild() {
  const ss = SpreadsheetApp.getActive();
  const items = readItems(ss);
  const sh = ss.getSheetByName('Bảng tiến độ') || ss.insertSheet('Bảng tiến độ');

  const stageCols = [], seen = {};
  ['Cọc', 'Dầm'].forEach(loai => STAGES[loai].forEach(([ct, ten]) => {
    if (!seen[ct]) { seen[ct] = { ten: [ten] }; stageCols.push([ct, seen[ct]]); }
    else if (!seen[ct].ten.includes(ten)) seen[ct].ten.push(ten);
  }));

  const head1 = ['Mã', 'Loại', 'Nhóm', 'Khu vực', 'Nguồn', 'Bước tiếp theo'];
  const head2 = ['', '', '', '', '', ''];
  stageCols.forEach(([ct, s]) => {
    head1.push(s.ten.join(' / '), '', '');
    head2.push('BĐ', 'Xong', 'BBNT');
  });

  const st = {};
  const log = ss.getSheetByName('Nhật ký');
  if (log && log.getLastRow() > 1) {
    log.getRange(2, 1, log.getLastRow() - 1, 12).getValues().forEach(r => {
      if (!r[0] || !r[3] || r[11]) return;
      const ma = String(r[3]).trim().toUpperCase(), ct = r[5], tt = r[7], ngay = iso(r[2]);
      const it = st[ma] || (st[ma] = {});
      const s = it[ct] || (it[ct] = { bd: '', xong: '', bbnt: '', done: false });
      if (tt === 'Bắt đầu' && ngay && (!s.bd || ngay < s.bd)) s.bd = ngay;
      if (tt === 'Xong') { s.done = true; if (ngay > s.xong) s.xong = ngay; } // sổ cũ có dòng Xong không ngày
      if (tt === 'Nghiệm thu') s.bbnt = [s.bbnt, r[8] || 'Đã NT'].filter(Boolean).join(', ');
    });
  }

  const body = items.map(it => {
    const s = st[it.ma] || {}, list = STAGES[it.loai];
    const cur = (list.find(([ct]) => !(s[ct] && s[ct].done)) || [null, 'Hoàn thành'])[1];
    const row = [it.ma, it.loai, it.nhom, it.khu, it.nguon, cur];
    stageCols.forEach(([ct]) => {
      const x = list.some(l => l[0] === ct) ? (s[ct] || {}) : {};
      row.push(x.bd || x.xong || '', x.xong || (x.done ? 'Xong' : ''), x.bbnt || '');
    });
    return row;
  });

  if (sh.getMaxColumns() < head1.length) sh.insertColumnsAfter(sh.getMaxColumns(), head1.length - sh.getMaxColumns());
  if (sh.getMaxRows() < body.length + 2) sh.insertRowsAfter(sh.getMaxRows(), body.length + 2 - sh.getMaxRows());
  sh.clear();
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).breakApart();
  sh.getRange(1, 1, 2, head1.length).setValues([head1, head2]).setFontWeight('bold').setBackground('#eef2f7');
  sh.setFrozenRows(2);
  stageCols.forEach((_, i) => {
    const c = 7 + i * 3;
    sh.getRange(1, c, 1, 3).merge();
  });
  if (body.length) sh.getRange(3, 1, body.length, head1.length).setValues(body);
  sh.autoResizeColumns(1, 6);
}
