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

console.log("ALL VERIFICATION CHECKS PASSED!");
