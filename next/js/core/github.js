// GitHub 비공개 볼트와 주고받는 유일한 통로.

import { base64ToText, textToBase64 } from './util.js';

const API = 'https://api.github.com';
const enc = (path) => path.split('/').map(encodeURIComponent).join('/');

export class GitHubError extends Error {
  constructor(status, detail = '') {
    super(GitHubError.explain(status, detail));
    this.status = status;
  }

  static explain(status, detail) {
    if (status === 0) return '인터넷에 연결되지 않았습니다.';
    if (status === 401) return '연결 토큰이 만료되었거나 올바르지 않습니다.';
    if (status === 403 || status === 429) {
      return /rate limit/i.test(detail) ? 'GitHub 요청 한도에 걸렸습니다. 잠시 뒤 다시 시도합니다.' : '토큰에 볼트 저장 권한(Contents: Read and write)이 없습니다.';
    }
    if (status === 404) return '볼트에서 찾지 못했습니다. 저장소 이름과 토큰 권한을 확인해 주세요.';
    return `GitHub가 요청을 처리하지 못했습니다 (${status}).`;
  }
}

/** 붙여 넣은 토큰에서 따옴표·공백·보이지 않는 글자를 뺀다 */
export const cleanToken = (raw) => String(raw ?? '').replace(/["'`\s\u200B-\u200D\uFEFF]+/g, '');

export class GitHub {
  /** @param {{repo: string, token: string, fetch?: typeof fetch}} options */
  constructor({ repo, token, fetch: f = (...a) => globalThis.fetch(...a) }) {
    this.repo = repo;
    this.token = cleanToken(token);
    this.fetch = f;
    this.branchName = null;
  }

  async request(path, { method = 'GET', body, accept = [200] } = {}) {
    let res;
    try {
      res = await this.fetch(`${API}${path}`, {
        method,
        headers: { Authorization: `Bearer ${this.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
        body: body ? JSON.stringify(body) : undefined,
        cache: 'no-store',
      });
    } catch (_) {
      throw new GitHubError(0);
    }
    if (!accept.includes(res.status)) throw new GitHubError(res.status, await res.text().catch(() => ''));
    // 응답 본문까지 받아야 성공이다. 도중에 끊기면 저장 여부를 모르므로 실패로 다룬다.
    try {
      return { status: res.status, data: await res.json(), headers: res.headers };
    } catch (_) {
      throw new GitHubError(0);
    }
  }

  async get(path) { return (await this.request(`/repos/${this.repo}${path}`)).data; }
  async post(path, body) { return (await this.request(`/repos/${this.repo}${path}`, { method: 'POST', body, accept: [200, 201] })).data; }

  /** 기본 브랜치는 저장소에 물어본다. 확인하지 못하면 추측하지 않고 실패한다. */
  async branch() {
    if (!this.branchName) this.branchName = (await this.get('')).default_branch;
    return this.branchName;
  }

  /** 토큰과 저장소를 확인하고 토큰 만료일(알 수 있을 때)을 돌려준다 */
  async check() {
    if (/[^\x21-\x7E]/.test(this.token)) throw new Error('토큰에 쓸 수 없는 글자가 들어 있습니다. 다시 복사해 주세요.');
    const { data, headers } = await this.request(`/repos/${this.repo}`);
    this.branchName = data.default_branch;
    if (data.permissions && data.permissions.push === false) throw new GitHubError(403);
    return { expires: String(headers?.get?.('github-authentication-token-expiration') || '').slice(0, 10) };
  }

  /** 파일 하나. 없으면 null. ref를 주면 그 커밋 기준. */
  async read(path, ref) {
    const file = await this.meta(path, ref);
    return file && { sha: file.sha, text: base64ToText(await this.content(file)) };
  }

  async meta(path, ref) {
    try {
      const data = await this.get(`/contents/${enc(path)}?ref=${encodeURIComponent(ref || await this.branch())}`);
      return Array.isArray(data) ? null : data;
    } catch (err) {
      if (err.status !== 404) throw err;
      // 저장소 자체가 안 보이는 404라면 여기서 실패한다. '새 파일'로 오해하지 않기 위해서다.
      await this.request(`/repos/${this.repo}`);
      return null;
    }
  }

  // 1MB가 넘는 파일은 본문이 비어서 온다. 그때는 blob으로 받는다.
  async content(file) {
    if (file.encoding === 'base64' && (file.content || !file.size)) return file.content || '';
    return (await this.get(`/git/blobs/${file.sha}`)).content;
  }

  /** 파일 하나 저장. 200·201만 성공이다. sha가 없으면 새 파일로만 만든다. */
  async put(path, text, message, sha) {
    const { data } = await this.request(`/repos/${this.repo}/contents/${enc(path)}`, {
      method: 'PUT',
      accept: [200, 201],
      body: { message, content: textToBase64(text), branch: await this.branch(), ...(sha ? { sha } : {}) },
    });
    if (!data?.content?.sha) throw new GitHubError(0);
    return data.content.sha;
  }

  /**
   * 여러 파일을 한 커밋으로 바꾼다. plan(read)은 최신 커밋을 읽어 바꿀 목록을 돌려준다.
   * [{ path, text } | { path, base64 } | { path, sha } | { path, remove: true }]
   * 그 사이 볼트가 바뀌면 처음부터 다시 계산한다. 강제로 덮어쓰지 않는다.
   */
  async commit(message, plan) {
    const branch = enc(await this.branch());
    for (let attempt = 0; ; attempt += 1) {
      const head = (await this.get(`/git/ref/heads/${branch}`)).object.sha;
      const base = (await this.get(`/git/commits/${head}`)).tree.sha;
      const changes = await plan((path) => this.read(path, head), (path) => this.meta(path, head));
      if (!changes.length) return [];
      const tree = [];
      for (const c of changes) {
        const entry = { path: c.path, mode: '100644', type: 'blob' };
        if (c.remove) entry.sha = null;
        else if (c.sha) entry.sha = c.sha;
        else if (c.base64) entry.sha = (await this.post('/git/blobs', { content: c.base64, encoding: 'base64' })).sha;
        else entry.content = c.text;
        tree.push(entry);
      }
      const newTree = (await this.post('/git/trees', { base_tree: base, tree })).sha;
      const commit = (await this.post('/git/commits', { message, tree: newTree, parents: [head] })).sha;
      try {
        await this.request(`/repos/${this.repo}/git/refs/heads/${branch}`, { method: 'PATCH', body: { sha: commit, force: false } });
        return changes;
      } catch (err) {
        if (![409, 422].includes(err.status)) throw err;
        if (attempt >= 3) throw new Error('볼트가 계속 바뀌고 있어 반영하지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
      }
    }
  }

  /** 폴더 안 파일 목록(하위 폴더 포함) */
  async list(folder) {
    const top = await this.get(`/contents/?ref=${encodeURIComponent(await this.branch())}`);
    const dir = top.find((x) => x.name === folder && x.type === 'dir');
    if (!dir) return [];
    const { tree } = await this.get(`/git/trees/${dir.sha}?recursive=1`);
    return tree.filter((x) => x.type === 'blob').map((x) => ({ path: `${folder}/${x.path}`, sha: x.sha }));
  }
}
