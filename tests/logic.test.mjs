// 분류, 날짜 읽기, 투자 계산, 표를 확인한다. 예문은 모두 지어낸 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fm from '../js/core/frontmatter.js';
import { allocate, readPlan, writePlan } from '../js/core/invest.js';
import { Queue } from '../js/core/queue.js';
import * as rec from '../js/core/records.js';
import { nameOf } from '../js/html.js';
import { withRo } from '../js/core/util.js';
import { writeThought } from '../js/core/thoughts.js';
import { Vault } from '../js/core/vault.js';
import { runView, viewNames } from '../js/core/views.js';
import { markdown } from '../js/markdown.js';
import { FakeStorage } from './fake-github.mjs';

const DAY = '2026-03-04'; // 수요일
function vaultOf(files) {
  const storage = new FakeStorage();
  const vault = new Vault({ queue: new Queue(storage), storage, github: null, locks: null });
  vault.setIndex({ generated_at: '2020-01-01T00:00:00Z', notes: Object.entries(files).map(([path, [props, body = '']]) => ({ path, name: path.split('/').pop().slice(0, -3), folder: path.split('/').slice(0, -1).join('/'), top_folder: path.split('/')[0], props, body, links: [], ctime: DAY, mtime: DAY })) });
  return vault;
}

test('날짜와 시각을 읽는다', () => {
  assert.deepEqual(rec.parseWhen('내일 3시 치과', DAY), { date: '2026-03-05', time: '15:00' });
  assert.equal(rec.parseWhen('내일 새벽 3시', DAY).time, '03:00');
  assert.equal(rec.parseWhen('내일 오전 6시', DAY).time, '06:00');
  assert.equal(rec.parseWhen('내일 9시', DAY).time, '09:00');
  assert.equal(rec.parseWhen('내일 오후 7시 반', DAY).time, '19:30');
  assert.equal(rec.parseWhen('내일 03시', DAY).time, '03:00');
  assert.equal(rec.parseWhen('3시간 걸림', DAY).time, '');
});

test('종류를 추천한다', () => {
  assert.equal(rec.suggestKind('내일 3시 치과 예약', DAY), '일정');
  assert.equal(rec.suggestKind('서류 제출', DAY), '할일');
  assert.equal(rec.suggestKind('문득 든 문장', DAY), '메모');
});

test('기록은 원문을 그대로 담는다', () => {
  const text = '첫 줄 --- 그대로\n\n둘째: "따옴표"';
  const { path, raw } = rec.buildRecord({ kind: '메모', text });
  assert.match(path, /^0\. Inbox\/.+\.md$/);
  assert.equal(fm.parse(raw).body.trim(), text);
});

test('투자 금액은 하루 금액과 늘 같고 시장 자료가 없으면 계산하지 않는다', () => {
  const storage = new FakeStorage();
  assert.equal(allocate({}, readPlan(storage)), null);
  const phases = new Set();
  for (const strategy of ['M1', 'M2', 'M3', 'M4']) for (const daily of [1, 12, 37]) {
    writePlan(storage, { daily, strategy });
    for (const [qqq, dd_pct, vix, reclaim_boost] of [[120, 0, 15], [102, -15, 20], [120, 0, 15, true], [90, -10, 20], [80, -25, 30], [60, -40, 50]]) {
      const a = allocate({ backtest: { latest: { qqq, sma200: 100, dd_pct, vix, reclaim_boost, date: DAY } } }, readPlan(storage));
      phases.add(a.phase);
      assert.ok(Math.abs(a.parts.reduce((n, p) => n + p.amount, 0) - daily) < 0.15);
      assert.equal(a.asOf, DAY);
    }
  }
  assert.equal(phases.size, 6);
});

test('200일선보다 조금 낮을 때 위에 있다고 말하지 않는다', () => {
  const at = (qqq) => allocate({ backtest: { latest: { qqq, sma200: 100, dd_pct: -10, vix: 15, date: DAY } } }, readPlan(new FakeStorage()));
  assert.equal(at(99).phase, 'pullback');
  assert.equal(at(99).above, true);
  assert.match(at(99).note, /1\.0% 아래/);
  assert.equal(at(97).phase, 'broken');
  assert.equal(at(97).above, false);
});

