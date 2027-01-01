// 가계부: 말로 적기, 받은 파일 넣기, 확인할 내역 정하기, 한 달 보기.

import * as led from '../core/ledger.js';
import { readTables } from '../core/sheetfile.js';
import { koreanDate, today } from '../core/util.js';
import { chart, drawCharts } from '../charts.js';
import { field, html, list, noteHref, options, section } from '../html.js';

export const wide = true;

const WHO = 'jmos_ledger_who_v1';
const SHOW = 8;
const { won, OWN, CHECK } = led;
let said = ''; // 적다 만 말
let filter = '';
let undo = null;

const man = (n) => (n < 10000 ? won(n) : `${Math.round(n / 10000).toLocaleString('ko-KR')}만 원`);
const nameOfMonth = (m) => `${m.slice(0, 4)}년 ${Number(m.slice(5))}월`;
const thisMonth = () => today().slice(0, 7);
const monthIn = (arg) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(arg) ? arg : thisMonth());
const shownMonth = () => monthIn(location.hash.split('/')[1] || '');
const speaker = (s) => (s.people.includes(localStorage.getItem(WHO)) ? localStorage.getItem(WHO) : s.people[0] || '');
const hear = (text, s) => led.readSpoken(text, s, { who: speaker(s) });
const marks = (e) => [e.category, e.flags.includes(OWN) ? `${e.who} 용돈` : e.kind === '지출' ? '공금' : e.who, e.pay].filter(Boolean).join(' · ');

function bar(used, whole) {
  const part = whole ? Math.min(100, (used / whole) * 100) : 0;
  return html`<svg class="bar" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="8"/><rect class="${used > whole ? 'is-over' : 'is-used'}" width="${part.toFixed(1)}" height="8"/></svg>`;
}

const heard = (e) => (e ? `${koreanDate(e.date)} · ${e.name} · ${won(e.amount)} · ${e.kind === '지출' ? '' : `${e.kind} · `}${marks(e)}` : said ? '금액을 함께 적어 주세요. 예: 점심 9천 원' : '');

function sayForm(s) {
  return html`<form class="stack" data-act="say" data-kept>
    <div class="say"><input id="said" name="said" value="${said}" aria-label="쓴 돈 적기" placeholder="점심 9천 원" autocomplete="off" enterkeyhint="done"><button type="submit" class="primary">적기</button></div>
    <p class="hint" id="heard" aria-live="polite">${heard(said && hear(said, s))}</p>
    ${s.people.length > 1 ? html`<fieldset class="toggles"><legend>누가 썼나요</legend>${s.people.map((p) => html`<label class="toggle"><input type="radio" name="who" value="${p}" ${p === speaker(s) ? html`checked` : ''}><span>${p}</span></label>`)}</fieldset>` : ''}</form>`;
}

/** 공금과 용돈을 나눈 분류 고르기. 값은 '구분|분류|용돈' */
const picks = (e) => {
  const group = (label, kind, own) => html`<optgroup label="${label}">${led.CATEGORIES[kind].map((c) => html`<option value="${kind}|${c}|${own ? OWN : ''}">${c}${own ? ` (${OWN})` : ''}</option>`)}</optgroup>`;
  return html`<option value="">${e.category && e.category !== '기타' ? `${e.category} 같아요. 공금인가요, 용돈인가요?` : '무엇에 쓴 돈인가요?'}</option>${group('공금', '지출')}${group(`${e.who} 용돈`, '지출', true)}${group('수입', '수입')}${group('저축·투자', '저축·투자')}${group('합계에서 빼는 이동', '이체')}${group('제외', '제외')}`;
};

const askRow = (e) => html`<li><span>${e.name}<b>${won(e.amount)}</b></span><small>${koreanDate(e.date)} · ${e.who} · ${e.pay}${e.memo ? ` · ${e.memo}` : ''}</small>
  <select data-act="settleEntry" data-arg="${e.key}" aria-label="${e.name} 분류">${picks(e)}</select></li>`;

