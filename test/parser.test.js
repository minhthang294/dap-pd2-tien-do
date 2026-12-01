// Test bộ đọc tin trong common.js. Chạy: node test/parser.test.js
const assert = require('node:assert/strict');
const { STAGES, parseMessage, derive, stageEligible, beamPos } = require('../common.js');

const TODAY = '2026-11-30';
const catalog = [
  ['I49', 'Cọc', 'I'], ['I51', 'Cọc', 'I'], ['I55', 'Cọc', 'I'], ['I60', 'Cọc', 'I'],
  ['I88', 'Cọc', 'I'], ['I90', 'Cọc', 'I'],
  ['F54', 'Cọc', 'F'], ['F55', 'Cọc', 'F'], ['G50', 'Cọc', 'G'], ['H53', 'Cọc', 'H'],
  ['F-66-67', 'Dầm', 'F'], ['A-B-153', 'Dầm', 'A-B'], ['I-H-92', 'Dầm', 'I-H'],
].map(([ma, loai, nhom]) => ({ ma, loai, nhom, t: '', khu: '', nguon: 'Thiết kế', ghichu: '' }));

const log = [
  { ma: 'I49', ct: 'DUC', tt: 'Xong', ngay: '2026-11-20' },
  { ma: 'I51', ct: 'DUC', tt: 'Bắt đầu', ngay: '2026-11-24' },
  { ma: 'I55', ct: 'DUC', tt: 'Xong', ngay: '2026-11-25' },
  { ma: 'I88', ct: 'DUC', tt: 'Xong', ngay: '2026-11-26' },
  { ma: 'I90', ct: 'DUC', tt: 'Xong', ngay: '2026-11-26' },
];
const items = derive(catalog, log);
const parse = (text, today = TODAY) => parseMessage(text, items, today);
const rows = r => r.rows.map(x => `${x.ma}|${x.ct}|${x.tt}${x.bbnt ? '|' + x.bbnt : ''}`).sort();
let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok  ' + name); }
  catch (e) { console.error('FAIL ' + name + '\n     ' + e.message); process.exitCode = 1; }
}

test('đục I49, 51, 55', () => {
  assert.deepEqual(rows(parse('đục I49, 51, 55')),
    ['I49|DUC|Xong', 'I51|DUC|Xong', 'I55|DUC|Xong']);
});

test('mã dầm có trong danh mục không cần chữ dầm', () => {
  assert.deepEqual(rows(parse('đục F-66-67')), ['F-66-67|DUC|Xong']);
});

test('bọc vỏ F54 F55, đổ vữa G50', () => {
  assert.deepEqual(rows(parse('bọc vỏ F54 F55, đổ vữa G50')),
    ['F54|BOCVO|Xong', 'F55|BOCVO|Xong', 'G50|VUA|Xong']);
});

test('đục, lăn keo I49 (một mã, hai công tác)', () => {
  assert.deepEqual(rows(parse('đục, lăn keo I49')),
    ['I49|DUC|Xong', 'I49|EPOXY|Xong']);
});

test('bắt đầu dán sợi I49', () => {
  assert.deepEqual(rows(parse('bắt đầu dán sợi I49')), ['I49|DANSOI|Bắt đầu']);
});

test('bắt đầu chỉ áp cho công tác đứng sau nó', () => {
  const r = parse('đục I49, bắt đầu lăn keo I49');
  assert.deepEqual(rows(r), ['I49|DUC|Xong', 'I49|EPOXY|Bắt đầu']);
});

test('ngày 28/11 trám vá H53', () => {
  const r = parse('ngày 28/11 trám vá H53');
  assert.equal(r.date, '2026-11-28');
  assert.deepEqual(rows(r), ['H53|TRAMVA|Xong']);
});

test('không có ngày thì lấy hôm nay', () => {
  assert.equal(parse('đục I49').date, TODAY);
});

test('đục dầm F66-67 khớp bỏ dấu gạch', () => {
  const r = parse('đục dầm F66-67');
  assert.deepEqual(rows(r), ['F-66-67|DUC|Xong']);
  assert.equal(r.rows[0].known, true);
});

