// 테스트용 가짜 GitHub. 실제 API처럼 sha를 검사하고, 원하는 때 실패시키거나 끼어들 수 있다.
import { createHash } from 'node:crypto';

export const REPO = 'me/vault';
const shaOf = (buf) => createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');

export class FakeGitHub {
  constructor(files = {}, { branch = 'main' } = {}) {
    this.branch = branch;
    this.files = new Map(Object.entries(files).map(([k, v]) => [k, Buffer.from(v)]));
    this.blobs = new Map();
    this.trees = new Map();
    this.commits = new Map([['c0', { files: null }]]);
    this.head = 'c0';
    this.seq = 0;
    this.log = [];
    this.before = null; // (method, path, body) => { status, body } | 'lost' | undefined
    this.fetch = this.fetch.bind(this);
  }

  text(path) { return this.files.get(path)?.toString() ?? null; }
  sha(path) { return shaOf(this.files.get(path)); }
  /** 다른 기기가 직접 고친 상황 */
  other(path, text) {
    if (text === null) this.files.delete(path); else this.files.set(path, Buffer.from(text));
    this.head = `o${++this.seq}`;
  }

  async fetch(url, { method = 'GET', body, headers } = {}) {
    const u = new URL(url);
    const path = decodeURIComponent(u.pathname);
    const data = body ? JSON.parse(body) : null;
    const forced = await this.before?.(method, path, data);
    if (forced && forced !== 'lost') return this.reply(forced.status, forced.body || {});
    if (headers.Authorization !== 'Bearer good') return this.reply(401, { message: 'Bad credentials' });
    const [status, out] = this.route(method, path, u.searchParams.get('ref'), data);
    if (method !== 'GET') this.log.push(`${method} ${path.replace(`/repos/${REPO}`, '')} ${status}`);
    if (forced === 'lost') throw new TypeError('network');
    return this.reply(status, out);
  }

  reply(status, data) { return new Response(JSON.stringify(data), { status }); }

  route(method, path, ref, data) {
    const root = `/repos/${REPO}`;
    if (path === root) return [200, { default_branch: this.branch, permissions: { push: true } }];
    if (!path.startsWith(root)) return [404, {}];
    const p = path.slice(root.length);
    if (p.startsWith('/contents/')) {
      const file = p.slice(10);
      if (method === 'GET') {
        if (ref !== this.branch && !/^[co]\d+$/.test(ref)) return [404, { message: 'No commit found' }];
        if (file === '') return [200, [...new Set([...this.files.keys()].map((k) => k.split('/')[0]))].map((name) => ({ name, type: 'dir', sha: `dir:${name}` }))];
        const buf = this.files.get(file);
        if (!buf) return [404, {}];
        const big = buf.length > 1e6;
        return [200, { sha: shaOf(buf), size: buf.length, encoding: big ? 'none' : 'base64', content: big ? '' : buf.toString('base64').replace(/(.{60})/g, '$1\n') }];
      }
      if (data.branch !== this.branch) return [404, { message: 'Branch not found' }];
      const now = this.files.get(file);
      if (now && !data.sha) return [422, { message: '"sha" wasn\'t supplied.' }];
      if (data.sha && (!now || shaOf(now) !== data.sha)) return [409, { message: 'does not match' }];
      const buf = Buffer.from(data.content, 'base64');
      this.files.set(file, buf);
      this.head = `c${++this.seq}`;
      return [now ? 200 : 201, { content: { sha: shaOf(buf) } }];
    }
    const g = p.slice(5);
    if (g === `ref/heads/${this.branch}`) return [200, { object: { sha: this.head } }];
    if (method === 'GET' && g.startsWith('commits/')) return [200, { tree: { sha: `t-${g.slice(8)}` } }];
    if (method === 'GET' && g.startsWith('blobs/')) {
      const buf = [...this.files.values()].find((b) => shaOf(b) === g.slice(6));
      return buf ? [200, { content: buf.toString('base64') }] : [404, {}];
    }
    if (method === 'GET' && g.startsWith('trees/dir:')) {
      const dir = `${g.slice(10)}/`;
      return [200, { tree: [...this.files].filter(([k]) => k.startsWith(dir)).map(([k, b]) => ({ path: k.slice(dir.length), type: 'blob', sha: shaOf(b) })) }];
    }
    if (g === 'blobs') {
      const buf = Buffer.from(data.content, 'base64');
      this.blobs.set(shaOf(buf), buf);
      return [201, { sha: shaOf(buf) }];
    }
    if (g === 'trees') { this.trees.set(`n${++this.seq}`, data.tree); return [201, { sha: `n${this.seq}` }]; }
    if (g === 'commits') { this.commits.set(`k${++this.seq}`, data); return [201, { sha: `k${this.seq}` }]; }
    if (method === 'PATCH' && g === `refs/heads/${this.branch}`) {
      const c = this.commits.get(data.sha);
      if (data.force || c.parents[0] !== this.head) return [422, { message: 'not a fast forward' }];
      const known = new Map([...this.files.values()].map((b) => [shaOf(b), b]));
      for (const t of this.trees.get(c.tree)) {
        if (t.sha === null) this.files.delete(t.path);
        else this.files.set(t.path, t.content !== undefined ? Buffer.from(t.content) : this.blobs.get(t.sha) || known.get(t.sha));
      }
      this.head = `c${++this.seq}`;
      return [200, {}];
    }
    return [404, { message: `unhandled ${method} ${g}` }];
  }
}

export class FakeStorage {
  constructor(data = {}, limit = Infinity) { this.map = new Map(Object.entries(data)); this.limit = limit; }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) {
    if (String(v).length > this.limit) throw new Error('QuotaExceededError');
    this.map.set(k, String(v));
  }
  removeItem(k) { this.map.delete(k); }
}
