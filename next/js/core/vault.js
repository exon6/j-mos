// 볼트: 노트 목록을 들고 있고, 모든 저장이 지나가는 곳.
//
// 저장 순서는 늘 같다.
//   1. 이 기기의 대기열에 먼저 적는다  2. GitHub에 보낸다  3. 저장이 확인되면 대기열에서 지운다
// 그래서 도중에 끊기거나 탭을 닫아도 쓴 내용이 남는다.
//
// 저장 결과: { state, path, message }
//   saved     볼트에 저장됨
//   kept      이 기기에 보관 중 (연결되면 자동으로 다시 보낸다)
//   conflict  확인 필요 (다른 기기가 먼저 고쳤다. 사용자가 고를 때까지 양쪽 다 남는다)

import * as fm from './frontmatter.js';
import { baseName, clock, folderOf, linkTarget, safeTitle, today } from './util.js';

export const INDEX_PATH = '.sigma-sync/vault-index.json';
const RECENT_KEY = 'jmos_recent_writes_v1';
const RECENT_MAX = 60;
const TRASH = '.trash';
const JOURNAL = '1. Daily Note/';
const LINK = /\[\[([^\]|#\\]+)(?:#[^\]|]*)?(?:\\?\|[^\]]*)?\]\]/g;

export const isOriginal = (path) => path.startsWith('Clippings/');
const isLocked = (path) => isOriginal(path) || path.startsWith('.');
const withNumber = (path, n) => (n < 2 ? path : path.replace(/(\.[A-Za-z0-9]+)?$/, (ext) => ` ${n}${ext}`));

export class Vault {
  /**
   * @param {{queue, storage, github?, onChange?, locks?}} parts
   * github이 없으면 연결 전이다. 기록은 대기열에 쌓인다.
   */
  constructor({ queue, storage, github = null, onChange = () => {}, locks = globalThis.navigator?.locks }) {
    Object.assign(this, { queue, storage, github, onChange, locks });
    this.notes = new Map();
    this.names = new Map();
    this.info = {};
    this.problems = new Map();
    this.busy = false;
    this.chain = Promise.resolve();
  }

  // ---------- 노트 목록 ----------

  setIndex(index) {
    this.info = index;
    this.notes = new Map();
    this.names = new Map();
    for (const n of index.notes || []) this.keep({ ...n, top: n.top_folder });
    this.replayRecent();
    for (const item of this.queue.all()) this.showQueued(item);
    this.onChange();
  }

  keep(note) {
    this.notes.set(note.path, note);
    const other = this.names.get(note.name);
    if (!other || !this.notes.has(other) || isOriginal(other)) this.names.set(note.name, note.path);
  }

  forget(path) {
    const note = this.notes.get(path);
    if (!note) return;
    this.notes.delete(path);
    if (this.names.get(note.name) !== path) return;
    this.names.delete(note.name);
    const same = this.list().find((n) => n.name === note.name);
    if (same) this.names.set(note.name, same.path);
  }

  /** 노트 원문을 화면용 목록에 반영한다 */
  show(path, raw) {
    const { props, body } = fm.parse(raw);
    const old = this.notes.get(path);
    this.keep({
      path, name: baseName(path), folder: folderOf(path), top: path.split('/')[0], props, body, raw,
      truncated: false,
      ctime: String(props.created || props.captured || old?.ctime || today()).slice(0, 10),
      mtime: today(),
      tickers: old?.tickers || [],
    });
  }

  showQueued(item) {
    const note = this.notes.get(item.path);
    this.show(item.path, item.patch && note && !note.truncated ? fm.patch(this.rawOf(note), item.patch) : item.content);
  }

  list(test) {
    const all = [...this.notes.values()];
    return test ? all.filter(test) : all;
  }

  get(path) { return this.notes.get(path) || null; }

  find(link) {
    const t = linkTarget(link);
    return this.notes.get(t) || this.notes.get(`${t}.md`) || this.notes.get(this.names.get(baseName(t))) || null;
  }

  linksOf(note) {
    if (!note.links || note.raw) note.links = [...new Set([...(note.raw || '').matchAll(LINK)].map((m) => m[1].trim()))];
    return note.links;
  }

  backlinks(note) {
    return this.list((n) => n.path !== note.path && n.top !== '7. Template' && this.linksOf(n).some((l) => this.find(l) === note));
  }

  rawOf(note) { return note.raw ?? fm.build(note.props, note.body); }

  // ---------- 방금 저장한 내용 ----------
  // GitHub에 저장한 뒤 목록 파일이 다시 만들어지기까지 몇 분 걸린다. 그동안 새로 고쳐도 방금 쓴 내용이 보이게 한다.

  recent() {
    try {
      const list = JSON.parse(this.storage.getItem(RECENT_KEY) || '[]');
      return Array.isArray(list) ? list.filter((x) => x?.path) : [];
    } catch (_) {
      return [];
    }
  }

  remember(path, content) {
    if (!path.endsWith('.md') || path.startsWith('.')) return;
    let list = [...this.recent().filter((x) => x.path !== path), { path, content, at: new Date().toISOString() }].slice(-RECENT_MAX);
    // 표시용 사본이라 공간이 모자라면 오래된 것부터 버린다. 원본은 이미 볼트에 있다.
    for (; list.length; list = list.slice(Math.ceil(list.length / 2))) {
      try { this.storage.setItem(RECENT_KEY, JSON.stringify(list)); return; } catch (_) { /* 줄여서 다시 */ }
    }
  }

  replayRecent() {
    const built = Date.parse(this.info.generated_at || '') || 0;
    const list = this.recent().filter((x) => (Date.parse(x.at) || 0) + 180000 > built);
    for (const x of list) {
      if (x.content === null) this.forget(x.path);
      else if (typeof x.content === 'string') this.show(x.path, x.content);
    }
    try { this.storage.setItem(RECENT_KEY, JSON.stringify(list)); } catch (_) { /* 다음에 정리 */ }
  }

  settled(path, raw) {
    if (raw === null) this.forget(path); else this.show(path, raw);
    this.remember(path, raw);
  }

  // ---------- 저장 ----------

  /** 한 번에 하나씩만 보낸다. 다른 탭과도 겹치지 않게 한다. */
  exclusive(job) {
    const run = () => (this.locks ? this.locks.request('jmos-vault', job) : job());
    const done = this.chain.then(run, run);
    this.chain = done.catch(() => {});
    return done;
  }

  async save(input) {
    const entry = { ...input, msg: input.msg || `docs(vault): update ${input.path} via J·MOS` };
    let kept = true;
    try {
      this.queue.put(entry);
    } catch (_) {
      kept = false;
      if (!this.github) throw new Error('이 기기의 저장 공간이 부족해 보관하지 못했습니다. 내용을 복사해 두세요.');
    }
    this.showQueued(entry);
    this.onChange();
    if (kept) return this.push(entry.path);
    // 대기열에 적을 공간이 없으면 바로 보내고, 실패하면 저장되지 않았다고 알린다
    const result = await this.exclusive(() => this.send(entry));
    if (result.state !== 'saved') throw new Error('다른 기기에서 먼저 고친 노트이고, 이 기기에 보관할 공간도 없습니다. 내용을 복사해 두세요.');
    return result;
  }

  /** 대기열의 한 항목을 보낸다 */
  push(path) {
    if (!this.github) return Promise.resolve({ state: 'kept', path, message: '볼트에 연결하면 저장됩니다.' });
    return this.exclusive(async () => {
      const entry = this.queue.get(path);
      if (!entry) return { state: 'saved', path };
      this.busy = true;
      this.onChange();
      try {
        const result = await this.send(entry);
        if (result.state === 'saved') this.problems.delete(path);
        return result;
      } catch (err) {
        this.problems.set(path, { kind: 'error', message: err.message, status: err.status });
        return { state: 'kept', path, message: err.message, status: err.status };
      } finally {
        this.busy = false;
        this.onChange();
      }
    });
  }

  async send(entry) {
    let item = entry;
    for (let attempt = 0; ; attempt += 1) {
      const { path } = item;
      const remote = await this.github.read(path);
      const text = item.patch && remote ? fm.patch(remote.text, item.patch) : item.content;
      const finish = (sha) => {
        this.queue.confirm(item, sha);
        this.settled(path, text);
        const newer = this.queue.get(path);
        if (newer) this.showQueued(newer);
        return { state: 'saved', path, sha };
      };

      // 저장은 됐는데 응답만 못 받은 경우. 다시 보내지 않는다.
      if (remote?.text === text) return finish(remote.sha);

      if (remote && !item.patch) {
        if (item.create && !path.startsWith(JOURNAL)) {
          const free = await this.freePath(path);
          this.queue.rename(path, free);
          this.forget(path);
          this.show(path, remote.text);
          item = { ...item, path: free };
          continue;
        } else if (item.baseSha !== remote.sha) return this.conflict(path, 'changed');
      }
      if (!remote && !item.create && (item.baseSha || item.patch)) return this.conflict(path, 'gone');

      try {
        return finish(await this.put(item, text, remote?.sha));
      } catch (err) {
        // 읽고 쓰는 사이에 바뀌었다. 최신 상태를 다시 읽고 처음부터 판단한다.
        if (![409, 422].includes(err.status) || attempt >= 3) throw err;
      }
    }
  }

  put(item, text, sha) { return this.github.put(item.path, text, item.msg || `docs(vault): update ${item.path}`, sha); }

  conflict(path, kind) {
    const message = kind === 'gone' ? '다른 기기에서 옮기거나 지운 노트입니다.' : '다른 기기에서 먼저 고친 노트입니다.';
    this.problems.set(path, { kind, message });
    return { state: 'conflict', path, kind, message };
  }

  /** 확인이 필요한 항목을 사용자의 선택대로 정리한다: copy(둘 다 남기기) | mine(내 것으로) | theirs(볼트 것으로) */
  resolve(path, choice) {
    return this.exclusive(async () => {
      const item = this.queue.get(path);
      if (!item) return { state: 'saved', path };
      const remote = await this.github.read(path);
      let saved = path;
      if (choice === 'mine') {
        const text = item.patch && remote ? fm.patch(remote.text, item.patch) : item.content;
        const sha = await this.put(item, text, remote?.sha);
        this.queue.confirm(item, sha);
        this.settled(path, text);
      } else {
        if (choice === 'copy') {
          saved = await this.freePath(path.replace(/(\.[A-Za-z0-9]+)?$/, (ext) => `.conflict-web-${today().replace(/-/g, '')}-${clock().replace(/:/g, '')}${ext}`));
          await this.github.put(saved, item.content, `docs(vault): keep web copy of ${path}`);
          this.settled(saved, item.content);
        }
        this.queue.drop(path);
        if (remote) this.show(path, remote.text); else this.forget(path);
      }
      this.problems.delete(path);
      this.onChange();
      return { state: 'saved', path: saved };
    });
  }

  /** 대기열 전체를 순서대로 보낸다. 실패한 것은 남고 나머지는 계속한다. */
  async flush() {
    const done = { saved: 0, left: 0 };
    for (const { path } of this.queue.all()) {
      const r = await this.push(path);
      if (r.state === 'saved') done.saved += 1; else done.left += 1;
      // 인터넷이나 토큰 문제면 나머지도 똑같이 실패하므로 여기서 멈춘다
      if ([0, 401, 403, 429].includes(r.status)) break;
    }
    done.left = this.queue.all().length;
    return done;
  }

  /** 볼트에서 비어 있는 이름을 찾는다: 이름.md, 이름 2.md, … */
  async freePath(want, read = (p) => this.github.meta(p), used = new Set()) {
    for (let n = 1; n < 50; n += 1) {
      const path = withNumber(want, n);
      if (!used.has(path) && !this.queue.get(path) && !(await read(path))) return path;
    }
    throw new Error('같은 이름의 노트가 너무 많습니다. 제목을 바꿔 주세요.');
  }

  // ---------- 노트 단위 작업 ----------

  /** 새 노트. 이름이 겹치면 번호를 붙인다. */
  create(want, raw, msg) {
    let n = 1;
    while (this.notes.has(withNumber(want, n)) || this.queue.get(withNumber(want, n))) n += 1;
    return this.save({ path: withNumber(want, n), content: raw, msg: msg || `feat(vault): create ${want} via J·MOS`, create: true });
  }

  /** 편집할 원문. 늘 최신본을 받는다. 받을 수 없으면 오래된 내용 위에서 고치지 않도록 실패한다. */
  async open(path) {
    const waiting = this.queue.get(path);
    if (waiting && !waiting.patch) return { raw: waiting.content, baseSha: waiting.baseSha, create: waiting.create };
    if (!this.github) throw new Error('볼트에 연결하면 편집할 수 있습니다.');
    const remote = await this.github.read(path);
    if (!remote) {
      if (waiting?.create) return { raw: waiting.content, create: true };
      throw new Error('볼트에서 찾지 못한 노트입니다. 다른 기기에서 옮기거나 지웠을 수 있습니다.');
    }
    const raw = waiting ? fm.patch(remote.text, waiting.patch) : remote.text;
    this.show(path, raw);
    return { raw, baseSha: remote.sha };
  }

  /** 노트 전체를 고쳐 저장한다. opened는 open()이 준 값. */
  edit(path, raw, opened, msg) {
    if (isOriginal(path)) throw new Error('클리핑 원본은 고치지 않습니다.');
    return this.save({ path, content: raw, msg: msg || `docs(vault): update ${path} via J·MOS`, ...(opened.baseSha && { baseSha: opened.baseSha }), ...(opened.create && { create: true }) });
  }

  /** 속성만 바꾼다. 최신 노트에 이 속성만 적용되므로 다른 기기의 수정과 부딪히지 않는다. */
  async patch(path, changes, msg) {
    let waiting = this.queue.get(path);
    const note = this.get(path);
    if (!waiting && (!note || note.truncated)) {
      await this.open(path);
      waiting = this.queue.get(path);
    }
    const entry = { ...waiting, path, msg, content: fm.patch(waiting ? waiting.content : this.rawOf(this.get(path)), changes) };
    if (!waiting || waiting.patch) entry.patch = { ...waiting?.patch, ...changes };
    return this.save(entry);
  }

  /** 본문 일부까지 바꾼다. change(원문)는 최신본에 다시 적용할 수 있어야 한다. */
  async rewrite(path, change, msg) {
    for (let attempt = 0; ; attempt += 1) {
      const waiting = this.queue.get(path);
      const opened = await this.open(path);
      const result = await this.edit(path, change(opened.raw), opened, msg);
      if (result.state !== 'conflict' || (waiting && !waiting.patch) || attempt >= 2) return result;
      if (waiting) this.queue.put(waiting); else this.queue.drop(path);
      this.problems.delete(path);
    }
  }

  /** 있으면 속성만 고치고 없으면 만든다. 오늘 저널처럼 이름이 정해진 노트에 쓴다. */
  upsert(path, changes, blank, msg) {
    if (this.notes.has(path) || this.queue.get(path)) return this.patch(path, changes, msg);
    return this.save({ path, msg, content: fm.patch(blank(), changes), create: true, patch: changes });
  }

  // ---------- 여러 파일을 한 커밋으로 ----------

  async commit(message, plan) {
    if (!this.github) throw new Error('볼트에 연결한 뒤에 할 수 있습니다.');
    const changes = await this.exclusive(() => this.github.commit(message, plan));
    for (const c of changes) {
      if (c.path.startsWith('.') || !c.path.endsWith('.md')) continue;
      if (c.remove) this.settled(c.path, null);
      else if (typeof c.text === 'string') this.settled(c.path, c.text);
    }
    this.onChange();
    return changes;
  }

  assertMovable(path) {
    if (isLocked(path)) throw new Error('클리핑 원본은 옮기거나 지우지 않습니다.');
    if (this.queue.get(path)) throw new Error(`'${baseName(path)}'에 아직 볼트에 저장되지 않은 수정이 있습니다. 먼저 저장을 마쳐 주세요.`);
  }

  /**
   * 노트를 옮기거나 이름을 바꾼다. 가리키는 링크까지 한 커밋으로 고친다.
   * moves: [{ from, to, patch }], extra(옮긴 경로들): 같은 커밋에 넣을 새 노트 { path, text }
   */
  async move(moves, { message, extra } = {}) {
    moves.forEach((m) => this.assertMovable(m.from));
    const pointing = moves.map((m) => (m.from === m.to ? [] : this.pointingTo(m)));
    let paths = [];
    await this.commit(message || `chore(vault): move ${moves.map((m) => m.from).join(', ')}`, async (read, meta) => {
      const texts = new Map();
      const used = new Set();
      const free = async (want) => { const p = await this.freePath(want, meta, used); used.add(p); return p; };
      paths = [];
      for (const m of moves) {
        const source = await read(m.from);
        if (!source) throw new Error(`볼트에서 노트를 찾지 못했습니다: ${baseName(m.from)}`);
        const to = m.to === m.from ? m.from : await free(m.to);
        paths.push(to);
        texts.set(to, m.patch ? fm.patch(source.text, m.patch) : source.text);
      }
      const now = (p) => { const i = moves.findIndex((m) => m.from === p); return i < 0 ? p : paths[i]; };
      for (const [i, linkers] of pointing.entries()) {
        for (const linker of linkers.map(now)) {
          const before = texts.get(linker) ?? (await read(linker))?.text;
          if (before === undefined) continue;
          const after = relink(before, moves[i].from, paths[i]);
          if (after !== before) texts.set(linker, after);
        }
      }
      const more = extra?.(paths);
      if (more) texts.set(await free(more.path), more.text);
      return [
        ...[...texts].map(([path, text]) => ({ path, text })),
        ...moves.filter((m, i) => m.from !== paths[i]).map((m) => ({ path: m.from, remove: true })),
      ];
    });
    return paths;
  }

  pointingTo({ from, to }) {
    const old = baseName(from);
    const noExt = from.replace(/\.md$/i, '');
    // 이름이 같은 노트가 또 있으면 이름만 적힌 링크는 어느 쪽인지 알 수 없어 건드리지 않는다
    const byName = old !== baseName(to) && !this.list((n) => n.name === old && n.path !== from).length;
    return this.list((n) => n.path !== from && !isLocked(n.path) && !this.queue.get(n.path)
      && this.linksOf(n).some((l) => l === from || l === noExt || (byName && l === old))).map((n) => n.path);
  }

  /** 지우지 않고 .trash/ 로 옮긴다 */
  async trash(path) {
    this.assertMovable(path);
    await this.commit(`chore(vault): trash ${path}`, async (read, meta) => {
      const source = await meta(path);
      if (!source) throw new Error('볼트에서 노트를 찾지 못했습니다.');
      return [{ path: await this.freePath(`${TRASH}/${path}`, meta), sha: source.sha }, { path, remove: true }];
    });
  }

  async trashed() { return (await this.github.list(TRASH)).map((x) => ({ ...x, original: x.path.slice(TRASH.length + 1) })); }

  async restore(item) {
    let to = '';
    await this.commit(`chore(vault): restore ${item.original}`, async (read, meta) => {
      const source = await read(item.path);
      if (!source) throw new Error('휴지통에서 노트를 찾지 못했습니다.');
      to = await this.freePath(item.original, meta);
      return [item.path.endsWith('.md') ? { path: to, text: source.text } : { path: to, sha: source.sha }, { path: item.path, remove: true }];
    });
    return to;
  }

  /** 휴지통에서 완전히 지운다 */
  purge(item) {
    if (!item.path.startsWith(`${TRASH}/`)) throw new Error('휴지통에 있는 파일만 지울 수 있습니다.');
    return this.commit(`chore(vault): purge ${item.original}`, async (read, meta) => ((await meta(item.path)) ? [{ path: item.path, remove: true }] : []));
  }

  // ---------- 저장 상태 ----------

  /** saved(저장됨) | sending(저장 중) | kept(이 기기에 보관 중) | check(확인 필요) */
  status() {
    const waiting = this.queue.all();
    if (waiting.some((x) => ['changed', 'gone'].includes(this.problems.get(x.path)?.kind))) return { state: 'check', count: waiting.length };
    if (this.busy) return { state: 'sending', count: waiting.length };
    return { state: waiting.length ? 'kept' : 'saved', count: waiting.length };
  }
}

/** [[옛 이름]], [[옛 이름|별칭]], [[옛 이름#제목]], [[폴더/옛 이름]]을 새 이름으로 바꾼다 */
export function relink(text, from, to) {
  const [oldName, newName] = [baseName(from), baseName(to)];
  const [oldPath, newPath] = [from.replace(/\.md$/i, ''), to.replace(/\.md$/i, '')];
  return text.replace(/\[\[([^\]|#\\]+)((?:#[^\]|]*)?(?:\\?\|[^\]]*)?)\]\]/g, (whole, target, rest) => {
    const t = target.trim();
    if (t === oldName && oldName !== newName) return `[[${newName}${rest}]]`;
    if (t === oldPath || t === from) return `[[${newPath}${rest}]]`;
    return whole;
  });
}

export const notePath = (folder, title) => `${folder ? `${folder}/` : ''}${safeTitle(title)}.md`;
