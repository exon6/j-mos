// 고칠수록 어려워지는 스타일이 다시 쌓이지 않게 막는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const scripts = ['js/', 'js/core/', 'js/screens/'].flatMap((d) => readdirSync(new URL(d, root)).filter((f) => f.endsWith('.js')).map((f) => d + f));
const css = read('app.css');
const rules = css.slice(css.indexOf('*, ::before'));

test('인라인 스타일과 !important를 쓰지 않는다', () => {
  for (const f of ['index.html', ...scripts]) assert.doesNotMatch(read(f), /\bstyle=|\.style\b|cssText|<style/, f);
  assert.doesNotMatch(css, /!important/);
});

test('색과 글자 크기는 맨 위에서만 정한다', () => {
  assert.doesNotMatch(rules, /#[0-9a-f]{3,8}\b(?=[^{]*;)|rgba?\(|hsla?\(/i);
  for (const [, size] of rules.matchAll(/font-size:\s*([^;}]+)/g)) assert.match(size, /^var\(--(small|body|mid|large|huge)\)$/);
});

test('쓰지 않는 클래스를 남기지 않는다', () => {
  const used = ['index.html', ...scripts].map(read).join('\n');
  const names = new Set([...rules.matchAll(/\.([a-z][\w-]*)/g)].map((m) => m[1]));
  // 투자 막대와 그래프 색은 이름을 이어 붙여 만든다
  assert.deepEqual([...names].filter((n) => !used.includes(n) && !/^(is-(qqq|qld|tqqq|sgov)|tone-(c\d|quiet))$/.test(n)), []);
});

test('오프라인용 목록에 모든 파일이 있다', () => {
  const sw = read('sw.js');
  for (const f of scripts) assert.ok(sw.includes(`'./${f}'`), f);
});