const costRow = (e) => html`<li><button type="button" class="cost" data-act="editEntry" data-arg="${e.key}"><span>${e.name}<b>${e.kind === '수입' ? '+' : ''}${won(e.amount)}</b></span><small>${e.kind === '지출' ? '' : `${e.kind} · `}${marks(e)}${e.detail ? ` · ${e.detail}` : ''}</small></button></li>`;

function history(all, s) {
  const kinds = [['', '쓴 돈'], ['공금', '공금'], ...s.people.map((p) => [`own:${p}`, `${p} 용돈`]), ['수입', '수입'], ['저축·투자', '저축'], ['이체', '이체']];
  const test = filter.startsWith('own:') ? (e) => e.kind === '지출' && e.flags.includes(OWN) && e.who === filter.slice(4)
    : filter.startsWith('cat:') ? (e) => e.kind === '지출' && (e.category || '기타') === filter.slice(4)
      : filter === '공금' ? (e) => e.kind === '지출' && !e.flags.includes(OWN)
        : filter === '이체' ? (e) => ['이체', '제외'].includes(e.kind) : (e) => e.kind === (filter || '지출');
  const rows = all.filter(test);
  const days = (part) => part.map((e, i) => html`${e.date !== part[i - 1]?.date ? html`<li class="date">${koreanDate(e.date)}</li>` : ''}${costRow(e)}`);
  return section('내역', html`<div class="actions picks">${kinds.map(([id, label]) => html`<button type="button" class="pick" data-act="filter" data-arg="${id}" aria-pressed="${String(filter === id)}">${label}</button>`)}${filter.startsWith('cat:') ? html`<button type="button" class="pick" data-act="filter" data-arg="" aria-pressed="true">${filter.slice(4)}</button>` : ''}</div>
    <p class="hint">${rows.length}건, ${won(rows.reduce((n, e) => n + e.amount, 0))}</p>
    ${list(days(rows.slice(0, SHOW)), '내역이 없습니다.')}
    ${rows.length > SHOW ? html`<details id="more-costs"><summary>${rows.length - SHOW}건 더 보기</summary><ul class="list">${days(rows.slice(SHOW))}</ul></details>` : ''}`);
}

const fileDrop = (s) => html`<div class="catch"><div class="catch__bar"><label class="button plain">파일 넣기<input type="file" class="sr" data-act="files" multiple accept=".xlsx,.xls,.csv,.tsv,.txt"></label><span class="hint catch__tip">여기로 끌어다 놓아도 됩니다.</span></div></div>
  <p class="hint">${s.sources.length ? `${s.sources.map((x) => x.name).join(', ')}에서 받은 거래내역을 한꺼번에 넣으세요. ` : ''}파일은 이 기기에서만 읽고, 이미 있는 내역은 다시 넣지 않습니다.</p>`;

