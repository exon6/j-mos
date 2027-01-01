// 노트에 끼워 넣은 표(![[tasks.base#오늘]])를 노트 속성으로 계산한다.
// 볼트 8. System/Bases/*.base 의 필터와 정렬을 옮긴 것이다. 볼트에서 정의를 바꾸면 여기도 함께 고친다.

import { asList, day, daysBetween, isEmpty, isoWeek, linkNames, linkTarget, today } from './util.js';

const under = (n, ...folders) => folders.some((f) => n.folder === f || n.folder.startsWith(`${f}/`));
const done = (n) => n.props.done === true;
const active = (n) => !['완료', '중단'].includes(n.props.status);
const until = (v) => daysBetween(v, today());
const month = (v) => day(v).slice(0, 7);
const LOOSE = ['생각', '참고', '구조', '불편'];

const POOL = {
  boxes: (n) => under(n, '2. Boxes') && n.props.entity === '박스',
  context: (n) => n.top !== '7. Template',
  goals: (n) => under(n, '0. Inbox', '3. Goals') && n.props.entity === '목표',
  inbox: () => true,
  journal: (n) => under(n, '1. Daily Note') && n.props.entity === '저널',
  obstacles: (n) => under(n, '3. Goals/Obstacles') && n.props.entity === '장애물',
  projects: (n) => under(n, '0. Inbox', '4. Projects') && n.props.entity === '프로젝트',
  resources: (n) => under(n, '0. Inbox', '6. Resources') && n.props.entity === '자료',
  stocks: (n) => under(n, '6. Resources/Stocks') && n.props.kind === '종목',
  tasks: (n) => under(n, '0. Inbox', '5. Tasks') && n.props.entity === '할일',
  trades: (n) => under(n, '6. Resources/Trades') && n.props.kind === '매매일지',
};

const dday = (v) => { const d = until(v); return d === null ? '' : d < 0 ? `${-d}일 지남` : d === 0 ? '오늘' : `${d}일 남음`; };
const text = (...xs) => xs.flatMap(asList).filter((x) => !isEmpty(x)).map((x) => (String(x).startsWith('[[') ? linkTarget(x).split('/').pop() : String(x))).join(' · ');
const habits = (n) => Object.entries(n.props).filter(([k, v]) => k.startsWith('habit_') && v === true).map(([k]) => k.slice(6).replace('저녁금식', '저녁 금식'));

const META = {
  boxes: (n) => text(n.props.pin),
  goals: (n) => text(n.props.status, dday(n.props.due)),
  inbox: (n) => text(n.ctime),
  journal: (n) => (n.props.journal === '데일리' ? text(n.props.win, n.props.miss && `놓친 것: ${n.props.miss}`) : text(n.props.best, n.props.next_focus && `다음: ${n.props.next_focus}`)),
  obstacles: (n) => text(n.props.status, n.props.goal, n.props.project),
  projects: (n, v) => { const p = progress(v, n); return text(n.props.status, p.total ? `할 일 ${p.done}/${p.total}` : '', active(n) ? dday(n.props.end) : ''); },
  resources: (n) => text(n.props.kind, n.props.summary),
  stocks: (n) => text(n.props.ticker, n.props.position, n.props.next_review && `점검 ${dday(n.props.next_review)}`),
  tasks: (n) => text(n.props.do_date, n.props.planned_time, n.props.type !== '일반' && n.props.type, n.props.project),
  trades: (n) => text(n.props.trade_date, n.props.side, n.props.review_date && `복기 ${n.props.review_date}`, n.props.verdict),
};
META.context = (n, v) => (META[{ 할일: 'tasks', 프로젝트: 'projects', 목표: 'goals', 장애물: 'obstacles', 저널: 'journal' }[n.props.entity] || (n.props.kind === '매매일지' ? 'trades' : 'resources')])(n, v);

export function progress(vault, project) {
  const tasks = vault.backlinks(project).filter((n) => n.props.entity === '할일');
  return { total: tasks.length, done: tasks.filter(done).length };
}

const shown = (test) => (n, c) => n.props.importance !== '아카이브' && test(n, c);
const kind = (k) => shown((n) => n.props.kind === k);
const linked = (test) => (n, c) => test(n) && Boolean(c.note) && c.vault.linksOf(n).some((l) => c.vault.find(l) === c.note);
const entity = (e) => (n) => n.props.entity === e;
const daily = (test) => (n, c) => n.props.journal === '데일리' && Boolean(day(n.name)) && test(n, c);
const taskIn = (period) => (n, c) => n.props.entity === '할일' && Boolean(c.note) && period(n.props.do_date) === c.note.name;
const noStatus = (n) => active(n) && (isEmpty(n.props.box) || isEmpty(n.props.status));
const all = () => true;

