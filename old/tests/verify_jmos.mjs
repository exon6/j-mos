import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_DIR = path.resolve(__dirname, "..");

function createStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
  };
}

function createMockElement(id = "") {
  return {
    id,
    innerHTML: "",
    textContent: "",
    value: "",
    style: {},
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      toggle(c, f) { if (f) this._set.add(c); else this._set.delete(c); },
      contains(c) { return this._set.has(c); },
    },
    setAttribute() {},
    getAttribute() { return ""; },
    hasAttribute() { return false; },
    addEventListener() {},
    click() {},
    select() {},
    focus() {},
  };
}

const elements = new Map([
  ["jmos-sync-queue-banner", createMockElement("jmos-sync-queue-banner")],
  ["stats-container", createMockElement("stats-container")],
  ["view-container", createMockElement("view-container")],
  ["connection-badge", createMockElement("connection-badge")],
  ["toast", createMockElement("toast")],
  ["jmos-tape-bar", createMockElement("jmos-tape-bar")],
]);

const localStorageMock = createStorage({
  sigma_web_repo: "exon6/j-mos-vault",
  sigma_web_pat: "ghp_test_token_123",
  sigma_web_local_edits_v1: JSON.stringify({
    "0. Inbox/legacy-edit.md": "# Legacy Edit\nMigrated to unified queue",
  }),
  jmos_vault_sync_queue_v1: JSON.stringify([
    { path: "0. Inbox/note-1.md", content: "# Note 1\nBody 1", msg: "feat: note 1", at: "2026-12-12 00:10" },
    { path: "0. Inbox/note-2.md", content: "# Note 2\nBody 2", msg: "feat: note 2", at: "2026-12-12 00:11" },
    { path: "0. Inbox/note-3.md", content: "# Note 3\nBody 3", msg: "feat: note 3", at: "2026-12-12 00:12" },
  ]),
});

const downloadedFiles = [];
let copiedText = "";

const ghFiles = new Map();
let failThirdNoteOnce = true;
let headNo = 1;
let pendingTree = [];
let commitCount = 0;
let refConflicts = 0;
let onRefConflict = null;

