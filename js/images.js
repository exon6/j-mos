// 볼트 사진 보기와 올릴 사진 줄이기.

import { base64ToBytes } from './core/util.js';

const cache = new Map();

function places(name, folder) {
  if (name.includes('/')) return [name, `${folder}/${name}`];
  return ['6. Resources/References/attachments', 'Clippings/Assets', `${folder}/attachments`, folder, '6. Resources/attachments'].map((f) => `${f}/${name}`);
}

async function load(github, name, folder) {
  for (const path of places(name, folder)) {
    const file = await github.meta(path);
    if (!file) continue;
    const bytes = base64ToBytes(await github.content(file));
    const type = path.split('.').pop().toLowerCase().replace('jpg', 'jpeg');
    return URL.createObjectURL(new Blob([bytes], { type: `image/${type}` }));
  }
  throw new Error('볼트에 없음');
}

/** 비공개 볼트의 사진은 주소로 바로 열 수 없어 연결된 토큰으로 받아 채운다 */
export function fillImages(app, root) {
  for (const box of root.querySelectorAll('figure[data-image]')) {
    const name = box.dataset.image;
    const caption = box.querySelector('figcaption');
    if (!app.connected) { caption.textContent = `${name}: 볼트를 연결하면 보입니다.`; continue; }
    const key = `${box.dataset.folder}|${name}`;
    if (!cache.has(key)) cache.set(key, load(app.vault.github, name, box.dataset.folder));
    cache.get(key).then((url) => {
      const img = document.createElement('img');
      img.src = url;
      img.alt = name.split('/').pop();
      box.replaceChildren(img);
    }).catch((err) => { cache.delete(key); caption.textContent = `${name}: ${err.message}`; });
  }
}

/** 긴 변 2000px JPEG로 줄인다. 위치 정보도 함께 빠진다. */
export async function shrink(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (_) {
    throw new Error(`읽을 수 없는 사진입니다: ${file.name}. JPG나 PNG로 올려 주세요.`);
  }
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((done) => { canvas.toBlob(done, 'image/jpeg', 0.85); });
  if (!blob) throw new Error(`사진을 줄이지 못했습니다: ${file.name}`);
  return new Uint8Array(await blob.arrayBuffer());
}
