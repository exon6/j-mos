/* =========================================================================
   J·MOS 파일 작업 — 새 노트 · 이름 변경 · 이동 · 휴지통 · 볼트 사진
   - 이동/이름 변경/삭제는 GitHub에 한 번의 커밋으로 반영한다(중간 상태가 남지 않음).
   - 삭제는 .trash/ 로 옮기는 것이며 되돌릴 수 있다.
   - Clippings/ 원본은 이동·이름 변경·삭제하지 않는다.
========================================================================= */
(function () {
  'use strict';

  const V = () => window.__JMOS_VAULT__ || null;
  const st = () => V().getState();
  const esc = (s) => V().esc(s);
  const toast = (m) => V().showToast(m);
  const nameOf = (p) => p.split('/').pop().replace(/\.md$/i, '');
  const folderOf = (p) => p.split('/').slice(0, -1).join('/');
  const TRASH = '.trash';

  // 볼트 템플릿으로 만드는 노트 종류. kind가 있는 것은 수집함과 같은 분류 규칙을 쓴다.
  const NEW_NOTE_TYPES = [
    { id: 'blank', label: '빈 노트', folder: '0. Inbox' },
    { id: '생각', label: '생각', folder: '6. Resources/Thoughts', tpl: '생각' },
    { id: '구조', label: '구조 노트', folder: '6. Resources/Thoughts', tpl: '구조 노트' },
    { id: '참고', label: '참고 노트', folder: '6. Resources/References', tpl: '참고 노트' },
    { id: '자료', label: '자료', folder: '6. Resources', tpl: '자료' },
    { id: '할일', label: '할 일', folder: '5. Tasks', tpl: '할일' },
    { id: '프로젝트', label: '프로젝트', folder: '4. Projects', tpl: '프로젝트' },
    { id: '목표', label: '목표', folder: '3. Goals', tpl: '목표' },
    { id: '장애물', label: '장애물', folder: '3. Goals/Obstacles', tpl: '장애물' },
    { id: '종목', label: '종목', folder: '6. Resources/Stocks', tpl: '종목' },
    { id: '매매일지', label: '매매일지', folder: '6. Resources/Trades', tpl: '매매일지' },
    { id: '박스', label: '박스', folder: '2. Boxes', tpl: '박스' },
    { id: '회의록', label: '회의록', folder: '6. Resources', tpl: '회의록' },
  ];

  function isProtected(relPath) {
    return relPath.startsWith('Clippings/') || relPath.startsWith('.');
  }

  function needConnection() {
    if (st().token) return false;
    toast('볼트를 연결(🔒)해야 파일을 옮기거나 지울 수 있습니다.');
    V().openAuthModal();
    return true;
  }

  // 대기열에 아직 커밋되지 않은 수정이 있으면 파일을 옮기기 전에 먼저 동기화해야 한다
  function hasPendingEdit(relPath) {
    return V().readSyncQueueLS().some((x) => x && x.path === relPath);
  }

  // 인덱스의 템플릿은 표시용이라 날짜 자리표시자를 실제 값으로 채운다
  function fillTemplate(text, title) {
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    return String(text)
      .replace(/\{\{date(?::[^}]*)?\}\}/g, V().todayStr())
      .replace(/\{\{time(?::[^}]*)?\}\}/g, time)
      .replace(/\{\{title\}\}/g, title);
  }

  function buildFromTemplate(typeId, title, body) {
    const v = V();
    const type = NEW_NOTE_TYPES.find((t) => t.id === typeId) || NEW_NOTE_TYPES[0];
    const tpl = type.tpl ? st().byPath[`7. Template/${type.tpl}.md`] : null;
    if (!tpl) {
      const base = { captured: v.todayStr(), source: 'J·MOS 웹' };
      const route = window.JMOS_INBOX && window.JMOS_INBOX.ROUTES[typeId];
      return v.serializeFrontmatterJS({ ...(route ? route.props : {}), ...base }, `${body ? `${body.trim()}\n` : ''}`);
    }
    const props = {};
    for (const [k, val] of Object.entries(tpl.props)) props[k] = typeof val === 'string' ? fillTemplate(val, title) : val;
    // 템플릿 맨 위의 작성 요령 상자는 새 노트에 옮기지 않는다
    let text = fillTemplate(tpl.body, title).replace(/^> \[!tip\][^\n]*\n(?:>[^\n]*\n)*\n?/m, '');
    if (body && body.trim()) {
      const mark = typeId === '생각' ? '## 원래 메모' : typeId === '참고' || typeId === '회의록' ? '## 메모' : '';
      text = mark && text.includes(mark) ? text.replace(new RegExp(`${mark}\\n(?:>[^\\n]*\\n?)?`), () => `${mark}\n${body.trim()}\n`) : `${body.trim()}\n\n${text}`;
    }
    return v.serializeFrontmatterJS(props, text);
  }

  // ---------- 대화상자 공통 ----------
  function openForm({ title, html, onSubmit, onOpen }) {
    const modal = document.getElementById('jmos-dialog-modal');
    const titleEl = document.getElementById('jmos-dialog-title');
    const bodyEl = document.getElementById('jmos-dialog-body');
    if (!modal || !bodyEl) return;
    titleEl.textContent = title;
    bodyEl.innerHTML = `<form id="jmos-file-form">${html}</form>`;
    const closeBtn = document.getElementById('jmos-dlg-close');
    const close = () => {
      modal.classList.remove('open');
      closeBtn?.removeEventListener('click', close);
      document.removeEventListener('keydown', onKey);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    closeBtn?.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    const form = document.getElementById('jmos-file-form');
    form.querySelector('[data-form-cancel]')?.addEventListener('click', close);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('[type="submit"]');
      if (btn) btn.disabled = true;
      try {
        if ((await onSubmit(form)) !== false) close();
      } catch (err) {
        toast(err.message);
      } finally {
        if (btn) btn.disabled = false;
      }
    });
    modal.classList.add('open');
    if (onOpen) onOpen(form);
  }

  const formButtons = (label) => `
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
      <button type="button" class="ob-btn ob-btn--sm" data-form-cancel>취소</button>
      <button type="submit" class="ob-btn ob-btn--sm ob-btn--primary">${label}</button>
    </div>`;

  function vaultFolders() {
    const set = new Set(NEW_NOTE_TYPES.map((t) => t.folder));
    for (const n of st().notes) if (n.folder && n.top_folder !== 'Clippings') set.add(n.folder);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
  }

  // ---------- 새 노트 ----------
  function openNewNoteDialog({ title = '', body = '', type = 'blank' } = {}) {
    if (st().isPublicReadonly) {
      toast('읽기 전용 상태입니다. 볼트를 연결(🔒)하면 노트를 만들 수 있습니다.');
      V().openAuthModal();
      return;
    }
    openForm({
      title: '새 노트',
      html: `
        <label class="label" for="jmos-new-title">제목</label>
        <input id="jmos-new-title" name="title" class="input" value="${esc(title)}" placeholder="노트 제목" required style="margin:4px 0 10px;" />
        <label class="label" for="jmos-new-type">종류</label>
        <select id="jmos-new-type" name="type" class="select" style="margin:4px 0 10px;">
          ${NEW_NOTE_TYPES.map((t) => `<option value="${t.id}" ${t.id === type ? 'selected' : ''}>${t.label} — ${t.folder}</option>`).join('')}
        </select>
        <label class="label" for="jmos-new-body">내용 (선택)</label>
        <textarea id="jmos-new-body" name="body" class="textarea" style="min-height:110px;margin-top:4px;">${esc(body)}</textarea>
        ${formButtons('만들기')}`,
      onOpen: (form) => form.elements.title.focus(),
      onSubmit: async (form) => {
        const t = form.elements.title.value.trim();
        if (!t) return false;
        const typeDef = NEW_NOTE_TYPES.find((x) => x.id === form.elements.type.value) || NEW_NOTE_TYPES[0];
        const rel = `${typeDef.folder}/${V().cleanNoteTitle(t)}.md`;
        const md = buildFromTemplate(typeDef.id, t, form.elements.body.value);
        const res = await V().createNote(rel, md, `feat(vault): create ${rel} via J·MOS`);
        toast(V().describeSaveResult(res, `만들었습니다: ${res.path}`));
        if (!res.synced && !res.queued) return false;
        await V().openNote(res.path);
        return true;
      },
    });
  }

  // ---------- 이동 · 이름 변경 ----------
  // [[옛 이름]], [[옛 이름|별칭]], [[옛 이름#제목]], [[폴더/옛 이름]] 을 새 이름으로 바꾼다
  function rewriteLinks(text, oldPath, newPath) {
    const oldNoExt = oldPath.replace(/\.md$/i, '');
    const newNoExt = newPath.replace(/\.md$/i, '');
    const oldName = nameOf(oldPath);
    const newName = nameOf(newPath);
    return text.replace(/\[\[([^\]|#]+)((?:#[^\]|]*)?(?:\\?\|[^\]]*)?)\]\]/g, (whole, target, rest) => {
      const t = target.trim();
      if (t === oldName && oldName !== newName) return `[[${newName}${rest}]]`;
      if (t === oldNoExt || t === oldPath) return `[[${newNoExt}${rest}]]`;
      return whole;
    });
  }

  /* 노트를 옮기거나 이름을 바꾼다. 그 노트를 가리키는 링크까지 한 커밋으로 고친다.
     moves: [{ from, to, patch(함께 바꿀 속성), editRaw(원문 → 새 원문) }]
     extra: 같은 커밋에 넣을 새 파일을 만드는 함수 (옮긴 경로들) => { path, content } */
  async function relocateNotes(moves, { extra, message } = {}) {
    const v = V();
    for (const m of moves) {
      if (isProtected(m.from)) throw new Error('Clippings 원본은 옮기거나 이름을 바꾸지 않습니다.');
      if (hasPendingEdit(m.from)) throw new Error(`'${nameOf(m.from)}'에 아직 동기화되지 않은 수정이 있습니다. 먼저 재동기화하세요.`);
    }
    const linkersOf = (m) => {
      if (m.from === m.to) return [];
      const oldName = nameOf(m.from);
      const renamed = oldName !== nameOf(m.to);
      const oldNoExt = m.from.replace(/\.md$/i, '');
      // 같은 이름의 다른 노트가 있으면 이름만 적힌 링크는 어느 쪽인지 알 수 없으므로 건드리지 않는다
      const ambiguous = st().notes.some((n) => n.name === oldName && n.path !== m.from);
      return st().notes.filter((n) => n.path !== m.from && n.top_folder !== 'Clippings'
        && (n.links || []).some((l) => l === oldNoExt || l === m.from || (renamed && !ambiguous && l === oldName))).map((n) => n.path);
    };
    let paths = [];
    let linksUpdated = 0;
    await v.ghAtomicCommit(message || `chore(vault): move ${moves.map((m) => m.from).join(', ')}`, async ({ read }) => {
      const contents = new Map();
      const taken = new Set();
      const freePath = async (want) => {
        const stem = want.replace(/\.md$/i, '');
        let p = want;
        for (let n = 2; taken.has(p) || await read(p); n++) {
          if (n > 30) throw new Error('같은 이름의 노트가 너무 많습니다.');
          p = `${stem} ${n}.md`;
        }
        taken.add(p);
        return p;
      };
      paths = [];
      const done = [];
      for (const m of moves) {
        const src = await read(m.from);
        if (!src) throw new Error(`원격 볼트에서 노트를 찾지 못했습니다: ${m.from}`);
        const to = m.to === m.from ? m.from : await freePath(m.to);
        let raw = src.text();
        if (m.editRaw) raw = m.editRaw(raw);
        if (m.patch) raw = v.patchFrontmatterRaw(raw, m.patch);
        contents.set(to, raw);
        paths.push(to);
        done.push({ from: m.from, to });
      }
      const movedTo = new Map(done.map((d) => [d.from, d.to]));
      const touched = new Set();
      for (const d of done) {
        for (const linker of linkersOf(d)) {
          const p = movedTo.get(linker) || linker;
          if (!contents.has(p)) {
            const ref = await read(p);
            if (!ref) continue;
            contents.set(p, ref.text());
          }
          const next = rewriteLinks(contents.get(p), d.from, d.to);
          if (next !== contents.get(p)) {
            contents.set(p, next);
            touched.add(p);
          } else if (!touched.has(p) && !paths.includes(p)) contents.delete(p);
        }
      }
      linksUpdated = touched.size;
      if (extra) {
        const x = extra(paths);
        if (x) contents.set(await freePath(x.path), x.content);
      }
      return [
        ...Array.from(contents, ([path, content]) => ({ path, content })),
        ...done.filter((d) => d.from !== d.to).map((d) => ({ path: d.from, delete: true })),
      ];
    });
    moves.forEach((m, i) => {
      if (st().currentNotePath === m.from) st().currentNotePath = paths[i];
      st().historyStack = st().historyStack.map((p) => (p === m.from ? paths[i] : p));
    });
    v.syncTabHash();
    return { paths, linksUpdated };
  }

  async function relocateNote(from, to, { patch, editRaw, extra, message } = {}) {
    const res = await relocateNotes([{ from, to, patch, editRaw }], { extra: extra && ((paths) => extra(paths[0])), message });
    return { path: res.paths[0], linksUpdated: res.linksUpdated };
  }

  function openMoveDialog(relPath) {
    if (isProtected(relPath)) { toast('Clippings 원본은 옮기거나 이름을 바꾸지 않습니다.'); return; }
    if (needConnection()) return;
    const cur = folderOf(relPath);
    openForm({
      title: '이름 변경 · 이동',
      html: `
        <label class="label" for="jmos-mv-name">이름</label>
        <input id="jmos-mv-name" name="name" class="input" value="${esc(nameOf(relPath))}" required style="margin:4px 0 10px;" />
        <label class="label" for="jmos-mv-folder">폴더</label>
        <input id="jmos-mv-folder" name="folder" class="input" value="${esc(cur)}" list="jmos-mv-folders" style="margin-top:4px;" />
        <datalist id="jmos-mv-folders">${vaultFolders().map((f) => `<option value="${esc(f)}"></option>`).join('')}</datalist>
        <p style="font-size:12px;color:var(--muted);margin:10px 0 0;">이 노트를 가리키는 링크도 함께 고칩니다. Clippings 원본 안의 링크는 바꾸지 않습니다.</p>
        ${formButtons('적용')}`,
      onOpen: (form) => form.elements.name.select(),
      onSubmit: async (form) => {
        const name = V().cleanNoteTitle(form.elements.name.value);
        const folder = form.elements.folder.value.split('/').map((s) => s.trim()).filter((s) => s && s !== '.' && s !== '..').join('/');
        if (folder.startsWith('.') || folder === 'Clippings' || folder.startsWith('Clippings/')) {
          toast('이 폴더로는 옮길 수 없습니다.');
          return false;
        }
        const next = `${folder ? `${folder}/` : ''}${name}.md`;
        if (next === relPath) return true;
        toast('옮기는 중...');
        const res = await relocateNote(relPath, next);
        V().renderAll();
        toast(`옮겼습니다: ${res.path}${res.linksUpdated ? ` · 링크 ${res.linksUpdated}건 수정` : ''}`);
        return true;
      },
    });
  }

  // ---------- 휴지통 ----------
  async function trashNote(relPath, { confirm = true } = {}) {
    if (isProtected(relPath)) { toast('Clippings 원본은 삭제하지 않습니다.'); return false; }
    if (needConnection()) return false;
    const v = V();
    const note = st().byPath[relPath];
    if (confirm) {
      const back = note && Array.isArray(note.backlinks) ? note.backlinks.length : 0;
      const ok = await v.openConfirmDialog({
        title: '휴지통으로 이동',
        message: `'${nameOf(relPath)}' 노트를 휴지통으로 옮길까요?\n볼트 탐색기의 휴지통에서 되돌릴 수 있습니다.${back ? `\n이 노트를 가리키는 노트가 ${back}개 있습니다.` : ''}`,
        confirmText: '휴지통으로',
        danger: true,
      });
      if (!ok) return false;
    }
    if (hasPendingEdit(relPath)) {
      toast('이 노트에 아직 동기화되지 않은 수정이 있습니다. 먼저 재동기화하세요.');
      return false;
    }
    try {
      await v.ghAtomicCommit(`chore(vault): trash ${relPath}`, async ({ read }) => {
        const src = await read(relPath);
        if (!src) throw new Error(`원격 볼트에서 노트를 찾지 못했습니다: ${relPath}`);
        const stem = `${TRASH}/${relPath.replace(/\.md$/i, '')}`;
        let dest = `${stem}.md`;
        for (let n = 2; await read(dest); n++) dest = `${stem} ${n}.md`;
        return [{ path: dest, sha: src.sha }, { path: relPath, delete: true }];
      });
    } catch (err) {
      toast(`휴지통으로 옮기지 못했습니다: ${err.message}`);
      return false;
    }
    st().historyStack = st().historyStack.filter((p) => p !== relPath);
    if (st().currentNotePath === relPath) {
      st().currentNotePath = st().historyStack.pop() || '8. System/분류하기.md';
      v.syncTabHash();
    }
    v.renderAll();
    toast(`휴지통으로 옮겼습니다: ${nameOf(relPath)}`);
    return true;
  }

  async function listTrash() {
    const v = V();
    const branch = await v.ghGetDefaultBranch();
    const top = await v.ghFetch(`/repos/${st().repo}/contents/?ref=${encodeURIComponent(branch)}`);
    const dir = Array.isArray(top) ? top.find((x) => x.name === TRASH && x.type === 'dir') : null;
    if (!dir) return [];
    const tree = await v.ghFetch(`/repos/${st().repo}/git/trees/${dir.sha}?recursive=1`);
    return (tree.tree || []).filter((x) => x.type === 'blob').map((x) => ({ path: `${TRASH}/${x.path}`, original: x.path, sha: x.sha }));
  }

  async function openTrash() {
    if (needConnection()) return;
    const draw = (items) => {
      openForm({
        title: `휴지통 (${items.length})`,
        html: `
          <div style="display:flex;flex-direction:column;gap:6px;max-height:46vh;overflow:auto;">
            ${items.length ? items.map((x, i) => `
              <div class="jmos-fleeting-row">
                <span style="min-width:0;font-size:12.5px;word-break:break-all;">${esc(x.original)}</span>
                <span style="display:flex;gap:5px;flex-shrink:0;">
                  <button type="button" class="ob-btn ob-btn--xs ob-btn--primary" data-trash-restore="${i}">되돌리기</button>
                  <button type="button" class="ob-btn ob-btn--xs" data-trash-purge="${i}">완전 삭제</button>
                </span>
              </div>`).join('') : '<p style="font-size:13px;color:var(--muted);">비어 있습니다.</p>'}
          </div>
          <div style="display:flex;justify-content:flex-end;margin-top:14px;"><button type="button" class="ob-btn ob-btn--sm" data-form-cancel>닫기</button></div>`,
        onSubmit: () => false,
        onOpen: (form) => {
          form.addEventListener('click', async (e) => {
            const btn = e.target.closest('[data-trash-restore],[data-trash-purge]');
            if (!btn) return;
            const purge = btn.hasAttribute('data-trash-purge');
            const item = items[Number(btn.getAttribute(purge ? 'data-trash-purge' : 'data-trash-restore'))];
            btn.disabled = true;
            try {
              if (purge) await purgeTrash(item);
              else await restoreTrash(item);
              draw(await listTrash());
            } catch (err) {
              btn.disabled = false;
              toast(err.message);
            }
          });
        },
      });
    };
    try {
      toast('휴지통을 불러오는 중...');
      draw(await listTrash());
    } catch (err) {
      toast(`휴지통을 불러오지 못했습니다: ${err.message}`);
    }
  }

  async function restoreTrash(item) {
    let dest = item.original;
    await V().ghAtomicCommit(`chore(vault): restore ${item.original}`, async ({ read }) => {
      const src = await read(item.path);
      if (!src) throw new Error('휴지통에서 노트를 찾지 못했습니다.');
      const stem = item.original.replace(/\.md$/i, '');
      dest = item.original;
      for (let n = 2; await read(dest); n++) dest = `${stem} ${n}.md`;
      return [{ path: dest, content: src.text() }, { path: item.path, delete: true }];
    });
    V().renderAll();
    toast(`되돌렸습니다: ${dest}`);
  }

  async function purgeTrash(item) {
    const ok = window.confirm(`'${item.original}' 을(를) 휴지통에서 지울까요? GitHub 기록에는 남지만 앱에서는 되돌릴 수 없습니다.`);
    if (!ok) return;
    await V().ghAtomicCommit(`chore(vault): purge ${item.path}`, async ({ read }) => ((await read(item.path)) ? [{ path: item.path, delete: true }] : []));
    toast('완전히 삭제했습니다.');
  }

  // ---------- 볼트 사진 ----------
  const imgCache = new Map(); // 경로 -> blob URL (또는 진행 중인 Promise)

  function imageCandidates(spec, fromFolder) {
    const s = spec.replace(/^\.?\//, '');
    if (s.includes('/')) return [s, `${fromFolder}/${s}`];
    return [
      `6. Resources/References/attachments/${s}`,
      `Clippings/Assets/${s}`,
      `${fromFolder ? `${fromFolder}/` : ''}attachments/${s}`,
      `${fromFolder ? `${fromFolder}/` : ''}${s}`,
      `6. Resources/attachments/${s}`,
    ];
  }

  async function loadVaultImage(spec, fromFolder) {
    const v = V();
    const key = `${fromFolder}|${spec}`;
    if (imgCache.has(key)) return imgCache.get(key);
    const job = (async () => {
      const branch = await v.ghGetDefaultBranch();
      for (const p of imageCandidates(spec, fromFolder)) {
        try {
          const meta = await v.ghFetch(`/repos/${st().repo}/contents/${v.encodeRepoPath(p)}?ref=${encodeURIComponent(branch)}`);
          let b64 = meta.encoding === 'base64' ? meta.content : '';
          if (!b64) b64 = (await v.ghFetch(`/repos/${st().repo}/git/blobs/${meta.sha}`)).content;
          const bin = atob(String(b64).replace(/\s+/g, ''));
          const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
          const ext = p.split('.').pop().toLowerCase();
          return URL.createObjectURL(new Blob([bytes], { type: `image/${ext === 'jpg' ? 'jpeg' : ext}` }));
        } catch (err) {
          if (!err || err.status !== 404) throw err;
        }
      }
      return '';
    })();
    imgCache.set(key, job);
    try {
      return await job;
    } catch (err) {
      imgCache.delete(key);
      throw err;
    }
  }

  function rememberImage(fileName, blob) {
    imgCache.set(`6. Resources/References|${fileName}`, Promise.resolve(URL.createObjectURL(blob)));
  }

  function afterRender() {
    const boxes = document.querySelectorAll('[data-vault-img]:not([data-img-state])');
    boxes.forEach((fig) => {
      const spec = fig.getAttribute('data-vault-img');
      const wait = fig.querySelector('.vault-img__wait');
      const label = wait ? wait.textContent : spec;
      if (!st().token) {
        fig.setAttribute('data-img-state', 'locked');
        if (wait) wait.textContent = `${label} — 볼트를 연결하면 표시됩니다`;
        return;
      }
      fig.setAttribute('data-img-state', 'loading');
      loadVaultImage(spec, fig.getAttribute('data-vault-img-from') || '')
        .then((url) => {
          if (!url) throw new Error('파일 없음');
          const img = document.createElement('img');
          img.src = url;
          img.alt = spec.split('/').pop();
          fig.replaceChildren(img);
          fig.setAttribute('data-img-state', 'ready');
        })
        .catch((err) => {
          fig.setAttribute('data-img-state', 'error');
          if (wait) wait.textContent = `${label} — 불러오지 못함 (${err.message.slice(0, 40)})`;
        });
    });
  }

  // 노트 화면의 작업 버튼. 탐색기 화면이 불러 쓴다.
  function renderNoteActions(note) {
    if (st().isPublicReadonly) return '';
    const locked = isProtected(note.path);
    return `
      <button type="button" class="ob-btn ob-btn--xs" data-file-action="new">＋ 새 노트</button>
      ${locked ? '' : `
        <button type="button" class="ob-btn ob-btn--xs" data-file-action="move" data-file-path="${esc(note.path)}">이름·이동</button>
        <button type="button" class="ob-btn ob-btn--xs" data-file-action="trash" data-file-path="${esc(note.path)}">휴지통으로</button>`}
      <button type="button" class="ob-btn ob-btn--xs" data-file-action="open-trash" title="삭제한 노트 보기">🗑</button>`;
  }

  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-file-action]') : null;
    if (!btn) return;
    const p = btn.getAttribute('data-file-path') || '';
    const action = btn.getAttribute('data-file-action');
    if (action === 'new') openNewNoteDialog();
    else if (action === 'move') openMoveDialog(p);
    else if (action === 'trash') trashNote(p);
    else if (action === 'open-trash') openTrash();
  });

  window.JMOS_FILES = {
    NEW_NOTE_TYPES,
    TRASH,
    isProtected,
    needConnection,
    hasPendingEdit,
    openForm,
    formButtons,
    openNewNoteDialog,
    buildFromTemplate,
    openMoveDialog,
    relocateNote,
    relocateNotes,
    rewriteLinks,
    trashNote,
    listTrash,
    openTrash,
    restoreTrash,
    rememberImage,
    renderNoteActions,
    afterRender,
  };
})();