async function mockFetch(url, options = {}) {
  const u = String(url);
  if (u.startsWith("./")) {
    return { ok: false, status: 404, text: async () => "Not Found" };
  }
  if (!u.startsWith("https://api.github.com")) {
    return { ok: false, status: 404, text: async () => "Not Found" };
  }
  const apiPath = u.replace("https://api.github.com", "");
  const method = (options.method || "GET").toUpperCase();

  if (apiPath === "/repos/exon6/j-mos-vault") {
    return {
      ok: true,
      status: 200,
      json: async () => ({ full_name: "exon6/j-mos-vault", default_branch: "master" }),
      text: async () => "",
    };
  }
  if (apiPath === "/repos/exon6/j-mos") {
    return {
      ok: true,
      status: 200,
      json: async () => ({ full_name: "exon6/j-mos", default_branch: "main" }),
      text: async () => "",
    };
  }
  if (apiPath === "/repos/exon6/missing-repo") {
    return {
      ok: false,
      status: 404,
      text: async () => JSON.stringify({ message: "Not Found" }),
    };
  }

  // Git Data API: 여러 파일을 한 커밋으로 바꾸는 경로
  const git = apiPath.match(/^\/repos\/exon6\/j-mos-vault\/git\/(.+)$/);
  if (git) {
    const ok = (body, status = 200) => ({ ok: true, status, json: async () => body, text: async () => JSON.stringify(body) });
    const body = options.body ? JSON.parse(options.body) : null;
    if (git[1] === "ref/heads/master") return ok({ object: { sha: `head${headNo}` } });
    if (method === "GET" && git[1].startsWith("commits/")) return ok({ tree: { sha: "tree0" } });
    if (git[1] === "blobs") return ok({ sha: `blob:${body.content.length}` }, 201);
    if (git[1] === "trees") { pendingTree = body.tree; return ok({ sha: "tree1" }, 201); }
    if (git[1] === "commits") return ok({ sha: `head${headNo + 1}` }, 201);
    if (git[1] === "refs/heads/master" && method === "PATCH") {
      assert.equal(body.force, false, "원격 기록을 강제로 덮어쓰면 안 된다");
      if (refConflicts > 0) {
        refConflicts -= 1;
        if (onRefConflict) onRefConflict();
        return { ok: false, status: 422, text: async () => JSON.stringify({ message: "Update is not a fast forward" }) };
      }
      const bySha = new Map(Array.from(ghFiles.values(), (f) => [f.sha, f.content]));
      for (const t of pendingTree) {
        const key = `exon6/j-mos-vault:${t.path}`;
        if (t.sha === null) ghFiles.delete(key);
        else ghFiles.set(key, { sha: `sha_${t.path}_${++headNo}`, content: t.content ?? bySha.get(t.sha) ?? t.sha });
      }
      commitCount += 1;
      return ok({ object: { sha: `head${headNo}` } });
    }
  }

  const contentsMatch = apiPath.match(/^\/repos\/([^/]+\/[^/]+)\/contents\/(.+?)(?:\?ref=(.+))?$/);
  if (contentsMatch) {
    const repo = contentsMatch[1];
    const encodedPath = contentsMatch[2];
    const filePath = decodeURIComponent(encodedPath);
    const key = `${repo}:${filePath}`;

    if (method === "GET") {
      if (!ghFiles.has(key)) {
        return { ok: false, status: 404, text: async () => JSON.stringify({ message: "Not Found" }) };
      }
      const entry = ghFiles.get(key);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          sha: entry.sha,
          encoding: "base64",
          content: Buffer.from(entry.content, "utf8").toString("base64"),
        }),
        text: async () => entry.content,
      };
    }

    if (method === "PUT") {
      const body = JSON.parse(options.body || "{}");
      assert.equal(body.branch, "master", `Expected dynamic default branch 'master', got '${body.branch}'`);

      if (filePath === "0. Inbox/note-3.md" && failThirdNoteOnce) {
        failThirdNoteOnce = false;
        return {
          ok: false,
          status: 500,
          text: async () => JSON.stringify({ message: "Simulated transient 500" }),
        };
      }

      const existing = ghFiles.get(key);
      if (existing && body.sha !== existing.sha) {
        return {
          ok: false,
          status: 409,
          text: async () => JSON.stringify({ message: "SHA conflict" }),
        };
      }

      const newSha = `sha_${filePath}_${existing ? 2 : 1}`;
      const decoded = Buffer.from(body.content, "base64").toString("utf8");
      ghFiles.set(key, { sha: newSha, content: decoded });
      return {
        ok: true,
        status: existing ? 200 : 201,
        json: async () => ({ content: { sha: newSha } }),
        text: async () => "",
      };
    }
  }

  return { ok: false, status: 404, text: async () => "Unhandled mock route" };
}

const windowObj = {
  location: { search: "", hash: "" },
  localStorage: localStorageMock,
  sessionStorage: createStorage(),
  confirm: () => true,
  prompt: () => "Test Prompt",
  scrollTo: () => {},
  addEventListener: () => {},
  dispatchEvent: () => {},
  navigator: {
    clipboard: {
      writeText: async (txt) => { copiedText = txt; },
    },
  },
  URL: {
    createObjectURL: (blob) => `blob://mock/${blob.size}`,
    revokeObjectURL: () => {},
  },
  CustomEvent: class CustomEvent {
    constructor(type, init = {}) { this.type = type; this.detail = init.detail; }
  },
};

const documentObj = {
  readyState: "complete",
  documentElement: createMockElement("html"),
  body: {
    appendChild(el) {
      if (el && el.download) downloadedFiles.push({ filename: el.download, href: el.href });
    },
    removeChild() {},
  },
  getElementById(id) { return elements.get(id) || null; },
  querySelectorAll() { return []; },
  createElement(tag) { return createMockElement(tag); },
  addEventListener() {},
};

