// 가계부: 말로 적기, 분류, 합계, 받은 파일 읽기. 이름과 금액은 모두 지어낸 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import * as led from '../js/core/ledger.js';
import { readTables } from '../js/core/sheetfile.js';
import { Queue } from '../js/core/queue.js';
import { Vault } from '../js/core/vault.js';
import { FakeStorage } from './fake-github.mjs';

const DAY = '2026-03-04'; // 수요일
const props = {
  entity: '가계부', people: ['가람', '나래'], spend_goal: 100000, save_weekday: 1000, save_daily: 100,
  allowance_가람: '50000 | 10000 | 초과', allowance_나래: '30000',
  source_바다은행: '은행 | 가람', source_하늘카드: '카드 | 가람', source_편한장부: '가계부 | 나래',
  rule_a: '하늘카드 | 이체 | 카드대금 | 바다은행만', rule_b: '배달집 | 지출 | 식비', rule_c: '배달집 | 지출 | 식비 | 용돈,평일점심 | 점심 배달',
  rule_d: '보조금 | 수입 | 수당·보조비 | 말일', rule_e: '초과근무 | 수입 | 수당·보조비', rule_f: '커피집 | 지출 | 식비 | 용돈',
};
function vaultOf(notes) {
  const storage = new FakeStorage();
  const vault = new Vault({ queue: new Queue(storage), storage, github: null, locks: null });
  vault.setIndex({ generated_at: '2020-01-01T00:00:00Z', notes: Object.entries(notes).map(([path, p]) => ({ path, name: path.split('/').pop().slice(0, -3), folder: led.FOLDER, top_folder: led.FOLDER, props: p, body: '', links: [] })) });
  return vault;
}
const settings = led.readSettings(vaultOf({ [led.SETTINGS]: props }));

test('금액을 말한 대로 읽는다', () => {
  for (const [text, n] of [['9천', 9000], ['1만 2천', 12000], ['3.5만', 35000], ['12,000', 12000], ['만 오천', 15000], ['만2천', 12000], ['이십만', 200000], ['3만 5천5백', 35500], ['5백', 500]]) assert.equal(led.readAmount(text), n, text);
});

test('말한 문장에서 날짜, 금액, 이름을 나눈다', () => {
  const say = (t) => led.readSpoken(t, settings, { who: '나래', now: DAY });
  const pick = (t) => { const e = say(t); return [e.date, e.name, e.amount, e.category, e.who, e.pay, e.flags.join()]; };
  assert.deepEqual(pick('점심 9천 원'), [DAY, '점심', 9000, '식비', '나래', '현금', '']);
  assert.deepEqual(pick('어제 커피집 4,500원 하늘카드로'), ['2026-03-03', '커피집', 4500, '식비', '나래', '하늘카드', '용돈']);
  assert.deepEqual(pick('2월 28일 가람 택시 만2천원 용돈'), ['2026-02-28', '택시', 12000, '교통·차량', '가람', '현금', '용돈']);
  assert.deepEqual(pick('과일 3천원'), [DAY, '과일', 3000, '기타', '나래', '현금', '']);
  assert.deepEqual(pick('커피 2잔 구천 원'), [DAY, '커피 2잔', 9000, '식비', '나래', '현금', '']);
  assert.equal(pick('31일 약국 5000')[0], '2026-01-31');
  assert.equal(say('초과근무 수당 10만원').kind, '수입');
  assert.equal(say('오늘 날씨 좋다'), null);
});

test('이체는 합계에서 빠지고 용돈만 한도에서 줄어든다', () => {
  const e = (kind, amount, who, flags = [], name = '') => ({ kind, amount, who, flags, name, category: kind === '지출' ? '식비' : '' });
  const s = led.summarize([e('지출', 7000, '가람', ['용돈']), e('지출', 5000, '가람'), e('이체', 90000, '가람'), e('제외', 1, '가람'), e('수입', 30000, '가람', [], '초과근무 수당'), e('저축·투자', 2000, '나래')], settings, '2026-02');
  assert.deepEqual([s.spend, s.income, s.save, s.shared], [12000, 30000, 2000, 5000]);
  assert.equal(s.saveGoal, 20 * 1000 + 28 * 100);
  assert.deepEqual(s.own, [{ who: '가람', used: 7000, limit: 70000, extra: true }, { who: '나래', used: 0, limit: 30000, extra: true }]);
});

test('은행 파일: 카드대금은 이체, 평일 점심은 용돈, 말일 수입은 다음 달', () => {
  const lines = led.readTable([[['바다은행 거래내역'], [], ['거래 일시', '적요', '거래 유형', '거래 금액', '거래 후 잔액'],
    ['2026.03.04 12:10:00', '배달집', '체크카드결제', '-9,000', '1'], ['2026.03.07 12:10:00', '배달집', '체크카드결제', '-9,000', '1'],
    ['2026.03.05 09:00:00', '하늘카드', '출금', '-50,000', '1'], ['2026.03.31 09:00:00', '보조금', '입금', '70,000', '1'], ['2026.03.06 09:00:00', '모르는곳', '출금', '-1,000', '1']]]);
  const { fresh } = led.plan(lines, { source: '바다은행', who: '가람', settings, known: [] });
  assert.deepEqual(fresh.map((e) => [e.month, e.name, e.kind, e.flags.join()]), [
    ['2026-03', '점심 배달', '지출', '용돈'], ['2026-03', '배달집', '지출', ''], ['2026-03', '하늘카드', '이체', ''], ['2026-04', '보조금', '수입', ''], ['2026-03', '모르는곳', '지출', '확인'],
  ]);
  const again = led.plan(lines, { source: '바다은행', who: '가람', settings, known: fresh });
  assert.deepEqual([again.fresh.length, again.same], [0, 5]);
});

