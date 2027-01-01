import { allocate, allocationLine, readPlan } from '../core/invest.js';
import { HABITS, THANKS, autoSorted, dailyPath, growing, habitWeek, misplaced, nightOf, projectsDue, saveDaily, stocksDue, todayTasks, tradesDue, unsorted, weekDue, weekWritten } from '../core/records.js';
import * as ledger from '../core/ledger.js';
import { daysBetween, isEmpty, koreanDate, today } from '../core/util.js';
import { garden, revisit, seenDays } from '../core/thoughts.js';
import { field, html, list, nameOf, noteHref, row, section, taskRow } from '../html.js';
import { glance } from './invest.js';
import * as record from './record.js';
import { thinkHref } from './thoughts.js';

export const wide = true;

const SHOW = 5;
const count = (n) => `${n}건`;

export function investLine(app) {
  const plan = readPlan(localStorage);
  if (!app.market || app.market.loading) return '계산 중';
  const a = allocate(app.market, plan);
  if (!a) return '시장 자료를 받지 못했습니다';
  return `${allocationLine(a, plan)}${a.live && daysBetween(today(), a.asOf) <= 3 ? '' : ` (${koreanDate(a.asOf)} 기준)`}`;
}

/** 가계부: 확인할 내역과, 매달 초 지난달 파일 넣기 */
function money(vault, now) {
  const ready = ledger.readSettings(vault);
  if (!ready.ready) return [];
  const months = ledger.months(vault).slice(0, 2);
  const asks = months.map((m) => [m, ledger.entries(vault, m).filter((e) => e.flags.includes(ledger.CHECK)).length]).filter(([, n]) => n);
  const last = ledger.addMonths(now.slice(0, 7), -1);
  const due = Number(now.slice(8)) <= 10 && !ledger.entries(vault, last).some((e) => e.key.startsWith('i_f'));
  return [
    ...asks.map(([m, n]) => row({ title: `가계부 ${Number(m.slice(5))}월 내역`, meta: count(n), href: `#ledger/${m}` })),
    due && row({ title: `가계부에 ${Number(last.slice(5))}월 파일 넣기`, meta: '매달 초', href: `#ledger/${last}` }),
  ];
}