const context = {
  window: windowObj,
  document: documentObj,
  localStorage: localStorageMock,
  sessionStorage: windowObj.sessionStorage,
  navigator: windowObj.navigator,
  fetch: mockFetch,
  URL: windowObj.URL,
  Blob: class Blob {
    constructor(parts, opts) {
      this.content = parts.join("");
      this.type = opts?.type || "";
      this.size = this.content.length;
    }
  },
  CustomEvent: windowObj.CustomEvent,
  MutationObserver: class MutationObserver { observe() {} },
  TextEncoder,
  URLSearchParams,
  TextDecoder,
  btoa: (s) => Buffer.from(s, "binary").toString("base64"),
  atob: (s) => Buffer.from(s, "base64").toString("binary"),
  console,
  setTimeout,
  clearTimeout,
};
windowObj.window = windowObj;
windowObj.document = documentObj;

vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(REPO_DIR, "app.js"), "utf8"), context);
vm.runInContext(fs.readFileSync(path.join(REPO_DIR, "jmos-research.js"), "utf8"), context);
vm.runInContext(fs.readFileSync(path.join(REPO_DIR, "jmos-v18.js"), "utf8"), context);
vm.runInContext(fs.readFileSync(path.join(REPO_DIR, "jmos-v19.js"), "utf8"), context);
for (const f of ["jmos-files.js", "jmos-bases.js", "jmos-inbox.js", "jmos-alerts.js"]) {
  vm.runInContext(fs.readFileSync(path.join(REPO_DIR, f), "utf8"), context);
}

const vaultApi = windowObj.__JMOS_VAULT__;
const jmosApi = windowObj.JMOS;
const v18Api = windowObj.JMOS_V18;

assert.ok(vaultApi, "__JMOS_VAULT__ should be defined");
assert.ok(jmosApi, "JMOS should be defined");
assert.ok(v18Api, "JMOS_V18 should be defined");

await new Promise((r) => setTimeout(r, 50));

// 1. Verify legacy sigma_web_local_edits_v1 migrated into unified jmos_vault_sync_queue_v1
assert.equal(localStorageMock.getItem("sigma_web_local_edits_v1"), null, "Legacy edits key should be migrated and cleared");
const migratedQueue = JSON.parse(localStorageMock.getItem("jmos_vault_sync_queue_v1"));
assert.equal(migratedQueue.length, 4, "Migrated queue should have 3 original + 1 legacy edit");
assert.ok(migratedQueue.some((x) => x.path === "0. Inbox/legacy-edit.md"));

// 2. Test 404 new file auto-creation & dynamic default branch ('master')
await vaultApi.ghPutFile("0. Inbox/first-new.md", "# First New", "feat: create new file");
assert.ok(ghFiles.has("exon6/j-mos-vault:0. Inbox/first-new.md"));

await vaultApi.ghPutFile("0. Inbox/first-new.md", "# First New Updated", "feat: update file");
assert.equal(ghFiles.get("exon6/j-mos-vault:0. Inbox/first-new.md").content, "# First New Updated");

// 3. Test 404 error differentiation
const err404 = Object.assign(new Error("ERROR — GitHub API (404): Not Found"), { status: 404 });
const missingRepoMsg = await vaultApi.describeGhError(err404, { repo: "exon6/missing-repo", filePath: "a.md" });
assert.match(missingRepoMsg, /저장소\('exon6\/missing-repo'\)를 찾을 수 없거나/);

const shellRepoMsg = await vaultApi.describeGhError(err404, { repo: "exon6/j-mos", filePath: ".sigma-sync/vault-index.json" });
assert.match(shellRepoMsg, /웹 쉘 저장소/);

const missingFileMsg = await vaultApi.describeGhError(err404, { repo: "exon6/j-mos-vault", filePath: "no-such.md" });
assert.match(missingFileMsg, /브랜치 'master'에 경로 'no-such\.md'가 존재하지 않습니다/);