test('오늘 할 일과 지연된 일을 나눈다', () => {
  const t = (d, done = false) => [{ entity: '할일', do_date: d, done }];
  const v = vaultOf({ '5. Tasks/가.md': t('2026-03-01'), '5. Tasks/나.md': t(DAY), '5. Tasks/다.md': t('2026-03-09'), '5. Tasks/라.md': t(DAY, true) });
  const r = rec.todayTasks(v, DAY);
  assert.deepEqual([r.late, r.today, r.done, r.soon].map((x) => x.map((n) => n.name)), [['가'], ['나'], ['라'], ['다']]);
  assert.ok(viewNames('tasks').length);
  for (const base of ['tasks', 'projects', 'stocks']) for (const name of viewNames(base)) assert.ok(runView(v, `${base}.base#${name}`), `${base} ${name}`);
});

test('노트에 든 코드는 실행되지 않는다', () => {
  const v = vaultOf({ '5. Tasks/<img src=x onerror=alert(1)>.md': [{}] });
  const out = markdown('<script>alert(1)</script>\n[눌러](javascript:alert(1))\n[[" onclick="x|이름]]\n![x](https://a.b/"onerror=1)\n![[<b>.png]]\n`<i>`\n[[<img src=x onerror=alert(1)>]]', v, null);
  assert.doesNotMatch(out, /<script|href="javascript|<img src=x|<b>|<i>/);
  assert.doesNotMatch(out.replace(/"[^"]*"/g, ''), /onclick|onerror=1/);
});

test('화면 글자를 다듬는다', () => {
  assert.equal(nameOf({ name: '2026-03-04_시험 글' }), '시험 글');
  assert.equal(nameOf({ name: '2026-03-04' }), '2026-03-04');
  assert.deepEqual(['할 일', '생각', '메모', '일정'].map(withRo), ['할 일로', '생각으로', '메모로', '일정으로']);
});

test('이번 주 습관은 월요일부터 오늘까지만 센다', () => {
  const on = { entity: '저널', habit_운동: true };
  const vault = vaultOf({ '1. Daily Note/2026-03-01.md': [on], '1. Daily Note/2026-03-02.md': [on], '1. Daily Note/2026-03-04.md': [on], '1. Daily Note/2026-03-05.md': [on] });
  const [exercise, , fasting] = rec.habitWeek(vault, DAY);
  assert.deepEqual([exercise.kept, exercise.days, fasting.kept], [2, 3, 0]);
});

test('주소로 시작하는 글만 링크로 나눈다', () => {
  assert.deepEqual(rec.splitLink(' https://example.com/a \n\n읽어 볼 것'), { url: 'https://example.com/a', rest: '읽어 볼 것' });
  assert.deepEqual(rec.splitLink('https://example.com/a'), { url: 'https://example.com/a', rest: '' });
  assert.equal(rec.splitLink('읽어 볼 것 https://example.com/a'), null);
});

test('새벽 4시 전에 적는 감사는 전날 것이다', () => {
  assert.equal(rec.nightOf('2026-03-01', '00:30'), '2026-02-28');
  assert.equal(rec.nightOf('2026-03-01', '04:00'), '2026-03-01');
});

test('자동 정리한 메모를 사흘 보여 주고 되돌리면 안 나눈 메모가 된다', () => {
  const on = { entity: '자료', kind: '생각', stage: '임시', auto_sorted: '2026-03-04', private: true };
  const vault = vaultOf({ '6. Resources/Thoughts/가.md': [on], '0. Inbox/나.md': [{ auto_sorted: '2026-03-04', review_question: '무슨 뜻?' }] });
  assert.deepEqual(rec.autoSorted(vault, '2026-03-06').map((n) => n.name), ['가']);
  assert.equal(rec.autoSorted(vault, '2026-03-07').length, 0);
  assert.deepEqual(rec.unsorted(vault).map((n) => n.name), ['나']);
  assert.deepEqual(rec.unsortPatch({ props: on }), { entity: null, kind: null, stage: null });
});

test('자동으로 정리한 주장을 내가 고쳐 쓰면 AI 표시가 사라진다', () => {
  const body = '## 주장 (AI 확장)\n처음 주장\n\n## 반대로 볼 수 있는 점 (AI 확장)\n- 하나\n\n## 원래 메모\n메모\n';
  assert.equal(writeThought(body, { claim: '처음 주장', counter: '- 둘' }), body.replace('하나', '둘'));
  assert.equal(writeThought(body, { claim: '내 주장' }), body.replace('## 주장 (AI 확장)\n처음 주장', '## 주장\n내 주장'));
});
