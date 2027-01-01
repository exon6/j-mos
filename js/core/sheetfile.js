// 은행과 카드사에서 받은 파일(xlsx, csv, 표가 든 xls)을 표로 읽는다. 파일은 이 기기 밖으로 나가지 않는다.

const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const plain = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : ENTITY[name.toLowerCase()] ?? all));

async function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('파일이 온전하지 않습니다. 다시 내려받아 주세요.');
  const files = new Map();
  for (let i = 0, at = view.getUint32(end + 16, true); i < view.getUint16(end + 10, true); i += 1) {
    const [method, size, nameLength, extra, note, start] = [view.getUint16(at + 10, true), view.getUint32(at + 20, true), view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true), view.getUint32(at + 42, true)];
    files.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)), { method, size, start });
    at += 46 + nameLength + extra + note;
  }
  return {
    names: [...files.keys()],
    async text(name) {
      const f = files.get(name);
      if (!f) return '';
      const from = f.start + 30 + view.getUint16(f.start + 26, true) + view.getUint16(f.start + 28, true);
      const data = bytes.subarray(from, from + f.size);
      if (!f.method) return new TextDecoder().decode(data);
      return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    },
  };
}

const textIn = (xml) => plain([...xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => m[1]).join(''));
const columnOf = (ref) => [...ref.replace(/\d/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

async function readXlsx(bytes) {
  const zip = await unzip(bytes);
  const shared = [...(await zip.text('xl/sharedStrings.xml')).matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => textIn(m[1]));
  const tables = [];
  for (const name of zip.names.filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()) {
    const rows = [];
    for (const [, inside] of (await zip.text(name)).matchAll(/<(?:\w+:)?row\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
      const row = [];
      for (const [, attrs, body = ''] of (inside || '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
        const ref = (attrs.match(/\br="([A-Z]+\d+)"/) || [])[1];
        const type = (attrs.match(/\bt="(\w+)"/) || [])[1];
        const value = (body.match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/) || [])[1];
        row[ref ? columnOf(ref) : row.length] = type === 's' ? shared[Number(value)] ?? '' : type === 'inlineStr' ? textIn(body) : plain(value ?? '');
      }
      rows.push(Array.from(row, (c) => c ?? ''));
    }
    tables.push(rows);
  }
  return tables;
}

function readCsv(text) {
  const first = text.split(/\r?\n/).slice(0, 20).join('\n');
  const mark = ['\t', ';', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) { if (ch !== '"') cell += ch; else if (text[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false; }
    else if (ch === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (ch === mark || ch === '\n') { rows[rows.length - 1].push(cell.replace(/\r$/, '')); cell = ''; if (ch === '\n') rows.push([]); }
    else cell += ch;
  }
  rows[rows.length - 1].push(cell);
  return [rows];
}

const readHtml = (text) => [...text.matchAll(/<table\b[\s\S]*?<\/table>/gi)].map(([table]) => [...table.matchAll(/<tr\b[\s\S]*?<\/tr>/gi)].map(([tr]) => [...tr.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) => plain(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim())));

function decode(bytes) {
  const text = new TextDecoder().decode(bytes);
  return text.includes('\uFFFD') ? new TextDecoder('euc-kr').decode(bytes) : text;
}

/** 파일 → 표 목록 [[줄[칸]]] */
export async function readTables(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsx(bytes);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
    const locked = new TextDecoder('utf-16le').decode(bytes.subarray(0, bytes.length & ~1)).includes('EncryptedPackage');
    throw new Error(locked ? '비밀번호가 걸린 파일입니다. 엑셀에서 열어 비밀번호 없이 다시 저장한 뒤 넣어 주세요.' : '옛 엑셀 형식(xls)입니다. 엑셀에서 열어 xlsx로 다시 저장한 뒤 넣어 주세요.');
  }
  const text = decode(bytes).replace(/^\uFEFF/, '');
  return /<table\b/i.test(text) ? readHtml(text) : readCsv(text);
}