// 4. Test AI classification fallback for personal note & manual override
const personalRes = v18Api.analyzeCaptureContent("ㅋㅋㅋ 효율을 추구하는 과정 자체가 즐겁다. 매크로와 프로그램 세팅에 진심인 편.", []);
assert.equal(personalRes.category, "thought", "Personal note with incidental word should default to thought, not macro");

const overrideRes = v18Api.resolveCaptureClassification("테스트 메모", [], { category: "task", ticker: "nvda" });
assert.equal(overrideRes.info.category, "task");
assert.equal(overrideRes.info.ticker, "NVDA");

// 5. Test sync queue banner, copy, md/json backup, and lossless sequential flush
jmosApi.reloadSyncQueueFromStorage();
const bannerEl = elements.get("jmos-sync-queue-banner");
assert.match(bannerEl.innerHTML, /동기화 대기 중 \(4건\)/);

await jmosApi.copySyncQueueAll();
assert.match(copiedText, /0\. Inbox\/note-1\.md/);
assert.match(copiedText, /0\. Inbox\/legacy-edit\.md/);

jmosApi.downloadSyncQueueMd();
jmosApi.downloadSyncQueueJson();
assert.equal(downloadedFiles.length, 2);

await jmosApi.flushSyncQueue();
const afterFirstFlush = JSON.parse(localStorageMock.getItem("jmos_vault_sync_queue_v1"));
assert.equal(afterFirstFlush.length, 1);
assert.equal(afterFirstFlush[0].path, "0. Inbox/note-3.md");

await jmosApi.flushSyncQueue();
const afterSecondFlush = JSON.parse(localStorageMock.getItem("jmos_vault_sync_queue_v1"));
assert.equal(afterSecondFlush.length, 0);
assert.equal(bannerEl.innerHTML, "");

// 6. Test saveNoteToVaultOrQueue offline fallback
vaultApi.getState().token = "";
const offlineSave = await vaultApi.saveNoteToVaultOrQueue("0. Inbox/offline-test.md", "# Offline", "feat: offline");
assert.equal(offlineSave.synced, false);
const afterOffline = JSON.parse(localStorageMock.getItem("jmos_vault_sync_queue_v1"));
assert.equal(afterOffline.length, 1);
assert.equal(afterOffline[0].path, "0. Inbox/offline-test.md");

// ---------------------------------------------------------------------------
// 이후 검사는 연결된 상태의 작은 볼트에서 한다
const V = vaultApi;
const S = V.getState();
const vaultKey = (p) => `exon6/j-mos-vault:${p}`;
const remote = (p) => ghFiles.get(vaultKey(p))?.content;
const queue = () => JSON.parse(localStorageMock.getItem("jmos_vault_sync_queue_v1") || "[]");
let seq = 0;
const seed = (p, text) => {
  ghFiles.set(vaultKey(p), { sha: `seed_${++seq}`, content: text });
  V.upsertNoteInMemory(p, text, false);
};
const T = V.todayStr();
S.token = "ghp_test_token_123";
S.isPublicReadonly = false;
localStorageMock.setItem("jmos_vault_sync_queue_v1", "[]");
const { JMOS_FILES: Files, JMOS_BASES: Bases, JMOS_INBOX: Inbox, JMOS_ALERTS: Alerts } = windowObj;

// 7. 속성 하나를 바꿔도 다른 줄은 그대로다
const fmRaw = `---\n# 주석\nentity: 할일\ndone: false\ntitle: "10: 30"\nbox:\n  - "[[나]]"\ncustom:   원래 간격\n---\n본문\n---\n끝\n`;
assert.equal(V.patchFrontmatterRaw(fmRaw, { done: true }), fmRaw.replace("done: false", "done: true"));
const roundTrip = V.parseFrontmatterJS(V.serializeFrontmatterJS({ a: "yes: no", b: "[[나]]", c: "0123", d: ["x, y", "z"], e: true }, "본문"));
assert.deepEqual(JSON.parse(JSON.stringify(roundTrip.props)), { a: "yes: no", b: "[[나]]", c: "0123", d: ["x, y", "z"], e: true });

