// 저장 대기열. 모든 기록은 먼저 여기에 적히고, GitHub가 저장을 확인해 준 뒤에만 지워진다.
//
// 항목: { path, content, msg, at } — 이전 앱과 같은 열쇠와 같은 모양이다.
// 선택 항목(이전 앱은 무시한다):
//   baseSha  편집을 시작할 때 본 볼트 버전. 다르면 다른 기기가 먼저 고친 것이다.
//   create   새 노트. 같은 이름이 있으면 다른 이름으로 저장한다.
//   patch    속성만 바꾸는 저장. 최신 노트에 이 속성만 적용한다. null은 속성 삭제.

import { clock, today } from './util.js';

export const QUEUE_KEY = 'jmos_vault_sync_queue_v1';
export const LEGACY_KEY = 'sigma_web_local_edits_v1';

export class Queue {
  constructor(storage) {
    this.storage = storage;
    this.migrate();
  }

  /** 다른 탭이나 이전 앱이 바꿨을 수 있으므로 늘 저장소에서 읽는다 */
  raw() {
    const text = this.storage.getItem(QUEUE_KEY);
    try {
      const list = JSON.parse(text || '[]');
      if (Array.isArray(list)) return list;
    } catch (_) { /* 아래에서 따로 보관한다 */ }
    // 읽을 수 없는 값이라도 버리지 않고 옆에 남겨 둔다
    this.storage.setItem(`${QUEUE_KEY}_unreadable`, text);
    return [];
  }

  all() { return this.raw().filter((x) => x && x.path && typeof x.content === 'string'); }

  get(path) { return this.all().find((x) => x.path === path) || null; }

  // 브라우저 저장 공간이 부족하면 여기서 오류가 난다. 부른 쪽이 반드시 알려야 한다.
  write(list) { this.storage.setItem(QUEUE_KEY, JSON.stringify(list)); }

  /** 넣거나 같은 경로의 항목을 바꾼다 */
  put(entry) {
    const list = this.raw();
    const next = { ...entry, at: `${today()} ${clock()}` };
    const at = list.findIndex((x) => x?.path === entry.path);
    if (at < 0) list.push(next); else list[at] = next;
    this.write(list);
    return next;
  }

  /** 저장이 확인된 항목을 지운다. 그 사이 내용이 또 바뀌었으면 남기고 기준 버전만 새로 적는다. */
  confirm(entry, sha) {
    const list = this.raw();
    const at = list.findIndex((x) => x?.path === entry.path);
    if (at < 0) return;
    if (list[at].content === entry.content && list[at].at === entry.at) list.splice(at, 1);
    else {
      delete list[at].create;
      if (!list[at].patch) list[at].baseSha = sha;
    }
    this.write(list);
  }

  rename(from, to) {
    const list = this.raw();
    const item = list.find((x) => x?.path === from);
    if (item) item.path = to;
    this.write(list);
  }

  drop(path) { this.write(this.raw().filter((x) => x?.path !== path)); }

  /** 아주 예전 앱이 남긴 { 경로: 본문 } 수정본을 대기열로 옮긴다. 옮긴 뒤에만 원래 값을 지운다. */
  migrate() {
    try {
      const old = JSON.parse(this.storage.getItem(LEGACY_KEY) || 'null');
      if (!old || typeof old !== 'object') return;
      const list = this.raw();
      for (const [path, content] of Object.entries(old)) {
        if (typeof content === 'string' && !list.some((x) => x?.path === path)) {
          list.push({ path, content, msg: `chore(sync): migrated local edit ${path}`, at: today() });
        }
      }
      this.write(list);
      this.storage.removeItem(LEGACY_KEY);
    } catch (_) { /* 옮기지 못하면 원래 값을 그대로 둔다 */ }
  }
}
