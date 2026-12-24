/* =====================================================================
   SONIL — 손일 모바일 앱 (PWA) · 메인 로직 v2
   온보딩(처음 하는 사람 3슬라이드) · 촬영 가이드(하는 방법) ·
   5탭(홈 · 촬영 · 제출 · 수익 · MY) · localStorage 영속성 · 로컬 데모
   ===================================================================== */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const KEY = {
    subs: 'sonil:submissions',
    tx: 'sonil:tx',
    milestone: 'sonil:milestone',
    seeded: 'sonil:seeded',
    mission: 'sonil:mission',
    device: 'sonil:device',
    account: 'sonil:account',
    onboarded: 'sonil:onboarded',
    chk: (id) => 'sonil:chk:' + id
  };

  const RATE = 10000;          // 기본 시간당 단가 (원)
  const RATE_HOT = 12000;      // 고단가 미션 시간당 단가
  const MILESTONE_MIN = 60;    // 승인 60분 달성 시
  const MILESTONE_WON = 10000; // 헤드마운트 10,000원 환급
  const MIN_WITHDRAW = 25000;  // 최소 출금
  const MONTH_MIN_GOAL = 50 * 60;
  const MONTH_WON_GOAL = 500000;
  const ONBOARD_SLIDES = 3;

  const STATUS = {
    pending: { label: '검수 대기', cls: 'warn' },
    approved: { label: '승인 완료', cls: 'good' },
    needs_fix: { label: '보완 필요', cls: 'bad' }
  };

  /* ---------------------------------------------------------------- 미션 8종 (실사 썸네일) */
  const MISSIONS = [
    {
      id: 'dishes', name: '설거지', cat: '주방·요리', hot: false, min: 15, rate: RATE, payout: 2500, diff: '보통',
      img: 'assets/pov-kitchen-dishes.webp',
      sub: '식기와 조리도구를 싱크대에서 정리하기',
      checks: ['양손과 식기가 항상 프레임 안에 보여야 해요', '물을 틀고 그릇을 옮기는 동작을 끊김 없이 천천히', '수세미·행주를 쓰는 과정이 화면에 남아야 해요'],
      rejects: ['손이 화면 밖으로 나가 작업이 보이지 않음', '사람 목소리·TV 소리가 섞임', '목표 시간의 90%를 채우지 못함']
    },
    {
      id: 'laundry', name: '빨래 개기', cat: '정리·세탁', hot: false, min: 15, rate: RATE, payout: 2500, diff: '쉬움',
      img: 'assets/hero-pov-towel.webp',
      sub: '세탁기에서 꺼낸 빨래를 개서 정리하기',
      checks: ['옷을 펴고 접는 양손 동작이 가운데에 보여야 해요', '고개를 너무 들지 말고 내려다보는 각도 유지', '한 벌을 접는 동안 카메라를 멈추지 않기'],
      rejects: ['빨래가 프레임 아래로 자주 사라짐', '같은 동작을 반복해 연출처럼 보임', '흔들림이 3초 이상 이어짐']
    },
    {
      id: 'prep', name: '식재료 손질', cat: '주방·요리', hot: true, min: 20, rate: RATE_HOT, payout: 4000, diff: '보통',
      img: 'assets/pov-prep-veggies.jpg',
      sub: '채소를 씻고 썰어서 볼에 담기',
      checks: ['도마와 칼, 손이 모두 프레임 안에 있어야 해요', '씻기 → 썰기 → 담기 순서가 자연스럽게 이어져야', '조명이 손 쪽에서 비추도록 위치 잡기'],
      rejects: ['칼질하는 손이 화면 밖으로 나감', '재료가 너무 어두워 구분되지 않음', '목표 시간을 크게 밑돌아 중단됨']
    },
    {
      id: 'vacuum', name: '청소기 밀기', cat: '집안일', hot: false, min: 15, rate: RATE, payout: 2500, diff: '보통',
      img: 'assets/pov-vacuum-floor.jpg',
      sub: '거실 바닥을 한 줄씩 천천히 청소하기',
      checks: ['청소기 헤드와 바닥이 화면 아래쪽에 계속 보여야 해요', '좌우로 천천히, 일정한 속도로 움직이기', '장애물을 피하는 동작도 그대로 담기'],
      rejects: ['빠르게 흔들려 흔들림 경고가 반복됨', '바닥이 어두워 청소 상태를 알 수 없음', '한 구역만 반복해 작업이 보이지 않음']
    },
    {
      id: 'fridge', name: '냉장고 정리', cat: '주방·요리', hot: true, min: 20, rate: RATE_HOT, payout: 4000, diff: '어려움',
      img: 'assets/pov-fridge-organize.jpg',
      sub: '유통기한 지난 재료를 골라내고 칸 정리하기',
      checks: ['냉장고 문을 열고 안쪽을 비추는 동안 흔들림 최소화', '재료를 꺼내고 옮기는 동작이 전부 보여야 해요', '역광을 피해 냉장고 안쪽에 빛이 들게 하기'],
      rejects: ['라벨·영수증 등 개인정보가 화면에 찍힘', '문을 오래 열어둔 채 정지해 시간만 채움', '안쪽이 어두워 내용물이 보이지 않음']
    },
    {
      id: 'desk', name: '책상 정돈', cat: '집안일', hot: false, min: 10, rate: RATE, payout: 1700, diff: '쉬움',
      img: 'assets/pov-desk-tidy.jpg',
      sub: '책상 위 물건을 제자리에 돌려놓기',
      checks: ['책상 위 물건과 양손이 프레임 안에 보여야 해요', '물건을 집어 정리하는 동작을 천천히', '화면에 이름표·우편물이 보이지 않게 정리'],
      rejects: ['개인정보가 적힌 종이나 화면이 찍힘', '목표 시간이 10분이라 짧은데 중간에 멈춤', '손이 자주 화면 밖으로 나감']
    },
    {
      id: 'recycle', name: '분리수거', cat: '집안일', hot: false, min: 10, rate: RATE, payout: 1700, diff: '쉬움',
      img: 'assets/pov-recycle-bag.jpg',
      sub: '페트·종이·비닐을 나눠 봉투에 담기',
      checks: ['분류하는 손과 봉투가 화면에 함께 보여야 해요', '품목을 구분해 담는 과정이 끊기지 않게', '바닥이 너무 어둡지 않게 조명 확인'],
      rejects: ['화면이 흔들려 품목을 구분할 수 없음', '주소가 적힌 택배 상자가 그대로 찍힘', '작업 없이 봉투만 비추고 종료']
    },
    {
      id: 'bed', name: '이불 정리', cat: '정리·세탁', hot: false, min: 10, rate: RATE, payout: 1700, diff: '쉬움',
      img: 'assets/pov-bed-making.jpg',
      sub: '요와 이불을 펴서 침대 위를 정리하기',
      checks: ['이불을 펴고 모서리를 잡는 양손이 보여야 해요', '침대 전체가 프레임에 들어오게 고개를 숙이기', '흔들리지 않게 이불을 천천히 펼치기'],
      rejects: ['이불을 흔들며 빠르게 움직여 흔들림 경고', '침실이 어두워 이불 상태를 알 수 없음', '사람 얼굴이 프레임에 들어옴']
    }
  ];

  const DEVICES = [
    { id: 's26', name: '갤럭시 S26', ultra: true, hint: '갤럭시 S21+ 이상·S26은 초광각(0.5x) 렌즈로 더 넓은 작업 영역을 담을 수 있어요.' },
    { id: 's21p', name: '갤럭시 S21+ / S22+ / S23+ / S24+ / S25+', ultra: true, hint: '플러스 모델은 초광각(0.5x) 렌즈가 있어요. 기본 모델은 0.5x 버튼이 있는지 먼저 확인해 주세요.' },
    { id: 'galaxy-other', name: '갤럭시 A 시리즈 · 기타 안드로이드', ultra: null, hint: '기종마다 초광각 구성이 달라서 카메라 앱의 0.5x 버튼을 직접 확인해 주세요.' },
    { id: 'iphone', name: '아이폰 11 이상', ultra: true, hint: '초광각(0.5x)을 지원해요. 렌즈가 오염되면 초점 흐림 경고가 자주 떠요.' },
    { id: 'old', name: '아이폰 XS 이하 · 구형 기기', ultra: false, hint: '초광각이 없어 작업 영역이 좁게 담겨요. 가능하면 초광각이 있는 기기를 권해요.' }
  ];

  const CHECK_ITEMS = [
    { id: 'ultrawide', title: '스마트폰 초광각(0.5x) 켜기', desc: '카메라 앱에서 0.5x 버튼을 눌러 더 넓게 담아요.' },
    { id: 'headmount', title: '눈높이 헤드마운트 각도 확인', desc: '고개를 살짝 숙였을 때 양손이 화면 가운데에 오는지 미리 봐요.' },
    { id: 'voice', title: '음성·GPS 제거 안내 확인', desc: '사람 목소리, 내비게이션 안내, 위치 정보가 담기지 않게 꺼요.' },
    { id: 'privacy', title: '촬영 금지 공간 확인', desc: '얼굴·신분증·집 주소가 화면에 들어오지 않게 미리 치워요.' }
  ];

  const state = {
    tab: 'home',
    missionFilter: 'all',
    subFilter: 'all',
    submissions: [],
    tx: [],
    milestoneClaimed: false,
    missionId: 'dishes',     // '' = 자유 촬영
    deviceId: 's26',
    account: null,
    checks: {},
    sheet: null,
    deferredPrompt: null,
    toastTimer: 0,
    onboarded: false,
    onboarding: { open: false, index: 0, replay: false },
    guideOpen: false
  };

  /* ---------------------------------------------------------------- 저장 */
  function lsRaw(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function lsSetRaw(key, value) {
    try { localStorage.setItem(key, value); } catch (e) {}
  }
  function lsRemove(key) {
    try { localStorage.removeItem(key); } catch (e) {}
  }
  function lsGet(key, fallback) {
    const raw = lsRaw(key);
    if (raw == null) return fallback;
    try { return JSON.parse(raw); } catch (e) { return fallback; }
  }
  function lsSet(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function saveSubs() { lsSet(KEY.subs, state.submissions); }
  function saveTx() { lsSet(KEY.tx, state.tx); }
  function uid(prefix) { return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6); }

  /* ---------------------------------------------------------------- 샘플 시드 */
  function buildSamples() {
    const now = new Date();
    const dow = (now.getDay() + 6) % 7; // 0 = 월요일
    const at = (daysAgoRaw, h, m) => {
      const daysAgo = Math.min(daysAgoRaw, dow);
      const d = new Date(); d.setHours(h, m, 0, 0); d.setDate(d.getDate() - daysAgo);
      return d.getTime();
    };
    const approvedAt = at(2, 19, 42);
    const pendingAt = at(1, 20, 15);
    const fixAt = at(3, 18, 5);

    const subs = [
      {
        id: 'sample-approved', demo: true, status: 'approved',
        missionId: 'dishes', missionName: '설거지', category: '주방·요리',
        goalMin: 15, goalSec: 900, payout: 2500,
        avgOverall: 91, metrics: { light: 93, stability: 88, composition: 90, sharpness: 94 },
        verdict: '안전', tone: 'good', note: '지금 그대로 제출해도 좋아요.',
        timeRatio: 1, timeShort: false, elapsedMs: 900000,
        sensitivity: 'housework', sensitivityLabel: '집안일 기본',
        warnings: [], createdAt: approvedAt
      },
      {
        id: 'sample-pending', demo: true, status: 'pending',
        missionId: 'vacuum', missionName: '청소기 밀기', category: '집안일',
        goalMin: 15, goalSec: 900, payout: 2500,
        avgOverall: 82, metrics: { light: 84, stability: 79, composition: 86, sharpness: 80 },
        verdict: '보완 권장', tone: 'warn', note: '조금만 더 다듬으면 안전해요.',
        timeRatio: 1, timeShort: false, elapsedMs: 900000,
        sensitivity: 'housework', sensitivityLabel: '집안일 기본',
        warnings: [{ key: 'shake', title: '흔들림', count: 1, ticks: 9, ms: 1980 }], createdAt: pendingAt
      },
      {
        id: 'sample-fix', demo: true, status: 'needs_fix',
        missionId: 'laundry', missionName: '빨래 개기', category: '정리·세탁',
        goalMin: 10, goalSec: 600, payout: 1700,
        avgOverall: 47, metrics: { light: 38, stability: 61, composition: 52, sharpness: 64 },
        verdict: '반려 위험', tone: 'bad', note: '지표가 낮아요. 아래 경고를 보고 다시 찍는 걸 추천해요.',
        timeRatio: 0.7, timeShort: true, elapsedMs: 420000,
        sensitivity: 'housework', sensitivityLabel: '집안일 기본',
        warnings: [
          { key: 'dark', title: '조명 어두움', count: 2, ticks: 14, ms: 3080 },
          { key: 'framing', title: '손·작업 영역 이탈', count: 1, ticks: 8, ms: 1760 },
          { key: 'blur', title: '초점 흐림', count: 1, ticks: 5, ms: 1100 }
        ],
        createdAt: fixAt
      }
    ];
    const tx = [
      { id: 'sample-tx-1', kind: 'approve', title: '미션 승인 · 설거지', sub: '데모 예시 · 15분', amount: 2500, minutes: 15, at: approvedAt }
    ];
    return { subs, tx };
  }

  function seedSamples() {
    const s = buildSamples();
    lsSet(KEY.subs, s.subs);
    lsSet(KEY.tx, s.tx);
    lsSetRaw(KEY.milestone, '0');
    lsSetRaw(KEY.seeded, '1');
  }

  function loadAll() {
    if (lsRaw(KEY.seeded) !== '1') seedSamples();
    state.submissions = lsGet(KEY.subs, []);
    state.tx = lsGet(KEY.tx, []);
    state.milestoneClaimed = lsRaw(KEY.milestone) === '1';
    state.onboarded = lsRaw(KEY.onboarded) === '1';

    const savedMission = lsRaw(KEY.mission);
    state.missionId = savedMission === null ? 'dishes' : savedMission;
    if (state.missionId && !MISSIONS.some((m) => m.id === state.missionId)) state.missionId = 'dishes';

    const savedDev = lsRaw(KEY.device);
    state.deviceId = (savedDev && DEVICES.some((d) => d.id === savedDev)) ? savedDev : 's26';

    const acc = lsGet(KEY.account, null);
    state.account = (acc && acc.bank && acc.number && acc.holder) ? acc : null;

    CHECK_ITEMS.forEach((c) => { state.checks[c.id] = lsRaw(KEY.chk(c.id)) === '1'; });
  }

  /* ---------------------------------------------------------------- 포맷 */
  function fmtWon(n) { return Math.round(Number(n) || 0).toLocaleString('ko-KR') + '원'; }
  function fmtNum(n) { return Math.round(Number(n) || 0).toLocaleString('ko-KR'); }
  function fmtClock(sec) {
    sec = Math.max(0, Math.floor(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }
  function fmtMs(ms) { return fmtClock(Math.floor((ms || 0) / 1000)); }
  function fmtMin(min) {
    min = Math.max(0, Math.round(min || 0));
    if (min < 60) return min + '분';
    const h = Math.floor(min / 60), m = min % 60;
    return h + '시간' + (m ? ' ' + m + '분' : '');
  }
  function pctText(p) {
    if (p <= 0) return '0%';
    if (p < 1) return p.toFixed(1) + '%';
    if (p < 10) return (Math.round(p * 10) / 10) + '%';
    return Math.round(p) + '%';
  }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function fmtDate(ts) {
    const d = new Date(ts), now = new Date();
    const day0 = new Date(now); day0.setHours(0, 0, 0, 0);
    const diffDays = Math.floor((day0.getTime() - new Date(ts).setHours(0, 0, 0, 0)) / 86400000) * -1;
    const hm = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    if (diffDays === 0) return '오늘 ' + hm;
    if (diffDays === -1) return '어제 ' + hm;
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + hm;
  }
  function fmtDateFull(ts) {
    const d = new Date(ts);
    return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '. ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function rateText(rate) { return rate.toLocaleString('ko-KR') + '원'; }
  function missionImg(s) {
    const m = MISSIONS.find((x) => x.id === (s && s.missionId));
    return m ? m.img : 'assets/pov-kitchen-dishes.webp';
  }
  function missionImgByName(name) {
    const m = MISSIONS.find((x) => x.name === name);
    return m ? m.img : 'assets/pov-kitchen-dishes.webp';
  }
  function esc(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------------------------------------------------------------- 계산 */
  function activeMission() { return MISSIONS.find((m) => m.id === state.missionId) || null; }
  function freePayout(min) { return Math.round((RATE * min / 60) / 100) * 100; }
  function computeStats() {
    const approved = state.submissions.filter((s) => s.status === 'approved');
    const pending = state.submissions.filter((s) => s.status === 'pending');
    const approvedMin = approved.reduce((a, s) => a + s.goalMin, 0);
    const approvedAmt = approved.reduce((a, s) => a + s.payout, 0);
    const pendingAmt = pending.reduce((a, s) => a + s.payout, 0);
    const balance = state.tx.reduce((a, t) => a + t.amount, 0);
    return { approved, pending, approvedMin, approvedAmt, pendingAmt, balance };
  }

  /* ---------------------------------------------------------------- 미션 컨텍스트 */
  function applyMissionContext() {
    const m = activeMission();
    const min = m ? m.min : (window.SonilCoach ? SonilCoach.goalMin : 15);
    const payout = m ? m.payout : freePayout(min);
    if (window.SonilCoach) {
      if (m) SonilCoach.setGoal(m.min, { fromApp: true });
      SonilCoach.setMission({ id: m ? m.id : '', name: m ? m.name : '자유 촬영', payout });
    }
    const nameEl = $('captureMissionName');
    const subEl = $('captureMissionSub');
    const imgEl = $('captureMissionImg');
    if (nameEl) nameEl.textContent = m ? m.name : '자유 촬영';
    if (subEl) subEl.textContent = '목표 ' + fmtClock(min * 60) + ' · 예상 정산 ' + fmtWon(payout);
    if (imgEl) imgEl.src = m ? m.img : 'assets/pov-kitchen-dishes.webp';
  }

  function selectMission(id, opts) {
    const m = MISSIONS.find((x) => x.id === id);
    if (!m) return;
    state.missionId = id;
    lsSetRaw(KEY.mission, id);
    applyMissionContext();
    renderMissions();
    if (!(opts && opts.silent)) toast(m.name + ' · 목표 ' + m.min + '분으로 맞췄어요');
  }

  /* ---------------------------------------------------------------- 렌더: 홈 */
  function updateHomeDate() {
    const el = $('homeDate');
    if (!el) return;
    const d = new Date();
    const days = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
    el.textContent = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + days[d.getDay()] + ' · 오늘의 손일';
  }

  function updateDevicePill() {
    const dev = DEVICES.find((d) => d.id === state.deviceId) || DEVICES[0];
    const pill = $('devicePill');
    const txt = $('devicePillText');
    if (!pill || !txt) return;
    if (dev.ultra === true) { pill.dataset.tone = 'good'; txt.textContent = '초광각 지원 확인'; }
    else if (dev.ultra === false) { pill.dataset.tone = 'bad'; txt.textContent = '초광각 미지원'; }
    else { pill.dataset.tone = 'warn'; txt.textContent = '기기 확인 필요'; }
  }

  function filteredMissions() {
    const f = state.missionFilter;
    if (f === 'all') return MISSIONS.slice();
    if (f === '고단가') return MISSIONS.filter((m) => m.hot);
    return MISSIONS.filter((m) => m.cat === f);
  }

  function renderMissions() {
    const st = computeStats();
    const pct = st.approvedMin / MONTH_MIN_GOAL * 100;

    $('monthMin').textContent = fmtMin(st.approvedMin);
    $('monthWon').textContent = fmtWon(st.approvedAmt);
    $('monthPct').textContent = pctText(pct);
    $('monthBar').style.width = Math.min(100, pct).toFixed(2) + '%';
    $('monthFoot').textContent = (st.approved.length + st.pending.length)
      ? '승인 ' + st.approved.length + '건 · 검수 대기 ' + st.pending.length + '건'
      : '승인된 촬영 시간만 쌓여요.';

    // 마일스톤 (승인 60분 → 헤드마운트 10,000원 환급)
    const card = $('milestoneCard');
    const msPct = Math.min(100, st.approvedMin / MILESTONE_MIN * 100);
    $('milestoneBar').style.width = msPct.toFixed(2) + '%';
    card.classList.toggle('claimed', state.milestoneClaimed);
    if (state.milestoneClaimed) {
      $('milestoneBadge').textContent = '환급 완료';
      $('milestoneBadge').className = 'badge good';
      $('milestoneSub').textContent = '10,000원 환급 완료 · 승인 60분 달성';
    } else {
      const remain = Math.max(0, MILESTONE_MIN - st.approvedMin);
      $('milestoneBadge').textContent = '진행 중';
      $('milestoneBadge').className = 'badge idle';
      $('milestoneSub').textContent = st.approvedMin + '분 / 60분 · ' + remain + '분 남았어요';
    }

    document.querySelectorAll('#missionFilters .chip-btn').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.filter === state.missionFilter));
    });

    const list = filteredMissions();
    $('missionCount').textContent = list.length + '개';
    const el = $('missionList');
    if (!list.length) {
      el.innerHTML = '<div class="empty-card"><b>이 분류에는 미션이 없어요</b>다른 분류를 골라 보세요.</div>';
    } else {
      el.innerHTML = list.map((m) => {
        const active = state.missionId === m.id;
        return '<article class="mission-card"' + (active ? ' data-active="true"' : '') + '>' +
          '<button type="button" class="mc-open" data-open-mission="' + m.id + '" aria-label="' + esc(m.name) + ' 미션 상세 보기">' +
            '<span class="mc-photo"><img src="' + m.img + '" alt="' + esc(m.name) + ' 예시 사진 (AI 생성)" width="1000" height="750" loading="lazy"></span>' +
            '<span class="mc-body">' +
              '<span class="mc-top">' + esc(m.cat) + (m.hot ? '<span class="mc-hot">고단가</span>' : '') + '</span>' +
              '<b class="mc-title">' + esc(m.name) + '</b>' +
              '<span class="mc-sub">' + esc(m.sub) + '</span>' +
              '<span class="mc-meta"><span class="mc-pay">' + fmtWon(m.payout) + '</span><span class="mc-dot">·</span><span class="mc-time">' + m.min + '분</span><span class="mc-dot">·</span><span class="mc-diff">난이도 ' + m.diff + '</span></span>' +
            '</span>' +
          '</button>' +
          '<button type="button" class="mc-start" data-start-mission="' + m.id + '" aria-label="' + esc(m.name) + ' 미션 시작">' +
            '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.6v12.8a1 1 0 0 0 1.5.86l10.4-6.4a1 1 0 0 0 0-1.72L9.5 4.74A1 1 0 0 0 8 5.6Z"/></svg>' +
          '</button>' +
        '</article>';
      }).join('');
    }
    updateDevicePill();
  }

  /* ---------------------------------------------------------------- 렌더: 제출 */
  function statusBadgeHtml(status) {
    const s = STATUS[status] || STATUS.pending;
    return '<span class="badge ' + s.cls + '">' + s.label + '</span>';
  }

  function filteredSubs() {
    if (state.subFilter === 'all') return state.submissions;
    return state.submissions.filter((s) => s.status === state.subFilter);
  }

  function renderSubmissions() {
    const counts = {
      all: state.submissions.length,
      pending: state.submissions.filter((s) => s.status === 'pending').length,
      approved: state.submissions.filter((s) => s.status === 'approved').length,
      needs_fix: state.submissions.filter((s) => s.status === 'needs_fix').length
    };
    $('subCountAll').textContent = counts.all;
    $('subCountPending').textContent = counts.pending;
    $('subCountApproved').textContent = counts.approved;
    $('subCountFix').textContent = counts.needs_fix;

    document.querySelectorAll('#subSummary .stat').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.filter === state.subFilter));
    });

    // 하단 탭 배지: 검수 대기 건수
    const badge = $('tabBadge');
    badge.hidden = counts.pending === 0;
    badge.textContent = String(counts.pending);

    const list = filteredSubs();
    const el = $('submissionList');
    if (!list.length) {
      el.innerHTML = state.submissions.length
        ? '<div class="empty-card"><b>이 상태의 제출 건이 없어요</b>다른 상태를 골라 보세요.</div>'
        : '<div class="empty-card"><b>아직 제출한 영상이 없어요</b>홈에서 미션을 골라 첫 영상을 찍고 제출함에 저장해 보세요.</div>';
      return;
    }
    el.innerHTML = list.map((s) => {
      const noPay = s.status === 'needs_fix';
      return '<button type="button" class="sub-card" data-open-sub="' + s.id + '" aria-label="' + esc(s.missionName) + ' 제출 상세 보기">' +
        '<span class="sc-thumb"><img src="' + missionImg(s) + '" alt="" width="1000" height="750" loading="lazy"></span>' +
        '<span class="sc-main">' +
          '<span class="sc-top">' +
            '<b class="sc-name">' + esc(s.missionName) + '</b>' +
            (s.demo ? '<span class="sc-demo">데모 예시</span>' : '') +
            '<span class="sc-status">' + statusBadgeHtml(s.status) + '</span>' +
          '</span>' +
          '<span class="sc-mid">' +
            '<span class="sc-score"><b>' + s.avgOverall + '</b><small>/100</small></span>' +
            '<span class="sc-verdict ' + s.tone + '">' + esc(s.verdict) + '</span>' +
            '<span class="sc-time">' + fmtMs(s.elapsedMs) + ' / ' + fmtClock(s.goalSec) + '</span>' +
          '</span>' +
          '<span class="sc-bot">' +
            '<span class="sc-date">' + fmtDate(s.createdAt) + ' · ' + s.goalMin + '분</span>' +
            '<span class="sc-pay"><span>' + (noPay ? '정산 없음' : '예상') + '</span>' +
              '<b>' + (noPay ? '0원' : fmtWon(s.payout)) + '</b>' +
              '<svg class="sc-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5.5 6.5 6.5L9 18.5"/></svg></span>' +
          '</span>' +
        '</span>' +
      '</button>';
    }).join('');
  }

  /* ---------------------------------------------------------------- 렌더: 수익 */
  function renderWeekChart() {
    const labels = ['월', '화', '수', '목', '금', '토', '일'];
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const dow = (today.getDay() + 6) % 7;
    const days = [];
    for (let i = 0; i < 7; i++) { const d = new Date(today); d.setDate(today.getDate() - dow + i); days.push(d); }
    const vals = days.map((d) => {
      const start = d.getTime(), end = start + 86400000;
      return state.submissions
        .filter((s) => (s.status === 'approved' || s.status === 'pending') && s.createdAt >= start && s.createdAt < end)
        .reduce((a, s) => a + s.goalMin, 0);
    });
    const total = vals.reduce((a, b) => a + b, 0);
    $('weekTotal').textContent = '이번 주 ' + fmtMin(total);

    const max = Math.max(15, Math.ceil(Math.max.apply(null, vals) / 5) * 5);
    const W = 320, H = 136, padL = 8, padR = 8, top = 26, base = H - 26;
    const colW = (W - padL - padR) / 7;
    const barW = 16;
    let out = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="이번 주 요일별 촬영 시간 막대 그래프">';
    out += '<line x1="' + padL + '" y1="' + (base + 0.5) + '" x2="' + (W - padR) + '" y2="' + (base + 0.5) + '" stroke="#DCD8D0" stroke-width="1"/>';
    out += '<line x1="' + padL + '" y1="' + (top + 0.5) + '" x2="' + (W - padR) + '" y2="' + (top + 0.5) + '" stroke="#E5E2DB" stroke-width="1" stroke-dasharray="2 5"/>';
    out += '<text x="' + padL + '" y="' + (top - 8) + '" font-size="9.5" fill="#6C7179">' + max + '분</text>';
    for (let i = 0; i < 7; i++) {
      const cx = padL + colW * i + colW / 2;
      const v = vals[i];
      const isToday = i === dow;
      const h = v > 0 ? Math.max(6, Math.round((v / max) * (base - top))) : 3;
      const y = base - h;
      const fill = v === 0 ? '#ECE9E3' : (isToday ? '#2C4A6B' : '#B4C4D4');
      const rx = Math.min(6, h / 2);
      out += '<rect x="' + (cx - barW / 2).toFixed(1) + '" y="' + y + '" width="' + barW + '" height="' + h + '" rx="' + rx.toFixed(1) + '" fill="' + fill + '"/>';
      if (v > 0) {
        out += '<text x="' + cx.toFixed(1) + '" y="' + (y - 6) + '" text-anchor="middle" font-size="10" font-weight="700" fill="' + (isToday ? '#2C4A6B' : '#3D424A') + '">' + v + '</text>';
      }
      out += '<text x="' + cx.toFixed(1) + '" y="' + (base + 18) + '" text-anchor="middle" font-size="10.5" font-weight="' + (isToday ? '800' : '500') + '" fill="' + (isToday ? '#14161A' : '#6C7179') + '">' + labels[i] + '</text>';
    }
    out += '</svg>';
    $('weekChart').innerHTML = out;
  }

  function maskNumber(num) {
    const digits = String(num || '').replace(/\D/g, '');
    if (digits.length <= 4) return '****' + digits;
    return '****' + digits.slice(-4);
  }

  function renderEarnings() {
    const st = computeStats();
    $('earnBalance').textContent = fmtNum(st.balance);
    $('earnPending').textContent = fmtWon(st.pendingAmt);
    $('earnApprovedMin').textContent = fmtMin(st.approvedMin);

    const pct = st.approvedMin / MONTH_MIN_GOAL * 100;
    $('earnGoalPct').textContent = pctText(pct);
    $('earnGoalNow').textContent = fmtMin(st.approvedMin) + ' · ' + fmtWon(st.approvedAmt);
    $('earnGoalBar').style.width = Math.min(100, pct).toFixed(2) + '%';

    renderWeekChart();
    renderWithdraw(st);
    renderTx();
  }

  function renderWithdraw(st) {
    const p = Math.min(100, st.balance / MIN_WITHDRAW * 100);
    $('wdBar').style.width = p.toFixed(2) + '%';
    $('wdBar').classList.toggle('good', st.balance >= MIN_WITHDRAW);
    if (st.balance >= MIN_WITHDRAW) {
      $('wdHint').textContent = '출금 요청할 수 있어요 · ' + fmtWon(st.balance);
    } else {
      $('wdHint').textContent = '25,000원까지 ' + fmtWon(MIN_WITHDRAW - st.balance) + ' 남았어요';
    }

    const saved = state.account;
    const form = $('acctForm');
    const savedBox = $('acctSaved');
    const editBtn = $('acctEditBtn');
    if (saved && form.hidden === true) {
      savedBox.hidden = false;
      editBtn.hidden = false;
      $('acctSavedText').textContent = saved.bank + ' ' + maskNumber(saved.number) + ' · ' + saved.holder;
    } else if (saved && form.hidden === false && document.activeElement && document.activeElement.closest && document.activeElement.closest('#acctForm')) {
      savedBox.hidden = false;
      editBtn.hidden = true;
    } else if (saved) {
      form.hidden = true;
      savedBox.hidden = false;
      editBtn.hidden = false;
      $('acctSavedText').textContent = saved.bank + ' ' + maskNumber(saved.number) + ' · ' + saved.holder;
    } else {
      form.hidden = false;
      savedBox.hidden = true;
      editBtn.hidden = true;
    }

    const btn = $('withdrawBtn');
    btn.dataset.balance = String(st.balance);
    if (st.balance < MIN_WITHDRAW) {
      btn.disabled = true;
      btn.textContent = '출금 요청 (데모)';
    } else if (!saved) {
      btn.disabled = true;
      btn.textContent = '계좌를 먼저 저장해 주세요';
    } else {
      btn.disabled = false;
      btn.textContent = '출금 요청 (데모)';
    }
  }

  function txIcon(kind) {
    if (kind === 'refund') return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5a7.5 7.5 0 0 1 15 0"/><rect x="8.8" y="11.4" width="6.4" height="6.2" rx="2"/><path d="M12 17.6v3"/></svg>';
    if (kind === 'withdraw') return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v11"/><path d="m7.5 12.5 4.5 4.5 4.5-4.5"/><path d="M5 20h14"/></svg>';
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.2 4.2L19 7"/></svg>';
  }

  function renderTx() {
    const el = $('txList');
    if (!state.tx.length) {
      el.classList.add('is-empty');
      el.innerHTML = '<div class="empty-card"><b>아직 적립 내역이 없어요</b>미션이 승인되면 여기에 쌓여요.</div>';
      return;
    }
    el.classList.remove('is-empty');
    const sorted = state.tx.slice().sort((a, b) => b.at - a.at);
    el.innerHTML = sorted.map((t) => {
      const plus = t.amount >= 0;
      const cls = plus ? ('plus' + (t.kind === 'refund' ? ' refund' : '')) : 'minus';
      const amt = (plus ? '+' : '−') + fmtWon(Math.abs(t.amount));
      return '<div class="tx-item" data-kind="' + t.kind + '">' +
        '<span class="tx-ico" aria-hidden="true">' + txIcon(t.kind) + '</span>' +
        '<span class="tx-main"><b>' + esc(t.title) + '</b><span>' + esc(t.sub || fmtDate(t.at)) + '</span></span>' +
        '<span class="tx-amt ' + cls + '">' + amt + '</span>' +
      '</div>';
    }).join('');
  }

  /* ---------------------------------------------------------------- 렌더: MY */
  function isStandalone() {
    try { return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true; }
    catch (e) { return false; }
  }
  function browserDiag() {
    const hasGUM = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    const secure = (typeof isSecureContext !== 'undefined') ? isSecureContext : (location.protocol === 'https:');
    const audio = !!(window.AudioContext || window.webkitAudioContext);
    let storage = false;
    try { storage = !!window.localStorage; } catch (e) { storage = false; }
    return { hasGUM, secure, audio, storage };
  }

  function renderProfile() {
    // 체크리스트
    const done = CHECK_ITEMS.filter((c) => state.checks[c.id]).length;
    const pct = Math.round(done / CHECK_ITEMS.length * 100);
    $('checkProgressText').textContent = done + ' / ' + CHECK_ITEMS.length + ' 완료';
    $('checkRing').textContent = pct + '%';
    $('checkBar').style.width = pct + '%';
    $('checkBar').classList.toggle('good', done === CHECK_ITEMS.length);
    $('checkList').innerHTML = CHECK_ITEMS.map((c) =>
      '<button type="button" class="check-item" role="checkbox" aria-checked="' + (state.checks[c.id] ? 'true' : 'false') + '" data-check="' + c.id + '">' +
        '<span class="check-box" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.2 4.2L19 7"/></svg></span>' +
        '<span class="check-copy"><b>' + c.title + '</b><small>' + c.desc + '</small></span>' +
      '</button>'
    ).join('');

    // 기기 호환성
    const sel = $('deviceSelect');
    if (!sel.options.length) {
      sel.innerHTML = DEVICES.map((d) => '<option value="' + d.id + '">' + d.name + '</option>').join('');
    }
    sel.value = state.deviceId;
    const dev = DEVICES.find((d) => d.id === state.deviceId) || DEVICES[0];
    const diag = browserDiag();
    const rows = [
      { label: '초광각(0.5x) 렌즈', val: dev.ultra === true ? '지원' : dev.ultra === false ? '미지원' : '확인 필요', tone: dev.ultra === true ? 'good' : dev.ultra === false ? 'bad' : 'warn' },
      { label: '카메라 API', val: diag.hasGUM ? '사용 가능' : '지원 안 함', tone: diag.hasGUM ? 'good' : 'bad' },
      { label: '보안 연결(HTTPS)', val: diag.secure ? '연결됨' : 'HTTP', tone: diag.secure ? 'good' : 'warn' },
      { label: '오디오 안내', val: diag.audio ? '가능' : '제한', tone: diag.audio ? 'good' : 'warn' },
      { label: '기기 저장 공간', val: diag.storage ? '사용 가능' : '제한', tone: diag.storage ? 'good' : 'bad' }
    ];
    $('diagList').innerHTML = rows.map((r) =>
      '<div class="diag-row"><span>' + r.label + '</span><span class="diag-val ' + r.tone + '">' + r.val + '</span></div>'
    ).join('');

    const verdictEl = $('deviceVerdict');
    const badgeEl = $('deviceBadge');
    if (dev.ultra === true && diag.hasGUM) {
      verdictEl.textContent = '촬영 가능 · 초광각 지원';
      badgeEl.textContent = '양호'; badgeEl.className = 'badge good';
    } else if (diag.hasGUM) {
      verdictEl.textContent = '촬영 가능 · 기기 확인 필요';
      badgeEl.textContent = '확인'; badgeEl.className = 'badge warn';
    } else {
      verdictEl.textContent = '브라우저에서 카메라 사용 권장';
      badgeEl.textContent = '제한'; badgeEl.className = 'badge warn';
    }
    $('deviceHint').textContent = dev.hint;

    // 홈 화면에 추가
    const instBadge = $('installState');
    const instBtn = $('installBtn');
    if (isStandalone()) {
      instBadge.textContent = '설치됨'; instBadge.className = 'badge good';
      instBtn.hidden = true;
      const d = document.querySelector('.install-desc');
      if (d) d.textContent = '이미 홈 화면 앱처럼 열려 있어요. 주소창 없이 전체 화면으로 동작해요.';
    } else if (state.deferredPrompt) {
      instBadge.textContent = '준비됨'; instBadge.className = 'badge idle';
      instBtn.hidden = false;
    } else {
      instBadge.textContent = '안내'; instBadge.className = 'badge idle';
      instBtn.hidden = true;
    }

    updateDevicePill();
  }

  /* ---------------------------------------------------------------- 온보딩 */
  function renderOnboarding() {
    const ob = $('onboarding');
    const i = state.onboarding.index;
    $('obTrack').style.transform = 'translateX(-' + (i * (100 / ONBOARD_SLIDES)) + '%)';
    ob.dataset.step = String(i);
    document.querySelectorAll('#obDots i').forEach((d, k) => d.classList.toggle('on', k === i));
    $('obPrev').hidden = i === 0;
    $('obNext').hidden = i === ONBOARD_SLIDES - 1;
    $('obStart').hidden = i !== ONBOARD_SLIDES - 1;
    const slides = document.querySelectorAll('#obTrack .ob-slide');
    slides.forEach((s, k) => s.setAttribute('aria-hidden', k === i ? 'false' : 'true'));
  }

  function openOnboarding(opts) {
    state.onboarding.open = true;
    state.onboarding.index = 0;
    state.onboarding.replay = !!(opts && opts.replay);
    $('onboarding').hidden = false;
    renderOnboarding();
    try { $('onboarding').focus({ preventScroll: true }); } catch (e) {}
  }

  function goSlide(i) {
    if (i < 0 || i >= ONBOARD_SLIDES) return;
    state.onboarding.index = i;
    renderOnboarding();
  }

  function finishOnboarding(fromStart) {
    const replay = state.onboarding.replay;
    state.onboarding.open = false;
    state.onboarded = true;
    lsSetRaw(KEY.onboarded, '1');
    $('onboarding').hidden = true;
    if (fromStart && !replay) {
      switchTab('home');
      toast('손일을 시작해요 · 오늘의 미션을 골라 보세요');
    } else if (replay) {
      switchTab(state.tab || 'profile');
    }
  }

  /* ---------------------------------------------------------------- 가이드 (하는 방법) */
  function openGuide(opts) {
    const g = $('guideView');
    g.hidden = false;
    state.guideOpen = true;
    const sc = $('guideScroll');
    if (sc) sc.scrollTop = 0;
    if (opts && opts.section) {
      const target = $(opts.section);
      if (target) setTimeout(() => { try { target.scrollIntoView({ block: 'start' }); } catch (e) {} }, 60);
    }
    try { $('guideBack').focus({ preventScroll: true }); } catch (e) {}
  }

  function closeGuide(opts) {
    $('guideView').hidden = true;
    state.guideOpen = false;
    if (opts && opts.toCapture) {
      switchTab('capture');
      toast('촬영 화면으로 이동했어요');
    }
  }

  /* ---------------------------------------------------------------- 토스트 */
  function toast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  /* ---------------------------------------------------------------- 바텀 시트 */
  function openSheet(title, html, kind) {
    $('sheetTitle').textContent = title;
    $('sheetBody').innerHTML = html;
    $('sheetBody').scrollTop = 0;
    $('sheetOverlay').hidden = false;
    state.sheet = { kind: kind || 'info' };
  }
  function closeSheet() {
    $('sheetOverlay').hidden = true;
    state.sheet = null;
  }

  function metricBars(metrics) {
    const rows = [
      ['light', '조명', metrics.light],
      ['stability', '흔들림', metrics.stability],
      ['composition', '구도', metrics.composition],
      ['sharpness', '선명도', metrics.sharpness]
    ];
    return rows.map((m) => {
      const val = Math.round(m[2]);
      const t = val >= 70 ? 'good' : val >= 45 ? 'warn' : 'bad';
      return '<div class="r-metric"><div class="r-metric-top"><span>' + m[1] + '</span><b>' + val + '</b></div>' +
        '<div class="r-track"><div class="r-fill ' + t + '" style="width:' + Math.max(0, Math.min(100, val)) + '%"></div></div></div>';
    }).join('');
  }

  function warningsHtml(warnings) {
    if (!warnings || !warnings.length) {
      return '<p class="r-empty">큰 경고 없이 깔끔하게 촬영했어요.</p>';
    }
    const ALERT_TEXT = {
      dark: '조명이 어두워요. 불을 더 켜 주세요',
      over: '역광·과다노출 주의 — 밝은 곳을 등지고 계세요',
      shake: '너무 빠르게 움직였어요. 천천히!',
      framing: '고개를 숙여 작업물을 가운데 프레임 안에 담아 주세요',
      blur: '초점이 흐려요. 잠시 멈춰 주세요'
    };
    return '<ol class="r-warns">' + warnings.map((w, i) => {
      const sec = (w.ms / 1000) < 10 ? (w.ms / 1000).toFixed(1) + '초' : Math.round(w.ms / 1000) + '초';
      return '<li><span class="rank">' + (i + 1) + '</span><div><b>' + (ALERT_TEXT[w.key] || w.title) + '</b>' +
        '<small>' + sec + ' · ' + w.count + '회</small></div></li>';
    }).join('') + '</ol>';
  }

  function openMissionSheet(id) {
    const m = MISSIONS.find((x) => x.id === id);
    if (!m) return;
    const html =
      '<div class="sheet-tags">' +
        '<span class="sheet-tag">' + esc(m.cat) + '</span>' +
        (m.hot ? '<span class="sheet-tag hot">고단가 · 시간당 ' + rateText(m.rate) + '</span>' : '<span class="sheet-tag">난이도 ' + m.diff + '</span>') +
        (m.hot ? '<span class="sheet-tag">난이도 ' + m.diff + '</span>' : '') +
      '</div>' +
      '<figure class="guide-figure" style="margin-top:0"><img src="' + m.img + '" alt="' + esc(m.name) + ' 예시 이미지 (AI 생성)" width="1000" height="750"></figure>' +
      '<p class="sheet-lead" style="margin-top:12px">' + esc(m.sub) + '</p>' +
      '<div class="meta-grid">' +
        '<div class="meta-cell"><span>목표 시간</span><b>' + m.min + '분</b></div>' +
        '<div class="meta-cell"><span>예상 정산</span><b>' + fmtWon(m.payout) + '</b></div>' +
        '<div class="meta-cell"><span>시간당 단가</span><b>' + rateText(m.rate) + '</b></div>' +
      '</div>' +
      '<div class="sheet-sec"><h3>승인 조건</h3><ul class="sheet-list">' +
        m.checks.map((c) => '<li><span class="dot" aria-hidden="true"></span><span>' + esc(c) + '</span></li>').join('') +
      '</ul></div>' +
      '<div class="sheet-sec"><h3>반려 사유 TOP 3</h3><ul class="sheet-list">' +
        m.rejects.map((r, i) => '<li><span class="num">' + (i + 1) + '</span><span>' + esc(r) + '</span></li>').join('') +
      '</ul></div>' +
      '<div class="sheet-sec"><h3>개인정보 주의사항</h3><ul class="sheet-list">' +
        '<li><span class="dot" aria-hidden="true"></span><span>얼굴·신분증·집 주소·이름표가 화면에 담기지 않게 해 주세요.</span></li>' +
        '<li><span class="dot" aria-hidden="true"></span><span>사람 목소리와 TV·음악 소리는 꺼 주세요.</span></li>' +
        '<li><span class="dot" aria-hidden="true"></span><span>촬영한 영상은 이 앱에서 저장·전송하지 않아요.</span></li>' +
      '</ul></div>' +
      '<div class="sheet-actions">' +
        '<button type="button" class="btn-primary" id="sheetStartMission" data-mission="' + m.id + '">바로 촬영 시작</button>' +
        '<button type="button" class="btn-ghost" id="sheetGuide">이 미션 촬영 가이드 보기</button>' +
        '<button type="button" class="btn-ghost" id="sheetClose2">닫기</button>' +
      '</div>';
    openSheet(m.name, html, 'mission');
  }

  function openSubmissionSheet(id) {
    const s = state.submissions.find((x) => x.id === id);
    if (!s) return;
    const noPay = s.status === 'needs_fix';
    let actions = '';
    if (s.status === 'pending') {
      actions += '<button type="button" class="btn-primary" id="sheetApprove" data-sub="' + s.id + '">승인 시뮬레이션</button>';
    }
    actions += '<button type="button" class="btn-danger" id="sheetDelete" data-sub="' + s.id + '">삭제</button>';
    if (s.status === 'pending') {
      actions += '<p class="wd-note">승인 시뮬레이션은 데모예요 — 실제 검수·지급이 아니에요.</p>';
    }

    const html =
      '<div class="sheet-tags">' + statusBadgeHtml(s.status) +
        (s.demo ? '<span class="sheet-tag">데모 예시</span>' : '<span class="sheet-tag">내가 저장한 제출</span>') +
        '<span class="sheet-tag">' + esc(s.sensitivityLabel) + '</span>' +
      '</div>' +
      '<div class="sub-detail-score">' +
        '<div class="big"><b>' + s.avgOverall + '</b><small>/100</small></div>' +
        '<div class="sub-detail-side"><span class="verdict ' + s.tone + '">통과 예상 · ' + esc(s.verdict) + '</span>' +
          '<p class="verdict-sub">' + esc(s.note) + '</p></div>' +
      '</div>' +
      '<div class="kv-box">' +
        '<div class="kv-row"><span>미션</span><b>' + esc(s.missionName) + ' · ' + s.goalMin + '분</b></div>' +
        '<div class="kv-row"><span>촬영 시간</span><b>' + fmtMs(s.elapsedMs) + ' / 목표 ' + fmtClock(s.goalSec) + '</b></div>' +
        '<div class="kv-row"><span>흔들림 감도</span><b>' + esc(s.sensitivityLabel) + '</b></div>' +
        '<div class="kv-row"><span>제출 일시</span><b>' + fmtDateFull(s.createdAt) + '</b></div>' +
        '<div class="kv-row"><span>예상 정산액</span><b>' + (noPay ? '정산 없음' : fmtWon(s.payout) + ' · 목표 시간 기준') + '</b></div>' +
      '</div>' +
      '<div class="sheet-sec"><h3>4대 지표</h3><div class="r-metrics">' + metricBars(s.metrics) + '</div></div>' +
      '<div class="sheet-sec"><h3>경고 TOP 3</h3>' + warningsHtml(s.warnings) + '</div>' +
      '<div class="sheet-actions">' + actions + '</div>';
    openSheet(s.missionName, html, 'submission');
  }

  /* ---------------------------------------------------------------- 액션: 승인/삭제 */
  function approveSubmission(id) {
    const s = state.submissions.find((x) => x.id === id);
    if (!s || s.status !== 'pending') return;
    s.status = 'approved';
    state.tx.unshift({
      id: uid('tx'), kind: 'approve',
      title: '미션 승인 · ' + s.missionName,
      sub: s.goalMin + '분 · ' + fmtDate(s.createdAt),
      amount: s.payout, minutes: s.goalMin, at: Date.now()
    });
    saveSubs();
    let refunded = false;
    const st = computeStats();
    if (!state.milestoneClaimed && st.approvedMin >= MILESTONE_MIN) {
      state.milestoneClaimed = true;
      lsSetRaw(KEY.milestone, '1');
      state.tx.unshift({
        id: uid('tx'), kind: 'refund',
        title: '헤드마운트 환급',
        sub: '승인 60분 달성 · 10,000원',
        amount: MILESTONE_WON, minutes: 0, at: Date.now() + 1
      });
      refunded = true;
    }
    saveTx();
    closeSheet();
    renderAll();
    toast(refunded
      ? '승인 완료 · +' + fmtWon(s.payout) + ' · 환급 +' + fmtWon(MILESTONE_WON)
      : '승인 완료 · +' + fmtWon(s.payout) + ' 적립');
  }

  function deleteSubmission(id) {
    const i = state.submissions.findIndex((x) => x.id === id);
    if (i < 0) return;
    state.submissions.splice(i, 1);
    saveSubs();
    closeSheet();
    renderAll();
    toast('제출 건을 삭제했어요');
  }

  /* ---------------------------------------------------------------- 액션: 계좌/출금 */
  function saveAccount() {
    const bank = $('acctBank').value;
    const number = $('acctNumber').value.replace(/\D/g, '');
    const holder = $('acctHolder').value.trim();
    if (!bank || number.length < 6 || !holder) {
      toast('은행 · 계좌번호(6자리 이상) · 예금주를 모두 입력해 주세요');
      return;
    }
    state.account = { bank: bank, number: number, holder: holder.slice(0, 20) };
    lsSet(KEY.account, state.account);
    $('acctForm').hidden = true;
    renderEarnings();
    toast('계좌 정보를 저장했어요 · 이 기기에만 저장돼요');
  }

  function doWithdraw() {
    const st = computeStats();
    if (st.balance < MIN_WITHDRAW || !state.account) return;
    const amount = st.balance;
    state.tx.unshift({
      id: uid('tx'), kind: 'withdraw',
      title: '출금 신청',
      sub: state.account.bank + ' ' + maskNumber(state.account.number) + ' · 데모',
      amount: -amount, minutes: 0, at: Date.now()
    });
    saveTx();
    renderAll();
    toast(fmtWon(amount) + ' 출금 요청을 기록했어요 (데모)');
  }

  /* ---------------------------------------------------------------- 액션: 데이터 관리 */
  function restoreSamples() {
    const s = buildSamples();
    state.submissions = s.subs;
    state.tx = s.tx;
    state.milestoneClaimed = false;
    saveSubs(); saveTx();
    lsSetRaw(KEY.milestone, '0');
    lsSetRaw(KEY.seeded, '1');
    renderAll();
    toast('샘플 데이터를 복원했어요');
  }

  function resetAll() {
    const keys = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.indexOf('sonil:') === 0 || k.indexOf('sonil-coach:') === 0)) keys.push(k);
      }
    } catch (e) {}
    keys.forEach((k) => lsRemove(k));

    state.submissions = [];
    state.tx = [];
    state.milestoneClaimed = false;
    state.missionId = 'dishes';
    state.deviceId = 's26';
    state.account = null;
    state.checks = {};
    CHECK_ITEMS.forEach((c) => { state.checks[c.id] = false; });

    lsSet(KEY.subs, []);
    lsSet(KEY.tx, []);
    lsSetRaw(KEY.milestone, '0');
    lsSetRaw(KEY.seeded, '1');
    if (state.onboarded) lsSetRaw(KEY.onboarded, '1');

    $('acctForm').hidden = false;
    $('acctBank').value = '';
    $('acctNumber').value = '';
    $('acctHolder').value = '';

    if (window.SonilCoach) {
      SonilCoach.setGoal(15, { fromApp: true });
      SonilCoach.setSensitivity('housework', { silent: true });
      SonilCoach.setAudio('chime', { silent: true });
    }
    applyMissionContext();
    renderAll();
    toast('모든 데이터를 초기화했어요');
  }

  /* ---------------------------------------------------------------- 두 번 누르기 확인 */
  function twoStep(el, opts) {
    if (!el) return;
    if (el.dataset.armed === '1') {
      if (el._t) clearTimeout(el._t);
      el.dataset.armed = '0';
      el.classList.remove('confirming');
      opts.onConfirm();
      return;
    }
    const labelEl = opts.labelEl ? opts.labelEl() : el;
    el.dataset.armed = '1';
    el.classList.add('confirming');
    el._normal = opts.normalText ? opts.normalText() : labelEl.textContent;
    if (labelEl) labelEl.textContent = opts.armedText();
    el._t = setTimeout(() => {
      el.dataset.armed = '0';
      el.classList.remove('confirming');
      const cur = opts.labelEl ? opts.labelEl() : el;
      if (cur && el._normal != null) cur.textContent = el._normal;
    }, 3400);
    toast(opts.toast || '한 번 더 누르면 진행돼요');
  }

  /* ---------------------------------------------------------------- 리포트 저장 */
  function handleSavedReport(rep) {
    const m = activeMission();
    const payout = m ? m.payout : freePayout(rep.goalMin);
    const sub = {
      id: uid('sub'), demo: false, status: 'pending',
      missionId: m ? m.id : null,
      missionName: m ? m.name : '자유 촬영',
      category: m ? m.cat : '자유',
      goalMin: rep.goalMin, goalSec: rep.goalSec, payout: payout,
      avgOverall: rep.avgOverall,
      metrics: { light: rep.avgLight, stability: rep.avgStability, composition: rep.avgComposition, sharpness: rep.avgSharpness },
      verdict: rep.verdict, tone: rep.tone, note: rep.note,
      timeRatio: rep.timeRatio, timeShort: rep.timeShort,
      elapsedMs: rep.elapsedMs,
      sensitivity: rep.sensitivity, sensitivityLabel: rep.sensitivityLabel,
      warnings: rep.warnings || [],
      createdAt: Date.now()
    };
    state.submissions.unshift(sub);
    saveSubs();
    renderAll();
    toast('제출함에 저장했어요 · ' + sub.missionName + ' 검수 대기');
  }

  /* ---------------------------------------------------------------- 탭 전환 */
  const TABS = ['home', 'capture', 'submissions', 'earnings', 'profile'];
  function switchTab(tab) {
    if (TABS.indexOf(tab) === -1) return;
    state.tab = tab;
    $('app').dataset.tab = tab;
    TABS.forEach((t) => {
      const panel = $('tab-' + t);
      if (panel) panel.classList.toggle('is-active', t === tab);
    });
    document.querySelectorAll('#tabbar .tab').forEach((b) => {
      if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    const view = $('view');
    if (view) view.scrollTop = 0;
    if (tab === 'capture') applyMissionContext();
    if (tab === 'home') renderMissions();
    if (tab === 'submissions') renderSubmissions();
    if (tab === 'earnings') renderEarnings();
    if (tab === 'profile') renderProfile();
  }

  function renderAll() {
    renderMissions();
    renderSubmissions();
    renderEarnings();
    renderProfile();
    applyMissionContext();
    const st = computeStats();
    const badge = $('tabBadge');
    badge.hidden = st.pending.length === 0;
    badge.textContent = String(st.pending.length);
  }

  /* ---------------------------------------------------------------- 이벤트 */
  function bind() {
    document.addEventListener('click', (ev) => {
      const t = ev.target instanceof Element ? ev.target : null;
      if (!t) return;

      // 탭 바
      const tabBtn = t.closest('#tabbar .tab');
      if (tabBtn) { switchTab(tabBtn.dataset.tab); return; }

      // 온보딩
      if (t.closest('#obNext')) { if (state.onboarding.index >= ONBOARD_SLIDES - 1) finishOnboarding(true); else goSlide(state.onboarding.index + 1); return; }
      if (t.closest('#obPrev')) { goSlide(state.onboarding.index - 1); return; }
      if (t.closest('#obSkip')) { finishOnboarding(true); return; }
      if (t.closest('#obStart')) { finishOnboarding(true); return; }

      // 가이드
      if (t.closest('#homeGuideCard') || t.closest('[data-open-guide]')) { openGuide(); return; }
      if (t.closest('#guideBack') || t.closest('#guideClose') || t.closest('#guideClose2')) { closeGuide(); return; }
      if (t.closest('#guideStart')) { closeGuide({ toCapture: true }); return; }
      const jump = t.closest('[data-guide-jump]');
      if (jump) {
        const el = $(jump.dataset.guideJump);
        if (el) { try { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { el.scrollIntoView(); } }
        return;
      }

      // 홈
      const pill = t.closest('#devicePill');
      if (pill) {
        switchTab('profile');
        const card = document.querySelector('.device-card');
        if (card && card.scrollIntoView) card.scrollIntoView({ block: 'center' });
        return;
      }
      const fMission = t.closest('#missionFilters .chip-btn');
      if (fMission) { state.missionFilter = fMission.dataset.filter; renderMissions(); return; }

      const startM = t.closest('[data-start-mission]');
      if (startM) {
        const m = MISSIONS.find((x) => x.id === startM.dataset.startMission);
        if (m) { selectMission(m.id); switchTab('capture'); toast(m.name + ' · 목표 ' + m.min + '분 · 촬영 준비 완료'); }
        return;
      }
      const openM = t.closest('[data-open-mission]');
      if (openM) { openMissionSheet(openM.dataset.openMission); return; }

      // 촬영
      if (t.closest('#captureMission')) { switchTab('home'); return; }

      // 제출
      const fSub = t.closest('#subSummary .stat');
      if (fSub) { state.subFilter = fSub.dataset.filter; renderSubmissions(); return; }
      const openS = t.closest('[data-open-sub]');
      if (openS) { openSubmissionSheet(openS.dataset.openSub); return; }

      // 시트
      if (t.closest('#sheetClose') || t.closest('#sheetClose2')) { closeSheet(); return; }
      if (t.closest('#sheetOverlay') && !t.closest('#sheet')) { closeSheet(); return; }
      const sm = t.closest('#sheetStartMission');
      if (sm) {
        const m = MISSIONS.find((x) => x.id === sm.dataset.mission);
        closeSheet();
        if (m) { selectMission(m.id, { silent: true }); switchTab('capture'); toast(m.name + ' · 목표 ' + m.min + '분 · 촬영 준비 완료'); }
        return;
      }
      if (t.closest('#sheetGuide')) { closeSheet(); openGuide(); return; }
      const ap = t.closest('#sheetApprove');
      if (ap) { approveSubmission(ap.dataset.sub); return; }
      const del = t.closest('#sheetDelete');
      if (del) {
        twoStep(del, {
          armedText: () => '한 번 더 누르면 삭제',
          normalText: () => '삭제',
          toast: '한 번 더 누르면 이 제출 건을 삭제해요',
          onConfirm: () => deleteSubmission(del.dataset.sub)
        });
        return;
      }

      // MY
      if (t.closest('#replayOnboardingBtn')) { openOnboarding({ replay: true }); return; }

      const chk = t.closest('[data-check]');
      if (chk) {
        const id = chk.dataset.check;
        state.checks[id] = !state.checks[id];
        lsSetRaw(KEY.chk(id), state.checks[id] ? '1' : '0');
        renderProfile();
        return;
      }

      if (t.closest('#acctEditBtn')) {
        const acc = state.account;
        if (acc) {
          $('acctBank').value = acc.bank;
          $('acctNumber').value = acc.number;
          $('acctHolder').value = acc.holder;
        }
        $('acctForm').hidden = false;
        $('acctSaved').hidden = true;
        $('acctEditBtn').hidden = true;
        return;
      }
      if (t.closest('#acctSaveBtn')) { saveAccount(); return; }
      if (t.closest('#withdrawBtn')) {
        const btn = $('withdrawBtn');
        if (btn.disabled) return;
        twoStep(btn, {
          armedText: () => '다시 누르면 ' + fmtWon(computeStats().balance) + ' 출금',
          normalText: () => '출금 요청 (데모)',
          toast: '한 번 더 누르면 출금 요청을 기록해요 (데모)',
          onConfirm: () => doWithdraw()
        });
        return;
      }

      if (t.closest('#restoreSamplesBtn')) {
        const btn = $('restoreSamplesBtn');
        twoStep(btn, {
          labelEl: () => btn.querySelector('.row-main b'),
          armedText: () => '한 번 더 누르면 샘플 데이터를 복원해요',
          normalText: () => '샘플 데이터 복원',
          toast: '한 번 더 누르면 샘플 데이터를 복원해요',
          onConfirm: () => restoreSamples()
        });
        return;
      }
      if (t.closest('#resetAllBtn')) {
        const btn = $('resetAllBtn');
        twoStep(btn, {
          labelEl: () => btn.querySelector('.row-main b'),
          armedText: () => '한 번 더 누르면 전체 초기화',
          normalText: () => '전체 초기화',
          toast: '한 번 더 누르면 모든 데이터를 지워요',
          onConfirm: () => resetAll()
        });
        return;
      }

      if (t.closest('#installBtn')) {
        const dp = state.deferredPrompt;
        if (dp && dp.prompt) {
          state.deferredPrompt = null;
          dp.prompt();
          if (dp.userChoice && dp.userChoice.then) {
            dp.userChoice.then(() => renderProfile()).catch(() => {});
          }
          renderProfile();
        }
        return;
      }
    });

    $('deviceSelect').addEventListener('change', (e) => {
      state.deviceId = e.target.value;
      lsSetRaw(KEY.device, state.deviceId);
      renderProfile();
      updateDevicePill();
      toast('기기를 ' + (DEVICES.find((d) => d.id === state.deviceId) || {}).name + '(으)로 바꿨어요');
    });

    // 온보딩 좌우 스와이프
    const vp = $('onboarding').querySelector('.ob-viewport');
    let touchX = null, touchY = null;
    vp.addEventListener('touchstart', (e) => {
      if (!e.touches || !e.touches.length) return;
      touchX = e.touches[0].clientX; touchY = e.touches[0].clientY;
    }, { passive: true });
    vp.addEventListener('touchend', (e) => {
      if (touchX == null || !e.changedTouches || !e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - touchX;
      const dy = e.changedTouches[0].clientY - touchY;
      touchX = null; touchY = null;
      if (Math.abs(dx) < 44 || Math.abs(dy) > Math.abs(dx)) return;
      if (dx < 0) goSlide(state.onboarding.index + 1);
      else goSlide(state.onboarding.index - 1);
    }, { passive: true });

    document.addEventListener('keydown', (ev) => {
      if (state.onboarding.open) {
        if (ev.key === 'ArrowRight') goSlide(state.onboarding.index + 1);
        else if (ev.key === 'ArrowLeft') goSlide(state.onboarding.index - 1);
        else if (ev.key === 'Escape') finishOnboarding(true);
      } else if (state.guideOpen && ev.key === 'Escape') {
        closeGuide();
      }
    });

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredPrompt = e;
      renderProfile();
    });
    window.addEventListener('appinstalled', () => {
      state.deferredPrompt = null;
      renderProfile();
      toast('홈 화면에 추가됐어요');
    });
  }

  /* ---------------------------------------------------------------- 서비스 워커 */
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    const httpish = location.protocol === 'https:' || location.protocol === 'http:';
    if (!httpish) return;
    // PWA 배포(github.io)와 로컬 확인에서만 등록 — Pickle 미니앱 내부 실행에서는 캐시 대신 항상 최신 파일을 쓴다
    const h = location.hostname || '';
    const allowed = /(^|\.)github\.io$/.test(h) || h === 'localhost' || h === '127.0.0.1';
    if (!allowed) return;
    try {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    } catch (e) {}
  }

  /* ---------------------------------------------------------------- 시작 */
  function boot() {
    loadAll();
    bind();
    if (window.SonilCoach) {
      SonilCoach.init({
        onSaveReport: handleSavedReport,
        onGoalChange: function (min) {
          state.missionId = '';
          lsSetRaw(KEY.mission, '');
          applyMissionContext();
          renderMissions();
          toast('자유 촬영 · 목표 ' + min + '분');
        }
      });
    }
    updateHomeDate();
    applyMissionContext();
    renderAll();
    switchTab('home');
    if (!state.onboarded) openOnboarding();
    registerSW();
    window.addEventListener('load', registerSW);
  }

  // QA / 디버그 훅 (읽기 · 일부 동작)
  window.SonilApp = {
    state: state,
    missions: MISSIONS,
    devices: DEVICES,
    stats: computeStats,
    switchTab: switchTab,
    renderAll: renderAll,
    openMissionSheet: openMissionSheet,
    openSubmissionSheet: openSubmissionSheet,
    selectMission: selectMission,
    approveSubmission: approveSubmission,
    handleSavedReport: handleSavedReport,
    restoreSamples: restoreSamples,
    resetAll: resetAll,
    openOnboarding: openOnboarding,
    goSlide: goSlide,
    finishOnboarding: finishOnboarding,
    openGuide: openGuide,
    closeGuide: closeGuide
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