export function render(app, arg) {
  const month = monthIn(arg);
  const s = led.readSettings(app.vault);
  const known = led.months(app.vault);
  const turn = html`<div class="months"><a class="button plain" href="#ledger/${led.addMonths(month, -1)}" aria-label="지난달">‹</a><b>${nameOfMonth(month)}</b>${month < thisMonth() ? html`<a class="button plain" href="#ledger/${led.addMonths(month, 1)}" aria-label="다음 달">›</a>` : ''}</div>`;
  if (!s.ready) {
    const away = app.link.state !== 'private';
    return { title: '가계부', body: html`<p class="empty">${app.link.state === 'loading' ? '불러오는 중입니다.' : away ? '가계부는 비공개 볼트에만 있습니다. 볼트에 연결하면 보입니다.' : '함께 쓰는 사람과 목표를 정하면 시작할 수 있습니다.'}</p>${away ? '' : html`<button type="button" class="primary" data-act="goals">시작하기</button>`}` };
  }
  const all = led.entries(app.vault, month);
  const sum = led.summarize(all, s, month);
  const before = led.addMonths(month, -1);
  const past = known.includes(before) ? led.summarize(led.entries(app.vault, before), s, before) : null;
  const was = new Map(past?.spend ? past.categories : []);
  const left = s.spendGoal - sum.spend;
  const most = Math.max(...sum.categories.map(([, n]) => n), 1);
  const trend = known.filter((m) => m <= month).slice(0, 12).reverse().map((m) => [m, led.summarize(led.entries(app.vault, m), s, m)]).filter(([, x]) => x.spend);
  return {
    title: '가계부',
    body: html`<div class="cols"><div>
      ${sayForm(s)}
      ${sum.check.length ? section(`확인할 내역 ${sum.check.length}건`, html`<p class="hint">한 번 정하면 같은 이름은 앞으로 저절로 나눕니다.</p><ul class="asks">${sum.check.slice(0, 8).map(askRow)}</ul>${sum.check.length > 8 ? html`<p class="hint">정하면 나머지 ${sum.check.length - 8}건이 이어서 나옵니다.</p>` : ''}`) : ''}
      <section class="block total">${turn}
        <span class="hint">쓴 돈</span><strong>${won(sum.spend)}</strong>
        ${s.spendGoal ? html`${bar(sum.spend, s.spendGoal)}<p class="hint ${left < 0 ? 'is-late' : ''}">목표 ${won(s.spendGoal)}${left < 0 ? `보다 ${won(-left)} 더 썼습니다.` : `까지 ${won(left)} 남았습니다.`}</p>` : ''}
        <ul class="tiles tiles--three"><li><span>수입</span><b>${man(sum.income)}</b></li><li><span>저축·투자</span><b>${man(sum.save)}</b>${sum.saveGoal ? html`<small>목표의 ${Math.round((sum.save / sum.saveGoal) * 100)}%</small>` : ''}</li><li><span>고정 지출</span><b>${man(sum.fixed)}</b></li></ul></section>
      ${history(all, s)}
      </div><div>
      ${sum.own.length ? section('용돈', html`<ul>${sum.own.map((p) => html`<li><button type="button" class="cost" data-act="filter" data-arg="own:${p.who}"><span>${p.who}<b class="${p.limit && p.used > p.limit ? 'is-late' : ''}">${p.limit ? (p.used > p.limit ? `${won(p.used - p.limit)} 넘음` : `${won(p.limit - p.used)} 남음`) : won(p.used)}</b></span>${p.limit ? bar(p.used, p.limit) : ''}<small>${won(p.used)} 씀${p.limit ? `, 한도 ${won(p.limit)}` : ''}${p.limit && !p.extra ? '. 초과수당이 들어오면 한도가 늘어납니다.' : ''}</small></button></li>`)}</ul>
        <p class="hint">함께 쓴 공금은 ${won(sum.shared)}입니다.</p>`) : ''}
      ${section('무엇에 썼나', sum.categories.length ? html`<ul>${sum.categories.map(([c, n]) => html`<li><button type="button" class="cost" data-act="filter" data-arg="cat:${c}"><span>${c}<b>${won(n)}</b></span>${bar(n, most)}${was.size ? html`<small>지난달보다 ${n === (was.get(c) || 0) ? '같음' : `${won(Math.abs(n - (was.get(c) || 0)))} ${n > (was.get(c) || 0) ? '늘어남' : '줄어듦'}`}</small>` : ''}</button></li>`)}</ul>` : html`<p class="empty">아직 쓴 돈이 없습니다.</p>`)}
      ${trend.length > 1 ? section('달마다 쓴 돈', chart('ledger-months', { label: '달마다 쓴 돈', x: trend.map(([m]) => `${Number(m.slice(5))}월`), series: [{ name: '쓴 돈', values: trend.map(([, x]) => x.spend), tone: 'main', bar: true }], lines: s.spendGoal ? [{ name: '목표', value: s.spendGoal }] : [], format: won, axis: (v) => `${Math.round(v / 10000)}만` })) : ''}
      ${section('거래내역 파일', fileDrop(s))}
      ${section('목표와 규칙', html`<div class="actions"><button type="button" data-act="goals">목표 고치기</button><a class="button plain" href="${noteHref(led.SETTINGS)}">분류 규칙 ${s.rules.length}개</a></div>`)}
      </div></div>`,
  };
}