test('카드 파일: 취소한 결제는 짝을 지어 빼고, 손으로 적은 내역은 다시 넣지 않는다', () => {
  const lines = led.readTable([[['이용일자', '이용시간', '가맹점명', '이용금액(원)', '취소여부'], ['20260304', '10:00', '옷가게', '20,000', ''], ['20260305', '11:00', '옷가게', '-20,000', '취소'], ['20260305', '11:30', '약국', '3,000', ''], ['20260305', '11:40', '약국', '3,000', '']]]);
  const known = [{ key: 'i_m1', date: '2026-03-05', amount: 3000, pay: '하늘카드', source: '직접입력' }];
  const r = led.plan(lines, { source: '하늘카드', who: '가람', settings, known });
  assert.deepEqual([r.fresh.map((e) => e.name), r.same, r.cancelled], [['약국'], 1, 1]);
});

test('가계부 앱 파일은 수입과 지출 칸으로 나눈다', () => {
  const tables = [[['날짜', '자산', '분류', '소분류', '내용', 'KRW', '수입/지출', '메모', '금액', '화폐'], ['2026-03-04 08:00', '현금', '교통', '', '버스', '1500', '지출', '', '1500', 'KRW'], ['46085.5', '통장', '부수입', '', '환급금', '900', '수입', '', '900', 'KRW']]];
  assert.equal(led.guessSource('내보내기.xlsx', tables, settings), '편한장부');
  const { fresh } = led.plan(led.readTable(tables), { source: '편한장부', who: '나래', settings, known: [] });
  assert.deepEqual(fresh.map((e) => [e.date, e.name, e.amount, e.kind, e.category, e.pay]), [['2026-03-04', '버스', 1500, '지출', '교통·차량', '현금'], ['2026-03-04', '환급금', 900, '수입', '기타수입', '통장']]);
  assert.throws(() => led.readTable([[['이름', '나이'], ['가', '1']]]), /칸을 찾지 못했습니다/);
});

test('내역을 적고 고치고 지워도 한 줄만 바뀐다', async () => {
  const vault = vaultOf({});
  const e = { ...led.readSpoken('점심 | 도시락 9천원', settings, { now: DAY }), key: 'i_m1', month: '2026-03' };
  await led.saveEntries(vault, [e, { ...e, key: 'i_m2', name: '저녁' }]);
  await led.saveMonth(vault, '2026-03', { i_m2: null });
  const [kept, ...rest] = led.entries(vault, '2026-03');
  assert.deepEqual([kept.name, kept.amount, rest.length, led.months(vault)[0]], ['점심 / 도시락', 9000, 0, '2026-03']);
  assert.equal(vault.get(led.monthPath('2026-03')).props.private, true);
  await led.saveSettings(vault, led.ruleFor('점심', { kind: '지출', category: '식비', flags: ['용돈', '확인'] }));
  assert.deepEqual(led.readSettings(vault).rules.map((r) => [r.word, r.category, r.flags]), [['점심', '식비', ['용돈']]]);
});

function zip(files) {
  const [parts, dir] = [[], []];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const [n, data] = [Buffer.from(name), deflateRawSync(Buffer.from(text))];
    const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50); head.writeUInt16LE(8, 8); head.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(head, n, data); dir.push(c, n); at += 30 + n.length + data.length;
  }
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...dir, end]);
}

test('xlsx, csv(EUC-KR), 표로 된 xls를 읽는다', async () => {
  const x = zip({ 'xl/sharedStrings.xml': '<sst><si><t>날짜</t></si><si><r><t>가</t></r><r><t xml:space="preserve"> &amp; 나</t></r></si></sst>', 'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"/><row r="3"><c r="A3" s="1"><v>46085</v></c><c r="B3" t="inlineStr"><is><t>다</t></is></c></row></sheetData></worksheet>' });
  assert.deepEqual(await readTables(x), [[['날짜', '', '가 & 나'], [], ['46085', '다']]]);
  assert.deepEqual(await readTables(Buffer.from([0xb3, 0xaf, 0xc2, 0xa5, 0x2c, 0x22, 0x61, 0x2c, 0x62, 0x22])), [[['날짜', 'a,b']]]);
  assert.deepEqual(await readTables(Buffer.from('<html><table><tr><th>날짜</th><td>1&nbsp;<b>원</b></td></tr></table>')), [[['날짜', '1 원']]]);
  await assert.rejects(readTables(Buffer.concat([Buffer.from([0xd0, 0xcf]), Buffer.from('EncryptedPackage', 'utf16le')])), /비밀번호/);
});