// 8. 새 노트는 이미 있는 이름을 덮어쓰지 않는다. 메모리에 없고 원격에만 있어도 같다
seed("0. Inbox/같은 이름.md", "먼저 있던 노트");
ghFiles.set(vaultKey("0. Inbox/같은 이름 2.md"), { sha: "other", content: "다른 기기가 만든 노트" });
const made = await V.createNote("0. Inbox/같은 이름.md", "새 노트", "test");
assert.equal(made.path, "0. Inbox/같은 이름 3.md");
assert.equal(remote("0. Inbox/같은 이름.md"), "먼저 있던 노트");
assert.equal(remote("0. Inbox/같은 이름 2.md"), "다른 기기가 만든 노트");

// 9. 앞부분만 받은 노트의 본문은 저장하지 않는다
seed("9. Wiki/긴 글.md", "전체 본문 ".repeat(200));
S.byPath["9. Wiki/긴 글.md"].truncated = true;
const cut = await V.saveNoteToVaultOrQueue("9. Wiki/긴 글.md", "잘린 본문", "test");
assert.equal(cut.synced || cut.queued, false);
assert.match(remote("9. Wiki/긴 글.md"), /^전체 본문/);

// 10. 편집을 시작한 뒤 다른 기기가 고친 노트는 말없이 덮어쓰지 않는다
seed("0. Inbox/충돌.md", "처음");
const edit = await V.loadNoteForEdit("0. Inbox/충돌.md");
ghFiles.set(vaultKey("0. Inbox/충돌.md"), { sha: "phone", content: "폰에서 고침" });
windowObj.confirm = () => false;
const clash = await V.saveNoteToVaultOrQueue("0. Inbox/충돌.md", "PC에서 고침", "test", { baseSha: edit.baseSha });
assert.equal(clash.synced, false);
assert.equal(remote("0. Inbox/충돌.md"), "폰에서 고침");
windowObj.confirm = () => true;
localStorageMock.setItem("jmos_vault_sync_queue_v1", "[]");

// 11. 이름 변경은 링크까지 한 커밋으로 고치고, 원격이 먼저 바뀌면 최신본에서 다시 계산한다
seed("6. Resources/옛 이름.md", "내용");
seed("6. Resources/가리키는 노트.md", "[[옛 이름]] [[옛 이름|별칭]] [[옛 이름#제목]] [[옛 이름과 다름]]");
seed("Clippings/원본.md", "[[옛 이름]]");
refConflicts = 1;
onRefConflict = () => { ghFiles.set(vaultKey("6. Resources/옛 이름.md"), { sha: "new", content: "다른 기기에서 고친 내용" }); };
const commitsBefore = commitCount;
const moved = await Files.relocateNote("6. Resources/옛 이름.md", "6. Resources/Thoughts/새 이름.md");
assert.equal(commitCount, commitsBefore + 1);
assert.equal(moved.path, "6. Resources/Thoughts/새 이름.md");
assert.equal(remote("6. Resources/옛 이름.md"), undefined);
assert.equal(remote("6. Resources/Thoughts/새 이름.md"), "다른 기기에서 고친 내용");
assert.equal(remote("6. Resources/가리키는 노트.md"), "[[새 이름]] [[새 이름|별칭]] [[새 이름#제목]] [[옛 이름과 다름]]");
assert.equal(remote("Clippings/원본.md"), "[[옛 이름]]", "Clippings 원본은 고치지 않는다");
assert.ok(S.byPath["6. Resources/Thoughts/새 이름.md"].backlinks.includes("6. Resources/가리키는 노트.md"));
onRefConflict = null;