export const ready = (app, main) => drawCharts(main);

export function input(app, el) {
  if (el.name === 'who') localStorage.setItem(WHO, el.value);
  else if (el.id === 'said') said = el.value;
  else return;
  document.getElementById('heard').textContent = heard(said && hear(said, led.readSettings(app.vault)));
}

// ---------- 파일 넣기 ----------

async function takeFile(app, file) {
  const s = led.readSettings(app.vault);
  const tables = await readTables(await file.arrayBuffer());
  const lines = led.readTable(tables);
  const known = [...new Set(lines.flatMap((l) => [l.date.slice(0, 7), led.addMonths(l.date.slice(0, 7), 1)]))].flatMap((m) => led.entries(app.vault, m));
  const count = (form) => led.plan(lines, { source: form.source, who: form.who, settings: s, known });
  const guess = led.guessSource(file.name, tables, s);
  const first = { source: guess || s.sources[0]?.name || '기타', who: s.sources.find((x) => x.name === guess)?.who || speaker(s) };
  const dates = lines.map((l) => l.date).sort();
  const tell = (r) => `새 내역 ${r.fresh.length}건${r.fresh.filter((e) => e.flags.includes(CHECK)).length ? `(확인할 것 ${r.fresh.filter((e) => e.flags.includes(CHECK)).length}건)` : ''}${r.same ? `, 이미 있는 내역 ${r.same}건` : ''}${r.cancelled ? `, 취소한 결제 ${r.cancelled}건은 뺐습니다` : ''}`;
  return app.sheet({
    title: file.name,
    body: html`<p>${koreanDate(dates[0], { year: true })}부터 ${koreanDate(dates[dates.length - 1])}까지 ${lines.length}건을 읽었습니다.</p>
      ${field('어디서 받은 파일인가요', html`<select name="source">${options([...s.sources.map((x) => [x.name, x.name]), ['기타', '그 밖의 은행']], first.source)}</select>`, guess ? '' : '파일에서 이름을 찾지 못했습니다. 꼭 골라 주세요.')}
      ${field('누구의 내역인가요', html`<select name="who">${options(s.people.map((p) => [p, p]), first.who)}</select>`)}
      <details><summary>읽은 내역 보기</summary><ul class="list">${count(first).fresh.slice(0, 15).map((e) => html`<li class="cost"><span>${e.name}<b>${won(e.amount)}</b></span><small>${koreanDate(e.date)} · ${e.kind} · ${marks(e)}</small></li>`)}</ul></details>`,
    submit: '넣기',
    onSubmit: async (form) => {
      const r = count({ source: form.elements.source.value, who: form.elements.who.value });
      if (!r.fresh.length) { app.toast('모두 이미 있는 내역입니다.'); return true; }
      const saved = await led.saveEntries(app.vault, r.fresh);
      await app.save(saved, `${tell(r)}.`);
      const last = r.fresh.map((e) => e.date).sort().pop().slice(0, 7);
      if (last !== shownMonth()) app.go(`#ledger/${last}`);
      return true;
    },
  });
}

export async function dropped(app, data) {
  const s = led.readSettings(app.vault);
  if (!s.ready) { app.toast('먼저 가계부를 시작해 주세요.', { bad: true }); return; }
  const failed = [];
  for (const file of [...data.files]) {
    try { await takeFile(app, file); } catch (err) { failed.push(`${file.name}: ${err.message}`); }
  }
  if (failed.length) app.toast(failed.join(' / '), { bad: true });
}

