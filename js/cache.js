// 볼트 목록을 이 기기에 보관해 두고 다음에 바로 연다. 연결을 끊으면 지운다.

const open = () => new Promise((resolve, reject) => {
  const req = indexedDB.open('jmos', 1);
  req.onupgradeneeded = () => req.result.createObjectStore('index');
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

async function store(mode, job) {
  try {
    const db = await open();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('index', mode);
      const req = job(tx.objectStore('index'));
      tx.oncomplete = () => { db.close(); resolve(req.result); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  } catch (_) {
    return null; // 보관할 수 없는 브라우저에서는 매번 새로 받는다
  }
}

export const indexCache = {
  get: (repo) => store('readonly', (s) => s.get(repo)),
  set: (repo, value) => store('readwrite', (s) => s.put(value, repo)),
  clear: () => store('readwrite', (s) => s.clear()),
};