// 12. 삭제는 휴지통 이동이고 되돌릴 수 있다. Clippings는 지우지 않는다
assert.equal(await Files.trashNote("Clippings/원본.md"), false);
assert.equal(remote("Clippings/원본.md"), "[[옛 이름]]");
assert.equal(await Files.trashNote("6. Resources/가리키는 노트.md"), true);
assert.equal(remote("6. Resources/가리키는 노트.md"), undefined);
assert.ok(remote(".trash/6. Resources/가리키는 노트.md"));
assert.equal(S.byPath["6. Resources/가리키는 노트.md"], undefined);
await Files.restoreTrash({ path: ".trash/6. Resources/가리키는 노트.md", original: "6. Resources/가리키는 노트.md" });
assert.ok(remote("6. Resources/가리키는 노트.md"));
assert.equal(remote(".trash/6. Resources/가리키는 노트.md"), undefined);

// 13. 날짜 해석 (2026-12-29는 화요일)
const when = (t, base = "2026-12-29") => { const w = Inbox.parseWhen(t, base); return `${w.date} ${w.time}`.trim(); };
assert.equal(when("내일 오후 3시 치과 예약"), "2026-12-30 15:00");
assert.equal(when("1월 5일 회의"), "2027-01-05");
assert.equal(when("12/31까지 제출"), "2026-12-31");
assert.equal(when("금요일 10:30 미팅"), "2027-01-01 10:30");
assert.equal(when("다음 주 월요일"), "2027-01-04");
assert.equal(when("3일 뒤 확인"), "2027-01-01");
assert.equal(when("2월 30일"), "");
assert.equal(when("3시간 공부"), "");
assert.equal(when("그냥 생각"), "");
assert.equal(Inbox.suggestKind("내일 오후 3시 치과 예약"), "일정");
assert.equal(Inbox.suggestKind("창밖 구름이 천천히 지나간다"), "메모");
assert.equal(Inbox.suggestKind("매번 파일 옮기는 게 번거롭고 귀찮다"), "불편");