// ---------- 고치기 ----------

const kindOptions = (e) => led.KINDS.map((k) => html`<optgroup label="${k}">${[...new Set([...led.CATEGORIES[k], ...(e.kind === k && e.category ? [e.category] : [])])].map((c) => html`<option value="${k}|${c}" ${e.kind === k && e.category === c ? html`selected` : ''}>${c}</option>`)}</optgroup>`);

export const actions = {
  async say(app, form) {
    const s = led.readSettings(app.vault);
    const e = hear(form.elements.said.value, s);
    if (!e) throw new Error('금액을 찾지 못했습니다. 예: 점심 9천 원');
    const entry = { ...e, key: led.newKey(), month: e.date.slice(0, 7) };
    said = '';
    form.elements.said.value = '';
    const result = await led.saveEntries(app.vault, [entry]);
    await app.save(result, null);
    if (result.state === 'saved') app.toast(`${entry.name} ${won(entry.amount)}을 적었습니다.`, { action: '고치기', run: () => edit(app, entry.month, entry.key) });
    if (entry.month !== shownMonth()) app.go(`#ledger/${entry.month}`); else app.redraw();
  },
  files: (app, el) => dropped(app, { files: el.files }),
  filter(app, el) { filter = el.dataset.arg; app.redraw(); if (/^(own|cat):/.test(filter)) document.querySelector('.picks')?.scrollIntoView({ block: 'center' }); },
  async settleEntry(app, el) {
    if (!el.value) return;
    const month = shownMonth();
    const [kind, category, own] = el.value.split('|');
    const e = led.entries(app.vault, month).find((x) => x.key === el.dataset.arg);
    const like = led.entries(app.vault, month).filter((x) => x.flags.includes(CHECK) && x.name === e.name);
    const after = (x) => ({ ...x, month, kind, category, flags: [...x.flags.filter((f) => f !== CHECK && f !== OWN), ...(own ? [OWN] : [])] });
    const rule = led.ruleFor(e.name, after(e));
    undo = async () => { await led.saveSettings(app.vault, Object.fromEntries(Object.keys(rule).map((k) => [k, null]))); await app.save(led.saveEntries(app.vault, like.map((x) => ({ ...x, month }))), '되돌렸습니다.'); app.redraw(); };
    await led.saveSettings(app.vault, rule);
    const result = await led.saveEntries(app.vault, like.map(after));
    await app.save(result, null);
    app.toast(`${e.name}: ${category}${own ? '(용돈)' : ''}${like.length > 1 ? `, 같은 이름 ${like.length}건` : ''}`, { action: '되돌리기', run: () => undo() });
    el.blur();
    app.redraw();
  },
  editEntry: (app, el) => edit(app, shownMonth(), el.dataset.arg),
  async goals(app) {
    const s = led.readSettings(app.vault);
    const number = (name, label, value, hint) => field(label, html`<input name="${name}" inputmode="numeric" value="${value ? value.toLocaleString('ko-KR') : ''}" autocomplete="off">`, hint);
    const read = (form, name) => led.readAmount(form.elements[name]?.value || '');
    await app.sheet({
      title: '가계부 목표',
      body: html`${s.ready ? '' : field('함께 쓰는 사람', html`<input name="people" required placeholder="쉼표로 나눠 적기" autocomplete="off">`)}
        ${number('spend_goal', '한 달 지출 목표', s.spendGoal, '공금과 용돈을 합한 금액')}
        ${number('save_weekday', '평일마다 모으는 돈', s.saveWeekday)}${number('save_daily', '날마다 모으는 돈', s.saveDaily)}
        ${s.people.map((p, i) => number(`own${i}`, `${p} 기본 용돈`, s.allowance[p]?.base, s.allowance[p]?.word ? '초과수당만큼 한도가 늘어납니다.' : ''))}`,
      submit: '저장',
      onSubmit: async (form) => {
        const changes = Object.fromEntries(['spend_goal', 'save_weekday', 'save_daily'].map((k) => [k, read(form, k)]));
        if (!s.ready) { changes.people = form.elements.people.value.split(/[,\s]+/).filter(Boolean); if (!changes.people.length) throw new Error('이름을 적어 주세요.'); }
        s.people.forEach((p, i) => { const a = s.allowance[p]; changes[`allowance_${p}`] = [read(form, `own${i}`), ...(a?.word ? [a.less, a.word] : [])].join(' | '); });
        await app.save(led.saveSettings(app.vault, changes));
        return true;
      },
    });
  },
};

