import { baseName } from '../core/util.js';
import { field, html, list, options, section } from '../html.js';

export function render(app) {
  const { vault } = app;
  const waiting = vault.queue.all();
  return {
    title: '설정', back: true,
    body: html`
      ${section('저장 상태', waiting.length ? html`<ul class="list">${waiting.map((x) => {
        const p = vault.problems.get(x.path);
        const check = p && p.kind !== 'error';
        return html`<li class="row row--wrap"><span class="row__title">${baseName(x.path)}</span><span class="row__text ${p ? 'is-late' : ''}">${check ? `확인 필요: ${p.message}` : p ? p.message : '이 기기에 보관 중'}</span>
          <span class="actions">${check ? html`<button type="button" data-act="settle" data-arg="${x.path}">확인하기</button>` : ''}<button type="button" class="plain" data-act="copyItem" data-arg="${x.path}">내용 복사</button></span></li>`;
      })}</ul>${app.connected ? html`<button type="button" data-act="flushNow">지금 다시 저장</button>` : ''}` : app.connected ? html`<p>모든 기록이 볼트에 저장되었습니다.</p>` : html`<p>볼트에 연결하지 않았습니다. 새 기록은 이 기기에만 보관되고, 연결하면 볼트에 저장됩니다.</p>`)}
      ${section('볼트 연결', app.connected ? html`<p>${app.repo}에 연결되어 있습니다.${app.expires ? ` 토큰은 ${app.expires}에 만료됩니다.` : ''}</p>${app.link.message ? html`<p class="notice">${app.link.message}</p>` : ''}
        <div class="actions"><button type="button" data-act="refresh">노트 새로 받기</button><button type="button" class="plain" data-act="disconnect">연결 끊기</button></div>
        <details id="reconnect"><summary>토큰 바꾸기</summary>${tokenForm(app)}</details>` : html`${app.hasLockedToken ? html`<form data-act="unlock" class="stack">${field('이전에 정한 비밀번호', html`<input type="password" name="password" autocomplete="current-password" required>`)}<button type="submit" class="primary">잠금 풀기</button></form>` : ''}${tokenForm(app)}`)}
      ${section('화면', html`<div class="stack">
        ${field('밝기', html`<select id="theme" data-act="theme">${options([['', '기기 설정 따르기'], ['light', '밝게'], ['dark', '어둡게']], app.theme())}</select>`)}
        <label class="inline"><input type="checkbox" id="motion" data-act="motion" ${app.motion() ? html`checked` : ''}> 움직이는 배경</label>
        ${matchMedia('(prefers-reduced-motion: reduce)').matches ? html`<p class="hint">기기에서 '동작 줄이기'를 켜 두어 배경을 멈췄습니다.</p>` : ''}</div>`)}
      ${section('과거 버전', html`<p>이전 J·MOS는 과거 주소에 남겨 두었습니다. 같은 볼트를 씁니다.</p><a class="button" href="./old/">과거 버전 열기</a>`)}`,
  };
}

const tokenForm = (app) => html`<form data-act="connect" class="stack">
  ${field('GitHub 토큰', html`<input type="password" name="token" autocomplete="off" required placeholder="github_pat_...">`, 'Fine-grained 토큰에 볼트 저장소의 Contents: Read and write 권한이 필요합니다.')}
  ${field('저장소', html`<input name="repo" value="${app.repo}" required pattern="[\\w.\\-]+/[\\w.\\-]+" autocapitalize="none">`)}
  <label class="inline"><input type="checkbox" name="remember" checked> 이 기기에 기억하기</label>
  <button type="submit" class="${app.connected || app.hasLockedToken ? '' : 'primary'}">연결하기</button></form>`;

export const actions = {
  async connect(app, form) {
    await app.connect({ token: form.elements.token.value, repo: form.elements.repo.value.trim(), remember: form.elements.remember.checked });
    if (app.link.state === 'private') { app.toast('볼트에 연결했습니다.'); app.go('#today'); }
  },
  async unlock(app, form) { await app.unlock(form.elements.password.value); app.toast('볼트에 연결했습니다.'); app.go('#today'); },
  async disconnect(app) {
    const n = app.vault.queue.all().length;
    if (await app.ask({ title: '연결을 끊을까요?', message: `이 기기에서 토큰과 노트 사본을 지웁니다.${n ? ` 아직 저장되지 않은 기록 ${n}건은 남겨 둡니다.` : ''}`, choices: [['yes', '연결 끊기']] })) await app.disconnect();
  },
  refresh: async (app) => { await app.reload(); if (app.link.state === 'private') app.toast('최신 노트를 받았습니다.'); },
  flushNow: (app) => app.flush(),
  settle: (app, el) => app.settle({ path: el.dataset.arg, ...app.vault.problems.get(el.dataset.arg) }),
  async copyItem(app, el) { await navigator.clipboard.writeText(app.vault.queue.get(el.dataset.arg).content); app.toast('복사했습니다.'); },
  theme: (app, el) => app.theme(el.value),
  motion: (app, el) => app.motion(el.checked),
};