export function render(app) {
  const now = today();
  const { vault } = app;
  const daily = vault.get(dailyPath(now))?.props || {};
  const tasks = todayTasks(vault, now);
  const open = [
    ...tasks.late.map((n) => taskRow(n, `${daysBetween(now, n.props.do_date)}일 지남`, true)),
    ...tasks.today.map((n) => taskRow(n, n.props.planned_time)),
  ];
  // 오늘 할 일이 지연된 일에 밀려 안 보이지 않도록 오늘 것을 먼저 둔다
  const shown = [...open.slice(tasks.late.length), ...open.slice(0, tasks.late.length)];
  const week = weekDue(now);
  const expires = app.expires ? daysBetween(app.expires, now) : null;
  const checks = [
    expires !== null && expires <= 7 && row({ title: '볼트 연결 토큰', meta: expires < 0 ? '만료됨' : `${expires}일 뒤 만료`, href: '#settings', late: true }),
    unsorted(vault).length && row({ title: '분류할 메모', meta: count(unsorted(vault).length), href: '#sort' }),
    autoSorted(vault, now).length && row({ title: '자동으로 정리한 메모', meta: count(autoSorted(vault, now).length), href: '#sort' }),
    misplaced(vault).length && row({ title: '제자리로 옮길 노트', meta: count(misplaced(vault).length), href: '#sort' }),
    week && !weekWritten(vault, week) && row({ title: '주간 회고', meta: '쓸 때', href: '#record/weekly' }),
    ...projectsDue(vault, now).map((n) => { const d = daysBetween(n.props.end, now); return row({ title: nameOf(n), meta: d < 0 ? `마감 ${-d}일 지남` : d ? `마감 ${d}일 전` : '오늘 마감', late: d < 0, href: noteHref(n.path) }); }),
    stocksDue(vault, now).length && row({ title: '점검할 종목', meta: count(stocksDue(vault, now).length), href: '#invest' }),
    tradesDue(vault, now).length && row({ title: '복기할 매매', meta: count(tradesDue(vault, now).length), href: '#invest' }),
    ...money(vault, now),
    growing(vault).length && row({ title: '다듬는 중인 생각', meta: count(growing(vault).length), href: '#sort' }),
  ].filter(Boolean);
  const idea = revisit(garden(vault), new Set(), now);
  const unseen = idea && seenDays(idea, now);
  const invest = investLine(app);
  const kept = habitWeek(vault, now);
  const thanks = vault.get(dailyPath(nightOf(now)))?.props || {};
  const said = THANKS.filter(([k]) => thanks[k]);
  const readonly = app.link.state === 'public' || app.link.state === 'none';

  return {
    title: koreanDate(now),
    body: html`<div class="cols"><div>
      <button type="button" class="focus" id="one" data-act="oneThing"><small>오늘의 한 가지</small>${isEmpty(daily.one_thing) ? '정하기' : daily.one_thing}</button>
      ${record.memoForm(app)}
      ${section('할 일', html`${list(shown.slice(0, SHOW), readonly ? '볼트에 연결하면 할 일이 보입니다.' : app.link.state === 'loading' ? '불러오는 중입니다.' : '오늘 할 일이 없습니다.')}
        ${shown.length > SHOW ? html`<details id="more-tasks"><summary>${shown.length - SHOW}건 더 보기</summary>${list(shown.slice(SHOW), '')}</details>` : ''}
        ${tasks.done.length ? html`<details id="done-tasks"><summary>오늘 끝낸 일 ${tasks.done.length}건</summary>${list(tasks.done.map((n) => taskRow(n)), '')}</details>` : ''}`, html`<a class="more" href="#view/tasks">전체 보기</a>`)}
      ${tasks.soon.length ? section('앞으로 7일', list(tasks.soon.slice(0, SHOW).map((n) => taskRow(n, `${koreanDate(n.props.do_date)}${n.props.planned_time ? ` ${n.props.planned_time}` : ''}`)), '')) : ''}
      ${record.recent(app)}
      </div><div>
      ${section('습관', html`<div class="toggles">${HABITS.map(([key, label]) => html`<label class="toggle"><input type="checkbox" id="${key}" data-act="habit" data-arg="${key}" ${daily[key] === true ? html`checked` : ''}><span>${label}</span></label>`)}</div>
        <p class="hint week">이번 주 ${kept[0].days}일 가운데 ${kept.map((h) => `${h.label} ${h.kept}일${h.goal ? `(목표 ${h.goal}일)` : ''}`).join(', ')}</p>`, html`<a href="#record/journal">저널 쓰기</a>`)}
      ${section('오늘의 감사', said.length ? html`<ul class="said">${said.map(([k, who]) => html`<li><b>${who}</b> ${thanks[k]}</li>`)}</ul>` : html`<p class="hint">자기 전에 한마디씩 적어 보세요.</p>`, html`<a href="#record/thanks">${said.length ? '고치기' : '적기'}</a>`)}
      ${section('투자', html`<ul class="list"><li><a class="row row--wrap" href="#invest"><span class="row__title">${invest}</span></a></li></ul>${glance(app, invest.includes('기준'))}`)}
      ${checks.length ? section('확인할 것', list(checks, '')) : ''}
      ${idea ? section('다시 볼 생각', list([row({ title: nameOf(idea), meta: unseen === null ? '처음' : `${unseen}일 전`, href: thinkHref(idea.path) })], '')) : ''}</div></div>`,
  };
}

export const ready = (app) => { app.loadMarket(); };

export const { input, dropped } = record;

export const actions = {
  save: record.actions.save, pick: record.actions.pick, dropPhoto: record.actions.dropPhoto, dropFile: record.actions.dropFile,
  async oneThing(app) {
    const now = today();
    const value = app.vault.get(dailyPath(now))?.props.one_thing || '';
    const typed = await app.sheet({
      title: '오늘의 한 가지',
      body: field('오늘 이것만은 끝낸다', html`<input name="text" value="${value}" maxlength="120" autocomplete="off" autofocus>`),
      submit: '저장',
      onSubmit: (form) => ({ text: form.elements.text.value.trim() }),
    });
    if (typed && typed.text !== value) await app.save(saveDaily(app.vault, now, { one_thing: typed.text }), null);
  },
  habit: (app, el) => app.save(saveDaily(app.vault, today(), { [el.dataset.arg]: el.checked }), null),
};
