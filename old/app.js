/* J·MOS // PERSONAL MACRO, ALPHA & LIFE OS (Private GitHub Markdown Vault + Live Macro/Stock Workbench) */
(function () {
  "use strict";

  const REPO_DEFAULT = "exon6/j-mos-vault";
  const SHELL_REPO = "exon6/j-mos";
  const LEGACY_VAULT_REPO = "exon6/obsidian-vault";
  const SYNC_QUEUE_KEY = "jmos_vault_sync_queue_v1";
  const LEGACY_EDITS_KEY = "sigma_web_local_edits_v1";
  // GitHub 커밋 직후 ~ 볼트 인덱스 재생성 전 사이에 새로고침해도 방금 저장한 내용을 보여 주는 표시용 캐시
  const RECENT_WRITES_KEY = "jmos_recent_writes_v1";
  const STORAGE_KEYS = {
    theme: "sigma_web_theme_v2",
    market: "sigma_web_market",
    repo: "sigma_web_repo",
    tokenPlain: "sigma_web_pat",
    tokenEnc: "sigma_web_pat_enc",
    patExpiry: "sigma_web_pat_expiry",
    safeWrite: "sigma_web_safe_write",
  };

  const storedRepo = localStorage.getItem(STORAGE_KEYS.repo);
  if (storedRepo === LEGACY_VAULT_REPO) {
    localStorage.setItem(STORAGE_KEYS.repo, REPO_DEFAULT);
  }

  const state = {
    repo: (storedRepo === LEGACY_VAULT_REPO ? REPO_DEFAULT : storedRepo) || REPO_DEFAULT,
    token: sessionStorage.getItem(STORAGE_KEYS.tokenPlain) || localStorage.getItem(STORAGE_KEYS.tokenPlain) || "",
    patExpiry: localStorage.getItem(STORAGE_KEYS.patExpiry) || "",
    safeWriteMode: localStorage.getItem(STORAGE_KEYS.safeWrite) !== "false",
    cloudVaultEnc: null, // Loaded from ./auth-vault.json if present on GitHub Pages
    mode: "loading", // "local" | "public_readonly" | "github" | "locked"
    isPublicReadonly: false,
    lastAuthError: "",
    generatedAt: "",
    notes: [],
    byPath: {},
    byName: {},
    tickersIndex: {},
    themesIndex: {},
    aliases: {},
    valuations: [],
    macroPulse: null,
    conflicts: [],
    remoteShas: {},
    noteBases: {}, // path -> { sha, raw } : GitHub에서 마지막으로 확인한 원문(충돌 판단 기준)
    defaultBranches: {},
    activeTab: "triage",
    investSubtab: "overview", // overview | macro | alpha | vault_desk
    thoughtFilter: "all",
    investingSubtab: "valuation",
    cockpitTicker: "NVDA",
    hubTicker: "",
    hubTheme: "",
    wikiFilter: "all",
    currentNotePath: "8. System/분류하기.md",
    editingNote: false,
    collapsedFolders: { "7. Template": true },
    historyStack: [],
    selectedClippingFiles: [],
  };

  /* -------------------- Utilities -------------------- */
  const TICKER_CUSTOM_LOGOS = {
    ANT: "https://www.google.com/s2/favicons?domain=anthropic.com&sz=128",
    SPCX: "https://www.google.com/s2/favicons?domain=spacex.com&sz=128",
  };
  const TICKER_FALLBACK_BG = {
    NVDA: "#059669",
    GOOGL: "#4F46E5",
    AVGO: "#DC2626",
    MSFT: "#2563EB",
    MRVL: "#1D4ED8",
    ANT: "#D97706",
    SPCX: "#7C3AED",
  };

  function renderTickerLogoHtml(ticker, opts = {}) {
    const sym = String(ticker || "JM").toUpperCase().replace(/[^A-Z0-9.-]/g, "");
    const sizeCls = opts.sizeClass || "val-logo-tile";
    const url = TICKER_CUSTOM_LOGOS[sym] || `https://assets.parqet.com/logos/symbol/${encodeURIComponent(sym)}?format=svg`;
    const bg = TICKER_FALLBACK_BG[sym] || "#6D28D9";
    const extraAttr = opts.cockpit
      ? ` data-cockpit-ticker="${esc(sym)}" style="cursor:pointer;" title="${esc(sym)} 1화면 볼트 코크핏 열기"`
      : ` title="${esc(sym)}"`;
    return `<span class="brand-logo-tile ${sizeCls}" data-ticker="${esc(sym)}"${extraAttr}><img src="${url}" alt="${esc(sym)} 로고" loading="lazy" onerror="this.parentElement.classList.add('is-fallback')" /><span class="brand-logo-fallback" style="background:${bg};">${esc(sym.slice(0, 4))}</span></span>`;
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function unesc(str) {
    return String(str ?? "").replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&");
  }

  function todayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function daysBetween(dateA, dateB) {
    const a = new Date(String(dateA).slice(0, 10) + "T00:00:00Z");
    const b = new Date(String(dateB).slice(0, 10) + "T00:00:00Z");
    if (isNaN(a) || isNaN(b)) return null;
    return Math.round((a - b) / 86400000);
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.remove("show"), 3400);
  }

  function cleanWikiTarget(val) {
    return String(val ?? "")
      .replace(/^\[\[/, "")
      .replace(/\]\]$/, "")
      .split("|")[0]
      .split("#")[0]
      .trim();
  }

  /* -------------------- WebCrypto AES-256-GCM -------------------- */
  async function deriveKey(password, saltBytes) {
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: saltBytes, iterations: 250000, hash: "SHA-256" },
      keyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  function bytesToB64(bytes) {
    let bin = "";
    const arr = new Uint8Array(bytes);
    for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
    return btoa(bin);
  }

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  async function encryptTokenWithPassword(token, password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(password, salt);
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(token));
    return JSON.stringify({
      v: 1,
      salt: bytesToB64(salt),
      iv: bytesToB64(iv),
      ct: bytesToB64(ct),
    });
  }

  async function decryptTokenWithPassword(payloadJson, password) {
    const data = typeof payloadJson === "string" ? JSON.parse(payloadJson) : payloadJson;
    const salt = b64ToBytes(data.salt);
    const iv = b64ToBytes(data.iv);
    const ct = b64ToBytes(data.ct);
    const key = await deriveKey(password, salt);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct);
    return new TextDecoder().decode(pt);
  }

  /* -------------------- GitHub REST API Helpers -------------------- */
  function encodeRepoPath(relPath) {
    return relPath.split("/").map(encodeURIComponent).join("/");
  }

  function utf8ToB64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function sanitizePatInput(raw) {
    return String(raw || "")
      .replace(/^["'`]+|["'`]+$/g, "")
      .replace(/[\s\u200B-\u200D\uFEFF]+/g, "");
  }

  async function verifyGitHubPat(pat) {
    const clean = sanitizePatInput(pat);
    if (!clean) return { ok: false, status: 0, message: "GitHub PAT 토큰을 입력하십시오." };
    if (/[^\x21-\x7E]/.test(clean)) {
      return { ok: false, status: 0, message: "토큰에 허용되지 않는 특수문자·한글·공백이 포함되어 있습니다." };
    }
    try {
      const res = await fetch("https://api.github.com/user", {
        headers: {
          Authorization: `Bearer ${clean}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        cache: "no-store",
      });
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          message:
            res.status === 401
              ? "입력한 GitHub PAT가 만료되었거나 폐기/오타(401 Bad credentials)입니다. GitHub에서 새 토큰을 발급해 주세요."
              : `GitHub 인증 확인 실패 (${res.status})`,
        };
      }
      return { ok: true, token: clean };
    } catch (err) {
      return { ok: false, status: 0, message: `네트워크 오류로 토큰을 검증하지 못했습니다: ${err.message}` };
    }
  }

  async function ghFetch(apiPath, options = {}) {
    const cleanToken = sanitizePatInput(state.token);
    if (!cleanToken) throw new Error("ERROR — GitHub PAT 토큰이 연결되지 않은 기기입니다.");
    state.token = cleanToken;
    const headers = Object.assign(
      {
        Authorization: `Bearer ${cleanToken}`,
        Accept: options.raw ? "application/vnd.github.raw" : "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      options.headers || {}
    );
    const res = await fetch(`https://api.github.com${apiPath}`, {
      method: options.method || "GET",
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      const err = new Error(`ERROR — GitHub API (${res.status}): ${errText.slice(0, 180)}`);
      err.status = res.status;
      err.body = errText;
      throw err;
    }
    if (Array.isArray(options.expectedStatuses) && !options.expectedStatuses.includes(res.status)) {
      const errText = await res.text().catch(() => "");
      const err = new Error(`ERROR — GitHub API unexpected status (${res.status}): ${errText.slice(0, 180)}`);
      err.status = res.status;
      err.body = errText;
      throw err;
    }
    if (options.raw) return res.text();
    if (res.status === 204) return null;
    return res.json();
  }

  async function ghCheckRepoAccess(targetRepo = state.repo) {
    try {
      const repoInfo = await ghFetch(`/repos/${targetRepo}`);
      const defaultBranch = (repoInfo && repoInfo.default_branch) || "main";
      state.defaultBranches[targetRepo] = defaultBranch;
      return { ok: true, defaultBranch, repoInfo };
    } catch (err) {
      return { ok: false, status: err && err.status ? err.status : 0, error: err };
    }
  }

  async function ghGetDefaultBranch(targetRepo = state.repo) {
    if (state.defaultBranches[targetRepo]) {
      return state.defaultBranches[targetRepo];
    }
    try {
      const repoInfo = await ghFetch(`/repos/${targetRepo}`);
      const branch = (repoInfo && repoInfo.default_branch) || "main";
      state.defaultBranches[targetRepo] = branch;
      return branch;
    } catch (err) {
      if (err && (err.status === 401 || err.status === 403)) {
        throw err;
      }
      return "main";
    }
  }

  async function describeGhError(err, context = {}) {
    const repo = context.repo || state.repo;
    const filePath = context.filePath || "";
    const msg = String(err && err.message ? err.message : err || "Unknown auth error");
    const status = err && err.status ? err.status : 0;

    if (status === 401 || msg.includes("(401)")) {
      return `${msg} [토큰이 만료되었거나 오타가 있습니다]`;
    }
    if (status === 403 || msg.includes("(403)")) {
      return `${msg} [Fine-grained PAT에 Contents: Read and write 권한이 필요합니다]`;
    }
    if (status === 404 || msg.includes("(404)")) {
      const repoCheck = await ghCheckRepoAccess(repo);
      if (!repoCheck.ok) {
        return `${msg} [저장소('${repo}')를 찾을 수 없거나 PAT에 해당 저장소 접근 권한이 없습니다]`;
      }
      const branch = context.branch || repoCheck.defaultBranch || "main";
      if (repo === SHELL_REPO && filePath === ".sigma-sync/vault-index.json") {
        return `${msg} ['${SHELL_REPO}'는 웹 쉘 저장소이므로 볼트 인덱스(${filePath})가 없습니다. AUTH 🔒에서 볼트 저장소를 '${REPO_DEFAULT}'로 변경하거나 [기본값 복원]을 눌러 주세요]`;
      }
      const pathPart = filePath ? ` 경로 '${filePath}'` : " 대상 파일";
      return `${msg} [저장소('${repo}') 연결은 정상이지만 브랜치 '${branch}'에${pathPart}가 존재하지 않습니다]`;
    }
    return msg;
  }

  function b64ToUtf8(b64) {
    const clean = String(b64 || "").replace(/\s+/g, "");
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder("utf-8").decode(bytes);
  }

  async function ghGetBlobByPath(relPath) {
    const branch = await ghGetDefaultBranch(state.repo);
    const parts = relPath.split("/");
    const fileName = parts.pop();
    const dirPath = parts.join("/");
    const listUrl = dirPath
      ? `/repos/${state.repo}/contents/${encodeRepoPath(dirPath)}?ref=${encodeURIComponent(branch)}`
      : `/repos/${state.repo}/contents?ref=${encodeURIComponent(branch)}`;
    const entries = await ghFetch(listUrl);
    if (!Array.isArray(entries)) throw new Error(`ERROR — 경로 목록을 불러올 수 없습니다: ${relPath}`);
    const match = entries.find((item) => item.name === fileName);
    if (!match || !match.sha) throw new Error(`ERROR — 원격 파일을 찾을 수 없습니다: ${relPath}`);
    state.remoteShas[relPath] = match.sha;
    const blob = await ghFetch(`/repos/${state.repo}/git/blobs/${match.sha}`);
    return b64ToUtf8(blob.content || "");
  }

  async function ghGetFileRaw(relPath) {
    const branch = await ghGetDefaultBranch(state.repo);
    try {
      const meta = await ghFetch(`/repos/${state.repo}/contents/${encodeRepoPath(relPath)}?ref=${encodeURIComponent(branch)}`);
      if (meta && meta.sha) state.remoteShas[relPath] = meta.sha;
      if (meta && typeof meta.content === "string" && meta.encoding === "base64") {
        return b64ToUtf8(meta.content);
      }
      if (meta && meta.sha) {
        const blob = await ghFetch(`/repos/${state.repo}/git/blobs/${meta.sha}`);
        return b64ToUtf8(blob.content || "");
      }
    } catch (err) {
      if (String(err.message || "").includes("403") || String(err.message || "").includes("too_large")) {
        return ghGetBlobByPath(relPath);
      }
      throw err;
    }
    return ghFetch(`/repos/${state.repo}/contents/${encodeRepoPath(relPath)}?ref=${encodeURIComponent(branch)}`, { raw: true });
  }

  // GitHub blob sha를 브라우저에서 계산한다. 원격 파일이 이미 같은 내용인지 확인할 때만 쓴다.
  async function gitBlobSha(bytes) {
    try {
      if (typeof crypto === "undefined" || !crypto.subtle) return "";
      const head = new TextEncoder().encode(`blob ${bytes.length}\0`);
      const all = new Uint8Array(head.length + bytes.length);
      all.set(head, 0);
      all.set(bytes, head.length);
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-1", all));
      return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
    } catch (_) {
      return "";
    }
  }

  function conflictCopyPath(relPath) {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = `${todayStr().replace(/-/g, "")}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    return relPath.replace(/(\.[A-Za-z0-9]+)?$/, (ext) => `.conflict-web-${stamp}${ext}`);
  }

  async function ghPutFileBase64(relPath, b64Content, commitMsg, targetRepo = state.repo, opts = {}) {
    const branch = await ghGetDefaultBranch(targetRepo);
    const isVault = targetRepo === state.repo;
    let sha = undefined;
    try {
      const existing = await ghFetch(`/repos/${targetRepo}/contents/${encodeRepoPath(relPath)}?ref=${encodeURIComponent(branch)}`);
      if (existing && existing.sha) sha = existing.sha;
    } catch (err) {
      const isNotFound = (err && err.status === 404) || String(err && err.message ? err.message : "").includes("(404)");
      if (!isNotFound) {
        throw err;
      }
      // 404: 신규 파일이므로 sha 없이 PUT 생성
    }
    if (opts.createOnly && sha) {
      const err = new Error(`ERROR — 같은 이름의 파일이 이미 있습니다: ${relPath}`);
      err.code = "EXISTS";
      throw err;
    }
    // baseSha: 편집을 시작할 때 확인한 원격 버전. 없으면 이 탭에서 마지막으로 본 버전을 기준으로 삼는다.
    const knownSha = opts.baseSha || (isVault ? state.remoteShas[relPath] : "");
    if (knownSha && sha && knownSha !== sha) {
      const mine = await gitBlobSha(b64ToBytes(b64Content));
      if (mine && mine === sha) {
        // 이전 저장이 실제로는 성공했던 경우(응답만 유실) — 원격이 이미 같은 내용이다.
        if (isVault) state.remoteShas[relPath] = sha;
        return { alreadySaved: true, content: { sha } };
      }
      const choice = await openChoiceDialog({
        title: "다른 기기에서 먼저 저장됨",
        message: `'${relPath}' 파일이 다른 기기(모바일/PC)나 자동 동기화로 바뀌었습니다.\n내 버전을 사본으로 남기면 두 내용이 모두 보존됩니다.`,
        choices: [
          { id: "copy", label: "내 버전을 사본으로 저장", primary: true },
          { id: "force", label: "덮어쓰기", danger: true },
          { id: "", label: "취소" },
        ],
      });
      if (choice === "copy") {
        const copyPath = conflictCopyPath(relPath);
        const res = await ghPutFileBase64(copyPath, b64Content, `docs(vault): keep web copy of ${relPath}`, targetRepo, { createOnly: true });
        delete state.remoteShas[relPath];
        delete state.noteBases[relPath];
        return { ...res, savedAsCopy: copyPath };
      }
      if (choice !== "force") {
        const err = new Error("CANCELLED — 원격 변경 감지(최신본 확인 후 다시 저장)");
        err.code = "CONFLICT";
        throw err;
      }
    }
    const putBody = {
      message: commitMsg,
      content: b64Content,
      branch,
    };
    if (sha) putBody.sha = sha;
    const res = await ghFetch(`/repos/${targetRepo}/contents/${encodeRepoPath(relPath)}`, {
      method: "PUT",
      expectedStatuses: [200, 201],
      body: putBody,
    });
    if (isVault && res && res.content && res.content.sha) {
      state.remoteShas[relPath] = res.content.sha;
    }
    return res;
  }

  async function ghPutFile(relPath, contentStr, commitMsg, targetRepo = state.repo, opts = {}) {
    const res = await ghPutFileBase64(relPath, utf8ToB64(contentStr), commitMsg, targetRepo, opts);
    if (targetRepo === state.repo && res) {
      const savedPath = res.savedAsCopy || relPath;
      const sha = res.content && res.content.sha;
      if (sha) state.noteBases[savedPath] = { sha, raw: contentStr };
      if (/\.md$/i.test(savedPath)) recordRecentWrite(savedPath, contentStr);
    }
    return res;
  }

  /* -------------------- Atomic multi-file commit (이동·이름 변경·삭제·사진 첨부) --------------------
     build({ read, headSha })가 최신 커밋 기준으로 바꿀 파일 목록을 돌려주면 한 번의 커밋으로 반영한다.
     그 사이 원격이 바뀌면 fast-forward가 거부되므로, 최신 상태를 다시 읽고 처음부터 계산한다. */
  async function ghAtomicCommit(message, build) {
    const repo = state.repo;
    const branch = await ghGetDefaultBranch(repo);
    const refPath = `/repos/${repo}/git/refs/heads/${encodeRepoPath(branch)}`;
    let lastErr = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const ref = await ghFetch(`/repos/${repo}/git/ref/heads/${encodeRepoPath(branch)}`);
      const headSha = ref.object.sha;
      const commit = await ghFetch(`/repos/${repo}/git/commits/${headSha}`);
      const read = async (relPath) => {
        try {
          const meta = await ghFetch(`/repos/${repo}/contents/${encodeRepoPath(relPath)}?ref=${headSha}`);
          if (!meta || !meta.sha || Array.isArray(meta)) return null;
          let b64 = meta.encoding === "base64" ? meta.content : "";
          if (!b64 && meta.size) b64 = (await ghFetch(`/repos/${repo}/git/blobs/${meta.sha}`)).content;
          return { sha: meta.sha, text: () => b64ToUtf8(b64 || "") };
        } catch (err) {
          if (err && err.status === 404) return null;
          throw err;
        }
      };
      const changes = await build({ read, headSha });
      if (!changes || !changes.length) return { changed: false, changes: [] };
      const tree = [];
      for (const c of changes) {
        if (c.delete) {
          tree.push({ path: c.path, mode: "100644", type: "blob", sha: null });
        } else if (c.sha) {
          tree.push({ path: c.path, mode: "100644", type: "blob", sha: c.sha });
        } else if (typeof c.base64 === "string") {
          const blob = await ghFetch(`/repos/${repo}/git/blobs`, { method: "POST", body: { content: c.base64, encoding: "base64" } });
          tree.push({ path: c.path, mode: "100644", type: "blob", sha: blob.sha });
        } else {
          tree.push({ path: c.path, mode: "100644", type: "blob", content: c.content });
        }
      }
      const newTree = await ghFetch(`/repos/${repo}/git/trees`, { method: "POST", body: { base_tree: commit.tree.sha, tree } });
      const newCommit = await ghFetch(`/repos/${repo}/git/commits`, {
        method: "POST",
        body: { message, tree: newTree.sha, parents: [headSha] },
      });
      try {
        await ghFetch(refPath, { method: "PATCH", body: { sha: newCommit.sha, force: false } });
      } catch (err) {
        if (err && (err.status === 422 || err.status === 409)) {
          lastErr = err;
          continue;
        }
        throw err;
      }
      for (const c of changes) {
        delete state.remoteShas[c.path];
        delete state.noteBases[c.path];
        if (!/\.md$/i.test(c.path) || c.path.startsWith(".")) continue;
        if (c.delete) {
          removeNoteFromMemory(c.path);
          recordRecentWrite(c.path, null);
          removeFromSyncQueueLS(c.path);
        } else if (typeof c.content === "string") {
          upsertNoteInMemory(c.path, c.content, false);
          recordRecentWrite(c.path, c.content);
          removeFromSyncQueueLS(c.path);
        }
      }
      return { changed: true, commitSha: newCommit.sha, changes };
    }
    throw lastErr || new Error("ERROR — 원격이 계속 바뀌어 저장하지 못했습니다. 잠시 후 다시 시도하세요.");
  }

  async function ghTriggerWorkflow(workflowFile, inputs = {}) {
    const branch = await ghGetDefaultBranch(state.repo);
    return ghFetch(`/repos/${state.repo}/actions/workflows/${workflowFile}/dispatches`, {
      method: "POST",
      body: { ref: branch, inputs },
    });
  }

  /* -------------------- Frontmatter & Index Management -------------------- */
  function parseFrontmatterJS(rawText) {
    const m = String(rawText).match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
    if (!m) return { props: {}, body: rawText };
    const yaml = m[1];
    const body = m[2];
    const props = {};
    let curKey = null;
    for (const line of yaml.split(/\r?\n/)) {
      if (!line.trim() || line.trim().startsWith("#")) continue;
      const listM = line.match(/^\s*-\s+(.*)$/);
      if (listM && curKey) {
        if (!Array.isArray(props[curKey])) props[curKey] = [];
        props[curKey].push(parseScalarJS(listM[1]));
        continue;
      }
      const kvM = line.match(/^([A-Za-z0-9_\-\uac00-\ud7a3]+)\s*:\s*(.*)$/);
      if (kvM) {
        curKey = kvM[1];
        const rest = kvM[2].trim();
        props[curKey] = rest === "[]" ? [] : parseScalarJS(rest);
      }
    }
    return { props, body };
  }

  function parseScalarJS(v) {
    const s = String(v ?? "").trim();
    if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
      // 따옴표로 감싼 값은 문자열이다. "2026"이 숫자로 바뀌거나 \" 가 저장할 때마다 늘어나지 않게 한다.
      return s.slice(1, -1).replace(/\\(["\\/nrt])/g, (_, c) => ({ n: "\n", r: "\r", t: "\t" })[c] || c);
    }
    if (s.length >= 2 && s.startsWith("'") && s.endsWith("'")) {
      return s.slice(1, -1).replace(/''/g, "'");
    }
    if (s.startsWith("[") && s.endsWith("]") && !s.startsWith("[[")) {
      return splitInlineList(s.slice(1, -1)).map(parseScalarJS);
    }
    const low = s.toLowerCase();
    if (low === "true") return true;
    if (low === "false") return false;
    if (s === "~" || low === "null") return "";
    if (/^-?(0|[1-9]\d*)$/.test(s) && Number.isSafeInteger(Number(s))) return parseInt(s, 10);
    if (/^-?\d+\.\d+$/.test(s)) return parseFloat(s);
    return s;
  }

  function splitInlineList(inner) {
    const out = [];
    let cur = "";
    let quote = "";
    for (const ch of inner) {
      if (quote) {
        cur += ch;
        if (ch === quote) quote = "";
      } else if (ch === '"' || ch === "'") {
        quote = ch;
        cur += ch;
      } else if (ch === ",") {
        if (cur.trim()) out.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) out.push(cur);
    return out;
  }

  function yamlScalar(val) {
    if (typeof val === "boolean" || typeof val === "number") return String(val);
    const str = String(val ?? "");
    if (!str) return "";
    const risky =
      /[\n\r\t]/.test(str) ||
      str !== str.trim() ||
      str.includes("[[") ||
      /: |:$| #/.test(str) ||
      /^[\[\]{}#&*!|>'"%@`,?-]/.test(str) ||
      /^(true|false|null|~|yes|no|on|off)$/i.test(str) ||
      /^[-+]?(\d[\d_]*)?\.?\d+(e[-+]?\d+)?$/i.test(str);
    if (!risky) return str;
    return `"${str.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r/g, "\\r").replace(/\n/g, "\\n").replace(/\t/g, "\\t")}"`;
  }

  function yamlEntryLines(key, val) {
    if (Array.isArray(val)) {
      if (!val.length) return [`${key}: []`];
      return [`${key}:`, ...val.map((item) => `  - ${yamlScalar(item)}`)];
    }
    const scalar = yamlScalar(val);
    return [scalar ? `${key}: ${scalar}` : `${key}:`];
  }

  function serializeFrontmatterJS(props, body) {
    const keys = Object.keys(props).filter((k) => props[k] !== undefined);
    if (!keys.length) return body;
    const lines = ["---"];
    for (const k of keys) lines.push(...yamlEntryLines(k, props[k]));
    lines.push("---");
    return lines.join("\n") + "\n" + body;
  }

  // 바뀐 속성만 고친다. 나머지 줄(주석, 따옴표, 순서)과 본문은 바이트 그대로 둔다. 값이 undefined면 그 속성을 지운다.
  function patchFrontmatterRaw(rawText, patch) {
    const raw = String(rawText ?? "");
    const m = raw.match(/^---(\r?\n)([\s\S]*?)\r?\n---(?=\r?\n|$)/);
    if (!m) {
      const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
      return Object.keys(clean).length ? serializeFrontmatterJS(clean, raw) : raw;
    }
    const eol = m[1];
    const lines = m[2].split(/\r?\n/);
    for (const [key, val] of Object.entries(patch)) {
      const start = lines.findIndex((l) => l.startsWith(`${key}:`) || new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s+:`).test(l));
      const next = val === undefined ? [] : yamlEntryLines(key, val);
      if (start < 0) {
        lines.push(...next);
        continue;
      }
      let end = start + 1;
      while (end < lines.length && /^(\s+\S|\s*-\s)/.test(lines[end])) end++;
      lines.splice(start, end - start, ...next);
    }
    return `---${eol}${lines.join(eol)}${eol}---${raw.slice(m[0].length)}`;
  }

  const DEFAULT_ALIASES = {
    NVDA: ["엔비디아", "nvidia", "젠슨황", "블랙웰", "blackwell", "베라루빈", "vera rubin", "cuda"],
    AVGO: ["브로드컴", "broadcom", "혹탄", "xpu", "asic", "vmware", "tomahawk"],
    MRVL: ["마벨", "marvell", "광트랜시버", "dsp", "lumentum"],
    GOOGL: ["알파벳", "구글", "alphabet", "google", "제미나이", "gemini", "tpu"],
    ANT: ["앤트로픽", "anthropic", "클로드", "claude"],
    SPCX: ["스페이스엑스", "스페이스x", "spacex", "스타링크", "starlink", "일론머스크"],
    MSFT: ["마이크로소프트", "마소", "microsoft", "azure", "애저"],
    TSM: ["tsmc", "티에스엠씨", "대만반도체", "파운드리", "cowos"],
    AMD: ["에이엠디", "리사수", "mi300", "mi350"],
    ASML: ["에이에스엠엘", "euv", "노광장비"],
    AMZN: ["아마존", "amazon", "aws", "trainium"],
    META: ["메타", "meta", "라마", "llama", "mtia"],
    ORCL: ["오라클", "oracle", "oci"],
    CRWV: ["코어위브", "coreweave", "네오클라우드"],
    AAPL: ["애플", "apple", "아이폰"],
    TSLA: ["테슬라", "tesla", "fsd", "옵티머스"],
    PLTR: ["팔란티어", "palantir", "aip"],
    MU: ["마이크론", "micron", "hbm"],
    MACRO: ["매크로", "거시", "거시경제", "금리", "연준", "fed", "cpi", "pce", "hy oas", "신용", "스프레드"],
    VALUATION: ["밸류에이션", "가치평가", "다모다란", "damodaran", "dcf", "fcff", "wacc", "erp", "안전마진", "mos"],
  };

  function expandSearchTerms(rawQuery) {
    const q = String(rawQuery || "").trim().toLowerCase();
    if (!q) return [];
    const terms = new Set([q]);
    const map = Object.keys(state.aliases || {}).length ? state.aliases : DEFAULT_ALIASES;
    for (const [key, list] of Object.entries(map)) {
      const lowKey = key.toLowerCase();
      const all = [lowKey, ...(Array.isArray(list) ? list.map((x) => String(x).toLowerCase()) : [])];
      if (all.some((token) => token.includes(q) || (token.length >= 2 && q.includes(token)))) {
        terms.add(lowKey);
        for (const t of all.slice(0, 7)) terms.add(t);
      }
    }
    return Array.from(terms);
  }

  function indexNotes(data) {
    state.remoteShas = {};
    state.noteBases = {};
    state.generatedAt = data.generated_at || "";
    state.notes = data.notes || [];
    state.tickersIndex = data.tickers_index || {};
    state.themesIndex = data.themes_index || {};
    state.aliases = data.aliases && typeof data.aliases === "object" ? data.aliases : DEFAULT_ALIASES;
    state.valuations = Array.isArray(data.valuations) ? data.valuations : [];
    state.macroPulse = data.macro_pulse || null;
    state.conflicts = data.conflicts || [];
    state.byPath = {};
    state.byName = {};
    for (const n of state.notes) {
      state.byPath[n.path] = n;
      setNoteByName(n);
    }
    applyRecentWrites();
    applyLocalEditsFromStorage();
  }

  function setNoteByName(note) {
    const cur = state.byName[note.name];
    if (!cur || cur.path === note.path || note.top_folder !== "Clippings") state.byName[note.name] = note;
  }

  /* 방금 커밋한 내용의 표시용 캐시. 원본은 GitHub이며, 인덱스가 다시 만들어지면 항목을 버린다. */
  function readRecentWrites() {
    try {
      const parsed = JSON.parse(localStorage.getItem(RECENT_WRITES_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function recordRecentWrite(relPath, content) {
    if (relPath.startsWith(".")) return;
    let list = readRecentWrites().filter((x) => x && x.path !== relPath);
    list.push({ path: relPath, content, at: new Date().toISOString() });
    list = list.slice(-60);
    while (list.length) {
      try {
        localStorage.setItem(RECENT_WRITES_KEY, JSON.stringify(list));
        return;
      } catch (_) {
        list = list.slice(Math.ceil(list.length / 2)); // 저장 공간이 부족하면 오래된 것부터 버린다
      }
    }
    localStorage.removeItem(RECENT_WRITES_KEY);
  }

  function applyRecentWrites() {
    const list = readRecentWrites();
    if (!list.length) return;
    // 인덱스 작업이 조금 앞선 커밋을 읽었을 수 있어 3분 여유를 둔다
    const builtAt = Date.parse(state.generatedAt || "") || 0;
    const keep = list.filter((x) => x && x.path && (Date.parse(x.at) || 0) + 180000 > builtAt);
    for (const x of keep) {
      if (x.content === null) removeNoteFromMemory(x.path);
      else if (typeof x.content === "string") upsertNoteInMemory(x.path, x.content, false);
    }
    if (keep.length !== list.length) {
      try {
        localStorage.setItem(RECENT_WRITES_KEY, JSON.stringify(keep));
      } catch (_) {}
    }
  }

  function readSyncQueueLS() {
    try {
      const raw = localStorage.getItem(SYNC_QUEUE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  // 저장에 실패하면(브라우저 저장 공간 부족 등) false. 호출한 쪽이 사용자에게 알려야 한다.
  function writeSyncQueueLS(list) {
    try {
      localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(list));
    } catch (_) {
      return false;
    }
    if (window.JMOS && typeof window.JMOS.reloadSyncQueueFromStorage === "function") {
      window.JMOS.reloadSyncQueueFromStorage();
    }
    return true;
  }

  function migrateLegacyLocalEditsToQueue() {
    try {
      const raw = localStorage.getItem(LEGACY_EDITS_KEY);
      if (!raw) return;
      const map = JSON.parse(raw);
      if (map && typeof map === "object") {
        const queue = readSyncQueueLS();
        let changed = false;
        for (const [relPath, mdText] of Object.entries(map)) {
          if (typeof mdText === "string" && !queue.some((x) => x.path === relPath)) {
            queue.push({
              path: relPath,
              content: mdText,
              msg: `chore(sync): migrated local edit ${relPath}`,
              at: todayStr(),
            });
            changed = true;
          }
        }
        // 대기열에 안전하게 옮긴 뒤에만 예전 키를 지운다
        if (changed && !writeSyncQueueLS(queue)) return;
      }
      localStorage.removeItem(LEGACY_EDITS_KEY);
    } catch (_) {}
  }

  function applyLocalEditsFromStorage() {
    migrateLegacyLocalEditsToQueue();
    const queue = readSyncQueueLS();
    for (const item of queue) {
      if (item && item.path && typeof item.content === "string") {
        upsertNoteInMemory(item.path, item.content, false);
      }
    }
  }

  function saveLocalEditToStorage(relPath, rawMarkdown, commitMsg = "", baseSha = "") {
    const queue = readSyncQueueLS();
    const idx = queue.findIndex((x) => x.path === relPath);
    const d = new Date();
    const entry = {
      path: relPath,
      content: rawMarkdown,
      msg: commitMsg || `docs(vault): update ${relPath} via J·MOS`,
      at: `${todayStr()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`,
    };
    // 선택 필드: 편집을 시작한 원격 버전. 재동기화할 때 그 사이 바뀌었는지 판단한다. 없는 예전 항목도 그대로 처리된다.
    const base = (idx >= 0 && queue[idx].baseSha) || baseSha;
    if (base) entry.baseSha = base;
    if (idx >= 0) queue[idx] = entry;
    else queue.push(entry);
    return writeSyncQueueLS(queue);
  }

  function removeFromSyncQueueLS(relPath) {
    const queue = readSyncQueueLS();
    const next = queue.filter((x) => x.path !== relPath);
    if (next.length !== queue.length) {
      writeSyncQueueLS(next);
    }
  }

  /* 노트 전체 저장. opts.baseSha: 편집 시작 시점의 원격 버전, opts.createOnly: 새 파일만 허용(덮어쓰기 금지) */
  async function saveNoteToVaultOrQueue(relPath, rawMarkdown, commitMsg, opts = {}) {
    const known = state.byPath[relPath];
    if (known && known.truncated && !opts.isFullText) {
      // 미리보기만 있는 노트를 저장하면 뒷부분이 사라진다
      return { synced: false, queued: false, error: new Error("ERROR — 본문 일부만 불러온 노트라 저장하지 않았습니다. 전체 본문을 연 뒤 다시 저장하세요.") };
    }
    const pendingItem = pendingQueueItem(relPath);
    let base = opts.createOnly ? "" : opts.baseSha || (pendingItem && pendingItem.baseSha) || (state.noteBases[relPath] && state.noteBases[relPath].sha) || "";
    const queueIt = (error) => {
      upsertNoteInMemory(relPath, rawMarkdown, false);
      const queued = saveLocalEditToStorage(relPath, rawMarkdown, commitMsg, base);
      if (queued) return { synced: false, queued: true, error };
      return { synced: false, queued: false, error: new Error("ERROR — 브라우저 저장 공간이 부족해 보관하지 못했습니다. 내용을 복사해 두고 대기열을 먼저 동기화하세요.") };
    };
    if (!state.token) return queueIt();
    try {
      if (!base && known && !pendingItem && !opts.createOnly) {
        // 인덱스에서 읽은 내용을 고친 저장. 그 본문이 지금 원격과 같을 때만 그대로 저장하고, 다르면 충돌로 다룬다.
        try {
          const remoteRaw = await ghGetFileRaw(relPath);
          const same = parseFrontmatterJS(remoteRaw).body.trim() === String(known.body || "").trim();
          base = same ? state.remoteShas[relPath] || "" : "unknown-base";
        } catch (err) {
          if (!err || err.status !== 404) throw err;
        }
      }
      const res = await ghPutFile(relPath, rawMarkdown, commitMsg, state.repo, { baseSha: base, createOnly: opts.createOnly });
      if (res && res.savedAsCopy) {
        upsertNoteInMemory(res.savedAsCopy, rawMarkdown, false);
        removeFromSyncQueueLS(relPath);
        await refreshNoteFromGitHub(relPath).catch(() => {});
        return { synced: true, savedAsCopy: res.savedAsCopy };
      }
      upsertNoteInMemory(relPath, rawMarkdown, false);
      removeFromSyncQueueLS(relPath);
      return { synced: true };
    } catch (err) {
      if (err && err.code === "EXISTS") return { synced: false, queued: false, error: err };
      return queueIt(err);
    }
  }

  function describeSaveResult(res, okMsg) {
    if (!res) return "ERROR — 저장 결과를 확인하지 못했습니다.";
    if (res.savedAsCopy) return `내 버전을 사본으로 저장했습니다: ${res.savedAsCopy}`;
    if (res.synced) return okMsg;
    if (res.queued) {
      return res.error ? `로컬 대기열에 저장됨 (GitHub 재시도 대기): ${res.error.message}` : `${okMsg} (로컬 대기열)`;
    }
    return res.error ? res.error.message : "ERROR — 저장하지 못했습니다.";
  }

  function pendingQueueItem(relPath) {
    return readSyncQueueLS().find((x) => x && x.path === relPath && typeof x.content === "string") || null;
  }

  // GitHub 최신 원문을 읽어 메모리와 충돌 기준을 갱신한다. 대기열에 내 수정본이 있으면 그것을 우선 보여 준다.
  async function refreshNoteFromGitHub(relPath) {
    const raw = await ghGetFileRaw(relPath);
    state.noteBases[relPath] = { sha: state.remoteShas[relPath] || "", raw };
    const pending = pendingQueueItem(relPath);
    upsertNoteInMemory(relPath, pending ? pending.content : raw, false);
    return { raw, pending };
  }

  // 편집기에 올릴 원문. 연결돼 있으면 항상 최신본을 받아, 오래된 인덱스 위에서 편집하지 않게 한다.
  async function loadNoteForEdit(relPath) {
    const note = state.byPath[relPath];
    if (state.token) {
      try {
        const { raw, pending } = await refreshNoteFromGitHub(relPath);
        return { raw: pending ? pending.content : raw, baseSha: (pending && pending.baseSha) || state.remoteShas[relPath] || "", fresh: true };
      } catch (err) {
        const pending = pendingQueueItem(relPath);
        if (pending) return { raw: pending.content, baseSha: pending.baseSha || "", fresh: false };
        if (!note || note.truncated) throw err;
        return { raw: serializeFrontmatterJS(note.props, note.body), baseSha: "", fresh: false, error: err };
      }
    }
    if (!note || note.truncated) throw new Error("ERROR — 본문 일부만 있는 노트입니다. 볼트를 연결하면 전체를 편집할 수 있습니다.");
    const pending = pendingQueueItem(relPath);
    return { raw: pending ? pending.content : serializeFrontmatterJS(note.props, note.body), baseSha: (pending && pending.baseSha) || "", fresh: false };
  }

  /* 체크·분류·점검일처럼 속성 몇 개만 바꾸는 저장. 최신 원문을 받아 그 속성만 고치므로
     오래된 인덱스나 잘린 본문이 원격을 덮어쓸 수 없다. editBody(body)로 본문 일부도 함께 바꿀 수 있다. */
  async function patchNoteProps(relPath, patch, commitMsg, editBody) {
    const apply = (raw) => {
      let next = patchFrontmatterRaw(raw, patch);
      if (editBody) {
        const m = next.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/);
        const head = m ? m[0] : "";
        next = head + editBody(next.slice(head.length));
      }
      return next;
    };
    for (let attempt = 0; attempt < 3; attempt++) {
      let base;
      try {
        base = await loadNoteForEdit(relPath);
      } catch (err) {
        return { synced: false, queued: false, error: err };
      }
      const next = apply(base.raw);
      if (base.fresh && next === base.raw && !pendingQueueItem(relPath)) return { synced: true, unchanged: true };
      if (!base.fresh || !state.token) {
        return saveNoteToVaultOrQueue(relPath, next, commitMsg, { baseSha: base.baseSha, isFullText: true });
      }
      try {
        await ghPutFile(relPath, next, commitMsg, state.repo, { baseSha: base.baseSha });
        upsertNoteInMemory(relPath, next, false);
        removeFromSyncQueueLS(relPath);
        return { synced: true };
      } catch (err) {
        // 읽고 쓰는 사이 다른 기기가 먼저 저장했다면 최신본에 다시 적용한다
        if (err && err.status === 409 && attempt < 2) continue;
        upsertNoteInMemory(relPath, next, false);
        const queued = saveLocalEditToStorage(relPath, next, commitMsg, base.baseSha);
        return { synced: false, queued, error: err };
      }
    }
    return { synced: false, queued: false, error: new Error("ERROR — 저장하지 못했습니다.") };
  }

  function openChoiceDialog({ title = "선택", message = "", choices = [] } = {}) {
    const modal = document.getElementById("jmos-dialog-modal");
    const titleEl = document.getElementById("jmos-dialog-title");
    const bodyEl = document.getElementById("jmos-dialog-body");
    if (!modal || !titleEl || !bodyEl) {
      const danger = choices.find((c) => c.danger);
      const yes = typeof window.confirm === "function" ? window.confirm(message) : false;
      return Promise.resolve(yes && danger ? danger.id : "");
    }
    return new Promise((resolve) => {
      titleEl.textContent = title;
      bodyEl.innerHTML = `
        <div style="font-size:13.5px;line-height:1.55;white-space:pre-wrap;margin-bottom:16px;">${esc(message)}</div>
        <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;">
          ${choices
            .map((c, i) => `<button type="button" class="ob-btn ob-btn--sm ${c.primary ? "ob-btn--primary" : ""}" data-choice-idx="${i}" ${c.danger ? 'style="color:#dc2626;border-color:#dc2626;"' : ""}>${esc(c.label)}</button>`)
            .join("")}
        </div>`;
      const closeBtn = document.getElementById("jmos-dlg-close");
      const finish = (val) => {
        modal.classList.remove("open");
        document.removeEventListener("keydown", onKey);
        bodyEl.removeEventListener("click", onPick);
        closeBtn?.removeEventListener("click", onClose);
        resolve(val);
      };
      const onKey = (e) => {
        if (e.key === "Escape") finish("");
      };
      const onClose = () => finish("");
      const onPick = (e) => {
        const btn = e.target.closest("[data-choice-idx]");
        if (btn) finish(choices[Number(btn.getAttribute("data-choice-idx"))].id);
      };
      document.addEventListener("keydown", onKey);
      bodyEl.addEventListener("click", onPick);
      closeBtn?.addEventListener("click", onClose);
      modal.classList.add("open");
      bodyEl.querySelector("[data-choice-idx]")?.focus();
    });
  }

  /* 데일리 노트: 볼트의 템플릿으로 만들고, 있으면 해당 속성만 고친다 */
  function buildDailyNote(dateStr) {
    const tpl = state.byPath["7. Template/Daily Note.md"];
    if (tpl && !tpl.truncated && tpl.props.journal === "데일리") {
      const fill = (v) => (typeof v === "string" ? v.replace(/\{\{date(?::[^}]*)?\}\}/g, dateStr) : v);
      const props = Object.fromEntries(Object.entries(tpl.props).map(([k, v]) => [k, fill(v)]));
      return serializeFrontmatterJS({ ...props, date: dateStr }, fill(tpl.body));
    }
    return serializeFrontmatterJS(
      {
        entity: "저널",
        journal: "데일리",
        date: dateStr,
        tags: ["daily"],
        one_thing: "",
        learned: "",
        win: "",
        miss: "",
        tomorrow: "",
        energy: "",
        habit_운동: false,
        habit_저녁금식: false,
        habit_공부: false,
      },
      "## 오늘 할 일\n![[context.base#이날 할 일]]\n\n## 메모\n\n\n## 오늘 배운 것\n\n\n## 회고\n"
    );
  }

  async function saveDailyFields(dateStr, fields) {
    const relPath = `1. Daily Note/${dateStr}.md`;
    const msg = `docs(daily): update ${dateStr} via J·MOS`;
    if (!state.byPath[relPath]) {
      const raw = patchFrontmatterRaw(buildDailyNote(dateStr), fields);
      const res = await saveNoteToVaultOrQueue(relPath, raw, msg, { createOnly: true });
      // 다른 기기가 방금 만든 노트라면 아래에서 속성만 고친다
      if (!(res.error && res.error.code === "EXISTS")) return { ...res, path: relPath };
    }
    return { ...(await patchNoteProps(relPath, fields, msg)), path: relPath };
  }

  /* MD 클리핑 보관. 원본 바이트 그대로, 이미 있는 이름은 덮어쓰지 않는다. 연결 전이면 대기열에 보관한다. */
  async function saveClippingFiles(files) {
    const saved = [];
    const failed = [];
    for (const file of files) {
      try {
        if (!/\.(md|markdown|txt)$/i.test(file.name)) throw new Error("MD 파일만 올릴 수 있습니다");
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (!bytes.length) throw new Error("빈 파일");
        if (bytes.length > 2 * 1024 * 1024) throw new Error("2MB 초과");
        let text;
        try {
          text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
        } catch (_) {
          throw new Error("UTF-8 텍스트가 아님");
        }
        if (text.includes("\u0000")) throw new Error("텍스트 파일이 아님");
        const base = `Clippings/${cleanNoteTitle(file.name.replace(/\.(md|markdown|txt)$/i, ""))}.md`;
        const same = state.byPath[base];
        if (same && !same.truncated && same.body.trim() === parseFrontmatterJS(text).body.trim()) {
          saved.push({ name: file.name, path: base, duplicate: true });
          continue;
        }
        const res = await createNote(base, text, `feat(clippings): upload ${file.name} via J·MOS`);
        if (!res.synced && !res.queued) throw res.error || new Error("저장 실패");
        saved.push({ name: file.name, path: res.path, queued: !res.synced });
      } catch (err) {
        failed.push({ name: file.name, reason: String((err && err.message) || err) });
      }
    }
    return { saved, failed };
  }

  function openConfirmDialog({ title = "확인", message = "", confirmText = "확인", cancelText = "취소", danger = false } = {}) {
    const modal = document.getElementById("jmos-dialog-modal");
    const titleEl = document.getElementById("jmos-dialog-title");
    const bodyEl = document.getElementById("jmos-dialog-body");
    if (!modal || !titleEl || !bodyEl) {
      return Promise.resolve(typeof window.confirm === "function" ? window.confirm(message) : true);
    }
    return new Promise((resolve) => {
      titleEl.textContent = title;
      bodyEl.innerHTML = `
        <div style="font-size:13.5px;line-height:1.55;white-space:pre-wrap;margin-bottom:16px;">${esc(message)}</div>
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="ob-btn ob-btn--sm" id="jmos-dlg-cancel">${esc(cancelText)}</button>
          <button type="button" class="ob-btn ob-btn--sm ${danger ? "" : "ob-btn--primary"}" id="jmos-dlg-ok" style="${danger ? "background:#dc2626;color:#fff;border-color:#dc2626;" : ""}">${esc(confirmText)}</button>
        </div>
      `;
      const finish = (val) => {
        modal.classList.remove("open");
        document.removeEventListener("keydown", onKey);
        resolve(val);
      };
      const onKey = (e) => {
        if (e.key === "Escape") finish(false);
        else if (e.key === "Enter") finish(true);
      };
      document.addEventListener("keydown", onKey);
      document.getElementById("jmos-dlg-cancel")?.addEventListener("click", () => finish(false), { once: true });
      document.getElementById("jmos-dlg-ok")?.addEventListener("click", () => finish(true), { once: true });
      document.getElementById("jmos-dlg-close")?.addEventListener("click", () => finish(false), { once: true });
      modal.classList.add("open");
      document.getElementById("jmos-dlg-ok")?.focus();
    });
  }

  function openPromptDialog({ title = "입력", message = "", placeholder = "", defaultValue = "", confirmText = "확인", cancelText = "취소" } = {}) {
    const modal = document.getElementById("jmos-dialog-modal");
    const titleEl = document.getElementById("jmos-dialog-title");
    const bodyEl = document.getElementById("jmos-dialog-body");
    if (!modal || !titleEl || !bodyEl) {
      return Promise.resolve(typeof window.prompt === "function" ? window.prompt(message, defaultValue) : defaultValue);
    }
    return new Promise((resolve) => {
      titleEl.textContent = title;
      bodyEl.innerHTML = `
        ${message ? `<div style="font-size:13px;line-height:1.5;margin-bottom:10px;">${esc(message)}</div>` : ""}
        <input type="text" id="jmos-dlg-input" class="input" placeholder="${esc(placeholder)}" value="${esc(defaultValue)}" style="margin-bottom:14px;" />
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="ob-btn ob-btn--sm" id="jmos-dlg-cancel">${esc(cancelText)}</button>
          <button type="button" class="ob-btn ob-btn--sm ob-btn--primary" id="jmos-dlg-ok">${esc(confirmText)}</button>
        </div>
      `;
      const inputEl = document.getElementById("jmos-dlg-input");
      const finish = (val) => {
        modal.classList.remove("open");
        document.removeEventListener("keydown", onKey);
        resolve(val);
      };
      const onKey = (e) => {
        if (e.key === "Escape") finish(null);
        else if (e.key === "Enter") finish(inputEl ? inputEl.value : "");
      };
      document.addEventListener("keydown", onKey);
      document.getElementById("jmos-dlg-cancel")?.addEventListener("click", () => finish(null), { once: true });
      document.getElementById("jmos-dlg-ok")?.addEventListener("click", () => finish(inputEl ? inputEl.value : ""), { once: true });
      document.getElementById("jmos-dlg-close")?.addEventListener("click", () => finish(null), { once: true });
      modal.classList.add("open");
      inputEl?.focus();
    });
  }

  function extractWikilinks(text) {
    const seen = [];
    for (const m of String(text || "").matchAll(/!?\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) {
      const clean = m[1].trim();
      if (clean && !clean.endsWith(".base") && !seen.includes(clean)) seen.push(clean);
    }
    return seen;
  }

  const asList = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === "" ? [] : [v]).map((x) => String(x).trim()).filter(Boolean);

  // 볼트 인덱서(sigma-web-build.py)와 같은 규칙으로 파생 값을 계산한다. 웹에서 만든 노트도 재빌드 전부터 똑같이 보인다.
  function deriveNoteMeta(topFolder, props, body) {
    const gen = String(props.generated_by || "").trim().toLowerCase();
    let layer = "human";
    if (topFolder === "Clippings") layer = "raw";
    else if (["raw", "llm", "hybrid", "human"].includes(gen)) layer = gen;
    else if (topFolder === "9. Wiki") layer = "llm";
    else if (body.includes("## 원래 메모") && body.includes("AI 확장")) layer = "hybrid";

    const explicit = String(props.status || "").trim().toLowerCase();
    let status = "evergreen";
    if (["raw", "processing", "evergreen", "archived"].includes(explicit)) status = explicit;
    else if (topFolder === "0. Inbox") status = props.done === true ? "evergreen" : "raw";
    else if (topFolder === "9. Wiki") status = "evergreen";
    else if (props.kind === "생각") status = props.stage === "영구" ? "evergreen" : "processing";
    else if (topFolder === "5. Tasks") status = props.done === true ? "evergreen" : "processing";

    const split = (v) => asList(v).flatMap((x) => x.split(/[,/]/)).map((x) => x.trim().toUpperCase()).filter(Boolean);
    const tickers = Array.from(new Set([...split(props.ticker), ...split(props.tickers)]));
    return { author_layer: layer, status, tickers, themes: asList(props.themes) };
  }

  function relinkNote(note, prevLinks) {
    for (const l of prevLinks || []) {
      const t = resolveNoteLink(l);
      if (t && Array.isArray(t.backlinks)) t.backlinks = t.backlinks.filter((p) => p !== note.path);
    }
    for (const l of note.links) {
      const t = resolveNoteLink(l);
      if (t && t.path !== note.path) {
        t.backlinks = Array.isArray(t.backlinks) ? t.backlinks : [];
        if (!t.backlinks.includes(note.path)) t.backlinks.push(note.path);
        if (note.props.wiki_type === "source") t.has_source_backlink = true;
      }
    }
  }

  function upsertNoteInMemory(relPath, rawMarkdown, persistLocal = true) {
    const parts = relPath.split("/");
    const name = parts[parts.length - 1].replace(/\.md$/i, "");
    const folder = parts.length > 1 ? parts.slice(0, -1).join("/") : "";
    const topFolder = parts.length > 1 ? parts[0] : "(root)";
    const { props, body } = parseFrontmatterJS(rawMarkdown);
    const existing = state.byPath[relPath];
    const meta = deriveNoteMeta(topFolder, props, body);
    let backlinks = existing ? existing.backlinks || [] : [];
    if (!existing) {
      // 아직 없던 이름을 가리키던 링크가 이 노트로 이어진다
      backlinks = state.notes.filter((n) => (n.links || []).some((l) => l === name || l === relPath || l === relPath.replace(/\.md$/i, ""))).map((n) => n.path);
    }
    const note = {
      path: relPath,
      name,
      folder,
      top_folder: topFolder,
      props,
      body,
      truncated: false,
      size: new TextEncoder().encode(rawMarkdown).length,
      ctime: String(props.created || props.captured || (existing && existing.ctime) || todayStr()).slice(0, 10),
      mtime: todayStr(),
      links: extractWikilinks(rawMarkdown),
      backlinks,
      has_source_backlink: existing ? existing.has_source_backlink : false,
      stale_sources: (existing && existing.stale_sources) || [],
      review_days_left: props.next_review ? daysBetween(props.next_review, todayStr()) : null,
      ...meta,
    };
    if (existing) {
      note.tickers = Array.from(new Set([...meta.tickers, ...(existing.tickers || [])]));
      note.themes = Array.from(new Set([...meta.themes, ...(existing.themes || [])]));
      const idx = state.notes.indexOf(existing);
      if (idx >= 0) state.notes[idx] = note;
      else state.notes.unshift(note);
    } else {
      state.notes.unshift(note);
    }
    state.byPath[relPath] = note;
    setNoteByName(note);
    relinkNote(note, existing ? existing.links : []);
    if (persistLocal) {
      saveLocalEditToStorage(relPath, rawMarkdown);
    }
    return note;
  }

  function removeNoteFromMemory(relPath) {
    const note = state.byPath[relPath];
    if (!note) return;
    state.notes = state.notes.filter((n) => n !== note);
    delete state.byPath[relPath];
    if (state.byName[note.name] === note) {
      delete state.byName[note.name];
      const other = state.notes.find((n) => n.name === note.name);
      if (other) state.byName[note.name] = other;
    }
    for (const n of state.notes) {
      if (Array.isArray(n.backlinks) && n.backlinks.includes(relPath)) n.backlinks = n.backlinks.filter((p) => p !== relPath);
    }
  }

  // 같은 이름이 있으면 " 2", " 3"을 붙인다. 기존 노트를 조용히 덮어쓰지 않기 위한 공통 규칙.
  function uniqueNotePath(relPath) {
    const m = relPath.match(/^(.*?)(\.[A-Za-z0-9]+)?$/);
    const [stem, ext] = [m[1], m[2] || ""];
    const taken = (p) => Boolean(state.byPath[p]) || readSyncQueueLS().some((x) => x && x.path === p);
    let candidate = relPath;
    for (let n = 2; taken(candidate); n++) candidate = `${stem} ${n}${ext}`;
    return candidate;
  }

  // 새 노트 저장. 인덱스에 아직 없는 원격 파일과 이름이 겹쳐도 다음 번호로 넘어간다.
  async function createNote(relPath, rawMarkdown, commitMsg) {
    let target = uniqueNotePath(relPath);
    const stem = relPath.replace(/\.md$/i, "");
    for (let n = 2; n < 30; n++) {
      const res = await saveNoteToVaultOrQueue(target, rawMarkdown, commitMsg, { createOnly: true, isFullText: true });
      if (!(res.error && res.error.code === "EXISTS")) return { ...res, path: target };
      target = uniqueNotePath(`${stem} ${n}.md`);
    }
    return { synced: false, queued: false, path: target, error: new Error("ERROR — 같은 이름의 노트가 너무 많습니다.") };
  }

  async function loadVaultData() {
    const badge = document.getElementById("connection-badge");
    if (badge) badge.textContent = "LOADING...";

    // 0. Check optional encrypted cloud vault backup (if present)
    try {
      const encRes = await fetch("./auth-vault.json", { cache: "no-store" });
      if (encRes.ok) {
        const encJson = await encRes.json();
        if (encJson && encJson.ciphertext) {
          state.cloudVaultEnc = JSON.stringify(encJson);
        }
      }
    } catch (_) {}

    let loadedAny = false;
    let loadedPublicFiltered = false;

    // 1. Hybrid zero-auth fallback: load bundled privacy-filtered ./data/vault-index.json (or local index)
    for (const candidate of ["../data/vault-index.json", "./vault-index.json", "../../.sigma-sync/vault-index.json"]) {
      try {
        const res = await fetch(candidate, { cache: "no-store" });
        if (res.ok) {
          const parsed = await res.json();
          indexNotes(parsed);
          loadedPublicFiltered = Boolean(parsed.filtered_public);
          state.publicBundleFull = loadedPublicFiltered && Number(parsed.excluded_count) === 0;
          state.isPublicReadonly = loadedPublicFiltered && !state.token;
          state.mode = state.isPublicReadonly ? "public_readonly" : "ready";
          loadedAny = true;
          if (badge) {
            badge.textContent = state.isPublicReadonly
              ? `PUBLIC · ${state.notes.length} NOTES`
              : `LIVE · ${state.notes.length} NOTES`;
          }
          refreshView();
          break;
        }
      } catch (_) {}
    }

    // 2. If GitHub token is configured, upgrade to full private index directly from exon6/j-mos-vault
    if (state.token) {
      try {
        const rawJson = await ghGetFileRaw(".sigma-sync/vault-index.json");
        const parsed = JSON.parse(rawJson);
        indexNotes(parsed);
        state.mode = "github";
        state.isPublicReadonly = false;
        state.lastAuthError = "";
        loadedAny = true;
        if (badge) badge.textContent = `LIVE · ${state.notes.length} NOTES`;
        refreshView();
        window.dispatchEvent(new CustomEvent("jmos:vault-loaded", { detail: { mode: "github" } }));
        return;
      } catch (err) {
        state.lastAuthError = await describeGhError(err, {
          repo: state.repo,
          filePath: ".sigma-sync/vault-index.json",
        });
        if (badge) badge.textContent = loadedAny ? `PUBLIC · ${state.notes.length} NOTES` : "AUTH ERROR";
        showToast(state.lastAuthError);
      }
    }

    // 3. No bundled index and no valid GitHub PAT -> show Private Vault Lock / Auth screen cleanly
    if (!loadedAny && state.notes.length === 0) {
      state.mode = "locked";
      state.isPublicReadonly = false;
      if (badge && badge.textContent === "LOADING...") {
        badge.textContent = "LOCKED · AUTH";
      }
      refreshView();
      return;
    }

    state.mode = state.isPublicReadonly ? "public_readonly" : "ready";
    refreshView();
  }

  // 미리보기만 있는 노트의 전체 본문을 불러온다. 성공하면 true.
  async function ensureFullNoteBody(note) {
    if (!note || !note.truncated) return true;
    if (state.token) {
      await refreshNoteFromGitHub(note.path);
      return true;
    }
    if (/^(localhost|127\.0\.0\.1|)$/.test(window.location.hostname || "")) {
      for (const prefix of ["./", "../../"]) {
        try {
          const localRes = await fetch(`${prefix}${encodeRepoPath(note.path)}`, { cache: "no-store" });
          if (localRes.ok) {
            upsertNoteInMemory(note.path, await localRes.text(), false);
            return true;
          }
        } catch (_) {}
      }
    }
    return false;
  }

  function resolveNoteLink(target) {
    const clean = cleanWikiTarget(target);
    if (!clean) return null;
    if (state.byPath[clean]) return state.byPath[clean];
    if (state.byPath[`${clean}.md`]) return state.byPath[`${clean}.md`];
    const stem = clean.split("/").pop().replace(/\.md$/i, "");
    return state.byName[stem] || null;
  }

  /* -------------------- ORDERBLOCK Direction & Number Formatter -------------------- */
  function colorizeNumbersInHtml(html) {
    // Highlight explicit directional strings like +103%, -9.1B, ▲ +25%, etc.
    return html
      .replace(/(\+\d+(?:\.\d+)?%)/g, '<span class="ob-up">▲ $1</span>')
      .replace(/(-\$\d+(?:\.\d+)?[BMK])/g, '<span class="ob-down">▼ $1</span>');
  }

  /* -------------------- .base 표 (jmos-bases.js의 내장 뷰 엔진) -------------------- */
  function evaluateBaseEmbed(baseSpec, contextNote) {
    if (window.JMOS_BASES && typeof window.JMOS_BASES.renderEmbed === "function") {
      return window.JMOS_BASES.renderEmbed(baseSpec, contextNote);
    }
    return `<div class="callout"><div class="callout-title">표 · ${esc(baseSpec)}</div></div>`;
  }

  function renderBaseTable(title, headers, rows, emptyMsg = "표시할 노트가 없습니다.") {
    if (!rows.length) {
      return `<div class="ob-card">
        <div class="ob-card__head"><span>${esc(title)}</span><span class="ob-badge">0</span></div>
        <div class="ob-card__body" style="color:var(--muted);font-size:13px;">${esc(emptyMsg)}</div>
      </div>`;
    }
    const ths = headers.map((h) => `<th>${esc(h)}</th>`).join("");
    const trs = rows
      .map(
        (r) =>
          `<tr>${r
            .map((cell, idx) => `<td data-label="${esc(headers[idx] || "")}"><div>${cell}</div></td>`)
            .join("")}</tr>`
      )
      .join("");
    return `<div class="ob-card">
      <div class="ob-card__head"><span>${esc(title)}</span><span class="ob-badge">${rows.length}</span></div>
      <div class="table-wrap"><table class="ob-table ob-table--striped ob-table--responsive"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>
    </div>`;
  }

  function noteLinkHTML(path, label) {
    return `<a class="wikilink" data-note-path="${esc(path)}">${esc(label)}</a>`;
  }

  function formatPropVal(val) {
    if (Array.isArray(val)) return val.map((v) => formatSingleProp(v)).join(" ");
    return formatSingleProp(val);
  }

  function formatSingleProp(val) {
    const s = String(val ?? "");
    if (!s) return "−";
    const m = s.match(/^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/);
    if (m) {
      const target = resolveNoteLink(m[1]);
      const label = m[2] || m[1];
      if (target) return noteLinkHTML(target.path, label);
      return `<span class="ob-badge">${esc(label)}</span>`;
    }
    return esc(s);
  }

  /* -------------------- Markdown Renderer (위키링크·콜아웃·임베드 지원) -------------------- */
  function renderMarkdown(mdText, contextNote) {
    const lines = String(mdText || "").replace(/\r\n/g, "\n").split("\n");
    const out = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      if (line.trim().startsWith("```")) {
        const fenceLang = line.trim().slice(3).trim().toLowerCase();
        const codeLines = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          codeLines.push(lines[i]);
          i++;
        }
        i++;
        const rawCode = codeLines.join("\n");
        if (fenceLang === "dataview" || fenceLang === "dataviewjs") {
          const low = rawCode.toLowerCase();
          if (low.includes("macro_pulse") || low.includes("01_macro_desk")) {
            const mp = state.macroPulse;
            if (mp) {
              out.push(`
                <div class="val-macro-strip" style="margin:12px 0;">
                  <div class="val-kpi-box"><span class="val-kpi-box__label">MARTHINSEN MACRO REGIME</span><span class="val-kpi-box__val">${esc(mp.regime || "−")}</span></div>
                  <div class="val-kpi-box"><span class="val-kpi-box__label">CREDIT STRESS</span><span class="val-kpi-box__val">${esc(mp.stress_score ?? 0)} / 100 (${esc(mp.stress_level || "")})</span></div>
                  <div class="val-kpi-box"><span class="val-kpi-box__label">US 10Y (Rf) / REC. ERP</span><span class="val-kpi-box__val ob-mono">${esc(mp.rf_us10y ?? "−")}% / ${esc(mp.erp_recommended ?? "−")}%</span></div>
                </div>
              `);
              continue;
            }
          }
          if (low.includes('type = "valuation"') || low.includes("03_tickers")) {
            out.push(renderValuationDeskPanel({ compact: true }));
            continue;
          }
        }
        out.push(`<pre><code>${esc(rawCode)}</code></pre>`);
        continue;
      }

      const embedM = line.trim().match(/^!\[\[([^\]]+)\]\]$/);
      if (embedM) {
        const spec = embedM[1];
        if (spec.includes(".base")) {
          out.push(evaluateBaseEmbed(spec, contextNote));
        } else if (isImagePath(spec.split("|")[0])) {
          out.push(renderVaultImage(spec, contextNote));
        } else {
          const target = resolveNoteLink(spec);
          if (target) {
            out.push(`<div class="callout">
              <div class="callout-title">EMBED · ${noteLinkHTML(target.path, target.name)}</div>
              <div style="font-size:13px;color:var(--muted);">${esc(target.props.summary || target.body.slice(0, 180))}</div>
            </div>`);
          } else {
            out.push(`<p>${inlineFormat(`[[${spec}]]`)}</p>`);
          }
        }
        i++;
        continue;
      }

      if (line.trim().startsWith(">")) {
        const bqLines = [];
        while (i < lines.length && lines[i].trim().startsWith(">")) {
          bqLines.push(lines[i].replace(/^\s*>\s?/, ""));
          i++;
        }
        const first = bqLines[0] || "";
        const calloutM = first.match(/^\[!([a-zA-Z]+)\][-+]?\s*(.*)$/);
        if (calloutM) {
          const cType = calloutM[1].toLowerCase();
          const cTitle = calloutM[2] || cType.toUpperCase();
          const cBody = bqLines.slice(1).join("\n");
          out.push(`<div class="callout callout-${esc(cType)}">
            <div class="callout-title">${inlineFormat(cTitle)}</div>
            <div>${renderMarkdown(cBody, contextNote)}</div>
          </div>`);
        } else {
          out.push(`<blockquote>${bqLines.map((l) => inlineFormat(l)).join("<br/>")}</blockquote>`);
        }
        continue;
      }

      if (line.includes("|") && i + 1 < lines.length && /^\s*\|?[\s\-:|]+\|[\s\-:|]*$/.test(lines[i + 1])) {
        const parseRow = (r) =>
          r
            .trim()
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split(/(?<!\\)\|/)
            .map((c) => colorizeNumbersInHtml(inlineFormat(c.replace(/\\\|/g, "|").trim())));
        const headers = parseRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
          rows.push(parseRow(lines[i]));
          i++;
        }
        out.push(
          `<div class="table-wrap" style="margin:14px 0;"><table class="ob-table ob-table--striped"><thead><tr>${headers
            .map((h) => `<th>${h}</th>`)
            .join("")}</tr></thead><tbody>${rows
            .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`)
            .join("")}</tbody></table></div>`
        );
        continue;
      }

      const hM = line.match(/^(#{1,6})\s+(.*)$/);
      if (hM) {
        const lvl = Math.min(hM[1].length, 4);
        const headingText = hM[2];
        const isAiHeading = headingText.includes("AI 확장") || headingText.includes("외부 분석");
        out.push(
          `<h${lvl}>${inlineFormat(headingText)} ${
            isAiHeading ? '<span class="ob-badge ob-badge--ai" style="margin-left:8px;">AI</span>' : ""
          }</h${lvl}>`
        );
        i++;
        continue;
      }

      if (/^---+$/.test(line.trim())) {
        out.push("<hr style='border:none;border-top:3px solid var(--frame);margin:20px 0;'/>");
        i++;
        continue;
      }

      if (/^\s*([-*•+]|\d+[.)])\s+/.test(line)) {
        const items = [];
        while (i < lines.length && lines[i].trim() && (/^\s*([-*•+]|\d+[.)])\s+/.test(lines[i]) || /^\s{2,}\S/.test(lines[i]))) {
          const lm = lines[i].match(/^(\s*)([-*•+]|\d+[.)])\s+(.*)$/);
          if (lm) items.push({ indent: lm[1].replace(/\t/g, "    ").length, ordered: /\d/.test(lm[2]), text: lm[3] });
          else items[items.length - 1].text += `\n${lines[i].trim()}`;
          i++;
        }
        out.push(renderListItems(items, contextNote));
        continue;
      }

      if (!line.trim()) {
        i++;
        continue;
      }

      out.push(`<p>${colorizeNumbersInHtml(inlineFormat(line))}</p>`);
      i++;
    }

    return out.join("\n");
  }

  function renderListItems(items, contextNote) {
    let pos = 0;
    const build = (indent) => {
      const ordered = items[pos].ordered;
      const parts = [];
      while (pos < items.length && items[pos].indent >= indent) {
        const it = items[pos];
        if (it.indent > indent) {
          parts.push(`<li style="list-style:none;">${build(it.indent)}</li>`);
          continue;
        }
        pos++;
        const box = it.text.match(/^\[([ xX])\]\s+([\s\S]*)$/);
        const text = box ? box[2] : it.text;
        const img = text.trim().match(/^!\[\[([^\]]+)\]\]$/);
        const inner =
          img && isImagePath(img[1].split("|")[0])
            ? renderVaultImage(img[1], contextNote)
            : text.split("\n").map((t) => colorizeNumbersInHtml(inlineFormat(t))).join("<br/>");
        const child = pos < items.length && items[pos].indent > indent ? build(items[pos].indent) : "";
        parts.push(
          box
            ? `<li class="md-check ${box[1] === " " ? "" : "is-done"}"><input type="checkbox" disabled ${box[1] === " " ? "" : "checked"} aria-label="체크 항목" /> <span>${inner}</span>${child}</li>`
            : `<li>${inner}${child}</li>`
        );
      }
      return ordered ? `<ol>${parts.join("")}</ol>` : `<ul>${parts.join("")}</ul>`;
    };
    let html = "";
    while (pos < items.length) html += build(items[pos].indent);
    return html;
  }

  function isImagePath(p) {
    return /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(String(p || "").trim());
  }

  // 볼트 안 사진. 비공개 저장소에 있으므로 jmos-files.js가 연결된 토큰으로 받아 채운다.
  function renderVaultImage(spec, contextNote) {
    const [target, alias] = String(spec).split("|");
    const label = alias && !/^\d+(x\d+)?$/.test(alias.trim()) ? alias.trim() : target.trim().split("/").pop();
    return `<figure class="vault-img" data-vault-img="${esc(target.trim())}" data-vault-img-from="${esc(contextNote ? contextNote.folder : "")}"><span class="vault-img__wait">🖼 ${esc(label)}</span></figure>`;
  }

  // 예전 수집함 사이트로 나가던 링크는 앱 안의 수집함으로 연다
  const LEGACY_INBOX_RE = /^https:\/\/sigma-inbox\.[a-z0-9.-]*chatgpt\.site/;

  // Obsidian 앱 주소(obsidian://open·new·search·daily)를 웹 안의 동작으로 바꾼다.
  function routeObsidianUri(href) {
    let action = "";
    let qs = new URLSearchParams();
    const plain = String(href || "").replace(/&amp;/g, "&");
    const m = plain.match(/^obsidian:\/\/([A-Za-z-]+)\/?(?:\?(.*))?$/);
    if (m) {
      action = m[1].toLowerCase();
      qs = new URLSearchParams(m[2] || "");
    }
    if (action === "daily") return { attr: 'data-web-route="daily"' };
    if (action === "search") return { attr: `data-search-query="${esc(qs.get("query") || "")}"` };
    if (action === "new") {
      const name = qs.get("file") || qs.get("name") || qs.get("path") || "";
      return { attr: `data-web-route="new" data-new-title="${esc(name)}" data-new-body="${esc(qs.get("content") || "")}"` };
    }
    if (action === "open") {
      const file = (qs.get("file") || qs.get("path") || "").replace(/\\/g, "/");
      const note = resolveNoteLink(file);
      if (note) return { attr: `data-note-path="${esc(note.path)}"` };
      return { attr: file ? `data-search-query="${esc(file.split("/").pop().replace(/\.md$/i, ""))}"` : 'data-tab="explorer"' };
    }
    return { attr: 'data-tab="explorer"' };
  }

  function inlineFormat(text) {
    let s = esc(text);
    s = s.replace(/\\\$/g, "$");
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/==([^=\n]+)==/g, "<mark>$1</mark>");
    s = s.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
    s = s.replace(/!\[([^\]]*)\]\((https:\/\/[^)\s]+)\)/g, '<img class="md-img" src="$2" alt="$1" loading="lazy" referrerpolicy="no-referrer" />');
    s = s.replace(/!?\[\[([^\]]+)\]\]/g, (_, inner) => {
      const unescaped = inner.replace(/\\\|/g, "|");
      const [targetPart, aliasPart] = unescaped.split("|");
      const cleanName = targetPart.split("#")[0].trim();
      const label = (aliasPart || targetPart).trim();
      const targetNote = resolveNoteLink(unesc(cleanName));
      if (targetNote) {
        return `<a class="wikilink" data-note-path="${esc(targetNote.path)}">${label}</a>`;
      }
      // esc()를 이미 거친 문자열이라 다시 이스케이프하지 않는다
      return `<a class="wikilink wikilink--missing" data-missing-note="${cleanName}" title="아직 없는 노트 — 눌러서 만들거나 찾기">${label}</a>`;
    });
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, (_, lbl, href) => {
      const cleanLbl = lbl.trim();
      if (LEGACY_INBOX_RE.test(href)) {
        return `<a class="wikilink" data-tab="inbox">${cleanLbl.replace(/\s*↗$/, "")}</a>`;
      }
      const suffix = cleanLbl.endsWith("↗") ? "" : " ↗";
      return `<a href="${href}" target="_blank" rel="noopener" class="wikilink wikilink--ext">${cleanLbl}${suffix}</a>`;
    });
    s = s.replace(/\[([^\]]+)\]\((obsidian:\/\/[^)]*)\)/g, (_, lbl, href) => {
      return `<a class="wikilink" ${routeObsidianUri(href).attr}>${lbl.trim().replace(/\s*↗$/, "")}</a>`;
    });
    return s;
  }

  /* -------------------- View Renderers -------------------- */
  function renderStatsStrip() {
    const container = document.getElementById("stats-container");
    if (!container) return;
    // v19: Each tab renders its own clean purpose-built header KPIs (zero duplicate clutter)
    container.innerHTML = "";
    return;
  }

  function renderLockedView() {
    const localEnc = localStorage.getItem(STORAGE_KEYS.tokenEnc);
    const hasAnyEnc = Boolean(localEnc || state.cloudVaultEnc);
    return `
      <div class="ob-card ob-card--elevated" style="max-width:620px;margin:28px auto;">
        <div class="ob-card__head">
          <span>PRIVATE VAULT LOCK · 비공개 J·MOS 볼트 인증</span>
          <span class="ob-badge ob-badge--yellow">ZERO DATA EXPOSED</span>
        </div>
        <div class="ob-card__body">
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;">
            <button type="button" class="ob-btn ob-btn--primary ob-btn--sm" data-tab="invest">📊 투자 대시보드 열기 →</button>
            ${
              state.mode === "public_readonly"
                ? `<button type="button" class="ob-btn ob-btn--sm" data-tab="thoughts">💡 공개 생각·참고 보기 →</button>
                   <button type="button" class="ob-btn ob-btn--sm" data-tab="explorer">📁 공개 볼트·위키 보기 →</button>`
                : `<button type="button" class="ob-btn ob-btn--sm" data-tab="alpha">🔬 종목 정밀 진단 열기 →</button>`
            }
          </div>
          ${
            state.mode === "public_readonly"
              ? `<div class="ob-block" style="padding:11px 14px;margin-bottom:14px;border:1px solid rgba(56,189,248,0.35);background:rgba(56,189,248,0.08);border-radius:12px;font-size:12.5px;">
                  📖 <strong>현재 하이브리드 무인증 공개 열람 중 (${state.notes.length}건):</strong> 투자 데스크·밸류에이션·어닝콜·위키·연구 노트는 PAT 없이 바로 볼 수 있습니다. <strong>✦ 삶의 홈(할일·데일리·인박스)</strong>과 웹 편집·저장 기능은 사적 정보 보호를 위해 아래에서 비공개 볼트를 연결해야 열립니다.
                </div>`
              : ""
          }
          <p style="color:var(--muted);margin-bottom:18px;">
            <strong>들어갈 때마다 PAT 토큰을 입력할 필요가 없습니다.</strong><br/>
            한 번만 연결해두면 이 기기(브라우저)에 자동 저장되어 <strong>다음부터는 주소만 열면 0.5초 만에 바로 볼트로 들어갑니다.</strong> 또한 나만의 간편 비밀번호로 클라우드 금고를 저장해두면 스마트폰이나 다른 PC에서도 긴 토큰 없이 비밀번호 한 줄로 즉시 연결됩니다.
          </p>
          ${
            state.lastAuthError
              ? `<div class="ob-block" style="padding:12px 14px;margin-bottom:16px;border:1px solid var(--sig-falsified-border, #dc2626);background:var(--sig-falsified-bg, rgba(217,56,58,0.08));border-radius:12px;font-size:12.5px;">
                  <strong>AUTH ERROR (${esc(state.repo)}):</strong><br/>${esc(state.lastAuthError)}
                </div>`
              : ""
          }
          ${
            hasAnyEnc
              ? `<div class="ob-block ob-tone-kelp" style="padding:18px;margin-bottom:20px;border-radius:14px;">
                  <div style="font-family:var(--font-sans);font-weight:700;font-size:13px;letter-spacing:0.04em;text-transform:uppercase;margin-bottom:8px;">
                    UNLOCK WITH PASSWORD · 간편 비밀번호로 즉시 입장 ${state.cloudVaultEnc ? "(모든 기기 클라우드 금고 활성)" : ""}
                  </div>
                  <div class="form-row" style="margin-bottom:8px;">
                    <input type="password" id="unlock-pin-input" class="input" placeholder="설정한 간편 비밀번호 입력" style="flex:1;" />
                    <button class="ob-btn ob-btn--primary" id="btn-unlock-pin">UNLOCK →</button>
                  </div>
                  <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;cursor:pointer;">
                    <input type="checkbox" id="unlock-remember-device" class="task-toggle" checked />
                    <span>이 기기에서 자동 로그인 유지 (다음부터 비밀번호 입력 없이 바로 열림)</span>
                  </label>
                </div>`
              : ""
          }
          <div style="border-top:1px solid var(--divider);padding-top:16px;">
            <div style="font-family:var(--font-sans);font-weight:700;font-size:13px;letter-spacing:0.04em;text-transform:uppercase;margin-bottom:8px;">
              INITIAL SETUP · 최초 1회 GITHUB PAT 토큰 등록
            </div>
            <input type="password" id="auth-pat-direct" class="input" placeholder="github_pat_... 또는 ghp_..." style="margin-bottom:10px;" />
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin-bottom:12px;cursor:pointer;">
              <input type="checkbox" id="auth-remember-direct" class="task-toggle" checked />
              <span><strong>이 기기에서 자동 로그인 유지</strong> (다음부터 토큰/비밀번호 입력 없이 접속 즉시 열림)</span>
            </label>
            <input type="password" id="auth-pin-setup" class="input" placeholder="선택: 스마트폰/다른 PC에서도 쓸 간편 비밀번호 (AES-256 암호화)" style="margin-bottom:14px;" />
            <button class="ob-btn ob-btn--primary" id="btn-save-pat-direct" style="width:100%;">CONNECT PRIVATE VAULT →</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderSelectedClippingsMarkup() {
    if (!state.selectedClippingFiles.length) return "";
    const chips = state.selectedClippingFiles
      .map(
        (file, idx) =>
          `<span class="quick-file-chip" title="${esc(file.name)}">
            <span class="quick-file-chip__name">${esc(file.name)}</span>
            <button type="button" class="quick-file-chip__rm" data-remove-clip-idx="${idx}" aria-label="${esc(file.name)} 취소">✕</button>
          </span>`
      )
      .join("");
    return `${chips}<button type="button" class="ob-btn ob-btn--xs quick-file-clear-btn" id="btn-clear-clippings">선택 취소</button>`;
  }

  function syncSelectedClippingsUI() {
    const lbl = document.getElementById("label-choose-clippings");
    const count = state.selectedClippingFiles.length;
    if (lbl) {
      lbl.textContent = count ? `파일 선택 (${count})` : "파일 선택";
      lbl.title = count ? state.selectedClippingFiles.map((f) => f.name).join(", ") : "";
    }
    const bar = document.getElementById("quick-selected-files");
    if (bar) {
      bar.innerHTML = renderSelectedClippingsMarkup();
      bar.hidden = count === 0;
    }
  }

  function deriveMemoTitle(body) {
    const firstLine =
      String(body || "")
        .split(/\r?\n/)
        .map((l) => l.replace(/^[#>*\-\s]+/, "").trim())
        .find((l) => l.length > 0) || "";
    let base = firstLine
      .replace(/[\\/:*?"<>|]/g, "-")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 40)
      .replace(/[.\s]+$/, "");
    if (!base) base = `메모 ${todayStr()}`;
    let candidate = base;
    let n = 2;
    while (state.byPath[`0. Inbox/${candidate}.md`]) {
      candidate = `${base} ${n}`;
      n += 1;
    }
    return candidate;
  }

  /* 1. Triage / Home View (Integrated Minimal Quick Sigma Inbox) */
  /* -------------------- V2.5 Enhancements: Provenance, Radar, Triage, Hub -------------------- */
  function renderAuthorBadge(note) {
    const layer = note.author_layer || (note.top_folder === "Clippings" ? "raw" : note.top_folder === "9. Wiki" ? "llm" : "human");
    if (layer === "raw") return `<span class="ob-badge ob-badge--warning">🔒 RAW</span>`;
    if (layer === "llm") return `<span class="ob-badge ob-badge--ai">🤖 LLM WIKI</span>`;
    if (layer === "hybrid") return `<span class="ob-badge ob-badge--info">⚡ HYBRID</span>`;
    return `<span class="ob-badge ob-badge--low">✍️ HUMAN</span>`;
  }

  function addDaysStr(baseDateStr, days) {
    const d = new Date(String(baseDateStr || todayStr()).slice(0, 10) + "T00:00:00Z");
    if (isNaN(d)) return todayStr();
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function renderConflictBanner() {
    if (!state.conflicts || !state.conflicts.length) return "";
    return `
      <div class="ob-card" style="border-color:var(--down, #dc2626);margin-bottom:18px;">
        <div class="ob-card__head" style="background:rgba(220,38,38,0.08);">
          <span>⚠ GOOGLE DRIVE SYNC CONFLICT (${state.conflicts.length}) · 동시 수정 충돌 감지</span>
          <span class="ob-badge ob-badge--down">ACTION REQUIRED</span>
        </div>
        <div class="ob-card__body">
          <div style="font-size:12.5px;color:var(--muted);margin-bottom:10px;">
            GitHub과 Google Drive에서 동시에 수정된 파일이 보존되었습니다. 두 노트를 비교·병합한 뒤 <code>.conflict-gdrive-*</code> 사본을 삭제하면 알림이 사라집니다.
          </div>
          ${state.conflicts
            .map(
              (c) => `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 0;border-top:1px solid var(--hairline);">
                <span class="ob-mono" style="font-size:12.5px;">${esc(c.original_file)}</span>
                <div style="display:flex;gap:6px;">
                  <button class="ob-btn ob-btn--xs" data-note-path="${esc(c.original_file)}">원본 열기</button>
                  <button class="ob-btn ob-btn--xs ob-btn--primary" data-note-path="${esc(c.conflict_file)}">드라이브 사본 열기</button>
                </div>
              </div>`
            )
            .join("")}
        </div>
      </div>
    `;
  }

  function renderReviewAndStalenessRadar() {
    const today = todayStr();
    const dueStocks = state.notes
      .filter((n) => n.folder === "6. Resources/Stocks" && n.props.position !== "매도")
      .map((n) => {
        const diff = n.props.next_review ? daysBetween(n.props.next_review, today) : null;
        return { note: n, diff };
      })
      .filter((x) => x.diff !== null && x.diff <= 30)
      .sort((a, b) => a.diff - b.diff);

    const staleWikis = state.notes
      .filter((n) => n.top_folder === "9. Wiki" && ((n.stale_sources && n.stale_sources.length > 0) || (n.props.wiki_type && ["entity", "concept", "synthesis"].includes(n.props.wiki_type) && daysBetween(today, n.mtime) > 60)))
      .slice(0, 8);

    const patWarn = (() => {
      if (!state.patExpiry) return "";
      const left = daysBetween(state.patExpiry, today);
      if (left !== null && left <= 7) {
        return `<div class="ob-mono" style="font-size:12px;color:var(--down, #dc2626);margin-bottom:10px;">⚠ Fine-grained PAT 만료 임박 (D${left >= 0 ? "-" + left : "+" + Math.abs(left)} · ${esc(state.patExpiry)}) — AUTH 창에서 갱신하세요.</div>`;
      }
      return "";
    })();

    const triageTargets = state.notes
      .filter(
        (n) =>
          (n.top_folder === "0. Inbox" && n.props.done !== true) ||
          (n.props.kind === "생각" && (!n.props.stage || n.props.stage === "임시"))
      )
      .slice(0, 6);

    if (!dueStocks.length && !staleWikis.length && !triageTargets.length && !patWarn) return "";

    return `
      <div class="ob-card" style="margin-bottom:20px;">
        <div class="ob-card__head">
          <span>RADAR · 복기 일정 · 위키 신선도 · Frontmatter 원클릭 분류</span>
          <span class="ob-mono" style="font-size:11px;color:var(--muted);">SAFE WRITE: ${state.safeWriteMode ? "ON" : "OFF"}</span>
        </div>
        <div class="ob-card__body">
          ${patWarn}
          <div class="grid-2" style="gap:16px;">
            <div>
              <div class="label" style="margin-bottom:8px;">📈 종목 점검 레이더 (${dueStocks.length})</div>
              ${
                dueStocks.length
                  ? dueStocks
                      .map(({ note, diff }) => {
                        const badgeCls = diff <= 0 ? "ob-badge--down" : diff <= 14 ? "ob-badge--warning" : "ob-badge--info";
                        const label = diff <= 0 ? `D+${Math.abs(diff)} 지연` : `D-${diff}`;
                        const cycle = Number(note.props.review_cycle_days) || 30;
                        return `
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--hairline);">
                            <div style="min-width:0;">
                              <span class="ob-badge ${badgeCls}">${label}</span>
                              ${noteLinkHTML(note.path, note.name)}
                            </div>
                            <button class="ob-btn ob-btn--xs" data-review-done="${esc(note.path)}" data-review-cycle="${cycle}">점검완료 +${cycle}일</button>
                          </div>`;
                      })
                      .join("")
                  : `<div style="font-size:12.5px;color:var(--muted);">30일 내 점검 예정 종목이 없습니다.</div>`
              }
              <div class="label" style="margin:14px 0 8px;">🤖 재합성 필요 위키 (${staleWikis.length})</div>
              ${
                staleWikis.length
                  ? staleWikis
                      .map(
                        (w) => `
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid var(--hairline);">
                          ${noteLinkHTML(w.path, w.name)}
                          <span class="ob-badge ob-badge--warning">${w.stale_sources && w.stale_sources.length ? `신규출처 ${w.stale_sources.length}건` : `노후(${w.mtime})`}</span>
                        </div>`
                      )
                      .join("")
                  : `<div style="font-size:12.5px;color:var(--muted);">모든 LLM 위키가 최신 출처와 동기화되어 있습니다.</div>`
              }
            </div>
            <div>
              <div class="label" style="margin-bottom:8px;">⚡ 폴더 이동 없는 Frontmatter 빠른 분류 (${triageTargets.length})</div>
              ${
                triageTargets.length
                  ? triageTargets
                      .map(
                        (t) => `
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;padding:6px 0;border-bottom:1px solid var(--hairline);">
                          <div style="min-width:0;flex:1;">
                            ${renderAuthorBadge(t)}
                            ${noteLinkHTML(t.path, t.name)}
                          </div>
                          <div style="display:flex;gap:4px;">
                            <button class="ob-btn ob-btn--xs" data-fm-action="processing" data-fm-path="${esc(t.path)}">처리중</button>
                            ${t.props.kind === "생각" ? `<button class="ob-btn ob-btn--xs ob-btn--ai" data-fm-action="promote_perm" data-fm-path="${esc(t.path)}">영구승격</button>` : ""}
                            <button class="ob-btn ob-btn--xs" data-fm-action="done" data-fm-path="${esc(t.path)}">완료</button>
                          </div>
                        </div>`
                      )
                      .join("")
                  : `<div style="font-size:12.5px;color:var(--muted);">대기 중인 수집함·임시 생각이 없습니다.</div>`
              }
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderTickerThemeHub() {
    const tickers = Object.keys(state.tickersIndex || {}).sort((a, b) => {
      const sa = state.tickersIndex[a]?.stock_note ? 0 : 1;
      const sb = state.tickersIndex[b]?.stock_note ? 0 : 1;
      return sa - sb || (state.tickersIndex[b]?.total || 0) - (state.tickersIndex[a]?.total || 0);
    });
    const themes = Object.keys(state.themesIndex || {});

    if (!state.hubTicker && !state.hubTheme && tickers.length) {
      state.hubTicker = tickers[0];
    }

    let detailHtml = `<div style="color:var(--muted);font-size:13px;">위 티커 또는 테마를 선택하면 관련 투자 논리·위키·어닝콜·SEC·개인 생각 노트가 한 화면에 집계됩니다.</div>`;

    if (state.hubTicker && state.tickersIndex[state.hubTicker]) {
      const b = state.tickersIndex[state.hubTicker];
      const renderGroup = (title, paths) => {
        const valid = (paths || []).filter((p) => state.byPath[p]);
        if (!valid.length) return "";
        return `
          <div style="margin-bottom:14px;">
            <div class="label" style="margin-bottom:6px;">${esc(title)} (${valid.length})</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              ${valid.map((p) => `<button class="ob-btn ob-btn--xs" data-note-path="${esc(p)}">${esc(state.byPath[p].name)} →</button>`).join("")}
            </div>
          </div>`;
      };
      detailHtml = `
        <div class="ob-card" style="margin-top:14px;">
          <div class="ob-card__head">
            <span style="display:inline-flex;align-items:center;gap:8px;">${renderTickerLogoHtml(b.ticker, { sizeClass: "sm" })} <strong>${esc(b.ticker)}</strong> TICKER HUB · 연결 노트 총 ${b.total}건</span>
            <div style="display:flex;gap:6px;">
              ${b.stock_note ? `<button class="ob-btn ob-btn--xs ob-btn--primary" data-note-path="${esc(b.stock_note)}">투자 논리 →</button>` : ""}
              ${b.valuation_note ? `<button class="ob-btn ob-btn--xs ob-btn--primary" data-note-path="${esc(b.valuation_note)}">다모다란 밸류에이션 →</button>` : ""}
              ${b.entity_note ? `<button class="ob-btn ob-btn--xs ob-btn--ai" data-note-path="${esc(b.entity_note)}">위키 엔티티 →</button>` : ""}
            </div>
          </div>
          <div class="ob-card__body">
            ${renderGroup("밸류에이션 데스크 (Story · Decision)", b.desk_notes)}
            ${renderGroup("어닝콜 시계열", b.call_notes)}
            ${renderGroup("대형 행사 · IR", b.event_notes)}
            ${renderGroup("개인 생각 · 참고 노트", b.thought_notes)}
            ${renderGroup("위키 종합 · 출처", b.wiki_notes)}
            ${renderGroup("SEC 공시 (최신순)", [...(b.sec_notes || [])].reverse().slice(0, 10))}
            ${renderGroup("원본 클리핑", (b.clipping_notes || []).slice(0, 10))}
          </div>
        </div>`;
    } else if (state.hubTheme && state.themesIndex[state.hubTheme]) {
      const paths = state.themesIndex[state.hubTheme].filter((p) => state.byPath[p]);
      detailHtml = renderBaseTable(
        `THEME HUB · ${state.hubTheme} (${paths.length})`,
        ["NOTE", "LAYER", "FOLDER", "UPDATED"],
        paths.map((p) => {
          const n = state.byPath[p];
          return [
            noteLinkHTML(n.path, n.name),
            renderAuthorBadge(n),
            `<span class="ob-badge">${esc(n.top_folder)}</span>`,
            `<span class="ob-mono">${esc(n.mtime)}</span>`,
          ];
        })
      );
    }

    return `
      <div style="margin-bottom:14px;">
        <div class="label" style="margin-bottom:8px;">TICKERS (${tickers.length})</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px;">
          ${tickers
            .map(
              (tk) =>
                `<button class="ob-chip ${state.hubTicker === tk ? "is-active" : ""}" data-hub-ticker="${esc(tk)}">${esc(tk)} (${state.tickersIndex[tk].total})</button>`
            )
            .join("")}
        </div>
        <div class="label" style="margin-bottom:8px;">THEMES &amp; CONCEPTS (${themes.length})</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          ${themes
            .slice(0, 24)
            .map(
              (th) =>
                `<button class="ob-chip ${state.hubTheme === th ? "is-active" : ""}" data-hub-theme="${esc(th)}">${esc(th)} (${state.themesIndex[th].length})</button>`
            )
            .join("")}
        </div>
      </div>
      ${detailHtml}
    `;
  }

  /* -------------------- Valuation & Global Macro Desk Panel -------------------- */
  function getValuationRows() {
    return state.notes
      .filter((n) => n.props && n.props.type === "valuation" && n.props.ticker)
      .map((n) => {
        const tkr = String(n.props.ticker || "").toUpperCase();
        const cur = Number(n.props.current_price) || 0;
        const iv = Number(n.props.intrinsic_value) || 0;
        const p25 = Number(n.props.mc_p25) || iv * 0.85;
        const p75 = Number(n.props.mc_p75) || iv * 1.15;
        const mos = Number(n.props.mos_pct);
        const prob = Number(n.props.prob_undervalued);
        const wacc = Number(n.props.wacc_init);
        const isHolding = Boolean(state.byPath[`6. Resources/Stocks/${tkr} 투자 논리.md`]);
        return {
          note: n,
          ticker: tkr,
          company: String(n.props.company || tkr),
          sector: String(n.props.sector || "−"),
          model: String(n.props.model || "FCFF Ginzu"),
          cur,
          iv,
          p25,
          p75,
          mos: Number.isFinite(mos) ? mos : 0,
          prob: Number.isFinite(prob) ? prob : 0,
          wacc: Number.isFinite(wacc) ? wacc : 0,
          signal: String(n.props.signal || ""),
          updated: String(n.props.updated || n.mtime || ""),
          isHolding,
          storyPath: state.byPath[`10. Equity Desk/03_Tickers/${tkr}/${tkr}_Story.md`]
            ? `10. Equity Desk/03_Tickers/${tkr}/${tkr}_Story.md`
            : "",
          logPath: state.byPath[`10. Equity Desk/03_Tickers/${tkr}/${tkr}_Decision_Log.md`]
            ? `10. Equity Desk/03_Tickers/${tkr}/${tkr}_Decision_Log.md`
            : "",
          thesisPath: state.byPath[`6. Resources/Stocks/${tkr} 투자 논리.md`]
            ? `6. Resources/Stocks/${tkr} 투자 논리.md`
            : "",
        };
      })
      .sort((a, b) => b.mos - a.mos);
  }

  function getMacroPulseNote() {
    return (
      state.byPath["10. Equity Desk/01_Macro_Desk/US_Macro_Pulse.md"] ||
      state.notes.find((n) => n.props && n.props.type === "macro_pulse") ||
      null
    );
  }

  function renderValuationSignalBadge(mos, prob) {
    if (mos >= 20 && prob >= 70) return `<span class="ob-badge ob-badge--low">BUY · 안전마진</span>`;
    if (mos >= 0) return `<span class="ob-badge ob-badge--warning">HOLD · 적정근접</span>`;
    return `<span class="ob-badge ob-badge--down">PASS · 고평가</span>`;
  }

  function renderValuationRangeBar(cur, iv, p25, p75) {
    const lo = Math.min(cur, p25, iv) * 0.85;
    const hi = Math.max(cur, p75, iv) * 1.1;
    const span = Math.max(hi - lo, 1);
    const pct = (v) => Math.max(0, Math.min(100, ((v - lo) / span) * 100));
    const leftBand = pct(p25);
    const widthBand = Math.max(4, pct(p75) - leftBand);
    const ivPos = pct(iv);
    const curPos = pct(cur);
    const isUnder = iv >= cur;
    return `
      <div class="val-range" title="파란 구간: 몬테카를로 P25~P75 ($${p25.toFixed(0)}~$${p75.toFixed(0)}) / 수직선: 현재가 $${cur.toFixed(2)} vs 내재가치 $${iv.toFixed(2)}">
        <div class="val-range__track">
          <div class="val-range__band" style="left:${leftBand.toFixed(1)}%;width:${widthBand.toFixed(1)}%;"></div>
          <div class="val-range__iv" style="left:${ivPos.toFixed(1)}%;"></div>
          <div class="val-range__pin ${isUnder ? "is-under" : ""}" style="left:${curPos.toFixed(1)}%;"></div>
        </div>
        <div class="val-range__labels">
          <span>$${p25.toFixed(0)}</span>
          <span>P25–P75</span>
          <span>$${p75.toFixed(0)}</span>
        </div>
      </div>
    `;
  }

  function renderValuationModelGuide(openByDefault = false) {
    return `
      <details class="val-guide-details" ${openByDefault ? "open" : ""}>
        <summary>
          <span>MODEL ARCHITECTURE · 다모다란 FCFF 가치평가 &amp; 마틴센 3시장 거시 모델 한눈에 보기</span>
          <span class="ob-mono" style="font-size:11px;color:var(--muted);">CLICK TO TOGGLE ▾</span>
        </summary>
        <div class="val-guide-body">
          <div style="font-size:12.5px;color:var(--body);margin-bottom:10px;line-height:1.55;">
            <strong>핵심 원리:</strong> 마틴센 3시장 거시 엔진(FRED 실시간)이 산출한 <strong>무위험이자율(Rf)</strong>과 <strong>스트레스 보정 위험프리미엄(ERP)</strong>이 <code>market_params.yaml</code>로 자동 전달되고, 다모다란 FCFF Ginzu 엔진이 SEC 10-K/10-Q/424B4 원문 수치로 전 종목 내재가치와 5,000회 몬테카를로 분포를 산출합니다. <em>(매매 판단은 사용자 결정)</em>
          </div>
          <div class="val-pipeline-grid">
            <div class="val-pipeline-step">
              <div class="val-pipeline-step__num">STEP 01 · MACRO → WACC BRIDGE</div>
              <div class="val-pipeline-step__title">마틴센 3시장 거시 &amp; 자동 할인율</div>
              <div class="val-pipeline-step__desc">재화·신용·외환 3시장과 대침체 스트레스 점수(0~100)를 진단해 Rf(미10Y)와 스트레스 보정 ERP(+0~1%p)를 전 종목 할인율에 자동 연동합니다.</div>
            </div>
            <div class="val-pipeline-step">
              <div class="val-pipeline-step__num">STEP 02 · ACCOUNTING CLEANUP</div>
              <div class="val-pipeline-step__title">R&amp;D 자산화 · SBC 엄격 반영</div>
              <div class="val-pipeline-step__desc">과거 4~5년 R&amp;D를 연구자산으로 자본화해 진짜 영업이익을 산출하고, 주식기반보상(SBC)은 비용에서 빼지 않고 주주 부담으로 그대로 유지합니다.</div>
            </div>
            <div class="val-pipeline-step">
              <div class="val-pipeline-step__num">STEP 03 · COST OF CAPITAL</div>
              <div class="val-pipeline-step__title">상향식 베타 · 합성 신용등급 WACC</div>
              <div class="val-pipeline-step__desc">업종 무부채 베타 + 부채비율로 자기자본비용을, 이자보상배율(ICR) 합성 신용등급으로 타인자본비용을 계산해 6~10년 차 성숙기 WACC로 수렴시킵니다.</div>
            </div>
            <div class="val-pipeline-step">
              <div class="val-pipeline-step__num">STEP 04 · 10Y FCFF &amp; TERMINAL</div>
              <div class="val-pipeline-step__title">10년 현금흐름 · 재투자 · 잔존가치</div>
              <div class="val-pipeline-step__desc">3P(가능·타당·개연) 스토리 가정으로 10년 세후영업이익에서 매출증가분÷자본효율(Sales/Cap) 재투자를 차감하고, 성숙기 ROIC 기반 영구가치를 합산합니다.</div>
            </div>
            <div class="val-pipeline-step">
              <div class="val-pipeline-step__num">STEP 05 · EQUITY BRIDGE</div>
              <div class="val-pipeline-step__title">현금 · 비영업자산 · 부채 브리지</div>
              <div class="val-pipeline-step__desc">영업가치(실패확률 반영) + 현금 + 비영업 지분투자(NVDA·GOOGL 등) − 총부채(리스 포함) − 스톡옵션을 보통주 수로 나눠 주당 내재가치를 도출합니다.</div>
            </div>
            <div class="val-pipeline-step">
              <div class="val-pipeline-step__num">STEP 06 · MONTE CARLO 5,000x</div>
              <div class="val-pipeline-step__title">확률 분포 &amp; 안전마진 시그널</div>
              <div class="val-pipeline-step__desc">성장률·마진·자본효율·베타를 5,000회 시뮬레이션해 P25~P75 분포와 저평가확률을 계산합니다. <strong>BUY:</strong> MOS ≥ +20% &amp; 저평가확률 ≥ 70%.</div>
            </div>
          </div>
        </div>
      </details>
    `;
  }

  function renderValuationDeskPanel(opts = {}) {
    const compact = Boolean(opts.compact);
    const rows = getValuationRows();
    const macro = getMacroPulseNote();
    if (!rows.length && !macro) return "";

    const mp = macro ? macro.props || {} : {};
    const regime = mp.regime || "−";
    const asZone = String(mp.as_zone || "−").split("(")[0].trim();
    const stressScore = mp.stress_score !== undefined ? Number(mp.stress_score) : null;
    const stressLevel = mp.stress_level || "−";
    const rfVal = mp.rf_us10y !== undefined ? `${Number(mp.rf_us10y).toFixed(2)}%` : "−";
    const erpVal = mp.erp_recommended !== undefined ? `${Number(mp.erp_recommended).toFixed(2)}%` : "−";
    const macroUpdated = mp.updated || (macro ? macro.mtime : "−");

    const buyCount = rows.filter((r) => r.mos >= 20 && r.prob >= 70).length;
    const holdCount = rows.filter((r) => r.mos >= 0 && !(r.mos >= 20 && r.prob >= 70)).length;

    const regimeDot = String(regime).includes("골디락스")
      ? "val-traffic-dot--green"
      : String(regime).includes("스태그") || String(regime).includes("수축")
        ? "val-traffic-dot--red"
        : "val-traffic-dot--amber";
    const stressDot =
      stressScore !== null && stressScore >= 60
        ? "val-traffic-dot--red"
        : stressScore !== null && stressScore >= 30
          ? "val-traffic-dot--amber"
          : "val-traffic-dot--green";
    const rfNum = mp.rf_us10y !== undefined ? Number(mp.rf_us10y) : null;
    const rfDot =
      rfNum !== null && rfNum >= 4.8
        ? "val-traffic-dot--red"
        : rfNum !== null && rfNum >= 4.2
          ? "val-traffic-dot--amber"
          : "val-traffic-dot--green";

    const maxAbsMos = Math.max(50, ...rows.map((r) => Math.abs(r.mos)));
    const mosBarChartHtml = !compact && rows.length
      ? `
        <div class="val-mos-chart">
          <div class="val-mos-chart__head">
            <span>MARGIN OF SAFETY RANKING · 안전마진 순위 분포 차트 (0% 기준선 대비 저평가/고평가 폭)</span>
            <span style="color:var(--muted);">좌측(-고평가) ◀ 0% ▶ 우측(+안전마진)</span>
          </div>
          ${rows
            .map((r) => {
              const halfPct = Math.min(50, (Math.abs(r.mos) / maxAbsMos) * 50);
              const left = r.mos >= 0 ? 50 : 50 - halfPct;
              const fillCls = r.mos >= 20 ? "val-mos-fill--pos" : r.mos >= 0 ? "val-mos-fill--warn" : "val-mos-fill--neg";
              const mosClr = r.mos >= 20 ? "var(--up)" : r.mos >= 0 ? "var(--warning)" : "var(--down)";
              return `
                <div class="val-mos-row">
                  <button class="ob-btn ob-btn--xs" style="width:100%;justify-content:center;" data-note-path="${esc(r.note.path)}">${esc(r.ticker)}</button>
                  <div class="val-mos-bar-wrap" title="${esc(r.ticker)}: 현재가 $${r.cur.toFixed(2)} vs 내재가치 $${r.iv.toFixed(2)} (MOS ${r.mos >= 0 ? "+" : ""}${r.mos.toFixed(1)}%)">
                    <div class="val-mos-zero"></div>
                    <div class="val-mos-fill ${fillCls}" style="left:${left.toFixed(1)}%;width:${Math.max(1.5, halfPct).toFixed(1)}%;"></div>
                  </div>
                  <span style="text-align:right;font-weight:700;color:${mosClr};">${r.mos >= 0 ? "+" : ""}${r.mos.toFixed(1)}%</span>
                  <span style="text-align:right;color:var(--muted);">${r.prob.toFixed(0)}%</span>
                </div>
              `;
            })
            .join("")}
        </div>
      `
      : "";

    const guideNotePath = "10. Equity Desk/02_Methodology/가치평가_및_거시경제_모델_가이드.md";

    const tableRowsHtml = rows
      .map((r) => {
        const mosColor = r.mos >= 20 ? "var(--up)" : r.mos >= 0 ? "var(--warning)" : "var(--down)";
        const mosStr = `${r.mos >= 0 ? "+" : ""}${r.mos.toFixed(1)}%`;
        return `
          <tr>
            <td>
              <div style="display:flex;align-items:center;gap:10px;">
                ${renderTickerLogoHtml(r.ticker, { sizeClass: "val-logo-tile", cockpit: true })}
                <div style="min-width:0;">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-weight:700;color:var(--ink);">
                    <span class="ob-mono" style="font-size:11.5px;font-weight:800;color:var(--ink-2);">${esc(r.ticker)}</span>
                    <a href="#" class="wikilink" data-note-path="${esc(r.note.path)}">${esc(r.company)}</a>
                  </div>
                  <div class="ob-mono" style="font-size:10.5px;color:var(--muted);margin-top:2px;">
                    ${r.isHolding ? "보유 핵심" : "벤치마크"} · ${esc(r.sector)}
                  </div>
                </div>
              </div>
            </td>
            <td class="ob-mono" style="font-weight:700;">$${r.cur.toFixed(2)}</td>
            <td class="ob-mono" style="font-weight:700;color:var(--accent-ink);">$${r.iv.toFixed(2)}</td>
            <td>${renderValuationRangeBar(r.cur, r.iv, r.p25, r.p75)}</td>
            <td class="ob-mono" style="font-weight:700;color:${mosColor};">${mosStr}</td>
            <td class="ob-mono">${r.prob.toFixed(1)}%</td>
            ${compact ? "" : `<td class="ob-mono">${r.wacc.toFixed(2)}%</td>`}
            <td>${renderValuationSignalBadge(r.mos, r.prob)}</td>
            <td>
              <div style="display:flex;gap:4px;flex-wrap:wrap;">
                <button class="ob-btn ob-btn--xs ob-btn--primary" data-note-path="${esc(r.note.path)}">DCF</button>
                ${r.storyPath ? `<button class="ob-btn ob-btn--xs" data-note-path="${esc(r.storyPath)}">3P스토리</button>` : ""}
                ${!compact && r.logPath ? `<button class="ob-btn ob-btn--xs" data-note-path="${esc(r.logPath)}">로그</button>` : ""}
                ${!compact && r.thesisPath ? `<button class="ob-btn ob-btn--xs" data-note-path="${esc(r.thesisPath)}">투자논리</button>` : ""}
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    return `
      <div class="ob-card ${compact ? "" : "ob-card--elevated"}" style="margin-bottom:20px;">
        <div class="ob-card__head">
          <span>EQUITY &amp; MACRO DESK · 다모다란 가치평가 · 마틴센 3시장 거시 (${rows.length}종목 · BUY ${buyCount} · HOLD ${holdCount})</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${state.byPath[guideNotePath] ? `<button class="ob-btn ob-btn--xs" data-note-path="${esc(guideNotePath)}">모델 설명서 →</button>` : ""}
            ${macro ? `<button class="ob-btn ob-btn--xs" data-note-path="${esc(macro.path)}">거시 리포트 →</button>` : ""}
            ${
              compact
                ? `<button class="ob-btn ob-btn--xs ob-btn--primary" data-jump-tab="investing" data-inv-sub="valuation">상세 데스크 · 모델 가이드 →</button>`
                : state.byPath["10. Equity Desk/04_Dashboards/US_Stock_Desk.md"]
                  ? `<button class="ob-btn ob-btn--xs" data-note-path="10. Equity Desk/04_Dashboards/US_Stock_Desk.md">OBSIDIAN DESK MD</button>`
                  : ""
            }
          </div>
        </div>
        <div class="ob-card__body">
          <div class="val-macro-strip">
            <div class="val-kpi-box">
              <span class="val-kpi-box__label">MACRO REGIME (${esc(macroUpdated)})</span>
              <span class="val-kpi-box__val"><span class="val-traffic-dot ${regimeDot}"></span>${esc(regime)}</span>
              <span class="val-kpi-box__sub">AS 구간: ${esc(asZone)}</span>
            </div>
            <div class="val-kpi-box">
              <span class="val-kpi-box__label">CREDIT STRESS (0–100)</span>
              <span class="val-kpi-box__val"><span class="val-traffic-dot ${stressDot}"></span>${stressScore !== null ? `${stressScore} / 100` : "−"}</span>
              <span class="val-kpi-box__sub">${esc(stressLevel)}</span>
            </div>
            <div class="val-kpi-box">
              <span class="val-kpi-box__label">US 10Y RISK-FREE (RF)</span>
              <span class="val-kpi-box__val" style="color:var(--accent-ink);"><span class="val-traffic-dot ${rfDot}"></span>${rfVal}</span>
              <span class="val-kpi-box__sub">FRED 실시간 → WACC·영구성장률 상한</span>
            </div>
            <div class="val-kpi-box">
              <span class="val-kpi-box__label">RECOMMENDED ERP</span>
              <span class="val-kpi-box__val"><span class="val-traffic-dot ${stressDot}"></span>${erpVal}</span>
              <span class="val-kpi-box__sub">스트레스 보정 위험프리미엄 자동 연동</span>
            </div>
          </div>

          ${mosBarChartHtml}

          <div class="val-table-wrap">
            <table class="val-table">
              <thead>
                <tr>
                  <th>TICKER / COMPANY</th>
                  <th>현재가</th>
                  <th>내재가치</th>
                  <th>몬테카를로 P25–P75 (핀=현재가)</th>
                  <th>안전마진</th>
                  <th>저평가확률</th>
                  ${compact ? "" : "<th>초기 WACC</th>"}
                  <th>시그널</th>
                  <th>리포트</th>
                </tr>
              </thead>
              <tbody>${tableRowsHtml}</tbody>
            </table>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px;font-size:11.5px;color:var(--muted);">
            <span>※ 출처: SEC 10-K/10-Q/424B4 TTM + FRED + Damodaran FCFF Ginzu 5,000회 시뮬레이션 (최종 매매 판단은 사용자 결정)</span>
            <span class="ob-mono">파란 구간=P25~P75 · 초록/빨강 핀=현재가 위치</span>
          </div>

          ${renderValuationModelGuide(!compact)}
        </div>
      </div>
    `;
  }

  /* 1. Triage / Home View */
  function renderTriageView() {
    const latestDaily = state.notes
      .filter((n) => n.top_folder === "1. Daily Note")
      .sort((a, b) => b.name.localeCompare(a.name))[0];
    const clipCount = state.selectedClippingFiles.length;

    return `
      <!-- Minimal Quick J·MOS Inbox -->
      <div class="ob-card ob-card--elevated quick-inbox-card">
        <div class="ob-card__head">
          <span>✦ J·MOS 삶의 OS · 빠른 수집함</span>
          <div class="quick-inbox-head-actions">
            <button type="button" class="ob-btn ob-btn--xs" data-tab="macro">🌐 매크로 허브</button>
            <button type="button" class="ob-btn ob-btn--xs" data-tab="alpha">🔬 종목 진단</button>
            <button type="button" class="ob-btn ob-btn--xs ob-btn--primary" id="btn-triage-open-capture">＋ 웹 클리핑</button>
            ${latestDaily ? `<button class="ob-btn ob-btn--xs" data-note-path="${esc(latestDaily.path)}">오늘 노트</button>` : ""}
          </div>
        </div>
        <div class="ob-card__body">
          <textarea id="quick-body" class="textarea quick-body-textarea" placeholder="메모" aria-label="메모"></textarea>
          <div id="quick-selected-files" class="quick-selected-files"${clipCount ? "" : " hidden"}>${renderSelectedClippingsMarkup()}</div>
          <div class="quick-toolbar">
            <div class="quick-clip-group">
              <input type="file" id="clipping-file-input" accept=".md,text/markdown" multiple class="quick-file-hidden" aria-label="클리핑 파일 선택" />
              <label for="clipping-file-input" class="ob-btn ob-btn--sm" id="label-choose-clippings">${clipCount ? `파일 선택 (${clipCount})` : "파일 선택"}</label>
              <button type="button" class="ob-btn ob-btn--sm" id="btn-upload-clippings">클리핑 업로드</button>
            </div>
            <div class="quick-action-group">
              <button type="button" class="ob-btn ob-btn--sm" id="btn-dispatch-workflows">워크플로우 디스패치 ↗</button>
              <button type="button" class="ob-btn ob-btn--primary ob-btn--sm" id="btn-quick-save">저장 +</button>
            </div>
          </div>
        </div>
      </div>

      ${renderConflictBanner()}
      ${renderValuationDeskPanel({ compact: true })}
      ${renderReviewAndStalenessRadar()}
      ${window.SIGMA_V2 ? window.SIGMA_V2.renderHabitHeatmapPanel(state) : ""}

      <div class="grid-2">
        <div>
          ${evaluateBaseEmbed("resources.base#다듬을 생각")}
          ${evaluateBaseEmbed("inbox.base#수집함")}
          ${evaluateBaseEmbed("tasks.base#오늘")}
          ${evaluateBaseEmbed("tasks.base#미계획")}
        </div>
        <div>
          ${evaluateBaseEmbed("stocks.base#보유")}
          ${evaluateBaseEmbed("inbox.base#ingest 대기")}
        </div>
      </div>
    `;
  }

  /* 2. Thoughts, Permanent & Reference Notes View */
  function renderThoughtsView() {
    const allResourceNotes = state.notes.filter(
      (n) => n.top_folder === "6. Resources" && n.folder !== "6. Resources/Stocks"
    );
    const permThoughts = allResourceNotes.filter((n) => n.props.kind === "생각" && n.props.stage === "영구");
    const tempThoughts = allResourceNotes.filter((n) => n.props.kind === "생각" && (!n.props.stage || n.props.stage === "임시"));
    const refNotes = allResourceNotes.filter((n) => n.props.kind === "참고");
    const studyNotes = allResourceNotes.filter((n) => n.props.kind !== "생각" && n.props.kind !== "참고");

    let filtered = allResourceNotes;
    if (state.thoughtFilter === "perm") filtered = permThoughts;
    else if (state.thoughtFilter === "temp") filtered = tempThoughts;
    else if (state.thoughtFilter === "ref") filtered = refNotes;
    else if (state.thoughtFilter === "study") filtered = studyNotes;

    filtered.sort((a, b) => b.mtime.localeCompare(a.mtime));

    const cards = filtered
      .map((n) => {
        const isPerm = n.props.stage === "영구";
        const isTemp = n.props.kind === "생각" && !isPerm;
        const badgeClass = isPerm ? "ob-badge--low" : isTemp ? "ob-badge--warning" : "ob-badge--info";
        const badgeLabel = n.props.kind === "생각" ? `THOUGHT · ${n.props.stage || "임시"}` : n.props.kind || "RESOURCE";
        const hasOriginalMemo = n.body.includes("## 원래 메모");
        const hasAiExpansion = n.body.includes("AI 확장");
        const preview = n.props.summary || n.body.replace(/^#+\s+.*$/gm, "").trim().slice(0, 165);

        return `
          <div class="ob-card" data-note-path="${esc(n.path)}" style="cursor:pointer;margin-bottom:0;display:flex;flex-direction:column;justify-content:space-between;">
            <div class="ob-card__head">
              <span class="ob-badge ${badgeClass}">${esc(badgeLabel)}</span>
              <span class="ob-mono" style="font-size:11.5px;color:var(--muted);">${esc(n.mtime)}</span>
            </div>
            <div class="ob-card__body" style="flex:1;display:flex;flex-direction:column;justify-content:space-between;">
              <div>
                <h3 style="margin:0 0 8px;font-size:17px;line-height:1.35;color:var(--ink);">${esc(n.name)}</h3>
                <p style="font-size:13px;color:var(--muted);margin:0 0 14px;">${esc(preview)}</p>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:space-between;padding-top:10px;border-top:1px solid var(--hairline);">
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${hasOriginalMemo ? '<span class="ob-badge">RAW MEMO ✓</span>' : ""}
                  ${hasAiExpansion ? '<span class="ob-badge ob-badge--ai">AI EXPANDED</span>' : ""}
                  ${n.backlinks.length ? `<span class="ob-badge">LINKS ${n.backlinks.length}</span>` : ""}
                </div>
                <span class="ob-mono" style="font-size:12px;color:var(--ink);font-weight:700;">OPEN →</span>
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    return `
      <div class="ob-card ob-card--elevated">
        <div class="ob-card__head">
          <span>ZETTELKASTEN · 생각 노트 · 영구 노트 · 참고 노트 (${filtered.length})</span>
          <button class="ob-btn ob-btn--primary ob-btn--sm" id="btn-new-thought-jump" data-jump-tab="triage" data-focus-quick="true">NEW THOUGHT +</button>
        </div>
        <div class="ob-card__body">
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:20px;">
            <button class="ob-chip ${state.thoughtFilter === "all" ? "is-active" : ""}" data-thought-filter="all">ALL (${allResourceNotes.length})</button>
            <button class="ob-chip ${state.thoughtFilter === "perm" ? "is-active" : ""}" data-thought-filter="perm">PERMANENT · 영구 생각 (${permThoughts.length})</button>
            <button class="ob-chip ${state.thoughtFilter === "temp" ? "is-active" : ""}" data-thought-filter="temp">FLEETING · 다듬을 생각 (${tempThoughts.length})</button>
            <button class="ob-chip ${state.thoughtFilter === "ref" ? "is-active" : ""}" data-thought-filter="ref">REFERENCE · 참고 노트 (${refNotes.length})</button>
            <button class="ob-chip ${state.thoughtFilter === "study" ? "is-active" : ""}" data-thought-filter="study">STUDY &amp; DOCS · 공부·상담 자료 (${studyNotes.length})</button>
            <button class="ob-chip" data-note-path="8. System/생각 노트.md">SYSTEM GUIDE →</button>
          </div>
          <div class="grid-3">${cards}</div>
        </div>
      </div>
    `;
  }

  function renderPrismStarSvg(size = 13) {
    return `<svg class="sig-svg-lock" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;"><polygon points="12.0,1.4 14.7,8.3 22.1,8.7 16.4,13.4 18.2,20.6 12.0,16.6 5.8,20.6 7.6,13.4 1.9,8.7 9.3,8.3" fill="none" stroke="url(#tl-lock-prism)" stroke-width="1.4" stroke-linejoin="round"/><polygon points="12.0,6.9 13.3,10.2 16.9,10.4 14.1,12.7 15.0,16.1 12.0,14.2 9.0,16.1 9.9,12.7 7.1,10.4 10.7,10.2" fill="url(#tl-lock-prism)"/></svg>`;
  }

  /* 4. Investing & LLM Wiki View */
  function renderSingleTickerCockpit() {
    const tickers = Object.keys(state.tickersIndex || {}).sort((a, b) => {
      const ba = state.tickersIndex[a] || {};
      const bb = state.tickersIndex[b] || {};
      const pa = (ba.stock_note ? 0 : 1) + (ba.valuation_note ? 0 : 1);
      const pb = (bb.stock_note ? 0 : 1) + (bb.valuation_note ? 0 : 1);
      return pa - pb || (bb.total || 0) - (ba.total || 0);
    });
    const ticker = state.cockpitTicker && state.tickersIndex[state.cockpitTicker] ? state.cockpitTicker : (tickers[0] || "NVDA");
    const bucket = state.tickersIndex[ticker] || {};
    const stockNote = bucket.stock_note ? state.byPath[bucket.stock_note] : null;
    const valNote = bucket.valuation_note ? state.byPath[bucket.valuation_note] : null;
    const valRow = (state.valuations || []).find((v) => v.ticker === ticker) || null;
    const entityNote = bucket.entity_note ? state.byPath[bucket.entity_note] : null;
    const curPx = valRow ? valRow.current_price : (valNote && valNote.props ? valNote.props.current_price : null);
    const ivPx = valRow ? valRow.intrinsic_value : (valNote && valNote.props ? valNote.props.intrinsic_value : null);
    const mosPct = valRow ? valRow.mos_pct : (valNote && valNote.props ? valNote.props.mos_pct : null);
    const probUv = valRow ? valRow.prob_undervalued : (valNote && valNote.props ? valNote.props.prob_undervalued : null);
    const fmtM = (v) => (v != null && !isNaN(Number(v)) ? `$${Number(v).toFixed(2)}` : "−");
    const fmtP = (v, s = false) => (v != null && !isNaN(Number(v)) ? `${s && Number(v) > 0 ? "+" : ""}${Number(v).toFixed(1)}%` : "−");

    const tickerStrip = tickers
      .slice(0, 20)
      .map((tk) => `<button class="ob-chip ${tk === ticker ? "is-active" : ""}" type="button" data-cockpit-ticker="${esc(tk)}">${esc(tk)}</button>`)
      .join("");

    const chartHtml = window.SIGMA_V2 && window.SIGMA_V2.hasEarningsSeries && window.SIGMA_V2.hasEarningsSeries(ticker)
      ? window.SIGMA_V2.renderEarningsChartPanel(ticker)
      : "";

    const renderLinkList = (title, paths, limit = 8) => {
      const valid = (paths || []).filter((p) => state.byPath[p]).slice(0, limit);
      if (!valid.length) return `<div style="font-size:12px;color:var(--muted);margin-bottom:10px;">${esc(title)}: 등록된 문서 없음</div>`;
      return `
        <div style="margin-bottom:12px;">
          <div class="jmos-kicker" style="margin-bottom:6px;">${esc(title)} (${paths.length})</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${valid.map((p) => `<button class="ob-btn ob-btn--xs" type="button" data-note-path="${esc(p)}">${esc(state.byPath[p].name)} →</button>`).join("")}
          </div>
        </div>`;
    };

    return `
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px;">${tickerStrip}</div>
      <div class="ob-card ob-card--elevated" style="margin-bottom:14px;">
        <div class="ob-card__head">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${renderTickerLogoHtml(ticker, { sizeClass: "sm" })}
            <strong class="ob-mono">${esc(ticker)}</strong>
            <strong>볼트 심층 1화면 코크핏 · SEC · DCF · 어닝콜 · 위키</strong>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="ob-btn ob-btn--xs ob-btn--primary" type="button" onclick="window.JMOS && window.JMOS.jumpToTicker('${esc(ticker)}')">🔬 실시간 차트·DCF랩 →</button>
            ${stockNote ? `<button class="ob-btn ob-btn--xs" type="button" data-note-path="${esc(stockNote.path)}">투자 논리 →</button>` : ""}
            ${valNote ? `<button class="ob-btn ob-btn--xs" type="button" data-note-path="${esc(valNote.path)}">다모다란 DCF →</button>` : ""}
            ${entityNote ? `<button class="ob-btn ob-btn--xs ob-btn--ai" type="button" data-note-path="${esc(entityNote.path)}">LLM 위키 →</button>` : ""}
          </div>
        </div>
        <div class="ob-card__body">
          <div class="val-macro-strip" style="margin-bottom:14px;">
            <div class="val-kpi-box">
              <span class="val-kpi-box__label">POSITION / SECTOR</span>
              <span class="val-kpi-box__val" style="font-size:14px;">${esc(stockNote?.props.position || (valRow ? "WATCHLIST" : "TRACKING"))} · ${esc(stockNote?.props.sector || valRow?.sector || "−")}</span>
            </div>
            <div class="val-kpi-box">
              <span class="val-kpi-box__label">PRICE vs INTRINSIC (DCF)</span>
              <span class="val-kpi-box__val ob-mono">${curPx != null ? `${fmtM(curPx)} / ${fmtM(ivPx)}` : "미산출"}</span>
            </div>
            <div class="val-kpi-box">
              <span class="val-kpi-box__label">MARGIN OF SAFETY / PROB</span>
              <span class="val-kpi-box__val ob-mono">${mosPct != null ? `${fmtP(mosPct, true)} (${fmtP(probUv)})` : "대기"}</span>
            </div>
            <div class="val-kpi-box">
              <span class="val-kpi-box__label">NEXT REVIEW / LINKED NOTES</span>
              <span class="val-kpi-box__val ob-mono">${esc(stockNote?.props.next_review || "−")} · ${bucket.total || 0}건</span>
            </div>
          </div>
          ${chartHtml}
          <div class="grid-2" style="gap:14px;margin-top:14px;align-items:start;">
            <div class="ob-card" style="margin-bottom:0;">
              <div class="ob-card__head"><span>핵심 투자 논리 &amp; 위키 요약</span></div>
              <div class="ob-card__body">
                ${stockNote
                  ? `<div style="margin-bottom:10px;font-size:13px;"><strong>THESIS:</strong> ${esc(stockNote.props.thesis || "−")}</div>
                     <div style="margin-bottom:10px;font-size:12.5px;color:var(--muted);"><strong>QUESTION:</strong> ${esc(stockNote.props.question || "−")}</div>`
                  : `<div style="font-size:12.5px;color:var(--muted);">등록된 <code>6. Resources/Stocks/${esc(ticker)}</code> 투자 논리 노트가 없습니다.</div>`}
                ${entityNote
                  ? `<div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--divider);">
                       <div class="jmos-kicker" style="margin-bottom:6px;">WIKI ENTITY SUMMARY ${renderAuthorBadge(entityNote)}</div>
                       <div style="font-size:12.5px;color:var(--ink-2);line-height:1.58;">${esc((entityNote.body || "").replace(/^#+.*$/gm, "").trim().slice(0, 340))}...</div>
                     </div>`
                  : ""}
              </div>
            </div>
            <div class="ob-card" style="margin-bottom:0;">
              <div class="ob-card__head"><span>1차 근거 · SEC 공시 · 밸류에이션 · 내 생각</span></div>
              <div class="ob-card__body">
                ${renderLinkList("밸류에이션 데스크 (Story · Decision)", bucket.desk_notes)}
                ${renderLinkList("어닝콜 · 대형 행사 시계열", [...(bucket.call_notes || []), ...(bucket.event_notes || [])])}
                ${renderLinkList("최신 SEC 공시 (EDGAR)", [...(bucket.sec_notes || [])].reverse(), 8)}
                ${renderLinkList("개인 생각 · 참고 노트", bucket.thought_notes)}
                ${renderLinkList("관련 위키 종합", bucket.wiki_notes, 6)}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderInvestingView() {
    const stocks = state.notes
      .filter((n) => n.folder === "6. Resources/Stocks")
      .sort((a, b) => a.name.localeCompare(b.name));

    const callSourceMap = {
      NVDA: "9. Wiki/Sources/src-nvda-earnings-calls-fy25-fy27.md",
      AVGO: "9. Wiki/Sources/src-avgo-earnings-calls-fy24-fy26.md",
      MRVL: "9. Wiki/Sources/src-mrvl-earnings-calls-fy25-fy27.md",
      GOOGL: "9. Wiki/Sources/src-googl-earnings-calls-2024-2026.md",
      SPCX: "9. Wiki/Sources/src-spcx-earnings-calls-2026.md",
      ANT: "9. Wiki/Entities/Anthropic.md",
    };

    const eventSourceMap = {
      NVDA: "9. Wiki/Sources/src-nvda-gtc-taipei-analyst-qa-2026.md",
      MRVL: "9. Wiki/Sources/src-mrvl-investor-day-2026.md",
    };

    const stockCards = stocks
      .map((s) => {
        const ticker = String(s.props.ticker || s.name.split(" ")[0]).toUpperCase();
        const hubBucket = state.tickersIndex[ticker] || {};
        const wikiTarget = resolveNoteLink(s.props.wiki || ticker) || (hubBucket.entity_note ? state.byPath[hubBucket.entity_note] : null);
        const callPath = (hubBucket.call_notes && hubBucket.call_notes[0]) || callSourceMap[ticker];
        const eventPath = (hubBucket.event_notes && hubBucket.event_notes[0]) || eventSourceMap[ticker];
        const valNote = hubBucket.valuation_note ? state.byPath[hubBucket.valuation_note] : null;
        const posLabel = String(s.props.position || "HOLDING").trim();
        const isCore = /보유|core|holding/i.test(posLabel);
        const isWatch = /관심|watch|점검/i.test(posLabel);
        const isSold = /매도|기각|exit/i.test(posLabel);
        const sigCls = isSold ? "falsified" : isWatch ? "watch" : isCore ? "lock" : "cruise";
        const pulseColor = isSold ? "crimson" : isWatch ? "amber" : isCore ? "prism" : "cyan";
        const sigIconHtml = isCore ? renderPrismStarSvg(12) : isSold ? "✕" : isWatch ? "△" : "◎";

        const valMiniHtml = valNote && valNote.props
          ? (() => {
              const cur = Number(valNote.props.current_price) || 0;
              const iv = Number(valNote.props.intrinsic_value) || 0;
              const mos = Number(valNote.props.mos_pct) || 0;
              const prob = Number(valNote.props.prob_undervalued) || 0;
              const mosClr = mos >= 20 ? "var(--up)" : mos >= 0 ? "var(--warning)" : "var(--down)";
              return `
                <div class="val-stock-mini">
                  <div class="val-stock-mini__item"><span class="val-stock-mini__k">현재가</span><span class="val-stock-mini__v">$${cur.toFixed(2)}</span></div>
                  <div class="val-stock-mini__item"><span class="val-stock-mini__k">내재가치</span><span class="val-stock-mini__v" style="color:var(--accent-ink);">$${iv.toFixed(2)}</span></div>
                  <div class="val-stock-mini__item"><span class="val-stock-mini__k">안전마진</span><span class="val-stock-mini__v" style="color:${mosClr};">${mos >= 0 ? "+" : ""}${mos.toFixed(1)}%</span></div>
                  <div class="val-stock-mini__item"><span class="val-stock-mini__k">저평가확률</span><span class="val-stock-mini__v">${prob.toFixed(0)}%</span></div>
                </div>
              `;
            })()
          : "";
        return `
          <article class="truth-thesis-card ${isCore ? "is-core" : ""}" data-pulse-color="${pulseColor}">
            <div class="truth-thesis-tier1">
              <div class="truth-thesis-title-wrap">
                ${renderTickerLogoHtml(ticker, { sizeClass: "val-logo-tile" })}
                <div style="min-width:0;">
                  <div class="truth-thesis-name" title="${esc(s.name)}"><span class="ob-mono" style="font-size:11.5px;margin-right:5px;color:var(--brand-bright);">${esc(ticker)}</span>${esc(s.name)}</div>
                  <div class="truth-thesis-sub">${esc(s.props.sector || "Core Research")} · Review ${esc(s.props.next_review || "—")}</div>
                </div>
              </div>
              <span class="sig-badge ${sigCls}">${sigIconHtml} ${esc(posLabel)}</span>
            </div>

            <div style="flex:1;display:flex;flex-direction:column;gap:8px;">
              ${valMiniHtml}
              <div style="font-size:13px;line-height:1.58;color:var(--ink-1);">
                <span class="ob-mono" style="font-size:10.5px;color:var(--brand-soft);letter-spacing:0.06em;margin-right:5px;">THESIS</span>${esc(s.props.thesis || "—")}
              </div>
              <div style="font-size:12.5px;line-height:1.55;color:var(--ink-3);">
                <span class="ob-mono" style="font-size:10.5px;letter-spacing:0.06em;margin-right:5px;">QUESTION</span>${esc(s.props.question || "—")}
              </div>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:6px;padding-top:11px;border-top:1px solid var(--divider);">
              <button class="ob-btn ob-btn--xs" data-note-path="${esc(s.path)}" data-pulse-color="${pulseColor}">투자 논리 →</button>
              ${hubBucket.valuation_note && state.byPath[hubBucket.valuation_note] ? `<button class="ob-btn ob-btn--xs ob-btn--primary" data-note-path="${esc(hubBucket.valuation_note)}">DCF 모델</button>` : ""}
              ${callPath && state.byPath[callPath] ? `<button class="ob-btn ob-btn--xs" data-note-path="${esc(callPath)}">어닝콜</button>` : ""}
              ${eventPath && state.byPath[eventPath] ? `<button class="ob-btn ob-btn--xs" data-note-path="${esc(eventPath)}">행사 5-Box</button>` : ""}
              ${wikiTarget ? `<button class="ob-btn ob-btn--xs" data-note-path="${esc(wikiTarget.path)}">위키 엔티티</button>` : ""}
            </div>
          </article>
        `;
      })
      .join("");

    const wikiNotes = state.notes.filter((n) => n.top_folder === "9. Wiki");
    const valRowsCount = getValuationRows().length;
    let subContent = "";

    if (state.investingSubtab === "cockpit") {
      subContent = renderSingleTickerCockpit();
    } else if (state.investingSubtab === "valuation") {
      subContent = `
        ${renderValuationDeskPanel({ compact: false })}
        <div class="grid-2">
          <div>${renderQuickPreviewPanel("10. Equity Desk/01_Macro_Desk/US_Macro_Pulse.md", "MARTHINSEN 3-SECTOR MACRO PULSE · 미국 거시경제 진단")}</div>
          <div>${renderQuickPreviewPanel("10. Equity Desk/BOOK_REFERENCES.md", "THEORY & GLOSSARY · 다모다란 · 마틴센 번역서 레퍼런스")}</div>
        </div>
      `;
    } else if (state.investingSubtab === "stocks") {
      subContent = `
        <div class="grid-3" style="margin-bottom:24px;">${stockCards}</div>
        <div class="grid-2">
          <div>${renderQuickPreviewPanel("9. Wiki/매크로 스냅샷.md", "FRED MACRO SNAPSHOT · 거시 지표 및 점검 트리거")}</div>
          <div>${renderQuickPreviewPanel("9. Wiki/AI 인프라 신용 점검.md", "AI INFRA CREDIT · 보증 · XPV · FCF 신용 점검")}</div>
        </div>
      `;
    } else if (state.investingSubtab === "hub") {
      subContent = renderTickerThemeHub();
    } else if (state.investingSubtab === "calls") {
      const callPaths = [
        "9. Wiki/Sources/src-nvda-earnings-calls-fy25-fy27.md",
        "9. Wiki/Sources/src-nvda-gtc-taipei-analyst-qa-2026.md",
        "9. Wiki/Sources/src-avgo-earnings-calls-fy24-fy26.md",
        "9. Wiki/Sources/src-mrvl-earnings-calls-fy25-fy27.md",
        "9. Wiki/Sources/src-mrvl-investor-day-2026.md",
        "9. Wiki/Sources/src-googl-earnings-calls-2024-2026.md",
        "9. Wiki/Sources/src-spcx-earnings-calls-2026.md",
      ];
      subContent = `<div class="grid-2">${callPaths.map((p) => renderQuickPreviewPanel(p)).join("")}</div>`;
    } else {
      let filteredWiki = wikiNotes;
      if (state.wikiFilter === "entity") filteredWiki = wikiNotes.filter((n) => n.folder === "9. Wiki/Entities");
      else if (state.wikiFilter === "concept") filteredWiki = wikiNotes.filter((n) => n.folder === "9. Wiki/Concepts");
      else if (state.wikiFilter === "synthesis") filteredWiki = wikiNotes.filter((n) => n.props.wiki_type === "synthesis");
      else if (state.wikiFilter === "source") filteredWiki = wikiNotes.filter((n) => n.folder === "9. Wiki/Sources" && !n.name.startsWith("src-sec-"));
      else if (state.wikiFilter === "sec") filteredWiki = wikiNotes.filter((n) => n.name.startsWith("src-sec-") || n.name === "SEC 공시");

      subContent = `
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px;">
          <button class="ob-chip ${state.wikiFilter === "all" ? "is-active" : ""}" data-wiki-filter="all">ALL WIKI (${wikiNotes.length})</button>
          <button class="ob-chip ${state.wikiFilter === "synthesis" ? "is-active" : ""}" data-wiki-filter="synthesis">SYNTHESES · 종합/매크로/신용/IR</button>
          <button class="ob-chip ${state.wikiFilter === "entity" ? "is-active" : ""}" data-wiki-filter="entity">ENTITIES · 기업/인물</button>
          <button class="ob-chip ${state.wikiFilter === "concept" ? "is-active" : ""}" data-wiki-filter="concept">CONCEPTS · 개념</button>
          <button class="ob-chip ${state.wikiFilter === "source" ? "is-active" : ""}" data-wiki-filter="source">SOURCES · 어닝콜/일반 출처</button>
          <button class="ob-chip ${state.wikiFilter === "sec" ? "is-active" : ""}" data-wiki-filter="sec">SEC EDGAR (75)</button>
        </div>
        ${renderBaseTable(
          `LLM WIKI DIRECTORY (${filteredWiki.length})`,
          ["WIKI PAGE", "TYPE / FOLDER", "TICKER / CREDIBILITY", "UPDATED"],
          filteredWiki.map((n) => [
            noteLinkHTML(n.path, n.name),
            `<span class="ob-badge">${esc(n.props.wiki_type || n.folder)}</span>`,
            `<span class="ob-mono">${esc(n.props.ticker || n.props.credibility || "−")}</span>`,
            `<span class="ob-mono">${esc(n.mtime)}</span>`,
          ])
        )}
      `;
    }

    return `
      <div class="ob-card ob-card--elevated">
        <div class="ob-card__head">
          <div>
            <div class="tl-ts-eyebrow" style="margin-bottom:3px;">INVESTING &amp; LLM WIKI · CORE 6 RESEARCH</div>
            <div style="font-size:16px;font-weight:800;color:var(--ink-1);letter-spacing:-0.015em;">J·MOS 볼트 투자 리서치 &amp; LLM 위키</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="ob-btn ob-btn--xs" data-note-path="9. Wiki/overview.md">WIKI OVERVIEW</button>
            <button class="ob-btn ob-btn--xs" data-note-path="9. Wiki/index.md">WIKI INDEX</button>
            <button class="ob-btn ob-btn--xs" data-note-path="9. Wiki/공식 보도자료.md">OFFICIAL IR</button>
            <button class="ob-btn ob-btn--xs" data-note-path="9. Wiki/SEC 공시.md">SEC FILINGS</button>
            ${state.byPath["10. Equity Desk/04_Dashboards/US_Stock_Desk.md"] ? `<button class="ob-btn ob-btn--xs ob-btn--primary" data-note-path="10. Equity Desk/04_Dashboards/US_Stock_Desk.md">VALUATION DESK</button>` : ""}
            ${state.byPath["10. Equity Desk/01_Macro_Desk/US_Macro_Pulse.md"] ? `<button class="ob-btn ob-btn--xs" data-note-path="10. Equity Desk/01_Macro_Desk/US_Macro_Pulse.md">MACRO PULSE</button>` : ""}
          </div>
        </div>
        <div class="ob-card__body">
          ${state.investingSubtab === "cockpit" ? "" : (window.SIGMA_V2 ? window.SIGMA_V2.renderEarningsChartPanel() : "")}
          <div class="tl-subtab-bar" role="tablist" aria-label="투자 리서치 카테고리">
            <button class="tl-subtab-pill ${state.investingSubtab === "valuation" ? "is-active" : ""}" data-inv-sub="valuation" data-pulse-color="violet">가치평가·거시 데스크 <span class="tl-subtab-cnt">${valRowsCount}</span></button>
            <button class="tl-subtab-pill ${state.investingSubtab === "cockpit" ? "is-active" : ""}" data-inv-sub="cockpit" data-pulse-color="prism">🎯 종목 1화면 코크핏 <span class="tl-subtab-cnt">${Object.keys(state.tickersIndex || {}).length}</span></button>
            <button class="tl-subtab-pill ${state.investingSubtab === "stocks" ? "is-active" : ""}" data-inv-sub="stocks" data-pulse-color="prism">핵심 보유 6종목 <span class="tl-subtab-cnt">${stocks.length}</span></button>
            <button class="tl-subtab-pill ${state.investingSubtab === "calls" ? "is-active" : ""}" data-inv-sub="calls" data-pulse-color="cyan">어닝콜 시계열 <span class="tl-subtab-cnt">48</span></button>
            <button class="tl-subtab-pill ${state.investingSubtab === "wiki" ? "is-active" : ""}" data-inv-sub="wiki" data-pulse-color="violet">LLM 위키 <span class="tl-subtab-cnt">${wikiNotes.length}</span></button>
            <button class="tl-subtab-pill ${state.investingSubtab === "hub" ? "is-active" : ""}" data-inv-sub="hub" data-pulse-color="cyan">티커·테마 허브 <span class="tl-subtab-cnt">${Object.keys(state.tickersIndex || {}).length}</span></button>
          </div>
          ${subContent}
        </div>
      </div>
    `;
  }

  function renderQuickPreviewPanel(relPath, customTitle) {
    const n = state.byPath[relPath];
    if (!n) return "";
    const rawCount = Array.isArray(n.props.raw) ? n.props.raw.length : 0;
    return `
      <div class="ob-card" style="margin-bottom:0;">
        <div class="ob-card__head">
          <span>${noteLinkHTML(n.path, customTitle || n.name)}</span>
          <div style="display:flex;gap:6px;align-items:center;">
            ${rawCount ? `<span class="ob-badge ob-badge--info">${rawCount} TRANSCRIPTS</span>` : ""}
            <button class="ob-btn ob-btn--xs" data-note-path="${esc(n.path)}">OPEN FULL →</button>
          </div>
        </div>
        <div class="ob-card__body md-body" style="max-height:340px;overflow-y:auto;font-size:13.2px;">
          ${renderMarkdown(n.body.slice(0, 1800), n)}
        </div>
      </div>
    `;
  }

  /* 5. Full Vault Explorer + Note Reader & Editor View */
  function renderExplorerView() {
    const folders = {};
    for (const n of state.notes) {
      const f = n.top_folder;
      if (!folders[f]) folders[f] = [];
      folders[f].push(n);
    }

    const folderHtml = Object.keys(folders)
      .sort()
      .map((f) => {
        const items = folders[f].sort((a, b) => a.name.localeCompare(b.name));
        const collapsed = Boolean(state.collapsedFolders[f]);
        return `
          <div class="folder-group">
            <div class="folder-header" data-toggle-folder="${esc(f)}">
              <span>${collapsed ? "+" : "−"} ${esc(f)}</span>
              <span class="ob-badge">${items.length}</span>
            </div>
            ${
              collapsed
                ? ""
                : `<div class="folder-items">${items
                    .map(
                      (n) =>
                        `<div class="file-item ${n.path === state.currentNotePath ? "active" : ""}" data-note-path="${esc(n.path)}" title="${esc(n.path)}">
                          <span style="overflow:hidden;text-overflow:ellipsis;">${esc(n.name)}</span>
                        </div>`
                    )
                    .join("")}</div>`
            }
          </div>
        `;
      })
      .join("");

    const note = state.byPath[state.currentNotePath] || state.notes[0];
    if (!note) return "<div class='ob-card'><div class='ob-card__body'>NO NOTE FOUND.</div></div>";

    const isClipping = note.top_folder === "Clippings";
    const isTempThought = note.props.kind === "생각" && (!note.props.stage || note.props.stage === "임시");
    const propKeys = Object.keys(note.props);

    const propsHtml = propKeys.length
      ? `<div class="props-grid">${propKeys
          .map((k) => `<span class="prop-chip"><span class="prop-key">${esc(k)}:</span> <span>${formatPropVal(note.props[k])}</span></span>`)
          .join("")}</div>`
      : "";

    const provenanceHtml =
      note.top_folder === "9. Wiki"
        ? `<div class="ob-block" style="padding:10px 14px;margin-bottom:14px;border:2px solid var(--frame);">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
              <div>${renderAuthorBadge(note)} <span class="ob-mono" style="font-size:12px;margin-left:6px;">COMPILED: ${esc(note.props.last_compiled || note.props.updated || note.mtime)}</span></div>
              ${
                note.stale_sources && note.stale_sources.length
                  ? `<span class="ob-badge ob-badge--warning">⚠ 재합성 권장 · 신규 출처 ${note.stale_sources.length}건</span>`
                  : `<span class="ob-badge ob-badge--low">✓ 출처 최신 일치</span>`
              }
            </div>
            ${
              note.stale_sources && note.stale_sources.length
                ? `<div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px;">
                    ${note.stale_sources
                      .map((sp) => {
                        const sn = state.byPath[sp];
                        return sn ? `<button class="ob-btn ob-btn--xs" data-note-path="${esc(sp)}">갱신된 출처: ${esc(sn.name)} →</button>` : "";
                      })
                      .join("")}
                  </div>`
                : ""
            }
          </div>`
        : "";

    const backlinksHtml = note.backlinks && note.backlinks.length
      ? `<div style="margin-top:32px;padding-top:16px;border-top:1px solid var(--divider);">
          <div class="label" style="margin-bottom:10px;color:var(--muted);">BACKLINKS · 이 노트를 인용한 연결 노트 (${note.backlinks.length})</div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            ${note.backlinks
              .map((bp) => {
                const bn = state.byPath[bp];
                return bn ? `<button class="ob-btn ob-btn--xs" data-note-path="${esc(bn.path)}">${esc(bn.name)} →</button>` : "";
              })
              .join("")}
          </div>
        </div>`
      : "";

    let readerBodyHtml = "";
    if (state.editingNote && !isClipping) {
      const fullRaw = editorRawFor(note);
      readerBodyHtml = `
        <div style="margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
            <span class="ob-mono" style="font-size:12px;color:var(--muted);">EDIT MARKDOWN &amp; FRONTMATTER (## 원래 메모 보존 원칙 준수)</span>
            ${
              isTempThought
                ? `<button class="ob-btn ob-btn--ai ob-btn--xs" id="btn-insert-perm-template">+ 영구 생각 AI 확장 섹션 틀 삽입</button>`
                : ""
            }
          </div>
          ${window.JMOS_V18 ? window.JMOS_V18.renderEditorToolbar(note) : ""}
          <textarea id="note-editor-textarea" class="textarea" style="min-height:460px;font-family:var(--font-mono);font-size:13px;">${esc(fullRaw)}</textarea>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button class="ob-btn ob-btn--sm" id="btn-cancel-edit">CANCEL</button>
          <button class="ob-btn ob-btn--primary ob-btn--sm" id="btn-save-edit">COMMIT CHANGES +</button>
        </div>
      `;
    } else {
      readerBodyHtml = `
        ${provenanceHtml}
        ${propsHtml}
        <div class="md-body">${renderMarkdown(note.body, note)}</div>
        ${
          note.truncated
            ? `<div style="margin-top:18px;"><button class="ob-btn ob-btn--primary" id="btn-load-full-clipping">LOAD FULL TRANSCRIPT (${(note.size / 1024).toFixed(1)} KB) →</button></div>`
            : ""
        }
        ${backlinksHtml}
        ${window.SIGMA_V2 ? window.SIGMA_V2.renderGraphPanel(note) : ""}
      `;
    }

    const splitActive = Boolean(window.SIGMA_V2 && window.SIGMA_V2.state.splitActive);

    return `
      <div class="explorer-layout ${splitActive ? "is-split" : ""}">
        <button class="ob-btn ob-btn--sm mobile-tree-toggle" id="btn-mobile-tree-toggle">
          ${state.mobileTreeOpen ? "− CLOSE VAULT FOLDERS · 폴더 목록 닫기" : `+ OPEN VAULT FOLDERS · 폴더 목록 열기 (${state.notes.length})`}
        </button>
        <aside class="sidebar ${state.mobileTreeOpen ? "mobile-open" : ""}" aria-label="볼트 폴더 트리">
          <div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:10px;border-bottom:1px solid var(--divider);margin-bottom:10px;">
            <span class="label">VAULT TREE</span>
            <button class="ob-btn ob-btn--xs" id="btn-back-history" ${state.historyStack.length ? "" : "disabled"}>← BACK</button>
          </div>
          ${folderHtml}
        </aside>

        <section class="note-reader">
          <div class="note-top-meta">
            <div>
              <div class="note-path">${esc(note.path)}</div>
              <h2 style="margin:6px 0 0;font-family:var(--font-sans);font-weight:800;font-size:22px;line-height:28px;color:var(--ink-1);">${esc(note.name)}</h2>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              <button class="ob-btn ob-btn--xs ${splitActive ? "ob-btn--ai" : ""}" id="btn-toggle-split" title="좌측 원문/위키 + 우측 생각/종목 노트 동시 비교·편집">
                ${splitActive ? "CLOSE SPLIT [✕]" : "◨ SPLIT PANE · 좌우 분할 비교·편집"}
              </button>
              ${note.props && note.props.publish === true ? `<span class="ob-badge ob-badge--low" title="선별 공개 채널(publish: true) 포함 노트">🌐 PUBLIC</span>` : ""}
              ${renderAuthorBadge(note)}
              ${
                isClipping
                  ? `<span class="ob-badge ob-badge--warning" title="CLAUDE.md 규칙에 따라 Clippings 원본은 수정하지 않고 보존합니다">RAW CLIPPING · READ ONLY</span>`
                  : `<button class="ob-btn ob-btn--xs ${state.editingNote ? "ob-btn--primary" : ""}" id="btn-toggle-edit" title="Safe Write 모드에서는 확인 후 본문 편집 모드로 전환합니다">${
                      state.editingNote ? "VIEW MODE" : (state.safeWriteMode ? "FULL EDIT 🔒" : "EDIT NOTE")
                    }</button>`
              }
              <a href="https://github.com/${esc(state.repo)}/blob/${encodeRepoPath(state.defaultBranches[state.repo] || "HEAD")}/${encodeRepoPath(note.path)}" target="_blank" rel="noopener" class="ob-btn ob-btn--xs">GITHUB ↗</a>
            </div>
          </div>
          ${readerBodyHtml}
        </section>

        ${window.SIGMA_V2 ? window.SIGMA_V2.renderSplitPaneRight(state, renderMarkdown, serializeFrontmatterJS) : ""}
      </div>
    `;
  }

  function editorRawFor(note) {
    const es = state.editSession;
    if (es && es.path === note.path) return es.raw;
    return serializeFrontmatterJS(note.props, note.body);
  }

  function normalizeTabRoute(tabId) {
    if (tabId === "macro") {
      state.activeTab = "invest";
      state.investSubtab = "macro";
    } else if (tabId === "alpha") {
      state.activeTab = "invest";
      state.investSubtab = "alpha";
    } else if (tabId === "investing") {
      state.activeTab = "invest";
      state.investSubtab = "vault_desk";
    } else if (tabId === "invest") {
      state.activeTab = "invest";
    } else if (["triage", "inbox", "thoughts", "explorer"].includes(tabId)) {
      state.activeTab = tabId;
    } else {
      state.activeTab = "triage";
    }
  }

  /* 데이터가 뒤늦게 도착해 화면을 다시 그릴 때 쓴다. 입력 중이던 글과 커서를 유지한다. */
  function refreshView() {
    const container = document.getElementById("view-container");
    if (!container || typeof container.querySelectorAll !== "function") {
      renderAll();
      return;
    }
    const where = () => `${state.activeTab}|${state.investSubtab}|${state.currentNotePath}`;
    const before = where();
    const kept = [];
    for (const el of container.querySelectorAll("textarea[id],input[id]")) {
      if (["checkbox", "radio", "file", "button"].includes(el.type)) continue;
      if (el.value !== el.defaultValue || el === document.activeElement) {
        kept.push({ id: el.id, value: el.value, focus: el === document.activeElement, start: el.selectionStart, end: el.selectionEnd, top: el.scrollTop });
      }
    }
    renderAll();
    if (where() !== before) return;
    for (const k of kept) {
      const el = document.getElementById(k.id);
      if (!el) continue;
      if (el.value !== k.value) el.value = k.value;
      if (k.focus) {
        el.focus({ preventScroll: true });
        try {
          el.setSelectionRange(k.start, k.end);
        } catch (_) {}
        el.scrollTop = k.top;
      }
    }
  }

  function renderAll() {
    renderAllNow();
    if (window.JMOS_FILES && typeof window.JMOS_FILES.afterRender === "function") window.JMOS_FILES.afterRender();
    if (window.JMOS_ALERTS && typeof window.JMOS_ALERTS.refreshBadge === "function") window.JMOS_ALERTS.refreshBadge();
  }

  function renderAllNow() {
    if (window.JMOS && typeof window.JMOS.renderSyncQueueBanner === "function") {
      window.JMOS.renderSyncQueueBanner();
    }
    renderStatsStrip();
    const isInvestFamily = ["invest", "macro", "alpha", "investing"].includes(state.activeTab);
    if (isInvestFamily && state.activeTab !== "invest") {
      normalizeTabRoute(state.activeTab);
    }
    document.querySelectorAll(".ob-nav__link, .mobile-bottom-nav__btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-tab") === state.activeTab);
    });
    // Show scrolling stock ticker tape ONLY on 투자 대시보드 (hidden on 홈, 생각·참고, 볼트·위키)
    const tapeBar = document.getElementById("jmos-tape-bar");
    if (tapeBar) {
      tapeBar.style.display = state.activeTab === "invest" ? "flex" : "none";
    }
    const container = document.getElementById("view-container");
    if (!container) return;

    // 1. Unified Investment Dashboard (overview | macro | alpha | vault_desk)
    if (state.activeTab === "invest") {
      if (window.JMOS_V19 && typeof window.JMOS_V19.renderInvestDashboard === "function") {
        window.JMOS_V19.renderInvestDashboard(container);
        return;
      }
      if (window.JMOS && typeof window.JMOS.renderMacroView === "function") {
        window.JMOS.renderMacroView(container);
        return;
      }
    }

    // Zero-auth hybrid mode: 홈 / 생각·참고 / 볼트·위키 ALL open in public_readonly mode (325 filtered notes).
    // Only fully locked mode (no vault-index.json and no PAT) displays renderLockedView().
    if (state.mode === "locked") {
      document.title = "J·MOS — Personal Macro, Alpha & Life OS";
      container.innerHTML = renderLockedView();
      return;
    }

    if (state.activeTab === "inbox" && window.JMOS_INBOX) {
      document.title = "📥 수집함 · J·MOS";
      window.JMOS_INBOX.renderView(container);
      return;
    }

    if (state.activeTab === "thoughts") {
      document.title = "💡 생각 · 참고 · 영구노트 · J·MOS";
      if (window.JMOS_V19 && typeof window.JMOS_V19.renderThoughtsV19View === "function") {
        window.JMOS_V19.renderThoughtsV19View(container);
      } else {
        container.innerHTML = renderThoughtsView();
      }
    } else if (state.activeTab === "explorer") {
      const curNote = state.byPath[state.currentNotePath];
      document.title = curNote ? `${curNote.name} · J·MOS` : "📁 볼트 · 위키 · J·MOS";
      if (window.JMOS_V19 && typeof window.JMOS_V19.renderExplorerV19View === "function") {
        window.JMOS_V19.renderExplorerV19View(container);
      } else {
        container.innerHTML = renderExplorerView();
      }
      if (window.SIGMA_V2) {
        setTimeout(() => window.SIGMA_V2.mountGraphCanvas(state, openNote), 20);
      }
    } else {
      state.activeTab = "triage";
      document.title = "✦ 홈 · J·MOS";
      if (window.JMOS_V19 && typeof window.JMOS_V19.renderLifeHomeView === "function") {
        window.JMOS_V19.renderLifeHomeView(container);
      } else {
        container.innerHTML = renderTriageView();
      }
    }
  }

  /* -------------------- Navigation & Actions -------------------- */
  async function openNote(relPath, pushHistory = true) {
    const note = state.byPath[relPath];
    if (!note) {
      showToast(`노트를 찾지 못했습니다: ${relPath}`);
      return;
    }
    if (state.editingNote && state.currentNotePath !== relPath && !(await confirmLeaveEditor())) return;
    if (pushHistory && state.currentNotePath && state.currentNotePath !== relPath) {
      state.historyStack.push(state.currentNotePath);
    }
    state.currentNotePath = relPath;
    state.editingNote = false;
    state.editSession = null;
    state.mobileTreeOpen = false;
    state.collapsedFolders[note.top_folder] = false;
    state.activeTab = "explorer";
    renderAll();
    window.scrollTo({ top: 0, behavior: "auto" });
    try {
      const hash = `#note/${encodeURIComponent(relPath)}`;
      if (window.location.hash !== hash) window.history.replaceState(null, "", hash);
    } catch (_) {}

    if (note.truncated) {
      try {
        await ensureFullNoteBody(note);
        if (state.currentNotePath === relPath && !state.editingNote) refreshView();
      } catch (_) {}
    }
  }

  // 새로고침하거나 주소를 저장해도 같은 화면이 열리게 한다
  function syncTabHash() {
    const hash = state.activeTab === "explorer" && state.currentNotePath ? `#note/${encodeURIComponent(state.currentNotePath)}` : `#${state.activeTab}`;
    try {
      window.history.replaceState(null, "", state.activeTab === "triage" ? window.location.pathname + window.location.search : hash);
    } catch (_) {}
  }

  function currentEditorText() {
    const ta = document.getElementById("note-editor-textarea");
    return ta ? ta.value : null;
  }

  async function confirmLeaveEditor() {
    const text = currentEditorText();
    if (text === null || !state.editSession || text === state.editSession.raw) return true;
    return openConfirmDialog({
      title: "저장하지 않은 편집",
      message: "편집하던 내용이 저장되지 않았습니다. 버리고 나갈까요?",
      confirmText: "버리고 나가기",
      cancelText: "계속 편집",
      danger: true,
    });
  }

  // 최신 원문을 받아 편집기를 연다. 받지 못하고 본문이 일부뿐이면 열지 않는다.
  async function startEditing(relPath) {
    const note = state.byPath[relPath];
    if (!note || note.top_folder === "Clippings") return false;
    try {
      const base = await loadNoteForEdit(relPath);
      state.editSession = { path: relPath, raw: base.raw, baseSha: base.baseSha };
      if (base.error) showToast(`최신본을 확인하지 못해 불러온 내용으로 편집합니다: ${base.error.message}`);
      state.editingNote = true;
      return true;
    } catch (err) {
      showToast(err.message);
      return false;
    }
  }

  function cleanNoteTitle(title) {
    return (
      String(title || "")
        .replace(/[\\/:*?"<>|#^[\]]/g, "-")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 80)
        .replace(/[.\s]+$/, "")
        .replace(/^\.+/, "") || `메모 ${todayStr()}`
    );
  }

  function buildNewNotePayload(kind, title, body, opts = {}) {
    const today = todayStr();
    const safeTitle = cleanNoteTitle(title);
    const importance = opts.importance || "일반";
    const sourceVal = opts.source || "J·MOS 웹 수집함";
    const summaryVal = opts.summary || "";

    if (kind === "thought_temp") {
      const props = {
        entity: "자료",
        kind: "생각",
        stage: "임시",
        importance,
        captured: today,
        source: sourceVal,
      };
      if (summaryVal) props.summary = summaryVal;
      return {
        path: `6. Resources/Thoughts/${safeTitle}.md`,
        content: serializeFrontmatterJS(props, `## 원래 메모\n${body.trim()}\n`),
      };
    }

    if (kind === "thought_perm") {
      const props = {
        entity: "자료",
        kind: "생각",
        stage: "영구",
        importance,
        pinned: false,
        summary: summaryVal || safeTitle,
        source: sourceVal,
        captured: today,
        reviewed: today,
        publish: false,
      };
      const tpl = `## 주장\n${body.trim()}\n\n## 근거 · 연결 (AI 확장)\n- \n\n## 반대로 볼 수 있는 점 (AI 확장)\n- \n\n## 이어지는 생각 (AI 확장)\n- \n\n## 원래 메모\n${body.trim()}\n`;
      return {
        path: `6. Resources/Thoughts/${safeTitle}.md`,
        content: serializeFrontmatterJS(props, tpl),
      };
    }

    if (kind === "reference") {
      const props = {
        entity: "자료",
        kind: "참고",
        importance,
        source: sourceVal,
        summary: summaryVal || safeTitle,
        captured: today,
      };
      return {
        path: `6. Resources/References/${safeTitle}.md`,
        content: serializeFrontmatterJS(props, `## 메모\n${body.trim()}\n`),
      };
    }

    if (kind === "task" || kind === "schedule") {
      const props = {
        entity: "할일",
        done: false,
        type: kind === "schedule" ? "일정" : "일반",
        do_date: opts.date || "",
        priority: importance === "중요" ? 1 : 2,
        box: ["[[나]]"],
        captured: today,
        source: sourceVal,
      };
      return {
        path: `5. Tasks/${safeTitle}.md`,
        content: serializeFrontmatterJS(props, `${body.trim()}\n`),
      };
    }

    const props = {
      captured: today,
      source: sourceVal,
    };
    return {
      path: `0. Inbox/${safeTitle}.md`,
      content: serializeFrontmatterJS(props, `${body.trim()}\n`),
    };
  }

  async function saveNewInboxNote(kind, title, body, opts = {}) {
    if (!title.trim()) {
      showToast("제목을 입력하세요.");
      return { synced: false, queued: false };
    }
    const payload = buildNewNotePayload(kind, title, body, opts);
    if (state.token) showToast(`저장하는 중: ${payload.path}`);
    const res = await createNote(payload.path, payload.content, `feat(inbox): add ${payload.path} via J·MOS Web`);
    renderAll();
    showToast(describeSaveResult(res, `저장했습니다: ${res.path}`));
    return res;
  }

  /* -------------------- Search Modal -------------------- */
  function openSearchModal(initialQuery = "") {
    const modal = document.getElementById("search-modal");
    const input = document.getElementById("search-input");
    if (!modal || !input) return;
    modal.classList.add("open");
    input.value = initialQuery;
    input.focus();
    runSearch(initialQuery);
  }

  function runSearch(query) {
    const box = document.getElementById("search-results");
    if (!box) return;
    const q = String(query || "").trim().toLowerCase();
    if (!q) {
      box.innerHTML = `<div style="color:var(--muted);font-size:13px;">${state.notes.length}개 노트 제목·본문·속성·한영 별칭(예: 엔비디아↔NVDA, 베라루빈, 다모다란)에서 실시간 검색합니다.</div>`;
      return;
    }
    const terms = expandSearchTerms(q);
    const expandedExtras = terms.slice(1, 7);
    const matches = [];
    for (const n of state.notes) {
      const lowName = n.name.toLowerCase();
      const propStr = JSON.stringify(n.props || {}).toLowerCase() + " " + (n.tickers || []).join(" ").toLowerCase();
      const lowBody = (n.body || "").toLowerCase();
      let score = 0;
      let hitTerm = q;
      for (let ti = 0; ti < terms.length; ti++) {
        const t = terms[ti];
        const w = ti === 0 ? 1.5 : 1.0;
        const nameHit = lowName.includes(t);
        const propHit = propStr.includes(t);
        const bodyHit = lowBody.includes(t);
        if (nameHit || propHit || bodyHit) {
          const s = ((nameHit ? 10 : 0) + (propHit ? 5 : 0) + (bodyHit ? 1 : 0)) * w;
          if (s > score) {
            score = s;
            hitTerm = t;
          }
        }
      }
      if (score > 0) matches.push({ note: n, score, hitTerm });
    }
    matches.sort((a, b) => b.score - a.score || String(b.note.mtime || "").localeCompare(String(a.note.mtime || "")));
    const top = matches.slice(0, 30);
    const aliasHintHtml = expandedExtras.length
      ? `<div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-bottom:10px;font-size:11.5px;color:var(--muted);">
          <span class="ob-badge ob-badge--ai">한/영 별칭 확장</span>
          <span>${esc(expandedExtras.join(" · "))}</span>
         </div>`
      : "";
    if (!top.length) {
      box.innerHTML = `${aliasHintHtml}<div style="color:var(--muted);font-size:13px;">NO RESULTS FOR '${esc(query)}'.</div>`;
      return;
    }
    box.innerHTML =
      aliasHintHtml +
      top
        .map(({ note, hitTerm }) => {
          const idx = (note.body || "").toLowerCase().indexOf(hitTerm);
          const snippet =
            idx >= 0
              ? note.body.slice(Math.max(0, idx - 45), idx + 110)
              : note.props.summary || (note.body || "").slice(0, 120);
          return `
            <div class="file-item" data-note-path="${esc(note.path)}" style="padding:10px;border-bottom:1px solid var(--hairline);white-space:normal;display:block;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;gap:6px;">
                <strong style="color:var(--ink);font-size:14px;">${esc(note.name)}</strong>
                <span class="ob-badge">${esc(note.top_folder)}</span>
              </div>
              <div style="font-size:12.5px;color:var(--muted);">${esc(snippet.replace(/\s+/g, " "))}</div>
            </div>
          `;
        })
        .join("");
  }

  /* -------------------- Auth Modal -------------------- */
  function openAuthModal() {
    const modal = document.getElementById("auth-modal");
    const body = document.getElementById("auth-modal-body");
    if (!modal || !body) return;
    const localEnc = localStorage.getItem(STORAGE_KEYS.tokenEnc);
    const hasAnyEnc = Boolean(localEnc || state.cloudVaultEnc);
    const autoLoginActive = Boolean(localStorage.getItem(STORAGE_KEYS.tokenPlain));

    body.innerHTML = `
      <div class="ob-block ob-tone-kelp" style="padding:16px;margin-bottom:16px;border-radius:14px;">
        <div class="label" style="margin-bottom:4px;">AUTO-LOGIN STATUS · 자동 로그인 상태</div>
        <div style="font-size:13px;">
          ${
            autoLoginActive
              ? "✓ <strong>이 기기 자동 로그인 활성됨</strong> — 들어갈 때마다 PAT나 비밀번호를 입력할 필요 없이 접속 즉시 열립니다."
              : "● 현재 세션 또는 비밀번호 잠금 모드입니다. 아래에서 [이 기기에서 자동 로그인 유지]를 켜면 다음부터 입력 없이 바로 열립니다."
          }
        </div>
      </div>
      ${
        state.lastAuthError
          ? `<div class="ob-block" style="padding:12px 14px;margin-bottom:14px;border:1px solid var(--sig-falsified-border, #dc2626);background:var(--sig-falsified-bg, rgba(217,56,58,0.08));border-radius:12px;font-size:12.5px;">
              <strong>최근 연결 오류 (${esc(state.repo)}):</strong><br/>${esc(state.lastAuthError)}
            </div>`
          : ""
      }
      ${
        hasAnyEnc
          ? `<div style="margin-bottom:16px;padding:14px;background:var(--glass-surface);border:1px solid var(--border);border-radius:14px;">
              <strong class="label" style="display:block;margin-bottom:8px;">UNLOCK WITH PASSWORD · 간편 비밀번호로 잠금 해제</strong>
              <div class="form-row" style="margin-bottom:0;">
                <input type="password" id="modal-unlock-pin" class="input" placeholder="간편 비밀번호 입력" style="flex:1;" />
                <button class="ob-btn ob-btn--primary" id="btn-modal-unlock">UNLOCK →</button>
              </div>
            </div>`
          : ""
      }
      <div style="margin-bottom:12px;">
        <label class="label" style="display:block;margin-bottom:4px;">VAULT REPOSITORY</label>
        <div class="form-row" style="margin-bottom:0;gap:8px;">
          <input type="text" id="modal-repo-input" class="input" value="${esc(state.repo)}" style="flex:1;" />
          <button type="button" class="ob-btn ob-btn--xs" id="btn-restore-default-repo" title="볼트 기본 저장소(${esc(REPO_DEFAULT)})로 복원">기본값 복원</button>
        </div>
      </div>
      <div style="margin-bottom:12px;">
        <label class="label" style="display:block;margin-bottom:4px;">GITHUB PERSONAL ACCESS TOKEN (PAT)</label>
        <input type="password" id="modal-pat-input" class="input" value="${esc(state.token)}" placeholder="github_pat_... 또는 ghp_..." />
      </div>
      <div style="margin-bottom:12px;">
        <label class="label" style="display:block;margin-bottom:4px;">FINE-GRAINED PAT EXPIRY · 토큰 만료일 알림 (선택, D-7 경고)</label>
        <input type="date" id="modal-pat-expiry" class="input" value="${esc(state.patExpiry)}" />
      </div>
      <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin-bottom:10px;cursor:pointer;">
        <input type="checkbox" id="modal-remember-device" class="task-toggle" ${autoLoginActive ? "checked" : ""} />
        <span><strong>이 기기에서 자동 로그인 유지</strong> (개인 기기만 권장 · 공용 PC에서는 해제하고 아래 비밀번호 사용)</span>
      </label>
      <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin-bottom:14px;cursor:pointer;">
        <input type="checkbox" id="modal-safe-write" class="task-toggle" ${state.safeWriteMode ? "checked" : ""} />
        <span><strong>Safe Write 모드 유지</strong> (웹 다중 기기 — 모바일·PC 동시 편집 충돌을 막기 위해 전체 편집 전 확인)</span>
      </label>
      <div style="margin-bottom:16px;">
        <label class="label" style="display:block;margin-bottom:4px;">OPTIONAL PASSWORD · AES-256-GCM 간편 비밀번호 (권장)</label>
        <input type="password" id="modal-pin-input" class="input" placeholder="설정 시 토큰 암호화 보관 (만료 짧은 Fine-grained PAT 권장)" />
      </div>
      <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;">
        <button class="ob-btn ob-btn--sm" id="btn-clear-auth">LOGOUT / RESET</button>
        <button class="ob-btn ob-btn--primary ob-btn--sm" id="btn-save-auth">SAVE &amp; AUTO-LOGIN ✓</button>
      </div>
    `;
    modal.classList.add("open");
  }

  /* -------------------- Event Delegation -------------------- */
  function bindEvents() {
    document.addEventListener("click", async (e) => {
      const target = e.target.closest(
        "#connection-badge,#brand-home,[data-tab],[data-jump-tab],[data-note-path],[data-search-query],[data-thought-filter],[data-inv-sub],[data-cockpit-ticker],[data-wiki-filter],[data-toggle-folder],[data-chart-ticker],[data-chart-idx],[data-graph-depth],[data-cal-date],[data-remove-clip-idx],[data-hub-ticker],[data-hub-theme],[data-fm-action],[data-review-done],[data-web-route],[data-missing-note],button"
      );
      if (!target) return;

      if (target.hasAttribute("data-web-route")) {
        e.preventDefault();
        if (target.getAttribute("data-web-route") === "daily") {
          window.JMOS_V19 && window.JMOS_V19.openOrCreateTodayDaily();
        } else if (window.JMOS_FILES) {
          window.JMOS_FILES.openNewNoteDialog({ title: target.getAttribute("data-new-title") || "", body: target.getAttribute("data-new-body") || "" });
        }
        return;
      }

      if (target.hasAttribute("data-missing-note")) {
        e.preventDefault();
        const name = target.getAttribute("data-missing-note");
        const choice = await openChoiceDialog({
          title: "아직 없는 노트",
          message: `'${name}' 노트가 볼트에 없습니다.`,
          choices: [
            ...(state.isPublicReadonly || !window.JMOS_FILES ? [] : [{ id: "create", label: "새 노트 만들기", primary: true }]),
            { id: "search", label: "비슷한 노트 검색" },
            { id: "", label: "닫기" },
          ],
        });
        if (choice === "create") window.JMOS_FILES.openNewNoteDialog({ title: name.split("/").pop() });
        else if (choice === "search") openSearchModal(name.split("/").pop());
        return;
      }

      if (target.hasAttribute("data-remove-clip-idx")) {
        const idx = parseInt(target.getAttribute("data-remove-clip-idx"), 10);
        if (!Number.isNaN(idx) && idx >= 0 && idx < state.selectedClippingFiles.length) {
          state.selectedClippingFiles.splice(idx, 1);
          const input = document.getElementById("clipping-file-input");
          if (input && state.selectedClippingFiles.length === 0) input.value = "";
          syncSelectedClippingsUI();
        }
        return;
      }

      if (target.hasAttribute("data-cockpit-ticker")) {
        state.cockpitTicker = target.getAttribute("data-cockpit-ticker");
        state.activeTab = "invest";
        state.investSubtab = "vault_desk";
        state.investingSubtab = "cockpit";
        renderAll();
        window.scrollTo({ top: 0, behavior: "auto" });
        return;
      }

      if (target.hasAttribute("data-chart-ticker")) {
        if (window.SIGMA_V2) {
          window.SIGMA_V2.state.chartTicker = target.getAttribute("data-chart-ticker");
          window.SIGMA_V2.state.chartSelectedIdx = 99;
          renderAll();
        }
        return;
      }

      if (target.hasAttribute("data-chart-idx")) {
        if (window.SIGMA_V2) {
          window.SIGMA_V2.state.chartSelectedIdx = parseInt(target.getAttribute("data-chart-idx"), 10) || 0;
          renderAll();
        }
        return;
      }

      if (target.hasAttribute("data-graph-depth")) {
        if (window.SIGMA_V2) {
          window.SIGMA_V2.state.graphDepth = parseInt(target.getAttribute("data-graph-depth"), 10) || 1;
          renderAll();
        }
        return;
      }

      if (target.hasAttribute("data-cal-date")) {
        if (window.SIGMA_V2) {
          window.SIGMA_V2.state.calSelectedDate = target.getAttribute("data-cal-date");
          renderAll();
        }
        return;
      }

      if (target.hasAttribute("data-tab")) {
        if (state.editingNote && !(await confirmLeaveEditor())) return;
        state.editingNote = false;
        state.editSession = null;
        state.activeTab = target.getAttribute("data-tab");
        syncTabHash();
        renderAll();
        return;
      }

      if (target.hasAttribute("data-jump-tab")) {
        const focusQuick = target.getAttribute("data-focus-quick") === "true";
        state.activeTab = target.getAttribute("data-jump-tab");
        if (target.hasAttribute("data-thought-filter")) state.thoughtFilter = target.getAttribute("data-thought-filter");
        if (target.hasAttribute("data-inv-sub")) state.investingSubtab = target.getAttribute("data-inv-sub");
        renderAll();
        if (focusQuick) {
          window.scrollTo({ top: 0, behavior: "auto" });
          document.getElementById("quick-body")?.focus();
        }
        return;
      }

      if (target.hasAttribute("data-note-path")) {
        e.preventDefault();
        const p = target.getAttribute("data-note-path");
        document.getElementById("search-modal")?.classList.remove("open");
        await openNote(p);
        return;
      }

      if (target.hasAttribute("data-search-query")) {
        e.preventDefault();
        openSearchModal(target.getAttribute("data-search-query"));
        return;
      }

      if (target.hasAttribute("data-thought-filter")) {
        state.thoughtFilter = target.getAttribute("data-thought-filter");
        renderAll();
        return;
      }

      if (target.hasAttribute("data-inv-sub")) {
        state.investingSubtab = target.getAttribute("data-inv-sub");
        renderAll();
        return;
      }

      if (target.hasAttribute("data-wiki-filter")) {
        state.wikiFilter = target.getAttribute("data-wiki-filter");
        renderAll();
        return;
      }

      if (target.hasAttribute("data-hub-ticker")) {
        state.hubTicker = target.getAttribute("data-hub-ticker");
        state.hubTheme = "";
        renderAll();
        return;
      }

      if (target.hasAttribute("data-hub-theme")) {
        state.hubTheme = target.getAttribute("data-hub-theme");
        state.hubTicker = "";
        renderAll();
        return;
      }

      if (target.hasAttribute("data-fm-action")) {
        const action = target.getAttribute("data-fm-action");
        const p = target.getAttribute("data-fm-path");
        const n = state.byPath[p];
        if (!n) return;
        const patch = { updated: todayStr() };
        if (action === "processing") {
          patch.status = "processing";
        } else if (action === "promote_perm") {
          patch.stage = "영구";
          patch.status = "evergreen";
          patch.reviewed = todayStr();
        } else if (action === "done") {
          patch.done = true;
          patch.status = "evergreen";
        }
        const res = await patchNoteProps(p, patch, `chore(triage): ${action} on ${n.name} via J·MOS`);
        renderAll();
        showToast(describeSaveResult(res, `저장했습니다: ${n.name}`));
        return;
      }

      if (target.hasAttribute("data-review-done")) {
        const p = target.getAttribute("data-review-done");
        const cycle = parseInt(target.getAttribute("data-review-cycle"), 10) || 30;
        const n = state.byPath[p];
        if (!n) return;
        const nextDate = addDaysStr(todayStr(), cycle);
        const res = await patchNoteProps(
          p,
          { next_review: nextDate, updated: todayStr(), review_cycle_days: cycle },
          `chore(stocks): review done -> next_review=${nextDate} on ${n.name}`
        );
        renderAll();
        showToast(describeSaveResult(res, `다음 점검일을 ${nextDate}로 바꿨습니다.`));
        return;
      }

      if (target.hasAttribute("data-toggle-folder")) {
        const f = target.getAttribute("data-toggle-folder");
        state.collapsedFolders[f] = !state.collapsedFolders[f];
        renderAll();
        return;
      }

      const id = target.id;
      if (id === "brand-home") {
        state.activeTab = "triage";
        renderAll();
      } else if (id === "btn-open-capture" || id === "btn-triage-open-capture") {
        if (window.JMOS && window.JMOS.openCaptureModal) {
          window.JMOS.openCaptureModal();
        }
      } else if (id === "btn-close-capture") {
        document.getElementById("jmos-capture-modal")?.classList.remove("open");
      } else if (id === "btn-jmos-settings") {
        e.stopPropagation();
        const pop = document.getElementById("jmos-settings-popover");
        if (pop) {
          const isOpen = pop.classList.toggle("open");
          target.setAttribute("aria-expanded", isOpen ? "true" : "false");
        }
      } else if (id === "btn-jmos-settings-close") {
        document.getElementById("jmos-settings-popover")?.classList.remove("open");
        document.getElementById("btn-jmos-settings")?.setAttribute("aria-expanded", "false");
      } else if (id === "btn-open-search") {
        openSearchModal("");
      } else if (id === "btn-close-search") {
        document.getElementById("search-modal")?.classList.remove("open");
      } else if (id === "btn-open-auth" || id === "connection-badge") {
        openAuthModal();
      } else if (id === "btn-close-auth") {
        document.getElementById("auth-modal")?.classList.remove("open");
      } else if (id === "btn-sync-now") {
        showToast("SYNCING VAULT INDEX...");
        await loadVaultData();
        showToast("OK — VAULT SYNCHRONIZED");
      } else if (id === "btn-theme-toggle") {
        const root = document.documentElement;
        const next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
        root.setAttribute("data-theme", next);
        localStorage.setItem(STORAGE_KEYS.theme, next);
      } else if (id === "btn-market-toggle") {
        const root = document.documentElement;
        const next = root.getAttribute("data-market") === "kr" ? "us" : "kr";
        root.setAttribute("data-market", next);
        localStorage.setItem(STORAGE_KEYS.market, next);
        target.textContent = `${next.toUpperCase()} ▲`;
      } else if (id === "btn-mobile-tree-toggle") {
        state.mobileTreeOpen = !state.mobileTreeOpen;
        renderAll();
      } else if (id === "btn-toggle-split") {
        if (window.SIGMA_V2) {
          window.SIGMA_V2.state.splitActive = !window.SIGMA_V2.state.splitActive;
          renderAll();
        }
      } else if (id === "btn-close-split") {
        if (window.SIGMA_V2) {
          window.SIGMA_V2.state.splitActive = false;
          renderAll();
        }
      } else if (id === "btn-split-mode-toggle") {
        if (window.SIGMA_V2) {
          const sv = window.SIGMA_V2.state;
          sv.splitRightMode = sv.splitRightMode === "edit" ? "preview" : "edit";
          const rightPath = sv.splitRightPath || document.getElementById("split-right-select")?.value;
          if (sv.splitRightMode === "edit" && rightPath && state.token) {
            sv.splitRightPath = rightPath;
            await refreshNoteFromGitHub(rightPath).catch(() => {});
          }
          renderAll();
        }
      } else if (id === "btn-split-insert-ai") {
        const ta = document.getElementById("split-right-textarea");
        if (ta) {
          let v = ta.value.replace(/stage:\s*임시/, "stage: 영구");
          if (!v.includes("## 주장")) {
            v += `\n\n## 주장\n\n\n## 근거 · 연결 (AI 확장)\n- \n\n## 반대로 볼 수 있는 점 (AI 확장)\n- \n\n## 이어지는 생각 (AI 확장)\n- \n`;
          }
          ta.value = v;
        }
      } else if (id === "btn-split-new-thought") {
        const titleInput = await openPromptDialog({
          title: "새 생각 노트",
          message: "새 생각 노트의 한 문장 제목을 입력하세요:",
          placeholder: "예: 엔비디아 추론 칩 경쟁력 메모",
        });
        if (!titleInput || !titleInput.trim()) return;
        const leftNote = state.byPath[state.currentNotePath];
        const sourceLabel = leftNote ? `[[${leftNote.name}]]` : "J·MOS 좌우 분할 비교";
        const payload = buildNewNotePayload("thought_temp", titleInput.trim(), `참조 원문: ${sourceLabel}\n\n`, {
          date: todayStr(),
          source: sourceLabel,
        });
        const created = await createNote(payload.path, payload.content, `feat(thoughts): create ${payload.path} via J·MOS`);
        if (window.SIGMA_V2 && (created.synced || created.queued)) {
          window.SIGMA_V2.state.splitRightPath = created.path;
          window.SIGMA_V2.state.splitRightMode = "edit";
        }
        renderAll();
        showToast(describeSaveResult(created, `오른쪽 창에 만들었습니다: ${created.path}`));
      } else if (id === "btn-split-save") {
        const ta = document.getElementById("split-right-textarea");
        const sel = document.getElementById("split-right-select");
        const targetPath = (window.SIGMA_V2 && window.SIGMA_V2.state.splitRightPath) || (sel && sel.value);
        if (!ta || !targetPath) return;
        const newRaw = ta.value;
        const splitNote = state.byPath[targetPath];
        if (splitNote && splitNote.top_folder === "Clippings") {
          showToast("Clippings 원본은 수정하지 않고 보존합니다.");
          return;
        }
        if (state.token) showToast(`저장하는 중: ${targetPath}`);
        const res = await saveNoteToVaultOrQueue(targetPath, newRaw, `docs(vault): update ${targetPath} via J·MOS split pane`, {
          baseSha: ta.getAttribute("data-base-sha") || "",
        });
        renderAll();
        showToast(describeSaveResult(res, `저장했습니다: ${targetPath}`));
      } else if (id === "btn-cal-prev" || id === "btn-cal-next") {
        if (window.SIGMA_V2) {
          const [yStr, mStr] = window.SIGMA_V2.state.calMonth.split("-");
          let y = parseInt(yStr, 10) || 2026;
          let m = parseInt(mStr, 10) || 11;
          m += id === "btn-cal-next" ? 1 : -1;
          if (m < 1) {
            m = 12;
            y -= 1;
          } else if (m > 12) {
            m = 1;
            y += 1;
          }
          const nextYm = `${y}-${String(m).padStart(2, "0")}`;
          window.SIGMA_V2.state.calMonth = nextYm;
          window.SIGMA_V2.state.calSelectedDate = `${nextYm}-01`;
          renderAll();
        }
      } else if (id === "btn-save-daily-habit") {
        if (!window.SIGMA_V2) return;
        const dStr = window.SIGMA_V2.state.calSelectedDate || todayStr();
        const hEx = Boolean(document.getElementById("cal-habit-ex")?.checked);
        const hFast = Boolean(document.getElementById("cal-habit-fast")?.checked);
        const hStudy = Boolean(document.getElementById("cal-habit-study")?.checked);
        const energyRaw = (document.getElementById("cal-energy")?.value || "").trim();
        const oneThing = (document.getElementById("cal-one-thing")?.value || "").trim();
        const winVal = (document.getElementById("cal-win")?.value || "").trim();
        const missVal = (document.getElementById("cal-miss")?.value || "").trim();
        const tomorrowVal = (document.getElementById("cal-tomorrow")?.value || "").trim();

        const fields = {
          habit_운동: hEx,
          habit_저녁금식: hFast,
          habit_공부: hStudy,
          energy: energyRaw ? parseInt(energyRaw, 10) : "",
          one_thing: oneThing,
          win: winVal,
          miss: missVal,
          tomorrow: tomorrowVal,
        };
        if (state.token) showToast(`데일리 노트 저장하는 중 (${dStr})`);
        const res = await saveDailyFields(dStr, fields);
        renderAll();
        showToast(describeSaveResult(res, `데일리 노트를 저장했습니다 (${dStr})`));
      } else if (id === "btn-quick-save") {
        const bodyEl = document.getElementById("quick-body");
        const body = (bodyEl?.value || "").trim();
        if (!body) {
          showToast("ERROR — 메모를 입력하십시오.");
          return;
        }
        try {
          const title = deriveMemoTitle(body);
          const res = await saveNewInboxNote("inbox", title, body);
          if ((res.synced || res.queued) && document.getElementById("quick-body")) document.getElementById("quick-body").value = "";
        } catch (err) {
          showToast(err.message);
        }
      } else if (id === "btn-clear-clippings") {
        state.selectedClippingFiles = [];
        const input = document.getElementById("clipping-file-input");
        if (input) input.value = "";
        syncSelectedClippingsUI();
      } else if (id === "btn-dispatch-workflows") {
        const workflows = [
          { file: "jmos-web-index.yml", inputs: {} },
          { file: "jmos-equity-desk.yml", inputs: {} },
          { file: "sigma-macro-sync.yml", inputs: {} },
          { file: "sigma-ir-sync.yml", inputs: {} },
          { file: "sigma-sec-wiki.yml", inputs: {} },
        ];
        try {
          target.disabled = true;
          showToast("DISPATCHING WORKFLOWS...");
          let okCount = 0;
          const skipped = [];
          for (const wf of workflows) {
            try {
              await ghTriggerWorkflow(wf.file, wf.inputs);
              okCount += 1;
            } catch (_) {
              skipped.push(wf.file.replace(".yml", ""));
            }
          }
          showToast(
            skipped.length
              ? `OK — DISPATCHED ${okCount}/${workflows.length} (건너뜀: ${skipped.join(", ")})`
              : `OK — WORKFLOWS DISPATCHED (${okCount})`
          );
        } catch (err) {
          showToast(err.message);
        } finally {
          target.disabled = false;
        }
      } else if (id === "btn-upload-clippings") {
        const input = document.getElementById("clipping-file-input");
        const files = state.selectedClippingFiles.length
          ? [...state.selectedClippingFiles]
          : Array.from(input?.files || []);
        if (!files.length) {
          showToast("ERROR — 업로드할 .md 파일을 선택하십시오.");
          return;
        }
        try {
          target.disabled = true;
          const { saved, failed } = await saveClippingFiles(files);
          // 실패한 파일은 선택 상태로 남겨 다시 시도할 수 있게 한다
          state.selectedClippingFiles = files.filter((f) => failed.some((x) => x.name === f.name));
          if (input) input.value = "";
          renderAll();
          showToast(
            failed.length
              ? `${saved.length}건 저장, ${failed.length}건 실패: ${failed.map((x) => `${x.name} (${x.reason})`).join(", ")}`
              : `클리핑 ${saved.length}건을 저장했습니다.`
          );
        } catch (err) {
          showToast(err.message);
        } finally {
          target.disabled = false;
        }
      } else if (id === "btn-toggle-edit") {
        if (state.editingNote) {
          if (!(await confirmLeaveEditor())) return;
          state.editingNote = false;
          state.editSession = null;
          renderAll();
          return;
        }
        if (state.safeWriteMode) {
          const ok = await openConfirmDialog({
            title: "Safe Write 모드 확인",
            message: "웹 다중 기기(모바일/PC) 동시 편집 충돌을 막기 위해, 최신본을 받은 뒤 편집기를 엽니다.\n다른 기기에서 이 노트를 열어 두었다면 먼저 저장하세요. 전체 편집을 시작할까요?",
            confirmText: "최신본으로 편집",
            cancelText: "취소",
          });
          if (!ok) return;
        }
        target.disabled = true;
        await startEditing(state.currentNotePath);
        renderAll();
      } else if (id === "btn-cancel-edit") {
        if (!(await confirmLeaveEditor())) return;
        state.editingNote = false;
        state.editSession = null;
        renderAll();
      } else if (id === "btn-insert-perm-template") {
        const ta = document.getElementById("note-editor-textarea");
        if (ta) {
          let v = ta.value.replace(/stage:\s*임시/, "stage: 영구");
          if (!v.includes("## 주장")) {
            v += `\n\n## 주장\n\n\n## 근거 · 연결 (AI 확장)\n- \n\n## 반대로 볼 수 있는 점 (AI 확장)\n- \n\n## 이어지는 생각 (AI 확장)\n- \n`;
          }
          ta.value = v;
        }
      } else if (id === "btn-save-edit") {
        const ta = document.getElementById("note-editor-textarea");
        if (!ta) return;
        const newRaw = ta.value;
        const session = state.editSession && state.editSession.path === state.currentNotePath ? state.editSession : null;
        const prevNote = state.byPath[state.currentNotePath];
        const prevBody = session ? session.raw : prevNote ? prevNote.body : "";
        if (prevBody.includes("## 원래 메모")) {
          const prevOrig = prevBody.split("## 원래 메모")[1] || "";
          const nextOrig = newRaw.includes("## 원래 메모") ? (newRaw.split("## 원래 메모")[1] || "") : null;
          if (nextOrig === null || nextOrig.trim() !== prevOrig.trim()) {
            const proceed = await openConfirmDialog({
              title: "원문 보존 원칙 경고",
              message: "'## 원래 메모' 섹션이 변경되거나 삭제되었습니다. 그래도 저장할까요?",
              confirmText: "그래도 저장",
              cancelText: "취소",
              danger: true,
            });
            if (!proceed) return;
          }
        }
        target.disabled = true;
        if (state.token) showToast("볼트에 저장하는 중...");
        const res = await saveNoteToVaultOrQueue(state.currentNotePath, newRaw, `docs(vault): update ${state.currentNotePath} via J·MOS`, {
          baseSha: session ? session.baseSha : "",
          isFullText: Boolean(session),
        });
        if (!res.synced && !res.queued) {
          // 어디에도 보관되지 않았으므로 편집기를 닫지 않는다
          target.disabled = false;
          showToast(describeSaveResult(res, ""));
          return;
        }
        state.editingNote = false;
        state.editSession = null;
        renderAll();
        showToast(describeSaveResult(res, "볼트에 저장했습니다."));
      } else if (id === "btn-load-full-clipping") {
        const note = state.byPath[state.currentNotePath];
        try {
          showToast("전체 본문을 불러오는 중...");
          const ok = await ensureFullNoteBody(note);
          renderAll();
          if (!ok) showToast("전체 본문은 비공개 볼트를 연결(🔒)하면 볼 수 있습니다.");
        } catch (err) {
          showToast(err.message);
        }
      } else if (id === "btn-back-history") {
        const prev = state.historyStack.pop();
        if (prev) await openNote(prev, false);
      } else if (id === "btn-restore-default-repo") {
        const repoInput = document.getElementById("modal-repo-input");
        if (repoInput) repoInput.value = REPO_DEFAULT;
        state.repo = REPO_DEFAULT;
        state.lastAuthError = "";
        localStorage.setItem(STORAGE_KEYS.repo, REPO_DEFAULT);
        showToast(`기본 저장소(${REPO_DEFAULT})로 복원했습니다. [SAVE & AUTO-LOGIN ✓]를 눌러 연결하세요.`);
      } else if (id === "btn-save-auth" || id === "btn-save-pat-direct") {
        const isModal = id === "btn-save-auth";
        const repoVal = (isModal ? document.getElementById("modal-repo-input")?.value : state.repo) || REPO_DEFAULT;
        const patVal = (
          isModal
            ? document.getElementById("modal-pat-input")?.value || ""
            : document.getElementById("auth-pat-direct")?.value || ""
        ).trim();
        const pinVal = (
          isModal
            ? document.getElementById("modal-pin-input")?.value || ""
            : document.getElementById("auth-pin-setup")?.value || ""
        ).trim();
        const expiryEl = isModal ? document.getElementById("modal-pat-expiry") : null;
        if (expiryEl) {
          state.patExpiry = expiryEl.value.trim();
          localStorage.setItem(STORAGE_KEYS.patExpiry, state.patExpiry);
        }
        const safeWriteEl = isModal ? document.getElementById("modal-safe-write") : null;
        if (safeWriteEl) {
          state.safeWriteMode = Boolean(safeWriteEl.checked);
          localStorage.setItem(STORAGE_KEYS.safeWrite, String(state.safeWriteMode));
        }
        const remember =
          (isModal
            ? document.getElementById("modal-remember-device")?.checked
            : document.getElementById("auth-remember-direct")?.checked) ?? true;

        if (!patVal) {
          showToast("ERROR — GitHub PAT 토큰을 입력하십시오.");
          return;
        }
        const verified = await verifyGitHubPat(patVal);
        if (!verified.ok) {
          state.lastAuthError = `ERROR — GitHub API (${verified.status || 401}): ${verified.message}`;
          showToast(verified.message);
          if (isModal) openAuthModal();
          return;
        }
        const cleanPat = verified.token;
        state.repo = repoVal.trim() || REPO_DEFAULT;
        state.token = cleanPat;
        state.lastAuthError = "";
        localStorage.setItem(STORAGE_KEYS.repo, state.repo);
        sessionStorage.setItem(STORAGE_KEYS.tokenPlain, cleanPat);

        // Save encrypted backup if password provided
        if (pinVal) {
          const enc = await encryptTokenWithPassword(cleanPat, pinVal);
          localStorage.setItem(STORAGE_KEYS.tokenEnc, enc);
        }

        // Keep auto-login active in localStorage by default so user NEVER has to re-enter PAT!
        if (remember) {
          localStorage.setItem(STORAGE_KEYS.tokenPlain, cleanPat);
        } else {
          localStorage.removeItem(STORAGE_KEYS.tokenPlain);
        }

        document.getElementById("auth-modal")?.classList.remove("open");
        await loadVaultData();
        if (state.mode === "github") {
          showToast("OK — PRIVATE VAULT CONNECTED (AUTO-LOGIN ENABLED)");
        }
      } else if (id === "btn-unlock-pin" || id === "btn-modal-unlock") {
        const pinVal = (document.getElementById("unlock-pin-input")?.value || document.getElementById("modal-unlock-pin")?.value || "").trim();
        const enc = localStorage.getItem(STORAGE_KEYS.tokenEnc) || state.cloudVaultEnc;
        const remember = (document.getElementById("unlock-remember-device")?.checked ?? true) === true;
        if (!pinVal || !enc) return;
        try {
          const pat = sanitizePatInput(await decryptTokenWithPassword(enc, pinVal));
          state.token = pat;
          sessionStorage.setItem(STORAGE_KEYS.tokenPlain, pat);
          if (remember) {
            localStorage.setItem(STORAGE_KEYS.tokenPlain, pat);
          }
          document.getElementById("auth-modal")?.classList.remove("open");
          await loadVaultData();
          if (state.mode === "github") {
            showToast("OK — VAULT UNLOCKED");
          }
        } catch (_) {
          showToast("ERROR — 비밀번호가 일치하지 않습니다.");
        }
      } else if (id === "btn-clear-auth") {
        state.token = "";
        state.repo = REPO_DEFAULT;
        state.lastAuthError = "";
        sessionStorage.removeItem(STORAGE_KEYS.tokenPlain);
        localStorage.removeItem(STORAGE_KEYS.tokenPlain);
        localStorage.removeItem(STORAGE_KEYS.tokenEnc);
        localStorage.removeItem(STORAGE_KEYS.repo);
        localStorage.removeItem(RECENT_WRITES_KEY);
        document.getElementById("auth-modal")?.classList.remove("open");
        const modalBody = document.getElementById("auth-modal-body");
        if (modalBody) modalBody.innerHTML = "";
        await loadVaultData();
        showToast("LOGGED OUT — 연결 정보가 초기화되었습니다.");
      }
    });

    document.addEventListener("change", async (e) => {
      if (e.target.id === "clipping-file-input") {
        const picked = Array.from(e.target.files || []);
        if (picked.length) {
          state.selectedClippingFiles = picked;
        }
        e.target.value = "";
        syncSelectedClippingsUI();
        return;
      }
      if (e.target.id === "split-right-select") {
        if (window.SIGMA_V2) {
          window.SIGMA_V2.state.splitRightPath = e.target.value;
          renderAll();
          const picked = state.byPath[e.target.value];
          if (picked && state.token) {
            await refreshNoteFromGitHub(picked.path).catch(() => {});
            renderAll();
          }
        }
        return;
      }
      if (e.target.classList.contains("task-toggle") && e.target.hasAttribute("data-path")) {
        const path = e.target.getAttribute("data-path");
        const note = state.byPath[path];
        if (!note) return;
        const done = e.target.checked;
        const res = await patchNoteProps(path, { done }, `feat(tasks): toggle done=${done} on ${note.name}`);
        renderAll();
        showToast(describeSaveResult(res, done ? `완료했습니다: ${note.name}` : `다시 열었습니다: ${note.name}`));
      }
    });

    document.getElementById("search-input")?.addEventListener("input", (e) => {
      runSearch(e.target.value);
    });

    document.addEventListener("click", (e) => {
      const pop = document.getElementById("jmos-settings-popover");
      if (pop && pop.classList.contains("open") && !e.target.closest(".jmos-pop-wrap")) {
        pop.classList.remove("open");
        document.getElementById("btn-jmos-settings")?.setAttribute("aria-expanded", "false");
      }
      if (e.target.id === "jmos-capture-modal") {
        e.target.classList.remove("open");
      }
    });

    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openSearchModal("");
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        if (window.JMOS && window.JMOS.openCaptureModal) window.JMOS.openCaptureModal();
      } else if (e.key === "Escape") {
        document.getElementById("search-modal")?.classList.remove("open");
        document.getElementById("auth-modal")?.classList.remove("open");
        document.getElementById("jmos-capture-modal")?.classList.remove("open");
        document.getElementById("jmos-public-modal")?.classList.remove("open");
        document.getElementById("jmos-settings-popover")?.classList.remove("open");
      }
    });
  }

  /* -------------------- J·MOS Research Bridge -------------------- */
  window.__JMOS_VAULT__ = {
    getState: () => state,
    renderAll,
    refreshView,
    showToast,
    esc,
    todayStr,
    openNote,
    openAuthModal,
    openConfirmDialog,
    openPromptDialog,
    openChoiceDialog,
    saveNoteToVaultOrQueue,
    createNote,
    patchNoteProps,
    patchFrontmatterRaw,
    loadNoteForEdit,
    refreshNoteFromGitHub,
    saveDailyFields,
    buildDailyNote,
    saveClippingFiles,
    describeSaveResult,
    uniqueNotePath,
    cleanNoteTitle,
    deriveMemoTitle,
    removeNoteFromMemory,
    resolveNoteLink,
    editorRawFor,
    syncTabHash,
    startEditing,
    confirmLeaveEditor,
    readSyncQueueLS,
    isImagePath,
    daysBetween,
    addDaysStr,
    openSearchModal,
    ghFetch,
    ghAtomicCommit,
    ghGetFileRaw,
    ghPutFile,
    ghPutFileBase64,
    ghCheckRepoAccess,
    ghGetDefaultBranch,
    describeGhError,
    ghTriggerWorkflow,
    bytesToB64,
    upsertNoteInMemory,
    saveNewInboxNote,
    parseFrontmatterJS,
    serializeFrontmatterJS,
    renderMarkdown,
    renderLockedView,
    renderValuationDeskPanel,
    renderInvestingView,
    renderConflictBanner,
    evaluateBaseEmbed,
    renderBaseTable,
    renderAuthorBadge,
    formatPropVal,
    noteLinkHTML,
    encodeRepoPath,
    ensureFullNoteBody,
    expandSearchTerms,
    switchTab: (tabId) => {
      normalizeTabRoute(tabId);
      renderAll();
      window.scrollTo({ top: 0, behavior: "auto" });
    },
    setInvestSubtab: (subId) => {
      state.activeTab = "invest";
      state.investSubtab = subId || "overview";
      renderAll();
      window.scrollTo({ top: 0, behavior: "auto" });
    },
  };

  /* -------------------- Init -------------------- */
  function init() {
    migrateLegacyLocalEditsToQueue();
    const THEME_DEFAULT_VER_KEY = "jmos_theme_default_ver";
    const THEME_DEFAULT_VER = "19.3-light";
    let savedTheme = localStorage.getItem(STORAGE_KEYS.theme);
    if (localStorage.getItem(THEME_DEFAULT_VER_KEY) !== THEME_DEFAULT_VER) {
      savedTheme = "light";
      localStorage.setItem(STORAGE_KEYS.theme, "light");
      localStorage.setItem(THEME_DEFAULT_VER_KEY, THEME_DEFAULT_VER);
    }
    savedTheme = savedTheme === "dark" ? "dark" : "light";
    const savedMarket = localStorage.getItem(STORAGE_KEYS.market) || "us";
    document.documentElement.setAttribute("data-theme", savedTheme);
    document.documentElement.setAttribute("data-market", savedMarket);
    const mktBtn = document.getElementById("btn-market-toggle");
    if (mktBtn) mktBtn.textContent = `${savedMarket.toUpperCase()} ▲`;

    // Support direct deep links: ?q=NVDA or #alpha/NVDA or #macro or #triage
    try {
      const qs = new URLSearchParams(window.location.search || "");
      const qSym = (qs.get("q") || "").trim().toUpperCase();
      const rawHash = (window.location.hash || "").replace(/^#/, "");
      if (qSym) {
        state.activeTab = "invest";
        state.investSubtab = "alpha";
        window.__JMOS_INIT_TICKER__ = qSym;
      } else if (rawHash.startsWith("alpha/")) {
        state.activeTab = "invest";
        state.investSubtab = "alpha";
        window.__JMOS_INIT_TICKER__ = decodeURIComponent(rawHash.slice(6)).toUpperCase();
      } else if (rawHash.startsWith("note/")) {
        const p = decodeURIComponent(rawHash.slice(5));
        state.activeTab = "explorer";
        state.pendingNotePath = p;
      } else if (["invest", "macro", "alpha", "triage", "inbox", "thoughts", "explorer", "investing"].includes(rawHash)) {
        normalizeTabRoute(rawHash);
      }
    } catch (_) {}

    bindEvents();
    if (window.SIGMA_V2 && typeof window.SIGMA_V2.loadExternalEarningsSeries === "function") {
      window.SIGMA_V2.loadExternalEarningsSeries().then((loaded) => {
        if (loaded) refreshView();
      });
    }
    window.addEventListener("beforeunload", (e) => {
      const text = currentEditorText();
      if (state.editingNote && state.editSession && text !== null && text !== state.editSession.raw) {
        e.preventDefault();
        e.returnValue = "";
      }
    });
    loadVaultData().finally(() => {
      if (state.pendingNotePath) {
        const p = state.pendingNotePath;
        state.pendingNotePath = "";
        if (state.byPath[p]) openNote(p, false);
        else if (state.mode !== "locked") showToast(`노트를 찾지 못했습니다: ${p}`);
      }
      window.dispatchEvent(new CustomEvent("jmos:vault-loaded"));
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
