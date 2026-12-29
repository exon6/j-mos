/* =========================================================================
   J·MOS 내장 뷰 엔진 — 볼트 8. System/Bases/*.base 의 표를 웹에서 그대로 보여 준다.
   ![[tasks.base#오늘]] 같은 임베드를 실제 노트 속성으로 계산한다. 다른 앱이 필요 없다.
   .base 파일의 필터·정렬·열을 옮긴 것이므로, 볼트에서 정의를 바꾸면 여기도 함께 고친다.
========================================================================= */
(function () {
  'use strict';

  const V = () => window.__JMOS_VAULT__ || null;
  const all = () => V().getState().notes || [];
  const esc = (s) => V().esc(s);
  const today = () => V().todayStr();

  // ---------- 값 도우미 ----------
  function empty(v) {
    if (v === null || v === undefined) return true;
    if (Array.isArray(v)) return v.every(empty);
    return String(v).trim() === '';
  }
  const list = (v) => (Array.isArray(v) ? v : empty(v) ? [] : [v]);
  const day = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v ?? '')) ? String(v).slice(0, 10) : '');
  const daysUntil = (v) => (day(v) ? V().daysBetween(day(v), today()) : '');
  const inFolder = (n, f) => n.folder === f || String(n.folder || '').startsWith(`${f}/`);
  const linkTargets = (v) => list(v).map((x) => {
    const m = String(x).match(/\[\[([^\]|#]+)/);
    return (m ? m[1] : String(x)).trim();
  }).filter(Boolean);
  const boxName = (v) => linkTargets(v).map((x) => x.split('/').pop()).join(', ');

  // ISO 주(월요일 시작) — "GGGG-[W]WW"
  function isoWeek(dateStr) {
    const d = day(dateStr);
    if (!d) return '';
    const t = new Date(`${d}T00:00:00Z`);
    t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
    const year = t.getUTCFullYear();
    const week = Math.ceil(((t - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
    return `${year}-W${String(week).padStart(2, '0')}`;
  }

  function linksTo(n, target) {
    return (n.links || []).some((l) => {
      const r = V().resolveNoteLink(l);
      return r ? r.path === target.path : l === target.name;
    });
  }

  // 역링크 집계는 노트마다 여러 번 쓰이므로 한 번 그릴 때 한 번만 계산한다
  function backlinksOf(n) {
    const by = V().getState().byPath;
    return Array.from(new Set(n.backlinks || [])).map((p) => by[p]).filter((x) => x && x.top_folder !== '7. Template');
  }
  const ent = (e) => (n) => n.props.entity === e;

  // ---------- 계산 속성 ----------
  const DONE_STATES = ['완료', '중단'];
  const isActive = (n) => !DONE_STATES.includes(n.props.status);
  const ZK = ['생각', '참고', '구조', '불편'];
  const TASK_TYPES = ['집중', '일반', '쉬운', '위임', '일정', '나중에'];

  function taskAlert(n) {
    const p = n.props;
    if (p.done === true) return '';
    return [
      empty(p.box) && empty(p.project) && '박스/프로젝트 연결',
      !TASK_TYPES.includes(p.type) && '구분 확인',
      empty(p.do_date) && '날짜 입력',
      p.type === '위임' && empty(p.delegate) && '수임자 입력',
    ].filter(Boolean).join(' · ');
  }

  function projectStats(n) {
    const tasks = backlinksOf(n).filter(ent('할일'));
    const finished = tasks.filter((t) => t.props.done === true).length;
    const late = tasks.filter((t) => t.props.done !== true && day(t.props.do_date) && day(t.props.do_date) < today()).length;
    const minutes = tasks.reduce((a, t) => a + (Number(t.props.spent_min) || 0), 0);
    const p = n.props;
    const alert = !isActive(n) ? '' : [
      empty(p.box) && '박스 연결',
      empty(p.problem) && '문제 적기',
      !['계획전', '계획', '진행중', '집중'].includes(p.status) && '상태 확인',
      (empty(p.start) || empty(p.end)) && '기간 입력',
      p.status !== '계획전' && tasks.length === 0 && '할 일 추가',
      late > 0 && `지연 ${late}건`,
    ].filter(Boolean).join(' · ');
    return {
      total: tasks.length, finished, remaining: tasks.length - finished, late, minutes, alert,
      percent: tasks.length ? Math.round((finished / tasks.length) * 100) : null,
      progress: tasks.length ? `${Math.round((finished / tasks.length) * 100)}%` : '-',
      dday: daysUntil(p.end),
      current: Boolean(day(p.start) && day(p.end) && day(p.start) <= today() && day(p.end) >= today()),
    };
  }

  function goalStats(n) {
    const projects = backlinksOf(n).filter(ent('프로젝트'));
    const tasks = projects.flatMap((p) => backlinksOf(p).filter(ent('할일')));
    const done = tasks.filter((t) => t.props.done === true).length;
    const p = n.props;
    return {
      total: projects.length,
      finished: projects.filter((x) => x.props.status === '완료').length,
      live: projects.filter((x) => ['진행중', '집중'].includes(x.props.status)).length,
      progress: tasks.length ? `${Math.round((done / tasks.length) * 100)}%` : '-',
      dday: daysUntil(p.due),
      alert: !isActive(n) ? '' : [
        empty(p.box) && '박스 연결',
        !['진행중', ...DONE_STATES].includes(p.status) && '상태 확인',
        (empty(p.year) || empty(p.quarter) || empty(p.due)) && '연도/분기/달성일 입력',
        projects.length === 0 && '프로젝트 계획',
      ].filter(Boolean).join(' · '),
    };
  }

  const isArchived = (n) => n.props.importance === '아카이브';
  const resourceUnsorted = (n) => (empty(n.props.box) && !ZK.includes(n.props.kind)) || empty(n.props.kind) || empty(n.props.importance);
  const stockNeedsReview = (n) => n.props.position !== '매도' && (!day(n.props.next_review) || day(n.props.next_review) <= today());
  const hasTag = (n, tag) => list(n.props.tags).map((t) => String(t).replace(/^#/, '')).includes(tag) || (n.body || '').split(/\s/).includes(`#${tag}`);

  // ---------- 열 정의: [표시 이름, 셀 HTML, 합계용 값] ----------
  const mono = (v) => `<span class="ob-mono">${empty(v) ? '−' : esc(v)}</span>`;
  const text = (v) => (empty(v) ? '−' : V().formatPropVal(v));
  const link = (n) => V().noteLinkHTML(n.path, n.name);
  const warn = (v) => (v ? `<span class="ob-badge ob-badge--warning">${esc(v)}</span>` : '');
  const summary = (n) => esc(n.props.summary || (n.body || '').replace(/^#.*$|!?\[\[|\]\]/gm, '').trim().slice(0, 95));
  const prop = (label, key, fmt = text) => ({ label, cell: (n) => fmt(n.props[key]), value: (n) => n.props[key] });

  const C = {
    name: { label: '이름', cell: link },
    done: { label: '완료', cell: (n) => `<input type="checkbox" class="task-toggle" data-path="${esc(n.path)}" ${n.props.done === true ? 'checked' : ''} aria-label="${esc(n.name)} 완료" />` },
    type: prop('구분', 'type', (v) => `<span class="ob-badge">${esc(v || '미정')}</span>`),
    priority: prop('중요/긴급', 'priority'),
    do_date: prop('날짜', 'do_date', mono),
    planned_time: prop('시각', 'planned_time', mono),
    spent_min: prop('소요(분)', 'spent_min', mono),
    project: prop('프로젝트', 'project'),
    box: prop('박스', 'box'),
    delegate: prop('수임자', 'delegate'),
    status: prop('상태', 'status', (v) => `<span class="ob-badge">${esc(v || '미정')}</span>`),
    start: prop('시작', 'start', mono),
    end: prop('마감', 'end', mono),
    goal: prop('목표', 'goal'),
    year: prop('연도', 'year', mono),
    quarter: prop('분기', 'quarter', mono),
    due: prop('달성일', 'due', mono),
    kind: prop('분류', 'kind', (v) => `<span class="ob-badge ob-badge--info">${esc(v || '미정')}</span>`),
    stage: prop('단계', 'stage', (v) => `<span class="ob-badge ${v === '영구' ? 'ob-badge--low' : 'ob-badge--warning'}">${esc(v || '임시')}</span>`),
    importance: prop('중요도', 'importance'),
    summary: { label: '요약', cell: summary },
    author: prop('저자', 'author'),
    source: { label: '출처', cell: (n) => (/^https?:\/\//.test(String(n.props.source || '')) ? `<a href="${esc(n.props.source)}" target="_blank" rel="noopener" class="wikilink">원문 ↗</a>` : text(n.props.source)) },
    ctime: { label: '만든 날', cell: (n) => mono(n.ctime) },
    mtime: { label: '고친 날', cell: (n) => mono(n.mtime) },
    age: { label: '지난 일수', cell: (n) => mono(`${V().daysBetween(today(), n.ctime) ?? 0}일`) },
    pin: prop('구분', 'pin'),
    ticker: prop('티커', 'ticker', mono),
    market: prop('시장', 'market'),
    sector: prop('섹터', 'sector'),
    position: prop('상태', 'position', (v) => `<span class="ob-badge">${esc(v || '−')}</span>`),
    next_review: prop('다음 점검', 'next_review', mono),
    review_in: { label: '남은 일', cell: (n) => mono(daysUntil(n.props.next_review)) },
    question: prop('판단할 질문', 'question'),
    thesis: prop('투자 논리', 'thesis'),
    trade_date: { label: '일자', cell: (n) => V().noteLinkHTML(n.path, n.props.trade_date || n.name) },
    task_alert: { label: '알림', cell: (n) => warn(taskAlert(n)) },
    res_alert: { label: '알림', cell: (n) => warn([empty(n.props.box) && !ZK.includes(n.props.kind) && '박스 연결', empty(n.props.kind) && '분류 입력', empty(n.props.importance) && '중요도 입력'].filter(Boolean).join(' · ')) },
    late_days: { label: '지연일', cell: (n) => mono(day(n.props.do_date) ? `${-daysUntil(n.props.do_date)}일` : '') },
  };
  const p = (key, label, fmt) => prop(label, key, fmt);
  const stat = (fn, key, label, fmt = mono) => ({ label, cell: (n) => fmt(fn(n)[key]) });
  const PS = (key, label, fmt) => stat(projectStats, key, label, fmt);
  const GS = (key, label, fmt) => stat(goalStats, key, label, fmt);
  const habit = (k) => ({ label: k, cell: (n) => (n.props[`habit_${k}`] === true ? '✓' : '·'), value: (n) => n.props[`habit_${k}`] === true, checked: true });
  const HABITS = [habit('운동'), habit('저녁금식'), habit('공부')];
  const countOf = (label, test) => ({ label, cell: (n) => mono(backlinksOf(n).filter(test).length) });
  const sum = (col) => ({ ...col, sum: true });

  // 정렬: [값 함수, 방향]. 빈 값은 항상 뒤로 보낸다.
  const by = (key, dir = 1) => [(n) => (key.startsWith('file.') ? (key === 'file.name' ? n.name : n[key.slice(5)]) : n.props[key]), dir];
  const byDone = [(n) => (n.props.done === true ? 1 : 0), 1];

  const POOLS = {
    boxes: (n) => inFolder(n, '2. Boxes') && n.props.entity === '박스',
    context: (n) => n.top_folder !== '7. Template',
    goals: (n) => (inFolder(n, '0. Inbox') || inFolder(n, '3. Goals')) && n.props.entity === '목표',
    inbox: () => true,
    journal: (n) => inFolder(n, '1. Daily Note') && n.props.entity === '저널',
    obstacles: (n) => inFolder(n, '3. Goals/Obstacles') && n.props.entity === '장애물',
    projects: (n) => (inFolder(n, '0. Inbox') || inFolder(n, '4. Projects')) && n.props.entity === '프로젝트',
    resources: (n) => (inFolder(n, '0. Inbox') || inFolder(n, '6. Resources')) && n.props.entity === '자료',
    stocks: (n) => inFolder(n, '6. Resources/Stocks') && n.props.kind === '종목',
    tasks: (n) => (inFolder(n, '0. Inbox') || inFolder(n, '5. Tasks')) && n.props.entity === '할일',
    trades: (n) => inFolder(n, '6. Resources/Trades') && n.props.kind === '매매일지',
  };

  const live = (fn) => (n) => !isArchived(n) && fn(n);
  const kind = (k) => live((n) => n.props.kind === k);
  const boxCols = [C.name, C.pin,
    countOf('목표', ent('목표')),
    countOf('진행 프로젝트', (x) => x.props.entity === '프로젝트' && isActive(x)),
    countOf('직접 연결 할 일', (x) => x.props.entity === '할일' && x.props.done !== true),
    countOf('자료', ent('자료'))];
  const projectCols = [C.name, C.status, C.start, C.end, PS('dday', '남은 일'), PS('progress', '달성률'), PS('total', '총 작업'), PS('finished', '완료'), PS('minutes', '누적(분)'), C.goal, C.box, PS('alert', '알림', warn)];
  const goalCols = [C.name, C.status, C.due, GS('dday', '남은 일'), GS('progress', '달성률'), GS('live', '진행중'), GS('total', '프로젝트'), C.box, GS('alert', '알림', warn)];
  const journalCols = [C.name, p('win', '해낸 것'), p('miss', '놓친 것'), p('tomorrow', '내일 바꿀 것'), p('energy', '에너지', mono)];
  const periodCols = [C.name, p('best', '최고의 성과'), p('problem', '가장 큰 문제'), p('next_focus', '다음 집중')];
  const stockCols = [C.name, C.ticker, C.position, C.sector, C.next_review, C.review_in, C.question, C.thesis];
  const doneTask = (n) => n.props.done === true;
  const isToday = (n) => day(n.props.do_date) === today();
  const journalIn = (fmt) => (n, ctx) => n.props.journal === '데일리' && Boolean(day(n.name)) && fmt(n.name) === ctx.name;
  const month = (v) => day(v).slice(0, 7);
  const tradeDue = (n) => Boolean(day(n.props.review_date)) && day(n.props.review_date) <= today() && empty(n.props.verdict);

  // base 이름 → 뷰 이름 → { filter, sort, cols, group }
  const VIEWS = {
    boxes: {
      고정: { filter: (n) => n.props.pin === '고정', cols: boxCols },
      일반: { filter: (n) => n.props.pin === '일반', cols: boxCols },
      전체: { filter: (n) => n.props.pin !== '아카이브', cols: boxCols },
      아카이브: { filter: (n) => n.props.pin === '아카이브', cols: boxCols },
    },
    context: {
      '연결된 할 일': {
        filter: (n, ctx) => n.props.entity === '할일' && (linksTo(n, ctx) || linkTargets(n.props.project).some((t) => { const r = V().resolveNoteLink(t); return r && linksTo(r, ctx); })),
        sort: [byDone, by('do_date')], cols: [C.done, C.name, C.do_date, C.type, C.priority, sum(C.spent_min), C.project],
      },
      '연결된 프로젝트': { filter: (n, ctx) => n.props.entity === '프로젝트' && linksTo(n, ctx), sort: [by('end')], cols: [C.name, C.status, C.end, PS('dday', '남은 일')] },
      '연결된 목표': { filter: (n, ctx) => n.props.entity === '목표' && linksTo(n, ctx), cols: [C.name, C.status] },
      '연결된 자료': { filter: (n, ctx) => n.props.entity === '자료' && n.props.kind !== '매매일지' && linksTo(n, ctx), sort: [by('file.mtime', -1)], cols: [C.name, C.summary, C.kind, C.importance] },
      '연결된 장애물': { filter: (n, ctx) => n.props.entity === '장애물' && linksTo(n, ctx), cols: [C.name, C.status] },
      '매매 기록': { filter: (n, ctx) => n.props.kind === '매매일지' && linksTo(n, ctx), sort: [by('trade_date', -1)], cols: [C.trade_date, p('side', '매매'), p('qty', '수량', mono), p('price', '가격', mono), p('reason', '근거'), p('review', '복기')] },
      '이날 할 일': { filter: (n, ctx) => n.props.entity === '할일' && day(n.props.do_date) === ctx.name, sort: [byDone, by('planned_time'), by('priority')], cols: [C.done, C.name, C.type, C.priority, C.planned_time, sum(C.spent_min), C.project] },
      '이 주 할 일': { filter: (n, ctx) => n.props.entity === '할일' && isoWeek(n.props.do_date) === ctx.name, sort: [by('do_date')], cols: [C.done, C.name, C.do_date, C.type, sum(C.spent_min), C.project] },
      '이 달 할 일': { filter: (n, ctx) => n.props.entity === '할일' && month(n.props.do_date) === ctx.name, sort: [by('do_date')], cols: [C.done, C.name, C.do_date, C.type, sum(C.spent_min), C.project] },
      '보류 점검': { free: true, filter: (n) => n.props.entity === '할일' && n.props.type === '나중에' && !doneTask(n), sort: [by('do_date')], cols: [C.done, C.name, C.do_date, C.project] },
      '이 주 저널': { filter: journalIn(isoWeek), sort: [by('file.name')], cols: journalCols },
      '이 달 저널': { filter: journalIn(month), sort: [by('file.name')], cols: journalCols },
      '이 주 습관': { filter: journalIn(isoWeek), sort: [by('file.name')], cols: [C.name, ...HABITS] },
      '이 달 습관': { filter: journalIn(month), sort: [by('file.name')], cols: [C.name, ...HABITS] },
    },
    goals: {
      '진행 중': { filter: isActive, sort: [by('due')], cols: goalCols },
      미계획: { filter: (n) => isActive(n) && (empty(n.props.status) || empty(n.props.year) || empty(n.props.quarter) || empty(n.props.due) || goalStats(n).total === 0), cols: [C.name, C.status, C.year, C.quarter, C.due, C.box, GS('alert', '알림', warn)] },
      분기별: { filter: () => true, sort: [by('due')], group: (n) => String(n.props.quarter || ''), groupDir: -1, cols: goalCols },
      연도별: { filter: () => true, sort: [by('due')], group: (n) => String(n.props.year || ''), groupDir: -1, cols: goalCols },
      박스별: { filter: () => true, sort: [by('due')], group: (n) => boxName(n.props.box), cols: goalCols },
      미분류: { filter: (n) => isActive(n) && (empty(n.props.box) || empty(n.props.status)), cols: [C.name, C.status, C.due, C.box, GS('alert', '알림', warn)] },
      종료: { filter: (n) => !isActive(n), sort: [by('due', -1)], cols: [C.name, C.status, C.due, GS('progress', '달성률'), GS('finished', '완료'), GS('total', '프로젝트'), C.box] },
    },
    inbox: {
      수집함: { filter: (n) => inFolder(n, '0. Inbox') && empty(n.props.entity) && !doneTask(n), sort: [by('file.ctime')], cols: [C.name, { label: '내용', cell: summary }, C.ctime, C.age] },
      'ingest 대기': { filter: (n) => n.top_folder === 'Clippings' && !n.has_source_backlink, sort: [by('file.ctime')], cols: [C.name, C.source, C.ctime, C.age] },
    },
    journal: {
      데일리: { filter: (n) => n.props.journal === '데일리', sort: [by('file.name', -1)], cols: [C.name, p('one_thing', '오늘의 1순위'), ...journalCols.slice(1)] },
      주간: { filter: (n) => n.props.journal === '주간', sort: [by('file.name', -1)], cols: periodCols },
      월간: { filter: (n) => n.props.journal === '월간', sort: [by('file.name', -1)], cols: periodCols },
      '습관 이번 달': { filter: (n) => n.props.journal === '데일리' && n.name.startsWith(month(today())), sort: [by('file.name')], cols: [C.name, ...HABITS] },
      '습관 30일': { filter: (n) => n.props.journal === '데일리' && day(n.name) && V().daysBetween(today(), day(n.name)) <= 30, sort: [by('file.name', -1)], cols: [C.name, ...HABITS] },
    },
    obstacles: {
      미해결: { filter: (n) => n.props.status !== '해결', sort: [by('file.ctime')], cols: [C.name, C.status, C.goal, C.project, C.box] },
      해결: { filter: (n) => n.props.status === '해결', sort: [by('file.mtime', -1)], cols: [C.name, C.goal, C.project, C.box] },
    },
    projects: {
      오늘: { filter: (n) => projectStats(n).current && ['진행중', '집중'].includes(n.props.status), sort: [by('status', -1), by('end')], cols: [C.name, C.status, PS('dday', '남은 일'), PS('progress', '달성률'), PS('remaining', '남음'), PS('late', '지연'), C.box] },
      '진행 현황': { filter: isActive, sort: [by('end')], group: (n) => String(n.props.status || '상태 없음'), cols: projectCols },
      미계획: { filter: (n) => isActive(n) && (n.props.status === '계획전' || empty(n.props.status) || empty(n.props.start) || empty(n.props.end)), cols: [C.name, C.status, C.start, C.end, C.goal, C.box, PS('alert', '알림', warn)] },
      미분류: { filter: (n) => isActive(n) && (empty(n.props.box) || empty(n.props.status)), cols: [C.name, C.status, C.goal, C.box, PS('alert', '알림', warn)] },
      종료: { filter: (n) => !isActive(n), sort: [by('end', -1)], cols: [C.name, C.status, C.start, C.end, PS('progress', '달성률'), PS('minutes', '누적(분)'), C.goal, C.box] },
    },
    resources: {
      최근: { filter: live((n) => V().daysBetween(today(), n.mtime) < 10), sort: [by('file.mtime', -1)], cols: [C.name, C.summary, C.kind, C.box] },
      생각: { filter: kind('생각'), sort: [by('file.mtime', -1)], cols: [C.name, C.stage, C.summary, C.mtime] },
      '다듬을 생각': { filter: live((n) => n.props.kind === '생각' && (empty(n.props.stage) || n.props.stage === '임시')), sort: [by('file.ctime')], cols: [C.name, C.stage, C.ctime] },
      '구조 노트': { filter: kind('구조'), sort: [by('file.mtime', -1)], cols: [C.name, C.summary, C.mtime] },
      참고: { filter: kind('참고'), sort: [by('file.mtime', -1)], cols: [C.name, C.author, C.summary, C.source] },
      글감: { filter: live((n) => hasTag(n, '글감')), sort: [by('file.mtime', -1)], cols: [C.name, C.kind, C.summary, C.mtime] },
      불편: { filter: kind('불편'), sort: [by('file.ctime')], cols: [C.name, C.summary, C.ctime] },
      고정: { filter: live((n) => n.props.pinned === true), cols: [C.name, C.summary, C.kind, C.box] },
      중요: { filter: (n) => n.props.importance === '중요', cols: [C.name, C.summary, C.kind, C.box] },
      '나중에 보기': { filter: live((n) => n.props.read_later === true), sort: [by('file.ctime')], cols: [C.name, C.kind, C.box] },
      메모: { filter: kind('메모'), cols: [C.name, C.summary, C.box] },
      노트: { filter: kind('노트'), cols: [C.name, C.summary, C.box] },
      스크랩: { filter: kind('스크랩'), cols: [C.name, C.summary, C.box] },
      미분류: { filter: live(resourceUnsorted), cols: [C.name, C.kind, C.importance, C.box, C.res_alert] },
      '블로그 공개': { filter: (n) => n.props.publish === true, cols: [C.name, C.summary, C.kind, C.box] },
      아카이브: { filter: isArchived, cols: [C.name, C.summary, C.kind, C.box] },
    },
    stocks: {
      '점검 필요': { filter: stockNeedsReview, sort: [by('next_review')], cols: stockCols },
      보유: { filter: (n) => n.props.position === '보유', sort: [by('next_review')], cols: [C.name, C.ticker, C.market, C.sector, C.next_review, C.question, C.thesis] },
      관심: { filter: (n) => n.props.position === '관심', cols: [C.name, C.ticker, C.market, C.sector, C.next_review, C.question, C.thesis] },
      섹터별: { filter: () => true, group: (n) => String(n.props.sector || '섹터 없음'), cols: [C.name, C.ticker, C.position, C.question, C.thesis] },
      매도: { filter: (n) => n.props.position === '매도', cols: [C.name, C.ticker, C.sector, C.question, C.thesis] },
    },
    tasks: {
      오늘: { filter: (n) => isToday(n) && n.props.type !== '위임', sort: [byDone, by('planned_time'), by('priority')], cols: [C.done, C.name, C.type, C.priority, C.planned_time, sum(C.spent_min), C.project, C.box, C.task_alert] },
      집중: { filter: (n) => isToday(n) && n.props.type === '집중', sort: [byDone, by('planned_time')], cols: [C.done, C.name, C.priority, C.planned_time, C.spent_min, C.project] },
      쉬운: { filter: (n) => n.props.type === '쉬운' && !doneTask(n), sort: [by('do_date')], cols: [C.done, C.name, C.do_date, C.spent_min, C.project, C.box] },
      '이번 주': { filter: (n) => isoWeek(n.props.do_date) === isoWeek(today()), sort: [by('do_date'), byDone], cols: [C.done, C.name, C.do_date, C.type, C.priority, C.project, C.box] },
      '이번 달': { filter: (n) => month(n.props.do_date) === month(today()), sort: [by('do_date')], cols: [C.done, C.name, C.do_date, C.type, C.project, C.box] },
      일정: { filter: (n) => n.props.type === '일정' && !doneTask(n), sort: [by('do_date'), by('planned_time')], cols: [C.done, C.name, C.do_date, C.planned_time, C.box] },
      프로젝트별: { filter: (n) => !doneTask(n) && !empty(n.props.project), sort: [by('do_date')], group: (n) => boxName(n.props.project), cols: [C.done, C.name, C.do_date, C.type, C.priority] },
      지연: { filter: (n) => !doneTask(n) && day(n.props.do_date) && day(n.props.do_date) < today(), sort: [by('do_date')], cols: [C.done, C.name, C.do_date, C.late_days, C.type, C.project, C.box] },
      미계획: { filter: (n) => empty(n.props.do_date) && !doneTask(n), sort: [by('file.ctime')], cols: [C.done, C.name, C.type, C.project, C.box, C.task_alert] },
      나중에: { filter: (n) => n.props.type === '나중에' && !doneTask(n), sort: [by('do_date')], cols: [C.done, C.name, C.do_date, C.project, C.box, C.task_alert] },
      위임: { filter: (n) => n.props.type === '위임' && empty(n.props.delegate) && !doneTask(n), cols: [C.done, C.name, C.delegate, C.do_date, C.box] },
      '위임 확인': { filter: (n) => n.props.type === '위임' && !empty(n.props.delegate) && !doneTask(n), group: (n) => boxName(n.props.delegate), cols: [C.done, C.name, C.delegate, C.do_date, C.box] },
      미분류: { filter: (n) => !doneTask(n) && ((empty(n.props.box) && empty(n.props.project)) || empty(n.props.type)), cols: [C.done, C.name, C.type, C.project, C.box, C.task_alert] },
      완료: { filter: doneTask, sort: [by('do_date', -1)], cols: [C.done, C.name, C.do_date, sum(C.spent_min), C.type, C.project, C.box] },
    },
    trades: {
      전체: { filter: () => true, sort: [by('trade_date', -1)], cols: [C.trade_date, p('stock', '종목'), p('side', '매매'), p('expected', '예상 결과'), p('confidence', '확신도(%)', mono), p('review_date', '복기일', mono), p('verdict', '판단 평가')] },
      '복기 도래': { filter: tradeDue, sort: [by('review_date')], cols: [C.trade_date, p('stock', '종목'), p('side', '매매'), p('expected', '예상 결과'), p('confidence', '확신도(%)', mono), p('invalidation', '틀렸다고 볼 조건'), p('review_date', '복기일', mono)] },
      '복기 대기': { filter: (n) => empty(n.props.verdict) && !tradeDue(n), sort: [by('review_date')], cols: [C.trade_date, p('stock', '종목'), p('expected', '예상 결과'), p('review_date', '복기일', mono)] },
      '판단 분석': { filter: (n) => !empty(n.props.verdict), group: (n) => String(n.props.verdict), cols: [C.trade_date, p('stock', '종목'), p('expected', '예상 결과'), p('confidence', '확신도(%)', mono), p('result', '실제 결과'), p('review', '다음엔')] },
    },
  };

  const TITLES = { boxes: '박스', context: '', goals: '목표', inbox: '', journal: '저널', obstacles: '장애물', projects: '프로젝트', resources: '자료', stocks: '종목', tasks: '할 일', trades: '매매일지' };
  const MAX_ROWS = 60;

  function compare(sorts) {
    return (a, b) => {
      for (const [get, dir] of sorts) {
        const x = get(a);
        const y = get(b);
        const ex = empty(x);
        const ey = empty(y);
        if (ex || ey) {
          if (ex && ey) continue;
          return ex ? 1 : -1;
        }
        const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'ko', { numeric: true });
        if (c) return c * dir;
      }
      return a.name.localeCompare(b.name, 'ko', { numeric: true });
    };
  }

  function parseSpec(spec) {
    const [file, ...rest] = String(spec).split('#');
    return { base: file.split('/').pop().replace(/\.base$/i, '').trim(), view: rest.join('#').split('|')[0].trim() };
  }

  /* 뷰에 해당하는 노트 목록. 화면과 알림이 같은 기준을 쓰도록 여기서만 계산한다. */
  function queryView(baseName, viewName, ctx) {
    const views = VIEWS[baseName];
    if (!views) return null;
    const name = viewName || Object.keys(views)[0];
    const view = views[name];
    if (!view) return null;
    if (baseName === 'context' && !ctx && !view.free) return { name, view, rows: [] };
    const rows = all().filter((n) => POOLS[baseName](n) && n.path !== (ctx && baseName === 'context' ? ctx.path : '') && view.filter(n, ctx));
    rows.sort(compare(view.sort || []));
    return { name, view, rows };
  }

  function tableHTML(view, rows) {
    const { cols } = view;
    const shown = rows.slice(0, MAX_ROWS);
    const totals = cols.some((c) => c.sum || c.checked)
      ? `<tfoot><tr>${cols.map((c, i) => `<td data-label="${esc(c.label)}"><div class="ob-mono">${
        c.sum ? `합계 ${rows.reduce((a, n) => a + (Number(c.value(n)) || 0), 0)}` : c.checked ? `${rows.filter((n) => c.value(n)).length}/${rows.length}` : i === 0 ? '합계' : ''}</div></td>`).join('')}</tr></tfoot>`
      : '';
    return `<div class="table-wrap"><table class="ob-table ob-table--striped ob-table--responsive">
      <thead><tr>${cols.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr></thead>
      <tbody>${shown.map((n) => `<tr>${cols.map((c) => `<td data-label="${esc(c.label)}"><div>${c.cell(n)}</div></td>`).join('')}</tr>`).join('')}</tbody>
      ${totals}</table></div>
      ${rows.length > shown.length ? `<div style="padding:8px 12px;font-size:12px;color:var(--muted);">앞의 ${shown.length}건만 표시합니다. 전체 ${rows.length}건.</div>` : ''}`;
  }

  function renderEmbed(spec, ctx) {
    const { base, view: viewName } = parseSpec(spec);
    const res = queryView(base, viewName, ctx);
    if (!res) {
      return `<div class="callout"><div class="callout-title">아직 지원하지 않는 표입니다: ${esc(spec)}</div></div>`;
    }
    const title = [TITLES[base], res.name].filter(Boolean).join(' · ');
    const head = `<div class="ob-card__head"><span>${esc(title)}</span><span class="ob-badge">${res.rows.length}</span></div>`;
    if (!res.rows.length) {
      return `<div class="ob-card">${head}<div class="ob-card__body" style="color:var(--muted);font-size:13px;">해당하는 노트가 없습니다.</div></div>`;
    }
    if (!res.view.group) return `<div class="ob-card">${head}${tableHTML(res.view, res.rows)}</div>`;
    const groups = new Map();
    for (const n of res.rows) {
      const g = res.view.group(n) || '미지정';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(n);
    }
    return `<div class="ob-card">${head}${Array.from(groups.keys()).sort((a, b) => (res.view.groupDir || 1) * a.localeCompare(b, 'ko', { numeric: true })).map((g) => `
      <div class="jmos-kicker" style="padding:10px 12px 4px;">${esc(g)} (${groups.get(g).length})</div>${tableHTML(res.view, groups.get(g))}`).join('')}</div>`;
  }

  window.JMOS_BASES = {
    VIEWS, queryView, renderEmbed, parseSpec, isoWeek, projectStats, goalStats, empty, day, daysUntil, linkTargets, boxName, backlinksOf,
    rows: (base, view, ctx) => { const r = queryView(base, view, ctx); return r ? r.rows : []; },
  };
})();