// 보기 이름: [고르는 조건, 정렬 속성(-는 최신순)]
const VIEWS = {
  boxes: { 고정: [(n) => n.props.pin === '고정'], 일반: [(n) => n.props.pin === '일반'], 전체: [(n) => n.props.pin !== '아카이브'], 아카이브: [(n) => n.props.pin === '아카이브'] },
  context: {
    '연결된 할 일': [(n, c) => entity('할일')(n) && (linked(all)(n, c) || linkNames(n.props.project).some((p) => { const r = c.vault.find(p); return r && c.vault.linksOf(r).some((l) => c.vault.find(l) === c.note); })), 'do_date'],
    '연결된 프로젝트': [linked(entity('프로젝트')), 'end'],
    '연결된 목표': [linked(entity('목표'))],
    '연결된 자료': [linked((n) => n.props.entity === '자료' && n.props.kind !== '매매일지'), '-mtime'],
    '연결된 장애물': [linked(entity('장애물'))],
    '매매 기록': [linked((n) => n.props.kind === '매매일지'), '-trade_date'],
    '이날 할 일': [taskIn(day), 'planned_time'], '이 주 할 일': [taskIn(isoWeek), 'do_date'], '이 달 할 일': [taskIn(month), 'do_date'],
    '보류 점검': [(n) => entity('할일')(n) && n.props.type === '나중에' && !done(n), 'do_date'],
    '이 주 저널': [daily((n, c) => isoWeek(n.name) === c.note?.name), 'name'], '이 달 저널': [daily((n, c) => month(n.name) === c.note?.name), 'name'],
    '이 주 습관': [daily((n, c) => isoWeek(n.name) === c.note?.name), 'name', (n) => habits(n).join(' · ') || '-'],
    '이 달 습관': [daily((n, c) => month(n.name) === c.note?.name), 'name', (n) => habits(n).join(' · ') || '-'],
  },
  goals: {
    '진행 중': [active, 'due'], 미계획: [(n, c) => active(n) && (['status', 'year', 'quarter', 'due'].some((k) => isEmpty(n.props[k])) || !c.vault.backlinks(n).some(entity('프로젝트'))), 'due'],
    분기별: [all, '-due'], 연도별: [all, '-due'], 박스별: [all, 'due'], 미분류: [noStatus], 종료: [(n) => !active(n), '-due'],
  },
  inbox: { 수집함: [(n) => under(n, '0. Inbox') && isEmpty(n.props.entity) && !done(n), 'ctime'], 'ingest 대기': [(n) => n.top === 'Clippings' && !n.has_source_backlink, 'ctime'] },
  journal: {
    데일리: [(n) => n.props.journal === '데일리', '-name'], 주간: [(n) => n.props.journal === '주간', '-name'], 월간: [(n) => n.props.journal === '월간', '-name'],
    '습관 이번 달': [daily((n) => month(n.name) === month(today())), '-name', (n) => habits(n).join(' · ') || '-'],
    '습관 30일': [daily((n) => daysBetween(today(), n.name) <= 30), '-name', (n) => habits(n).join(' · ') || '-'],
  },
  obstacles: { 미해결: [(n) => n.props.status !== '해결', 'ctime'], 해결: [(n) => n.props.status === '해결', '-mtime'] },
  projects: {
    오늘: [(n) => ['진행중', '집중'].includes(n.props.status) && day(n.props.start) && day(n.props.start) <= today() && day(n.props.end) >= today(), 'end'],
    '진행 현황': [active, 'end'], 미계획: [(n) => active(n) && (n.props.status === '계획전' || ['status', 'start', 'end'].some((k) => isEmpty(n.props[k])))], 미분류: [noStatus], 종료: [(n) => !active(n), '-end'],
  },
  resources: {
    최근: [shown((n) => daysBetween(today(), n.mtime) < 10), '-mtime'], 생각: [kind('생각'), '-mtime'],
    '다듬을 생각': [shown((n) => n.props.kind === '생각' && (isEmpty(n.props.stage) || n.props.stage === '임시')), 'ctime'],
    '구조 노트': [kind('구조'), '-mtime'], 참고: [kind('참고'), '-mtime'], 불편: [kind('불편'), 'ctime'], 메모: [kind('메모'), '-mtime'], 노트: [kind('노트'), '-mtime'], 스크랩: [kind('스크랩'), '-mtime'],
    글감: [shown((n) => asList(n.props.tags).some((t) => String(t).replace(/^#/, '') === '글감') || /(^|\s)#글감(?=\s|$)/.test(n.body)), '-mtime'],
    고정: [shown((n) => n.props.pinned === true)], 중요: [(n) => n.props.importance === '중요'], '나중에 보기': [shown((n) => n.props.read_later === true), 'ctime'],
    미분류: [shown((n) => (isEmpty(n.props.box) && !LOOSE.includes(n.props.kind)) || isEmpty(n.props.kind) || isEmpty(n.props.importance))],
    '블로그 공개': [(n) => n.props.publish === true], 아카이브: [(n) => n.props.importance === '아카이브'],
  },
  stocks: {
    '점검 필요': [(n) => n.props.position !== '매도' && (!day(n.props.next_review) || day(n.props.next_review) <= today()), 'next_review'],
    보유: [(n) => n.props.position === '보유', 'next_review'], 관심: [(n) => n.props.position === '관심'], 섹터별: [all, 'sector'], 매도: [(n) => n.props.position === '매도'],
  },
  tasks: {
    오늘: [(n) => day(n.props.do_date) === today() && n.props.type !== '위임', 'planned_time'], 집중: [(n) => day(n.props.do_date) === today() && n.props.type === '집중', 'planned_time'],
    쉬운: [(n) => n.props.type === '쉬운' && !done(n), 'do_date'], '이번 주': [(n) => isoWeek(n.props.do_date) === isoWeek(today()), 'do_date'], '이번 달': [(n) => month(n.props.do_date) === month(today()), 'do_date'],
    일정: [(n) => n.props.type === '일정' && !done(n), 'do_date'], 프로젝트별: [(n) => !done(n) && !isEmpty(n.props.project), 'project'],
    지연: [(n) => !done(n) && day(n.props.do_date) && day(n.props.do_date) < today(), 'do_date'], 미계획: [(n) => !done(n) && isEmpty(n.props.do_date), 'ctime'],
    나중에: [(n) => n.props.type === '나중에' && !done(n), 'do_date'], 위임: [(n) => n.props.type === '위임' && isEmpty(n.props.delegate) && !done(n)], '위임 확인': [(n) => n.props.type === '위임' && !isEmpty(n.props.delegate) && !done(n)],
    미분류: [(n) => !done(n) && ((isEmpty(n.props.box) && isEmpty(n.props.project)) || isEmpty(n.props.type))], 완료: [done, '-do_date'],
  },
  trades: {
    전체: [all, '-trade_date'], '복기 도래': [(n) => day(n.props.review_date) && day(n.props.review_date) <= today() && isEmpty(n.props.verdict), 'review_date'],
    '복기 대기': [(n) => isEmpty(n.props.verdict) && !(day(n.props.review_date) && day(n.props.review_date) <= today()), 'review_date'], '판단 분석': [(n) => !isEmpty(n.props.verdict), '-trade_date'],
  },
};

const FIELDS = ['name', 'ctime', 'mtime'];
/** 'tasks.base#지연' → { name, base, rows: [{ note, meta }] }. 모르는 보기는 null. */
export function runView(vault, spec, note = null) {
  const [file, name] = spec.split('|')[0].split('#');
  const base = file.trim().split('/').pop().replace(/\.base$/, '');
  const views = VIEWS[base];
  const view = views && (name ? views[name.trim()] : Object.values(views)[0]);
  if (!view) return null;
  const [test, sort = 'name', meta = META[base]] = view;
  const back = sort[0] === '-' ? -1 : 1;
  const key = sort.replace('-', '');
  const value = (n) => (FIELDS.includes(key) ? n[key] : n.props[key]);
  const rows = vault.list((n) => POOL[base](n) && test(n, { vault, note })).sort((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (isEmpty(x) || isEmpty(y)) return isEmpty(x) - isEmpty(y);
    return back * String(x).localeCompare(String(y), 'ko', { numeric: true }) || Number(done(a)) - Number(done(b));
  });
  return { name: (name || Object.keys(views)[0]).trim(), base, rows: rows.map((n) => ({ note: n, meta: meta(n, vault) })) };
}
export const viewNames = (base) => Object.keys(VIEWS[base] || {});