async function edit(app, month, key) {
  const e = led.entries(app.vault, month).find((x) => x.key === key);
  const s = led.readSettings(app.vault);
  if (!e) return;
  const pays = [...new Set([e.pay, '현금', ...s.sources.map((x) => x.name)])].filter(Boolean);
  await app.sheet({
    title: '내역 고치기',
    body: html`${field('내용', html`<input name="name" value="${e.name}" autocomplete="off" required>`)}
      <div class="grid">${field('금액', html`<input name="amount" inputmode="numeric" value="${e.amount.toLocaleString('ko-KR')}" required>`)}${field('날짜', html`<input type="date" name="date" value="${e.date}" required>`)}
      ${field('분류', html`<select name="category">${kindOptions(e)}</select>`)}${field('누구', html`<select name="who">${options(s.people.map((p) => [p, p]), e.who)}</select>`)}
      ${field('결제', html`<select name="pay">${options(pays.map((p) => [p, p]), e.pay)}</select>`)}${field('어느 달 것인가요', html`<input type="month" name="month" value="${month}" required>`)}</div>
      ${field('메모', html`<input name="memo" value="${e.memo}" autocomplete="off">`)}
      <label class="inline"><input type="checkbox" name="own" ${e.flags.includes(OWN) ? html`checked` : ''}>용돈에서 쓴 돈</label>
      <label class="inline"><input type="checkbox" name="rule">같은 이름은 앞으로도 이렇게 나누기</label>
      <button type="button" class="plain" data-remove>이 내역 지우기</button>`,
    submit: '저장',
    onClick: (t) => {
      if (!t.closest('[data-remove]')) return undefined;
      // 파일에서 온 내역은 지우면 다음에 다시 들어오므로 합계에서만 뺀다
      const gone = key.startsWith('i_f') ? led.writeEntry({ ...e, kind: '제외', category: '합계에서 빼기', flags: [] }) : null;
      app.save(led.saveMonth(app.vault, month, { [key]: gone }), null).then(() => { app.redraw(); app.toast(gone ? '합계에서 뺐습니다.' : '지웠습니다.', { action: '되돌리기', run: () => app.save(led.saveEntries(app.vault, [{ ...e, month }]), '되돌렸습니다.') }); }).catch((err) => app.toast(err.message, { bad: true }));
      return true;
    },
    onSubmit: async (form) => {
      const v = form.elements;
      const [kind, category] = v.category.value.split('|');
      const next = { ...e, month: v.month.value, name: v.name.value.trim(), amount: led.readAmount(v.amount.value), date: v.date.value, kind, category, who: v.who.value, pay: v.pay.value, memo: v.memo.value.trim(), flags: [...e.flags.filter((f) => ![OWN, CHECK].includes(f)), ...(v.own.checked ? [OWN] : [])] };
      if (!next.name || !next.amount) throw new Error('내용과 금액을 적어 주세요.');
      if (v.rule.checked) await led.saveSettings(app.vault, led.ruleFor(e.name, next));
      const result = await led.saveEntries(app.vault, [next]);
      if (next.month !== month) await led.saveMonth(app.vault, month, { [key]: null });
      await app.save(result);
      return true;
    },
  });
  app.redraw();
}