test('dầm A-B-153 và I-H-92', () => {
  let r = parse('đục dầm A-B-153');
  assert.deepEqual(rows(r), ['A-B-153|DUC|Xong']);
  assert.equal(r.rows[0].known, true);
  r = parse('trám vá dầm I-H-92');
  assert.deepEqual(rows(r), ['I-H-92|THAOVK|Xong']);
  assert.equal(r.rows[0].known, true);
});

test('trám vá dầm F-66-67 là THAOVK, trám vá I49 là TRAMVA', () => {
  assert.deepEqual(rows(parse('trám vá dầm F-66-67')), ['F-66-67|THAOVK|Xong']);
  assert.deepEqual(rows(parse('trám vá I49')), ['I49|TRAMVA|Xong']);
});

test('lăn sơn UV I49 chỉ ra UV, không ra EPOXY', () => {
  assert.deepEqual(rows(parse('lăn sơn UV I49')), ['I49|UV|Xong']);
});

test('nghiệm thu bọc vỏ NT-31 F54, F55', () => {
  const r = parse('nghiệm thu bọc vỏ NT-31 F54, F55');
  assert.deepEqual(rows(r), ['F54|BOCVO|Nghiệm thu|NT-31', 'F55|BOCVO|Nghiệm thu|NT-31']);
});

test('đục hàng I đến I88 chỉ lấy cọc chưa xong', () => {
  assert.deepEqual(rows(parse('đục hàng I đến I88')), ['I51|DUC|Xong', 'I60|DUC|Xong']);
});

test('mã ngoài danh mục F99 → known=false', () => {
  const r = parse('đục F99');
  assert.deepEqual(rows(r), ['F99|DUC|Xong']);
  assert.equal(r.rows[0].known, false);
});

test('mã viết trước công tác → cảnh báo', () => {
  const r = parse('I49 đục');
  assert.ok(r.warnings.some(w => /mã viết trước/.test(w)), r.warnings.join(' / '));
});

test('cảnh báo đã ghi xong', () => {
  const r = parse('đục I49');
  assert.ok(r.rows[0].warn.includes('đã ghi xong'), r.rows[0].warn);
});

test('cảnh báo chưa xong bước trước', () => {
  const r = parse('dán sợi I51');
  assert.ok(r.rows[0].warn.includes('chưa xong bước trước'), r.rows[0].warn);
});

test('Xong mà chưa có Bắt đầu thì BĐ = ngày xong', () => {
  const i55 = items.find(it => it.ma === 'I55');
  assert.equal(i55.st.DUC.bd, '2026-11-25');
  assert.equal(i55.st.DUC.xong, '2026-11-25');
  assert.equal(i55.buoc, 1);
});

test('stageEligible: bước trước xong, bước này chưa xong', () => {
  const i49 = items.find(it => it.ma === 'I49');
  assert.equal(stageEligible(i49, 'DUC'), false);   // đã xong
  assert.equal(stageEligible(i49, 'EPOXY'), true);  // bước trước (DUC) xong
  assert.equal(stageEligible(i49, 'BOCVO'), false); // EPOXY chưa xong
  const i51 = items.find(it => it.ma === 'I51');
  assert.equal(stageEligible(i51, 'DUC'), true);    // đang làm, chưa xong
});

test('beamPos: thanh dầm nối 2 vị trí cọc', () => {
  assert.deepEqual(beamPos('F-66-67'), { r1: 'F', c1: 66, r2: 'F', c2: 67 });
  assert.deepEqual(beamPos('A-B-153'), { r1: 'A', c1: 153, r2: 'B', c2: 153 });
  assert.equal(beamPos('F-66'), null);
});

test('STAGES đủ 7 công tác cọc và 9 công tác dầm', () => {
  assert.equal(STAGES['Cọc'].length, 7);
  assert.equal(STAGES['Dầm'].length, 9);
});

console.log(`\n${passed} test xong.`);