// 14. 종류별 폴더와 속성, 원문 보존
const memo = Inbox.buildRecord({ kind: "메모", text: "그대로 # 남긴다\n둘째 줄" });
assert.match(memo.path, /^0\. Inbox\//);
const memoParsed = V.parseFrontmatterJS(memo.md);
assert.equal(memoParsed.props.entity, undefined, "메모는 분류하지 않은 채로 둔다");
assert.match(memoParsed.body, /그대로 # 남긴다\n둘째 줄/);
const task = V.parseFrontmatterJS(Inbox.buildRecord({ kind: "일정", text: "치과", date: "2026-12-30", time: "15:00" }).md).props;
assert.deepEqual([task.entity, task.type, task.do_date, task.planned_time, task.box, task.done], ["할일", "일정", "2026-12-30", "15:00", "[[나]]", false]);

// 15. 상담 확정: 폴더 이동과 속성이 한 커밋, 본문은 그대로, 답변은 따로 보관
seed("0. Inbox/하네스 책 보기.md", "---\ncaptured: 2026-12-01\nneeds_ai_triage: true\n---\n하네스 책 보기\n");
const c0 = commitCount;
const dec = await Inbox.applyDecision("0. Inbox/하네스 책 보기.md", { kind: "할일", date: "2099-12-31", box: "나", answer: "1장부터 읽는다", keepAnswer: true });
assert.equal(commitCount, c0 + 1);
assert.equal(dec.path, "5. Tasks/하네스 책 보기.md");
const decNote = V.parseFrontmatterJS(remote(dec.path));
assert.equal(decNote.body.trim(), "하네스 책 보기");
assert.deepEqual([decNote.props.entity, decNote.props.do_date, decNote.props.needs_ai_triage], ["할일", "2099-12-31", undefined]);
assert.equal(remote("0. Inbox/하네스 책 보기.md"), undefined);
assert.match(remote("6. Resources/상담 - 하네스 책 보기.md"), /1장부터 읽는다/);
const parsedAnswer = Inbox.parseConsult("분류: 생각 | 박스: 없음 | 날짜: 없음\n까닭");
assert.equal(parsedAnswer.kind, "생각");
assert.equal(parsedAnswer.date, "");

// 16. 연결 전 확정은 대기열에 남고 폴더 이동 대기로 보인다
seed("0. Inbox/연결 전.md", "생각 한 줄\n");
S.token = "";
const offline = await Inbox.applyDecision("0. Inbox/연결 전.md", { kind: "생각" });
assert.equal(offline.queued, true);
assert.equal(queue().length, 1);
assert.ok(Inbox.misplaced().some((n) => n.path === "0. Inbox/연결 전.md"));
S.token = "ghp_test_token_123";
await jmosApi.flushSyncQueue();
assert.equal(queue().length, 0);

// 17. 참고 노트 덧붙이기와 주간 회고
assert.equal(Inbox.appendToMemo("## 메모\n- 하나\n\n## 뒤\n끝\n", "- 둘"), "## 메모\n- 하나\n- 둘\n\n## 뒤\n끝\n");
const wk = Inbox.fillWeekly("## 회고\n- 이번 주 가장 큰 성과는?\n- 시간을 잘못 쓴 곳은?\n\n## 장애물\n그대로\n", { best: "완주", friction: "파일 이동" });
assert.match(wk, /성과는\?: 완주\n- 시간을 잘못 쓴 곳은\?\n- 이번 주 반복해서 불편했던 일은\?: 파일 이동\n\n## 장애물\n그대로/);
assert.equal(Inbox.fillWeekly(wk, { best: "완주" }), wk, "같은 답을 다시 저장해도 바뀌지 않는다");
assert.equal(Inbox.weekDue("2026-12-27"), "2026-W52");
assert.equal(Inbox.weekDue("2026-12-28"), "2026-W52");
assert.equal(Inbox.weekDue("2026-12-29"), "");
assert.equal(Bases.isoWeek("2027-01-01"), "2026-W53");
assert.match(Inbox.calendarUrl({ title: "치과", date: "2026-12-31", time: "23:30" }), /dates=20261231T233000\/20270101T003000/);
assert.match(Inbox.calendarUrl({ title: "종일", date: "2026-12-31" }), /dates=20261231\/20270101/);

// 18. .base 표와 알림이 같은 기준으로 계산된다
seed("4. Projects/시험 프로젝트.md", `---\nentity: 프로젝트\nstatus: 진행중\nstart: ${T}\nend: ${V.addDaysStr(T, 2)}\nbox: "[[나]]"\nproblem: 시험\n---\n`);
seed("5. Tasks/지난 일.md", `---\nentity: 할일\ntype: 일반\ndone: false\ndo_date: ${V.addDaysStr(T, -2)}\nproject: "[[시험 프로젝트]]"\n---\n`);
seed("5. Tasks/끝난 일.md", `---\nentity: 할일\ntype: 일반\ndone: true\ndo_date: ${T}\nproject: "[[시험 프로젝트]]"\n---\n`);
seed("5. Tasks/오늘 일.md", `---\nentity: 할일\ntype: 집중\ndone: false\ndo_date: ${T}\nbox: "[[나]]"\n---\n`);
seed("6. Resources/Thoughts/묵은 생각.md", `---\nentity: 자료\nkind: 생각\nstage: 임시\ncaptured: ${V.addDaysStr(T, -9)}\n---\n묵은 생각\n`);
const pstat = Bases.projectStats(S.byPath["4. Projects/시험 프로젝트.md"]);
assert.deepEqual([pstat.total, pstat.finished, pstat.late, pstat.percent], [2, 1, 1, 50]);
assert.deepEqual(Array.from(Bases.rows("tasks", "지연"), (n) => n.name), ["지난 일"]);
assert.deepEqual(Array.from(Bases.rows("tasks", "오늘"), (n) => n.name), ["오늘 일", "끝난 일"]);
assert.match(V.evaluateBaseEmbed("context.base#연결된 할 일", S.byPath["4. Projects/시험 프로젝트.md"]), /지난 일/);
for (const [base, views] of Object.entries(Bases.VIEWS)) {
  for (const name of Object.keys(views)) {
    assert.doesNotMatch(V.evaluateBaseEmbed(`${base}.base#${name}`, S.byPath["4. Projects/시험 프로젝트.md"]), /지원하지 않는|undefined|NaN/, `${base}#${name}`);
  }
}
const alertIds = Array.from(Alerts.compute(), (a) => a.id);
for (const id of ["late", "today", "projects", "thoughts"]) assert.ok(alertIds.includes(id), `알림 누락: ${id}`);
assert.equal(Alerts.compute().find((a) => a.id === "today").items.length, 1, "끝난 일은 알리지 않는다");
S.isPublicReadonly = true;
assert.ok(!Alerts.compute().some((a) => a.id === "late"), "읽기 전용에서는 개인 알림을 만들지 않는다");
S.isPublicReadonly = false;

// 19. 데일리 노트는 필요한 속성만 바꾼다
seed(`1. Daily Note/${T}.md`, `---\nentity: 저널\njournal: 데일리\none_thing: 그대로\nhabit_운동: false\n---\n손으로 쓴 글\n`);
await V.saveDailyFields(T, { habit_운동: true });
assert.equal(remote(`1. Daily Note/${T}.md`), `---\nentity: 저널\njournal: 데일리\none_thing: 그대로\nhabit_운동: true\n---\n손으로 쓴 글\n`);

// 20. 한 칸 입력은 수집함과 같은 규칙으로 저장하고, 빈 할 일을 만들지 않는다
const cap = await v18Api.executeSmartCapture({ rawText: "창밖 구름이 천천히 지나간다" });
assert.equal(cap.ok, true);
assert.equal(cap.res.path, "0. Inbox/창밖 구름이 천천히 지나간다.md");
assert.equal((await v18Api.executeSmartCapture({ rawText: "   " })).empty, true);

// 21. obsidian:// 링크와 임베드는 웹 안에서 열린다
const html = V.renderMarkdown("[열기](obsidian://daily) ![[tasks.base#오늘]]\n\n![[tasks.base#오늘]]", S.byPath["5. Tasks/오늘 일.md"]);
assert.doesNotMatch(html, /href="obsidian:/);
assert.match(html, /task-toggle/);

// 22. 종목 판단을 다시 저장해도 이전 판단과 직접 적은 글이 남는다
const doc = context.document;
const originalGetById = doc.getElementById;
const thesisForm = (thesis) => {
  const fields = { "jmos-th-action": { value: "보유 유지" }, "jmos-th-target": { value: "$200" }, "jmos-th-thesis": { value: thesis }, "jmos-th-falsif": { value: "" }, "jmos-th-publish": { checked: false } };
  doc.getElementById = (id) => fields[id] || originalGetById(id);
};
const thesisPath = "6. Resources/Stocks/NVDA — JMOS 리서치.md";
thesisForm("첫 가설");
await jmosApi.submitStockThesis("NVDA");
seed(thesisPath, `${remote(thesisPath)}\n## 손으로 쓴 구역\n지우면 안 된다\n`);
thesisForm("둘째 가설");
await jmosApi.submitStockThesis("NVDA");
doc.getElementById = originalGetById;
const thesisNote = remote(thesisPath);
assert.ok(thesisNote.indexOf("둘째 가설\n") < thesisNote.lastIndexOf("첫 가설\n"), "새 판단이 위에 온다");
assert.match(thesisNote, /첫 가설\n/);
assert.match(thesisNote, /지우면 안 된다/);
assert.equal(V.parseFrontmatterJS(thesisNote).props.thesis, "둘째 가설");

console.log("ALL VERIFICATION CHECKS PASSED!");
