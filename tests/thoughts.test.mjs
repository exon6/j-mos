// 생각 다듬기, 묶기, 초안. 예문은 모두 지어낸 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fm from '../js/core/frontmatter.js';
import { Queue } from '../js/core/queue.js';
import { addToStructure, draftNote, garden, glimpse, growPrompt, inStage, parseGrown, readThought, related, revisit, sprout, structureNote, toggleWriting, topics, writeThought } from '../js/core/thoughts.js';
import { Vault } from '../js/core/vault.js';
import { FakeStorage } from './fake-github.mjs';

const DAY = '2026-03-04';
function vaultOf(files) {
  const storage = new FakeStorage();
  const vault = new Vault({ queue: new Queue(storage), storage, github: null, locks: null });
  vault.setIndex({ generated_at: '2020-01-01T00:00:00Z', notes: Object.entries(files).map(([path, [props, body = '']]) => ({ path, name: path.split('/').pop().slice(0, -3), folder: path.split('/').slice(0, -1).join('/'), top_folder: path.split('/')[0], props: { entity: '자료', ...props }, body, links: [...body.matchAll(/\[\[([^\]|#]+)/g)].map((m) => m[1]), ctime: DAY, mtime: DAY })) });
  return vault;
}
const T = '6. Resources/Thoughts/';
const full = '\n## 주장\n산책은 문제를 푼다.\n\n## 근거 · 연결 (AI 확장)\n- [[걷기]]: 까닭\n\n## 내가 만든 칸\n남겨 둘 글\n\n## 반대로 볼 수 있는 점\n- 비 오는 날\n\n## 이어지는 생각\n- \n\n## 원래 메모\n  산책하면 풀린다  \n\n## 주장\n원문 속 제목\n';

test('칸을 읽고 원래 메모는 끝까지 하나로 본다', () => {
  const t = readThought(full);
  assert.equal(t.claim, '산책은 문제를 푼다.');
  assert.equal(t.next, '');
  assert.ok(t.original.endsWith('원문 속 제목'));
  assert.deepEqual(readThought('그냥 적은 글\n## 제목'), { claim: '', why: '', counter: '', next: '', original: '그냥 적은 글\n## 제목' });
});

test('고친 칸만 바뀌고 나머지는 글자 하나 안 바뀐다', () => {
  const out = writeThought(full, { claim: '걷기는 문제를 푼다.' });
  assert.equal(out, full.replace('산책은 문제를 푼다.', '걷기는 문제를 푼다.'));
  assert.equal(writeThought(full, {}), full);
  const tight = '## 주장\n가\n## 원래 메모\n나';
  assert.equal(writeThought(tight, {}), tight);
  assert.equal(writeThought('## 주장\n가', { next: '- 다' }), '## 주장\n가\n\n## 이어지는 생각\n- 다\n');
  assert.equal(writeThought(full.replace(/\n/g, '\r\n'), { claim: '걷기는 문제를 푼다.' }), out.replace(/\n/g, '\r\n'));
});

test('칸이 없던 메모는 통째로 원래 메모로 남는다', () => {
  for (const memo of ['한 줄', '첫 줄\n\n- 목록\n## 소제목\n끝  \n', '\n\n  들여 쓴 글\n![[표.base]]\n']) {
    const out = writeThought(memo, { claim: '주장', why: '- 근거' }, new Set(['why']));
    assert.ok(out.endsWith(memo.replace(/^\n+/, '')), out);
    assert.ok(out.includes('## 근거 · 연결 (AI 확장)'));
    assert.deepEqual([readThought(out).claim, readThought(out).original], ['주장', memo.trim()]);
    const again = writeThought(out, { counter: '## 큰제목\n반론' });
    assert.ok(again.indexOf('## 근거') < again.indexOf('## 반대') && again.indexOf('## 반대') < again.indexOf('## 원래 메모'));
    assert.equal(readThought(again).counter, '### 큰제목\n반론');
    assert.equal(readThought(again).original, memo.trim());
  }
});

test('AI 답에서 네 칸을 찾고 다른 말은 버린다', () => {
  assert.deepEqual(parseGrown('네, 정리했습니다.\n## 주장\n가\n\n**근거**\n- 나\n### 3. 반대로 볼 점\n- 다\n## 이어지는 생각\n- 라\n# 맺음\n버림'), { claim: '가', why: '- 나', counter: '- 다', next: '- 라' });
  assert.equal(parseGrown('주장이 좋네요. 근거도 좋습니다.'), null);
});

const vault = vaultOf({
  [`${T}아침 산책이 하루를 바꾼다.md`]: [{ kind: '생각', stage: '영구', box: '[[건강]]', reviewed: '2026-01-01' }, '## 주장\n걸으면 풀린다\n\n## 반대로 볼 수 있는 점\n- 비가 온다\n\n## 원래 메모\n산책'],
  [`${T}저녁 산책 습관.md`]: [{ kind: '생각', stage: '임시', box: '[[건강]]' }, '산책을 밤에'],
  '6. Resources/References/걷기 책.md': [{ kind: '참고', box: '[[건강]]' }, '[[물 마시기]]'],
  [`${T}물 마시기.md`]: [{ kind: '생각', importance: '아카이브' }, ''],
  [`${T}건강 이야기.md`]: [{ kind: '구조', tags: ['구조노트', '글감'] }, '이 노트가 다루는 것: 걷기\n\n## 흐름\n- [[아침 산책이 하루를 바꾼다]] — 시작\n- [[없는 노트]] — \n\n## 참고\n- [[걷기 책]]\n'],
  '6. Resources/Stocks/ZZZ.md': [{ kind: '종목' }, ''],
});
const get = (name) => vault.find(name);

test('목록의 둘째 줄은 제목을 되풀이하지 않는다', () => {
  const see = (name, body) => glimpse({ name, body, props: {} });
  assert.equal(see('2026-03-04 산책은 좋다', '산책은 좋다. 밤에도'), '밤에도');
  assert.equal(see('산책은 좋다', '산책은 좋다'), '');
  assert.equal(see('산책', '걷기는 좋다'), '걷기는 좋다');
});

test('단계와 주제로 모은다', () => {
  const all = garden(vault);
  assert.equal(all.length, 4);
  assert.deepEqual(['raw', 'ref', 'ripe', 'map', 'write'].map((id) => inStage(all, id).length), [1, 1, 1, 1, 1]);
  assert.deepEqual(topics(vault, all, 3).map((t) => [t.name, t.notes.length]), [['건강', 3]]);
  assert.deepEqual(toggleWriting(get('건강 이야기')), ['구조노트']);
});

test('오래 안 본 생각을 권하고 일주일 안에 본 것은 빼둔다', () => {
  const all = garden(vault);
  assert.equal(revisit(all, new Set(), '2026-03-20').name, '아침 산책이 하루를 바꾼다');
  assert.equal(revisit(all, new Set([get('아침 산책이 하루를 바꾼다').path]), '2026-03-20').name, '저녁 산책 습관');
  assert.equal(revisit(all, new Set([get('아침 산책이 하루를 바꾼다').path]), '2026-03-10'), null);
});

test('이어질 노트는 까닭과 함께 권하고 이미 이은 것은 뺀다', () => {
  const near = related(vault, get('저녁 산책 습관'));
  assert.ok(near.some((x) => x.note.name === '아침 산책이 하루를 바꾼다' && x.why));
  assert.ok(!related(vault, get('건강 이야기')).some((x) => ['아침 산책이 하루를 바꾼다', '걷기 책'].includes(x.note.name)));
  assert.ok(growPrompt(get('저녁 산책 습관'), readThought('산책을 밤에'), near).includes('산책을 밤에'));
});

test('떼어 낸 생각은 온 곳을 가리킨다', () => {
  const { path, raw } = sprout(get('저녁 산책 습관'), '밤길: 조심', '밤에');
  assert.equal(path, `${T}밤길- 조심.md`);
  assert.ok(raw.includes('stage: 임시') && raw.includes('[[저녁 산책 습관]]') && raw.includes('건강'));
});

test('구조 노트는 고른 순서를 지키고 같은 노트를 두 번 넣지 않는다', () => {
  const picked = ['저녁 산책 습관', '아침 산책이 하루를 바꾼다', '걷기 책'].map(get);
  const { raw } = structureNote('걷기가 먼저다', '걷기', picked);
  assert.ok(raw.indexOf('[[저녁') < raw.indexOf('[[아침'));
  assert.ok(raw.indexOf('## 참고') < raw.indexOf('[[걷기 책]]'));
  assert.ok(raw.includes('- 비가 온다 ([[아침 산책이 하루를 바꾼다]])'));
  assert.equal(addToStructure(raw, picked), raw);
  const old = vault.rawOf(get('건강 이야기'));
  const more = addToStructure(old, picked);
  assert.equal(more.match(/\[\[저녁 산책 습관\]\]/g).length, 1);
  assert.ok(more.indexOf('[[저녁') < more.indexOf('## 참고'));
});

test('초안은 흐름 순서로 만들고 공개를 꺼 둔다', () => {
  const { path, raw } = draftNote(vault, get('건강 이야기'));
  assert.equal(path, '6. Resources/Drafts/건강 이야기 초안.md');
  const { props, body } = fm.parse(raw);
  assert.equal(props.publish, false);
  assert.ok(body.includes('## 아침 산책이 하루를 바꾼다') && body.includes('걸으면 풀린다') && !body.includes('없는 노트'));
  assert.ok(draftNote(vault, get('저녁 산책 습관')).raw.includes('산책을 밤에'));
});
