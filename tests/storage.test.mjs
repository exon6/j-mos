// 저장·동기화가 노트를 잃지 않는지 확인한다. 실행: node --test next/tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fm from '../js/core/frontmatter.js';
import { GitHub } from '../js/core/github.js';
import { LEGACY_KEY, QUEUE_KEY, Queue } from '../js/core/queue.js';
import { INDEX_PATH, Vault, relink } from '../js/core/vault.js';
import { FakeGitHub, FakeStorage, REPO } from './fake-github.mjs';

const N = '6. Resources/한글 노트.md';
const RAW = '---\nentity: 자료 # 메모\nkind: "생각"\ntags:\n  - 하나\n  - 둘\n---\n본문 첫 줄\n';

function indexOf(files) {
  return {
    generated_at: '2020-01-01T00:00:00Z',
    notes: Object.entries(files).filter(([p]) => p.endsWith('.md')).map(([path, raw]) => {
      const { props, body } = fm.parse(raw);
      return { path, name: path.split('/').pop().slice(0, -3), folder: path.split('/').slice(0, -1).join('/'), top_folder: path.split('/')[0], props, body, links: [...raw.matchAll(/\[\[([^\]|#]+)/g)].map((m) => m[1]), ctime: '2026-01-01', mtime: '2026-01-01' };
    }),
  };
}

function setup(files = { [N]: RAW }, { token = 'good', store = {}, limit, connected = true, branch } = {}) {
  const hub = new FakeGitHub(files, { branch });
  const storage = new FakeStorage(store, limit);
  const queue = new Queue(storage);
  const github = connected ? new GitHub({ repo: REPO, token, fetch: hub.fetch }) : null;
  const vault = new Vault({ queue, storage, github, locks: null });
  vault.setIndex(indexOf(files));
  return { hub, storage, queue, github, vault };
}
const queued = (s) => JSON.parse(s.storage.getItem(QUEUE_KEY) || '[]');

// ---------- 프론트매터 ----------

test('속성 하나를 바꿔도 나머지는 글자 그대로 남는다', () => {
  assert.equal(fm.patch(RAW, { stage: '영구' }), RAW.replace('  - 둘\n---', '  - 둘\nstage: 영구\n---'));
  assert.equal(fm.patch(RAW, { kind: '참고' }), RAW.replace('kind: "생각"', 'kind: 참고'));
  assert.equal(fm.patch(RAW, { tags: null }), RAW.replace('tags:\n  - 하나\n  - 둘\n', ''));
  assert.equal(fm.patch(RAW, { tags: ['셋'] }), RAW.replace('  - 하나\n  - 둘', '  - 셋'));
});

test('CRLF·BOM·빈 속성·본문 없는 노트도 깨지지 않는다', () => {
  assert.equal(fm.patch('\uFEFF---\r\na: 1\r\n---\r\n글\r\n', { b: 2 }), '\uFEFF---\r\na: 1\r\nb: 2\r\n---\r\n글\r\n');
  assert.equal(fm.patch('---\n---\n글', { a: 1 }), '---\na: 1\n---\n글');
  assert.equal(fm.patch('---\na: 1\n---', { a: 2 }), '---\na: 2\n---');
  assert.equal(fm.patch('글만', { a: 1 }), '---\na: 1\n---\n글만');
  assert.equal(fm.parse('---\n제목: 앞---\nb: 2\n---\n글').props.b, 2);
  assert.equal(fm.parse('---\na: 1\n---\n\n---\n글').body, '\n---\n글');
});

test('값은 쓰고 다시 읽어도 같다', () => {
  for (const v of ['2026', '007', 'true', '[[투자]]', 'a: b', '따옴표 "x" \\ 끝', '- 줄', '여러\n줄', '#태그', ' 앞 공백', true, 12, -3.5, ['[[a]]', 'b,c', '1'], []]) {
    assert.deepEqual(fm.parse(fm.build({ v }, '글')).props.v, v);
  }
  assert.deepEqual(fm.parse('---\na: [x, "y, z", 3]\nb: ~\nc:\n---\n').props, { a: ['x', 'y, z', 3], b: '', c: '' });
});

// ---------- 한 파일 저장 ----------

test('저장이 확인된 뒤에만 대기열에서 지운다', async () => {
  const s = setup();
  let during = null;
  s.hub.before = (m) => { if (m === 'PUT') during = queued(s).length; };
  const r = await s.vault.edit(N, `${RAW}추가\n`, await s.vault.open(N));
  assert.equal(r.state, 'saved');
  assert.equal(during, 1, '보내는 동안 이 기기에 남아 있어야 한다');
  assert.equal(queued(s).length, 0);
  assert.equal(s.hub.text(N), `${RAW}추가\n`);
});

test('200·201이 아닌 성공 응답은 저장으로 치지 않는다', async () => {
  for (const status of [202, 204, 500, 401]) {
    const s = setup();
    const opened = await s.vault.open(N);
    s.hub.before = (m) => (m === 'PUT' ? { status: status === 204 ? 206 : status, body: { content: { sha: 'x' } } } : undefined);
    const r = await s.vault.edit(N, '새 글', opened);
    assert.equal(r.state, 'kept', String(status));
    const [item] = queued(s);
    assert.equal(item.content, '새 글');
    assert.ok(item.path && item.msg && item.at, '이전 앱과 같은 모양');
  }
});

test('연결 전 기록은 보관되고 연결하면 저장된다', async () => {
  const s = setup({}, { connected: false });
  assert.equal((await s.vault.create('0. Inbox/떠오른 것.md', '글\n')).state, 'kept');
  s.vault.github = new GitHub({ repo: REPO, token: 'good', fetch: s.hub.fetch });
  assert.deepEqual(await s.vault.flush(), { saved: 1, left: 0 });
  assert.equal(s.hub.text('0. Inbox/떠오른 것.md'), '글\n');
});

test('저장됐는데 응답만 끊기면 다시 보낼 때 중복 커밋하지 않는다', async () => {
  const s = setup({});
  s.hub.before = (m) => (m === 'PUT' ? 'lost' : undefined);
  assert.equal((await s.vault.create('0. Inbox/메모.md', '글\n')).state, 'kept');
  s.hub.before = null;
  await s.vault.flush();
  assert.equal(queued(s).length, 0);
  assert.deepEqual([...s.hub.files.keys()], ['0. Inbox/메모.md']);
  assert.equal(s.hub.log.filter((l) => l.startsWith('PUT')).length, 1);
});

test('다른 기기가 먼저 고쳤으면 덮어쓰지 않고 물어본다', async () => {
  const s = setup();
  const opened = await s.vault.open(N);
  s.hub.other(N, '다른 기기 글');
  const r = await s.vault.edit(N, '내 글', opened);
  assert.equal(r.state, 'conflict');
  assert.equal(s.hub.text(N), '다른 기기 글');
  assert.equal(queued(s)[0].content, '내 글');
  assert.equal(s.vault.status().state, 'check');
  await s.vault.flush();
  assert.equal(s.hub.text(N), '다른 기기 글', '자동 재시도도 덮어쓰지 않는다');

  const copy = await s.vault.resolve(N, 'copy');
  assert.equal(s.hub.text(copy.path), '내 글');
  assert.equal(s.hub.text(N), '다른 기기 글');
  assert.equal(queued(s).length, 0);
  assert.equal(s.vault.get(N).body, '다른 기기 글');
});

test('확인이 필요한 항목에서 내 것 또는 볼트 것을 고를 수 있다', async () => {
  for (const [choice, expected] of [['mine', '내 글'], ['theirs', '다른 기기 글']]) {
    const s = setup();
    const opened = await s.vault.open(N);
    s.hub.other(N, '다른 기기 글');
    await s.vault.edit(N, '내 글', opened);
    await s.vault.resolve(N, choice);
    assert.equal(s.hub.text(N), expected);
    assert.equal(queued(s).length, 0);
    assert.equal(s.vault.get(N).body, expected);
  }
});

test('고르는 도중 저장에 실패하면 내 글은 남아 있다', async () => {
  const s = setup();
  const opened = await s.vault.open(N);
  s.hub.other(N, '다른 기기 글');
  await s.vault.edit(N, '내 글', opened);
  s.hub.before = (m) => (m === 'PUT' ? { status: 500 } : undefined);
  await assert.rejects(s.vault.resolve(N, 'copy'));
  assert.equal(queued(s)[0].content, '내 글');
});

test('읽고 쓰는 사이에 바뀌어도(409) 덮어쓰지 않는다', async () => {
  const s = setup();
  const opened = await s.vault.open(N);
  let once = true;
  s.hub.before = (m) => { if (m === 'PUT' && once) { once = false; s.hub.other(N, '끼어든 글'); } };
  assert.equal((await s.vault.edit(N, '내 글', opened)).state, 'conflict');
  assert.equal(s.hub.text(N), '끼어든 글');
});

test('다른 기기에서 지운 노트를 되살리지 않고 물어본다', async () => {
  const s = setup();
  const opened = await s.vault.open(N);
  s.hub.other(N, null);
  const r = await s.vault.edit(N, '내 글', opened);
  assert.equal(r.kind, 'gone');
  assert.equal(s.hub.text(N), null);
  await s.vault.resolve(N, 'mine');
  assert.equal(s.hub.text(N), '내 글');
});

test('저장소가 안 보이는 404를 새 파일로 착각하지 않는다', async () => {
  const s = setup({});
  await s.github.branch();
  s.hub.before = (m) => (m === 'GET' ? { status: 404 } : undefined);
  const r = await s.vault.create('0. Inbox/메모.md', '글');
  assert.equal(r.state, 'kept');
  assert.equal(s.hub.files.size, 0);
  assert.equal(queued(s).length, 1);
});

test('새 노트는 볼트에 같은 이름이 있으면 번호를 붙인다', async () => {
  const s = setup({});
  s.hub.other('0. Inbox/메모.md', '다른 글');
  s.hub.other('0. Inbox/메모 2.md', '또 다른 글');
  const r = await s.vault.create('0. Inbox/메모.md', '내 글');
  assert.equal(r.path, '0. Inbox/메모 3.md');
  assert.equal(s.hub.text('0. Inbox/메모.md'), '다른 글');
  assert.equal(s.hub.text('0. Inbox/메모 3.md'), '내 글');
  assert.equal(s.vault.get('0. Inbox/메모.md').body, '다른 글');
  assert.equal(queued(s).length, 0);
});

test('같은 제목을 연달아 저장해도 둘 다 남는다', async () => {
  const s = setup({});
  await Promise.all([s.vault.create('0. Inbox/메모.md', '하나'), s.vault.create('0. Inbox/메모.md', '둘'), s.vault.create('0. Inbox/메모.md', '셋')]);
  assert.deepEqual([...s.hub.files.values()].map(String).sort(), ['둘', '셋', '하나']);
});

test('기본 브랜치 이름을 저장소에서 읽는다', async () => {
  const s = setup({}, { branch: 'trunk' });
  assert.equal((await s.vault.create('a.md', '글')).state, 'saved');
});

test('1MB가 넘는 파일도 온전히 읽고, 잘린 목록 본문으로 덮어쓰지 않는다', async () => {
  const big = `---\ndone: false\n---\n${'긴 글\n'.repeat(120000)}`;
  const s = setup({ [N]: big });
  Object.assign(s.vault.get(N), { truncated: true, body: '긴 글' });
  assert.equal((await s.vault.open(N)).raw, big);
  const t = setup({ [N]: big });
  Object.assign(t.vault.get(N), { truncated: true, body: '긴 글' });
  await t.vault.patch(N, { done: true });
  assert.equal(t.hub.text(N), big.replace('false', 'true'));
  const off = setup({ [N]: big }, { connected: false });
  Object.assign(off.vault.get(N), { truncated: true });
  await assert.rejects(off.vault.patch(N, { done: true }));
  assert.equal(queued(off).length, 0);
});

// ---------- 속성만 바꾸기 ----------

test('속성 변경은 다른 기기의 본문 수정과 합쳐진다', async () => {
  const s = setup();
  s.hub.other(N, RAW.replace('본문 첫 줄', '다른 기기가 고친 본문'));
  assert.equal((await s.vault.patch(N, { stage: '영구' })).state, 'saved');
  assert.match(s.hub.text(N), /다른 기기가 고친 본문/);
  assert.match(s.hub.text(N), /stage: 영구/);
  assert.match(s.hub.text(N), /# 메모/);
});

test('오프라인에서 바꾼 속성들도 나중에 최신 노트에 합쳐진다', async () => {
  const s = setup({ [N]: RAW }, { connected: false });
  await s.vault.patch(N, { stage: '영구' });
  await s.vault.patch(N, { kind: null, done: true });
  assert.equal(queued(s).length, 1);
  assert.match(queued(s)[0].content, /본문 첫 줄/, '이전 앱이 보내도 온전한 노트여야 한다');
  s.hub.other(N, RAW.replace('본문 첫 줄', '새 본문'));
  s.vault.github = new GitHub({ repo: REPO, token: 'good', fetch: s.hub.fetch });
  await s.vault.flush();
  const { props, body } = fm.parse(s.hub.text(N));
  assert.equal(body, '새 본문\n');
  assert.equal(props.stage, '영구');
  assert.equal(props.done, true);
  assert.equal('kind' in props, false);
});

test('저장하는 동안 또 바꾸면 나중 것까지 저장된다', async () => {
  const s = setup();
  let second = null;
  s.hub.before = (m) => { if (m === 'PUT' && !second) second = s.vault.patch(N, { b: 2 }); };
  await s.vault.patch(N, { a: 1 });
  await second;
  const { props } = fm.parse(s.hub.text(N));
  assert.deepEqual([props.a, props.b], [1, 2]);
  assert.equal(queued(s).length, 0);
});

test('저장하는 동안 본문을 또 고쳐도 가짜 충돌이 나지 않는다', async () => {
  const s = setup();
  const opened = await s.vault.open(N);
  let second = null;
  s.hub.before = (m) => { if (m === 'PUT' && !second) second = s.vault.edit(N, '둘째', opened); };
  await s.vault.edit(N, '첫째', opened);
  assert.equal((await second).state, 'saved');
  assert.equal(s.hub.text(N), '둘째');
});

test('저널은 없으면 만들고, 다른 기기가 먼저 만들었으면 합친다', async () => {
  const D = '1. Daily Note/2026-12-30.md';
  const blank = () => '---\none_thing:\nwin:\n---\n## 회고\n';
  const s = setup({});
  await s.vault.upsert(D, { one_thing: '산책' }, blank);
  assert.equal(s.hub.text(D), '---\none_thing: 산책\nwin:\n---\n## 회고\n');
  const t = setup({});
  t.hub.other(D, '---\none_thing:\nwin: 다른 기기\n---\n이미 쓴 글\n');
  await t.vault.upsert(D, { one_thing: '산책' }, blank);
  assert.equal(t.hub.text(D), '---\none_thing: 산책\nwin: 다른 기기\n---\n이미 쓴 글\n');
  assert.equal(t.hub.files.size, 1);
});

test('본문 덧붙이기는 끼어든 수정 위에 다시 적용된다', async () => {
  const s = setup();
  let once = true;
  s.hub.before = (m) => { if (m === 'PUT' && once) { once = false; s.hub.other(N, `${RAW}남이 쓴 줄\n`); } };
  const r = await s.vault.rewrite(N, (raw) => `${raw}내가 쓴 줄\n`);
  assert.equal(r.state, 'saved');
  assert.equal(s.hub.text(N), `${RAW}남이 쓴 줄\n내가 쓴 줄\n`);
  assert.equal(queued(s).length, 0);
});

// ---------- 대기열 ----------

test('일부가 실패해도 나머지는 저장되고 실패한 것은 남는다', async () => {
  const s = setup({}, { connected: false });
  for (const n of ['가', '나', '다']) await s.vault.create(`0. Inbox/${n}.md`, n);
  s.hub.before = (m, p) => (m === 'PUT' && p.endsWith('나.md') ? { status: 500 } : undefined);
  s.vault.github = new GitHub({ repo: REPO, token: 'good', fetch: s.hub.fetch });
  assert.deepEqual(await s.vault.flush(), { saved: 2, left: 1 });
  assert.deepEqual(queued(s).map((x) => x.path), ['0. Inbox/나.md']);
});

test('동시에 두 번 눌러도 한 번만 보낸다', async () => {
  const s = setup({}, { connected: false });
  await s.vault.create('0. Inbox/가.md', '가');
  s.vault.github = new GitHub({ repo: REPO, token: 'good', fetch: s.hub.fetch });
  await Promise.all([s.vault.flush(), s.vault.flush(), s.vault.flush()]);
  assert.equal(s.hub.log.filter((l) => l.startsWith('PUT')).length, 1);
});

test('이전 앱이 남긴 대기 기록을 그대로 이어받는다', async () => {
  const old = [{ path: '0. Inbox/옛 메모.md', content: '옛 글', msg: 'm', at: '2026-01-01' }, { path: N, content: '기준 없는 수정', msg: 'm', at: '2026-01-01' }];
  const s = setup({ [N]: RAW }, { store: { [QUEUE_KEY]: JSON.stringify(old), [LEGACY_KEY]: JSON.stringify({ 'a/더 옛것.md': '글', [N]: '무시될 중복' }) } });
  assert.equal(s.storage.getItem(LEGACY_KEY), null);
  assert.equal(s.vault.get(N).body, '기준 없는 수정');
  await s.vault.flush();
  assert.equal(s.hub.text('0. Inbox/옛 메모.md'), '옛 글');
  assert.equal(s.hub.text('a/더 옛것.md'), '글');
  assert.equal(s.hub.text(N), RAW, '기준 버전을 모르는 수정은 덮어쓰지 않고 물어본다');
  assert.equal(queued(s)[0].content, '기준 없는 수정');
});

test('읽을 수 없는 대기열도 버리지 않는다', async () => {
  const s = setup({}, { store: { [QUEUE_KEY]: '[{"path":"깨진' }, connected: false });
  await s.vault.create('0. Inbox/새.md', '글');
  assert.equal(s.storage.getItem(`${QUEUE_KEY}_unreadable`), '[{"path":"깨진');
  assert.equal(queued(s).length, 1);
  const t = setup({}, { store: { [QUEUE_KEY]: '[{"note":"모양이 다름"}]' }, connected: false });
  await t.vault.create('0. Inbox/새.md', '글');
  assert.equal(queued(t).length, 2, '모르는 항목도 지우지 않는다');
});

test('저장 공간이 부족하면 조용히 넘어가지 않는다', async () => {
  const off = setup({}, { limit: 100, connected: false });
  await assert.rejects(off.vault.create('0. Inbox/긴 글.md', 'x'.repeat(500)), /저장 공간/);
  const on = setup({}, { limit: 100 });
  assert.equal((await on.vault.create('0. Inbox/긴 글.md', 'x'.repeat(500))).state, 'saved');
  assert.equal(on.hub.text('0. Inbox/긴 글.md').length, 500);
});

test('새로 고쳐도 방금 저장한 내용이 보인다', async () => {
  const s = setup();
  await s.vault.patch(N, { stage: '영구' });
  await s.vault.trash(N);
  await s.vault.create('0. Inbox/새 글.md', '글');
  const again = new Vault({ queue: s.queue, storage: s.storage, locks: null });
  again.setIndex(indexOf({ [N]: RAW }));
  assert.equal(again.get(N), null);
  assert.ok(again.get('0. Inbox/새 글.md'));
  again.setIndex({ ...indexOf({ [N]: RAW }), generated_at: '2999-01-01T00:00:00Z' });
  assert.ok(again.get(N), '더 새로운 목록이 오면 그것을 따른다');
});

// ---------- 여러 파일 ----------

const LINKED = {
  'a/옛 이름.md': '글\n',
  'b/가리킴.md': '[[옛 이름]] [[옛 이름|별칭]] [[a/옛 이름#제목]] [[옛 이름들]] | [[옛 이름\\|표]] |\n',
  'Clippings/원본.md': '[[옛 이름]]\n',
};

test('이름을 바꾸면 링크까지 한 커밋으로 고치고 클리핑 원본은 두지 않는다', async () => {
  const s = setup(LINKED);
  const [path] = await s.vault.move([{ from: 'a/옛 이름.md', to: 'c/새 이름.md', patch: { x: 1 } }]);
  assert.equal(path, 'c/새 이름.md');
  assert.equal(s.hub.text('a/옛 이름.md'), null);
  assert.equal(s.hub.text(path), '---\nx: 1\n---\n글\n');
  assert.equal(s.hub.text('b/가리킴.md'), '[[새 이름]] [[새 이름|별칭]] [[c/새 이름#제목]] [[옛 이름들]] | [[새 이름\\|표]] |\n');
  assert.equal(s.hub.text('Clippings/원본.md'), '[[옛 이름]]\n');
  assert.equal(s.hub.log.filter((l) => l.startsWith('PATCH')).length, 1);
  assert.equal(relink('[[가]]', 'x/가.md', 'y/가.md'), '[[가]]');
});

test('옮기는 도중 볼트가 바뀌면 최신본에서 다시 계산한다', async () => {
  const s = setup(LINKED);
  let once = true;
  s.hub.before = (m) => { if (m === 'PATCH' && once) { once = false; s.hub.other('b/가리킴.md', '끼어든 [[옛 이름]]\n'); s.hub.other('c/새 이름.md', '먼저 있던 글'); } };
  const [path] = await s.vault.move([{ from: 'a/옛 이름.md', to: 'c/새 이름.md' }]);
  assert.equal(path, 'c/새 이름 2.md');
  assert.equal(s.hub.text('b/가리킴.md'), '끼어든 [[새 이름 2]]\n');
  assert.equal(s.hub.text('c/새 이름.md'), '먼저 있던 글');
});

test('여러 노트를 함께 옮기고 답변 노트도 같은 커밋에 넣는다', async () => {
  const s = setup({ 'a/하나.md': '[[둘]]\n', 'a/둘.md': '글\n' });
  await s.vault.move([{ from: 'a/하나.md', to: 'b/하나.md' }, { from: 'a/둘.md', to: 'b/둘째.md' }], { extra: ([p]) => ({ path: 'c/답변.md', text: `[[${p}]]` }) });
  assert.deepEqual([...s.hub.files.keys()].sort(), ['b/둘째.md', 'b/하나.md', 'c/답변.md']);
  assert.equal(s.hub.text('b/하나.md'), '[[둘째]]\n');
});

test('저장 안 된 수정이 있거나 클리핑 원본이면 옮기지 않는다', async () => {
  const s = setup(LINKED);
  await assert.rejects(s.vault.move([{ from: 'Clippings/원본.md', to: 'a/원본.md' }]), /클리핑/);
  await assert.rejects(s.vault.trash('Clippings/원본.md'), /클리핑/);
  assert.throws(() => s.vault.edit('Clippings/원본.md', '글', {}), /클리핑/);
  s.queue.put({ path: 'a/옛 이름.md', content: '수정', msg: 'm' });
  await assert.rejects(s.vault.trash('a/옛 이름.md'), /저장되지 않은/);
});

test('휴지통은 되돌릴 수 있고 휴지통 밖은 완전 삭제할 수 없다', async () => {
  const s = setup();
  await s.vault.trash(N);
  assert.equal(s.hub.text(`.trash/${N}`), RAW);
  assert.equal(s.vault.get(N), null);
  s.hub.other(N, '그 사이 새로 만든 글');
  const [item] = await s.vault.trashed();
  assert.equal(await s.vault.restore(item), '6. Resources/한글 노트 2.md');
  assert.equal(s.hub.text(N), '그 사이 새로 만든 글');
  assert.throws(() => s.vault.purge({ path: N, original: N }));
});

test('목록 파일 경로는 볼트 자동화와 같다', () => assert.equal(INDEX_PATH, '.sigma-sync/vault-index.json'));
