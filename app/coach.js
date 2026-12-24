/* =====================================================================
   SONIL — 손일 · AI 촬영 코치 (앱 내 촬영 탭)
   sonil-coach 프로 UI의 코어 분석 엔진·오디오·데모 시뮬레이션·리포트를
   앱 촬영 탭에 그대로 이식 + 미션 컨텍스트·제출함 저장 연동.
   외부 요청 0 · 영상은 기기 안에서만 분석.
   ===================================================================== */
(function () {
  'use strict';

  /* =====================================================================
     CORE-START — 순수 분석 로직 (DOM 의존 없음, 단위 테스트 대상)
     ===================================================================== */
  const CoachCore = (function () {
    const AW = 160, AH = 120;
    const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
    const BOX_PORTRAIT = Object.freeze({ x0: 0.12, x1: 0.88, y0: 0.36, y1: 0.66 });
    const BOX_LANDSCAPE = Object.freeze({ x0: 0.26, x1: 0.74, y0: 0.20, y1: 0.66 });

    function boxFor(portrait) { return portrait ? BOX_PORTRAIT : BOX_LANDSCAPE; }

    // 흔들림 감도 모드
    //   relax: 프레임 간 평균 픽셀 변화량(diff)에 곱하는 완화 계수. 0.45 → 임계값 약 2.2배 완화
    //   holdMs: 심한 흔들림이 '연속'으로 유지돼야 경고하는 시간
    //   stabAlpha: 흔들림 점수 EMA 스무딩(작을수록 부드럽게)
    const STAB_FLOOR = 3, STAB_SLOPE = 4.2;
    const SHAKE_WARN = 70, SHAKE_RELEASE = 84, SHAKE_CRIT = 45;
    const FRAME_MS = 220;
    const SENSITIVITY = Object.freeze({
      housework: Object.freeze({
        id: 'housework', label: '집안일 기본', relax: 0.45, holdMs: 3000, stabAlpha: 0.20,
        note: '3초 이상 크게 흔들릴 때만 알려요.'
      }),
      precise: Object.freeze({
        id: 'precise', label: '꼼꼼 모드', relax: 1, holdMs: 1400, stabAlpha: 0.32,
        note: '1.4초 넘게 흔들리면 경고해요.'
      })
    });
    const SENS_KEYS = Object.freeze(['housework', 'precise']);
    const DEFAULT_SENS = 'housework';

    function sensOf(s) {
      if (s && typeof s === 'object' && typeof s.relax === 'number') return s;
      return SENSITIVITY[s] || SENSITIVITY[DEFAULT_SENS];
    }
    function stabilityScoreOf(diff, s) {
      const sens = sensOf(s);
      const eff = diff * sens.relax;
      return clamp(100 - Math.max(0, eff - STAB_FLOOR) * STAB_SLOPE, 0, 100);
    }

    function lightScoreOf(mean) {
      if (mean < 55) return Math.max(0, (mean / 55) * 45);
      if (mean < 95) return 45 + ((mean - 55) / 40) * 55;
      if (mean <= 185) return 100;
      if (mean < 210) return 100 - ((mean - 185) / 25) * 65;
      return Math.max(0, 35 - ((mean - 210) / 45) * 35);
    }

    // gray: 0..255 휘도 배열(length w*h), prev: 직전 프레임 gray 또는 null, sens: 모드 id 또는 프로파일
    function analyze(gray, w, h, prev, box, sens) {
      const n = w * h;

      let sum = 0, sum2 = 0;
      for (let i = 0; i < n; i++) { const v = gray[i]; sum += v; sum2 += v * v; }
      const mean = sum / n;
      const variance = Math.max(0, sum2 / n - mean * mean);
      const std = Math.sqrt(variance);

      const bx0 = Math.floor(box.x0 * w), bx1 = Math.ceil(box.x1 * w);
      const by0 = Math.floor(box.y0 * h), by1 = Math.ceil(box.y1 * h);
      let boxSum = 0, boxCount = 0, topSum = 0, topCount = 0;
      const topH = Math.floor(h * 0.30);
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const v = gray[row + x];
          if (y < topH) { topSum += v; topCount++; }
          if (y >= by0 && y < by1 && x >= bx0 && x < bx1) { boxSum += v; boxCount++; }
        }
      }
      const topMean = topCount ? topSum / topCount : mean;
      const boxMean = boxCount ? boxSum / boxCount : mean;

      // 선명도: 내부 픽셀 라플라시안 절댓값 평균 (밝기에 따른 대비 보정)
      let lapSum = 0, lapCount = 0;
      for (let y = 1; y < h - 1; y++) {
        const row = y * w;
        for (let x = 1; x < w - 1; x++) {
          const i = row + x;
          const lap = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w];
          lapSum += lap < 0 ? -lap : lap;
          lapCount++;
        }
      }
      const lapMean = lapCount ? lapSum / lapCount : 0;
      const lapAdj = lapMean * (130 / clamp(mean, 35, 200));
      const sharpnessScore = clamp(((lapAdj - 2.0) / 13.0) * 100, 0, 100);

      // 흔들림·구도: 직전 프레임과의 픽셀 차이
      let diff = 0, boxDiffSum = 0, boxDiffN = 0, outDiffSum = 0, outDiffN = 0;
      let wSum = 0, wx = 0, wy = 0;
      if (prev && prev.length === n) {
        for (let y = 0; y < h; y++) {
          const row = y * w;
          const yn = (y + 0.5) / h;
          for (let x = 0; x < w; x++) {
            const i = row + x;
            let d = gray[i] - prev[i]; if (d < 0) d = -d;
            diff += d;
            if (y >= by0 && y < by1 && x >= bx0 && x < bx1) {
              boxDiffSum += d; boxDiffN++;
            } else {
              outDiffSum += d; outDiffN++;
            }
            wSum += d; wx += d * ((x + 0.5) / w); wy += d * yn;
          }
        }
        diff /= n;
      }
      const motionBox = boxDiffN ? boxDiffSum / boxDiffN : 0;
      const motionOut = outDiffN ? outDiffSum / outDiffN : 0;
      const boxArea = Math.max(0.01, ((bx1 - bx0) * (by1 - by0)) / n);
      const inBoxWeighted = motionBox * boxArea;
      const outWeighted = motionOut * (1 - boxArea);
      const motionTotal = inBoxWeighted + outWeighted;
      const boxShare = motionTotal > 1e-6 ? inBoxWeighted / motionTotal : 0;
      const cx = wSum > 1e-6 ? wx / wSum : 0.5;
      const cy = wSum > 1e-6 ? wy / wSum : 0.5;

      const stabilityScore = stabilityScoreOf(diff, sens);

      const significant = diff >= 1.2;
      let compositionScore = 82;
      if (significant) {
        const inside = cx >= box.x0 - 0.05 && cx <= box.x1 + 0.05 && cy >= box.y0 - 0.05 && cy <= box.y1 + 0.04;
        if (inside) {
          compositionScore = 72 + clamp((boxShare - 0.30) / 0.40, 0, 1) * 28;
        } else {
          const dx = cx < box.x0 - 0.05 ? (box.x0 - 0.05 - cx) : cx > box.x1 + 0.05 ? cx - (box.x1 + 0.05) : 0;
          const dy = cy < box.y0 - 0.05 ? (box.y0 - 0.05 - cy) : cy > box.y1 + 0.04 ? cy - (box.y1 + 0.04) : 0;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const locScore = clamp(100 - dist * 520, 0, 100);
          const shareScore = clamp(((boxShare - 0.15) / 0.45) * 100, 0, 100);
          compositionScore = Math.min(locScore, shareScore * 0.9 + 10);
        }
      }
      compositionScore = clamp(compositionScore, 0, 100);

      const backlit = (topMean - boxMean) > 55 && topMean > 115;
      let lightScore = lightScoreOf(mean);
      if (backlit) {
        const backScore = clamp(100 - (topMean - boxMean - 30) * 2.2, 0, 100);
        lightScore = Math.min(lightScore, backScore);
      }
      lightScore = clamp(lightScore, 0, 100);

      return {
        mean, std, topMean, boxMean, backlit, lapMean, diff,
        motionBox, motionOut, boxShare, motionSignificant: significant, cx, cy,
        scores: {
          light: lightScore,
          stability: stabilityScore,
          composition: compositionScore,
          sharpness: sharpnessScore,
          overall: overallOf(lightScore, stabilityScore, compositionScore, sharpnessScore)
        }
      };
    }

    function overallOf(light, stability, composition, sharpness) {
      const weighted = light * 0.32 + stability * 0.26 + composition * 0.22 + sharpness * 0.20;
      const minS = Math.min(light, stability, composition, sharpness);
      return weighted * (0.55 + 0.45 * (minS / 100));
    }

    function createTracker(sensId) {
      let sens = sensOf(sensId);
      const state = { light: 90, stability: 90, composition: 84, sharpness: 90 };
      const flags = { dark: false, over: false, shake: false, framing: false, blur: false };
      let prev = null;
      let last = null;
      let lastTs = null;
      let shakingNow = false;
      let shakeSustainedMs = 0;

      function resetShakeHold() { shakingNow = false; shakeSustainedMs = 0; }

      function reset() {
        prev = null; last = null; lastTs = null;
        state.light = 90; state.stability = 90; state.composition = 84; state.sharpness = 90;
        for (const k in flags) flags[k] = false;
        resetShakeHold();
      }

      function setSensitivity(id) {
        const next = SENSITIVITY[id];
        if (!next) return sens.id;
        if (next !== sens) {
          sens = next;
          resetShakeHold();
          flags.shake = false;
        }
        return sens.id;
      }

      // ts(ms)를 주면 프레임 시각차로, 없으면 기본 프레임 간격(220ms)으로 경과 시간을 잰다.
      function push(gray, w, h, box, ts) {
        const raw = analyze(gray, w, h, prev, box, sens);
        prev = (typeof gray.slice === 'function') ? gray.slice() : Float32Array.from(gray);

        let dt;
        if (typeof ts === 'number' && isFinite(ts)) {
          dt = lastTs == null ? 0 : clamp(ts - lastTs, 0, 2000);
          lastTs = ts;
        } else {
          dt = lastTs == null ? 0 : FRAME_MS;
          lastTs = lastTs == null ? 0 : lastTs + FRAME_MS;
        }

        const a = 0.42;
        state.light += (raw.scores.light - state.light) * a;
        state.stability += (raw.scores.stability - state.stability) * sens.stabAlpha;
        state.composition += (raw.scores.composition - state.composition) * a;
        state.sharpness += (raw.scores.sharpness - state.sharpness) * a;

        const m = raw.mean;
        if (!flags.dark && m < 86) flags.dark = true;
        else if (flags.dark && m > 93) flags.dark = false;

        const overNow = m > 198 || raw.backlit;
        if (!flags.over && overNow) flags.over = true;
        else if (flags.over && m < 188 && !raw.backlit) flags.over = false;

        // 흔들림: 프레임별(원본) 점수가 임계 미만인 상태가 holdMs 이상 '연속'돼야 경고
        // (순간적인 고개 돌림·짧은 이동은 배너·TTS·경고 횟수에 들어가지 않음)
        const rawStab = raw.scores.stability;
        if (!shakingNow) {
          if (rawStab < SHAKE_WARN) shakingNow = true;
        } else if (rawStab > SHAKE_RELEASE) {
          shakingNow = false;
        }
        if (shakingNow) shakeSustainedMs += dt;
        else shakeSustainedMs = 0;

        if (!flags.shake) {
          if (shakeSustainedMs >= sens.holdMs) flags.shake = true;
        } else if (!shakingNow) {
          flags.shake = false;
        }

        if (flags.framing) {
          if (state.composition > 77 || !raw.motionSignificant) flags.framing = false;
        } else if (state.composition < 68 && raw.motionSignificant) {
          flags.framing = true;
        }

        if (flags.blur) {
          if (state.sharpness > 78 || state.light < 60) flags.blur = false;
        } else if (state.sharpness < 66 && state.light > 72) {
          flags.blur = true;
        }

        const overall = overallOf(state.light, state.stability, state.composition, state.sharpness);

        const issues = [];
        if (flags.dark) issues.push({ key: 'dark', sev: state.light < 46 ? 2 : 1, score: state.light });
        if (flags.over) issues.push({ key: 'over', sev: state.light < 45 ? 2 : 1, score: state.light });
        if (flags.shake) issues.push({ key: 'shake', sev: state.stability < SHAKE_CRIT ? 2 : 1, score: state.stability });
        if (flags.framing) issues.push({ key: 'framing', sev: state.composition < 42 ? 2 : 1, score: state.composition });
        if (flags.blur) issues.push({ key: 'blur', sev: state.sharpness < 40 ? 2 : 1, score: state.sharpness });
        issues.sort((x, y) => (y.sev - x.sev) || (x.score - y.score));

        last = {
          raw,
          scores: {
            light: state.light, stability: state.stability,
            composition: state.composition, sharpness: state.sharpness, overall
          },
          flags: Object.assign({}, flags),
          issues,
          sensitivity: sens.id,
          shake: {
            shakingNow,
            sustainedMs: Math.round(shakeSustainedMs),
            holdMs: sens.holdMs,
            rawStability: rawStab,
            diff: raw.diff
          }
        };
        return last;
      }

      return {
        push, reset, setSensitivity,
        get sensitivity() { return sens.id; },
        get last() { return last; }
      };
    }

    return {
      AW, AH, clamp, boxFor, analyze, overallOf, createTracker,
      SENSITIVITY, SENS_KEYS, DEFAULT_SENS, stabilityScoreOf,
      SHAKE_WARN, SHAKE_RELEASE, SHAKE_CRIT, FRAME_MS
    };
  })();
  /* CORE-END */

  /* =====================================================================
     APP (촬영 탭)
     ===================================================================== */
  const $ = (id) => document.getElementById(id);

  const ANALYSIS_INTERVAL = 220; // ms → 약 4.5 FPS
  const CUE_COOLDOWN = 6000;
  const CUE_REPEAT_GAP = 14000;

  // 오디오 안내: 차임(기본 추천) / 음성 / 무음
  const AUDIO_MODES = ['chime', 'voice', 'silent'];
  const AUDIO_LABELS = { chime: '차임', voice: '음성', silent: '무음' };
  const AUDIO_HINTS = {
    chime: '부드러운 차임으로만 알려요. 목소리가 부담스러우면 추천해요.',
    voice: '차분하게 낮춘 목소리로 알려요.',
    silent: '소리 없이 화면으로만 알려요.'
  };
  // 부드러운 저음~중음 사인파 차임 (주파수 Hz, 시작 지연 s, 전체 길이 s) · 외부 파일 0
  const CHIME_NOTES = {
    confirm: [[523.25, 0, 0.44]],
    warn: [[392, 0, 0.50], [330, 0.16, 0.62]],
    bad: [[294, 0, 0.56], [247, 0.18, 0.70]],
    goal: [[523.25, 0, 0.44], [659.25, 0.15, 0.48], [783.99, 0.30, 0.72]],
    thirty: [[523.25, 0, 0.42], [392, 0.18, 0.62]]
  };

  const ALERTS = {
    dark: {
      title: '조명 어두움',
      warn: '조명이 어두워요. 불을 더 켜 주세요',
      crit: '조명이 너무 어두워요. 밝은 곳으로 옮기거나 불을 켜 주세요'
    },
    over: {
      title: '역광·과다노출',
      warn: '역광·과다노출 주의 — 밝은 곳을 등지고 계세요',
      crit: '역광·과다노출 주의 — 밝은 곳을 등지고 계세요'
    },
    shake: {
      title: '흔들림',
      warn: '너무 빠르게 움직였어요. 천천히!',
      crit: '흔들림이 커요. 두 손으로 고정하고 천천히 움직이세요'
    },
    framing: {
      title: '손·작업 영역 이탈',
      warn: '고개를 숙여 작업물을 가운데 프레임 안에 담아 주세요',
      crit: '작업물이 프레임 밖으로 나갔어요. 고개를 숙여 주세요'
    },
    blur: {
      title: '초점 흐림',
      warn: '초점이 흐려요. 잠시 멈춰 주세요',
      crit: '초점이 많이 흐려요. 카메라를 고정하고 잠시 멈춰 주세요'
    }
  };
  const ALERT_KEYS = Object.keys(ALERTS);

  const TIPS = {
    light: '조명은 손 쪽에서 비추게 하고, 창문을 등지면 역광이 돼요.',
    stability: '휴대폰을 두 손으로 잡고 팔꿈치를 몸에 붙이면 흔들림이 줄어요.',
    composition: '고개를 살짝 숙여 작업물이 가운데 프레임 안에 오게 해 주세요.',
    sharpness: '초점이 잡힌 뒤에는 카메라를 멈추고 천천히 움직여 주세요.'
  };

  const DEMO_SCENES = [
    { id: 'good', label: '좋은 예', dur: 6500 },
    { id: 'dark', label: '어두운 조명', dur: 6500 },
    { id: 'over', label: '역광·과다노출', dur: 6000 },
    { id: 'good', label: '좋은 예', dur: 4500 },
    { id: 'shake', label: '흔들림', dur: 6500 },
    { id: 'framing', label: '손이 화면 밖으로', dur: 7000 },
    { id: 'good', label: '좋은 예', dur: 4500 },
    { id: 'blur', label: '초점 흐림', dur: 6500 }
  ];
  const DEMO_TOTAL = DEMO_SCENES.reduce((s, x) => s + x.dur, 0);

  const GOALS = [5, 10, 15, 20];

  const state = {
    screen: 'ready',     // 'ready' | 'stage'
    mode: null,          // 'live' | 'demo' | null
    session: 'idle',     // 'idle' | 'ready' | 'recording'
    goalMin: 15,
    goal: 15 * 60,
    sensitivity: 'housework', // 'housework' | 'precise'
    audioMode: 'chime',  // 'chime' | 'voice' | 'silent'
    facing: 'environment',
    stream: null,
    opening: false,
    tracker: CoachCore.createTracker(),
    stats: null,
    startedAt: 0,
    elapsedMs: 0,
    timerTimer: 0,
    analysisTimer: 0,
    demoRaf: 0,
    demoStart: 0,
    demoSceneIdx: -1,
    wakeLock: null,
    cueLastAt: -99999,
    cueLastSig: '',
    cueStats: { chimes: 0, speaks: 0 },
    goalNotified: false,
    thirtyNotified: false,
    mission: { id: '', name: '설거지', payout: 2500 }
  };

  const hooks = { onSaveReport: null, onGoalChange: null, onStageChange: null };

  const analysisCanvas = document.createElement('canvas');
  analysisCanvas.width = CoachCore.AW;
  analysisCanvas.height = CoachCore.AH;
  const analysisCtx = analysisCanvas.getContext('2d', { willReadFrequently: true });

  // 한국어 보이스 중 가장 자연스러운 음색을 우선 선택
  const KO_VOICE_PRIORITY = [
    ['natural', 100], ['neural', 95], ['premium', 90], ['online', 60],
    ['google', 50], ['한국의', 45], ['yuna', 40], ['sunhi', 36],
    ['sora', 30], ['injoon', 20]
  ];
  function pickKoVoice(voices) {
    const list = (voices || []).filter((v) => v && /^ko([-_]|$)/i.test(v.lang || ''));
    if (!list.length) return null;
    let best = null, bestScore = -1;
    for (const v of list) {
      const name = String(v.name || '').toLowerCase();
      let score = 0;
      for (const pair of KO_VOICE_PRIORITY) { if (name.indexOf(pair[0]) !== -1) score += pair[1]; }
      if (v.localService === false) score += 4;
      if (score > bestScore) { bestScore = score; best = v; }
    }
    return best;
  }
  let koVoice = null;
  function pickVoice() {
    if (!('speechSynthesis' in window)) return;
    try { koVoice = pickKoVoice(window.speechSynthesis.getVoices() || []); } catch (e) { koVoice = null; }
  }
  if ('speechSynthesis' in window) {
    pickVoice();
    try { window.speechSynthesis.addEventListener('voiceschanged', pickVoice); } catch (e) {}
  }

  /* ---------- helpers ---------- */
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }
  function fmtWon(n) { return Number(n || 0).toLocaleString('ko-KR') + '원'; }
  function nowElapsed() {
    return state.session === 'recording' ? Math.max(0, performance.now() - state.startedAt) : 0;
  }
  function savePref(key, value) {
    try { localStorage.setItem('sonil-coach:' + key, value); } catch (e) {}
  }
  function loadPref(key) {
    try { return localStorage.getItem('sonil-coach:' + key); } catch (e) { return null; }
  }
  function syncDatasets() {
    const stage = $('stage');
    if (stage) stage.dataset.session = state.session;
  }
  function stageIsPortrait() {
    const s = $('stage');
    return (s.clientHeight || window.innerHeight) >= (s.clientWidth || window.innerWidth);
  }
  function showError(msg) {
    const el = $('homeError');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
  }
  function hideError() {
    const el = $('homeError');
    if (!el) return;
    el.classList.remove('show');
    el.textContent = '';
  }

  /* ---------- mission context ---------- */
  function updateMissionUI() {
    const name = state.mission.name || '자유 촬영';
    const sm = $('stageMission');
    if (sm) sm.textContent = name;
    const rm = $('rMission');
    if (rm) rm.textContent = name + ' · 목표 ' + fmtTime(state.goal);
    const re = $('rEarn');
    if (re) re.textContent = fmtWon(state.mission.payout);
  }
  function setMission(ctx) {
    if (!ctx) return;
    state.mission = {
      id: ctx.id || '',
      name: ctx.name || '자유 촬영',
      payout: Number(ctx.payout) || 0
    };
    updateMissionUI();
  }

  /* ---------- goal & prefs ---------- */
  function applyGoalUI() {
    document.querySelectorAll('.goal-chip').forEach((b) => {
      b.setAttribute('aria-pressed', String(Number(b.dataset.goal) === state.goalMin));
    });
    const gt = $('goalTime');
    if (gt) gt.textContent = '/ ' + fmtTime(state.goal);
    const rg = $('rGoal');
    if (rg) rg.textContent = fmtTime(state.goal);
    updateMissionUI();
  }
  function setGoal(min, opts) {
    if (!GOALS.includes(min)) return;
    if (state.goalMin === min) { applyGoalUI(); return; }
    state.goalMin = min;
    state.goal = min * 60;
    state.goalNotified = false;
    state.thirtyNotified = false;
    applyGoalUI();
    savePref('goal', String(min));
    updateTimerUI();
    if (!(opts && opts.fromApp) && typeof hooks.onGoalChange === 'function') hooks.onGoalChange(min);
  }
  /* ---------- audio mode (차임 / 음성 / 무음) ---------- */
  function applyAudioUI() {
    const mode = state.audioMode;
    const label = AUDIO_LABELS[mode] || AUDIO_LABELS.chime;
    document.querySelectorAll('[data-audio]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.audio === mode));
    });
    const btn = $('btnAudio');
    if (btn) {
      const next = AUDIO_MODES[(AUDIO_MODES.indexOf(mode) + 1) % AUDIO_MODES.length];
      btn.dataset.mode = mode;
      btn.setAttribute('aria-label', '오디오 안내 전환: ' + label + ' (누르면 ' + AUDIO_LABELS[next] + ')');
    }
    const st = $('audioState');
    if (st) st.textContent = label;
    const hint = $('homeAudioHint');
    if (hint) hint.textContent = AUDIO_HINTS[mode] || AUDIO_HINTS.chime;
    const rAudio = $('rAudio');
    if (rAudio) rAudio.textContent = label;
    const app = $('app');
    if (app) app.dataset.audio = mode;
  }
  function setAudioMode(mode, opts) {
    if (AUDIO_MODES.indexOf(mode) === -1 || state.audioMode === mode) return;
    state.audioMode = mode;
    if (mode !== 'voice' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
    applyAudioUI();
    savePref('audio', mode);
    if (!(opts && opts.silent)) {
      primeAudio();
      if (mode === 'chime') playChime('confirm');
      else if (mode === 'voice') speakText('오디오 안내를 음성으로 바꿨어요. 차분하게 알려 드릴게요.', true);
    }
  }
  function cycleAudio() {
    const next = AUDIO_MODES[(AUDIO_MODES.indexOf(state.audioMode) + 1) % AUDIO_MODES.length];
    setAudioMode(next);
  }

  /* ---------- shake sensitivity mode ---------- */
  function applySensUI() {
    const s = CoachCore.SENSITIVITY[state.sensitivity] || CoachCore.SENSITIVITY[CoachCore.DEFAULT_SENS];
    const precise = s.id === 'precise';
    document.querySelectorAll('.mode-chip').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.sens === s.id));
    });
    const btn = $('btnSens');
    if (btn) {
      btn.setAttribute('aria-pressed', String(precise));
      btn.setAttribute('aria-label', '흔들림 감도 전환: ' + s.label + (precise ? ' (누르면 집안일 기본)' : ' (누르면 꼼꼼 모드)'));
    }
    const st = $('sensState');
    if (st) st.textContent = precise ? '꼼꼼' : '집안일';
    const hint = $('homeModeHint');
    if (hint) hint.textContent = s.note;
    const app = $('app');
    if (app) app.dataset.sensitivity = s.id;
  }
  function toggleSensitivity() {
    setSensitivity(state.sensitivity === 'housework' ? 'precise' : 'housework');
  }
  function setSensitivity(id, opts) {
    if (!CoachCore.SENSITIVITY[id] || state.sensitivity === id) return;
    state.sensitivity = id;
    state.tracker.setSensitivity(id);
    applySensUI();
    savePref('sensitivity', id);
    if (state.screen === 'stage' && !(opts && opts.silent)) {
      announce((id === 'precise' ? '꼼꼼 모드로' : '집안일 기본으로') + ' 바꿨어요.');
    }
  }

  /* ---------- audio cues: soft Web Audio chime / calm TTS ---------- */
  let audioCtx = null;
  function getAudioCtx() {
    if (audioCtx) return audioCtx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { audioCtx = new AC(); } catch (e) { audioCtx = null; }
    return audioCtx;
  }
  function primeAudio() {
    const ctx = getAudioCtx();
    if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
  }
  function playChime(kind) {
    const notes = CHIME_NOTES[kind] || CHIME_NOTES.confirm;
    const ctx = getAudioCtx();
    if (!ctx) return false;
    try { if (ctx.state === 'suspended') ctx.resume(); } catch (e) {}
    try {
      const t0 = ctx.currentTime + 0.02;
      const master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(ctx.destination);
      for (const note of notes) {
        const freq = note[0], delay = note[1], dur = note[2];
        const start = t0 + delay;
        const peak = 0.14;
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, start);
        env.gain.exponentialRampToValueAtTime(peak, start + 0.025);      // fade-in 25ms
        const holdEnd = Math.max(start + 0.04, start + dur - 0.38);
        env.gain.setValueAtTime(peak, holdEnd);
        env.gain.exponentialRampToValueAtTime(0.0001, start + dur);      // fade-out 380ms
        env.connect(master);
        const o1 = ctx.createOscillator();
        o1.type = 'sine';
        o1.frequency.setValueAtTime(freq, start);
        o1.connect(env);
        // glass / marimba body: soft octave partial that melts away quickly
        const o2 = ctx.createOscillator();
        const g2 = ctx.createGain();
        o2.type = 'sine';
        o2.frequency.setValueAtTime(freq * 2, start);
        g2.gain.setValueAtTime(0.16, start);
        g2.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
        o2.connect(g2); g2.connect(env);
        o1.start(start); o2.start(start);
        o1.stop(start + dur + 0.04); o2.stop(start + 0.2);
      }
      state.cueStats.chimes++;
      return true;
    } catch (e) { return false; }
  }
  function speakText(text, interrupt) {
    if (!('speechSynthesis' in window)) return false;
    try {
      if (interrupt !== false) window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR';
      u.rate = 0.93;
      u.pitch = 0.88;
      u.volume = 0.72;
      if (koVoice) u.voice = koVoice;
      window.speechSynthesis.speak(u);
      state.cueStats.speaks++;
      return true;
    } catch (e) { return false; }
  }
  // 경고·시간 안내를 현재 오디오 모드로 전달 (무음이면 아무것도 하지 않음)
  function emitCue(kind, text, force) {
    if (state.audioMode === 'silent') return false;
    const now = performance.now();
    if (!force && now - state.cueLastAt < CUE_COOLDOWN) return false;
    state.cueLastAt = now;
    if (state.audioMode === 'chime') return playChime(kind);
    return speakText(text, true);
  }
  // 모드 변경 같은 짧은 안내 (경고 쿨다운에는 영향 없음)
  function announce(text) {
    if (state.audioMode === 'silent') return;
    primeAudio();
    if (state.audioMode === 'chime') playChime('confirm');
    else speakText(text, true);
  }

  /* ---------- wake lock ---------- */
  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator && navigator.wakeLock) {
        state.wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch (e) { state.wakeLock = null; }
  }
  function releaseWakeLock() {
    try { if (state.wakeLock) state.wakeLock.release(); } catch (e) {}
    state.wakeLock = null;
  }

  /* ---------- camera ---------- */
  function stopStream() {
    if (state.stream) {
      try { state.stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
    }
    state.stream = null;
    try { $('cam').srcObject = null; } catch (e) {}
  }

  async function openCamera(facing) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const hint = (typeof isSecureContext !== 'undefined' && !isSecureContext)
        ? ' 주소가 https 또는 localhost일 때만 카메라를 열 수 있어요.' : '';
      showError('이 환경에서는 카메라를 열 수 없어요.' + hint + ' 아래 "데모 시뮬레이션으로 체험"을 눌러 보세요.');
      return false;
    }
    stopStream();
    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }
        });
      } catch (e1) {
        if (e1 && (e1.name === 'OverconstrainedError' || e1.name === 'NotFoundError' || e1.name === 'TypeError')) {
          stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
        } else {
          throw e1;
        }
      }
      state.stream = stream;
      const cam = $('cam');
      cam.srcObject = stream;
      cam.classList.toggle('mirror', state.facing === 'user');
      await new Promise((resolve) => {
        if (cam.readyState >= 2) return resolve();
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        cam.onloadedmetadata = finish;
        setTimeout(finish, 1500);
      });
      try { await cam.play(); } catch (e) {}
      return true;
    } catch (err) {
      const name = err && err.name;
      let msg;
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        msg = '카메라 권한이 거부됐어요. 브라우저 주소창의 카메라 권한을 "허용"으로 바꾸고 다시 시도해 주세요.';
      } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        msg = '카메라를 찾지 못했어요. 이 기기에 카메라가 없거나 다른 앱이 쓰고 있을 수 있어요.';
      } else if (name === 'NotReadableError') {
        msg = '카메라가 다른 앱에서 사용 중이에요. 카메라 앱을 닫고 다시 시도해 주세요.';
      } else if (typeof isSecureContext !== 'undefined' && !isSecureContext) {
        msg = '주소가 https 또는 localhost가 아니라서 카메라를 열 수 없어요.';
      } else {
        msg = '카메라를 열지 못했어요.';
      }
      showError(msg + ' Pickle 앱 안이라면 카메라가 막혀 있을 수 있어요. 아래 "데모 시뮬레이션으로 체험"으로도 써 볼 수 있고, 실제 카메라는 휴대폰 브라우저에서 https 주소로 열어 주세요.');
      return false;
    }
  }

  async function startLive() {
    if (state.opening) return;
    state.opening = true;
    hideError();
    $('btnStartCam').disabled = true;
    $('btnStartCamLabel').textContent = '카메라 여는 중…';
    const ok = await openCamera(state.facing);
    state.opening = false;
    $('btnStartCam').disabled = false;
    $('btnStartCamLabel').textContent = '카메라로 촬영 시작';
    if (!ok) return;
    enterStage('live');
  }

  function startDemo() {
    hideError();
    enterStage('demo');
  }

  async function switchCamera() {
    if (state.mode !== 'live') return;
    if (state.session === 'recording') {
      setBanner('warn', '촬영 중에는 카메라를 바꿀 수 없어요.');
      return;
    }
    const next = state.facing === 'environment' ? 'user' : 'environment';
    const ok = await openCamera(next);
    if (ok) {
      state.facing = next;
      state.tracker.reset();
    } else {
      const back = await openCamera(state.facing);
      if (back) state.tracker.reset();
      else goReady();
    }
  }

  /* ---------- stage / session lifecycle ---------- */
  function enterStage(mode) {
    state.screen = 'stage';
    state.mode = mode;
    state.session = 'ready';
    state.elapsedMs = 0;

    $('stage').hidden = false;
    $('cam').hidden = mode !== 'live';
    $('demoCanvas').hidden = mode !== 'demo';
    $('btnSwitchCam').hidden = mode !== 'live';
    $('modeChip').textContent = mode === 'demo' ? '데모' : 'LIVE';
    $('modeChip').className = 'chip ' + (mode === 'demo' ? 'chip-demo' : 'chip-live');

    hideReport();
    resetSessionStats();
    state.tracker.reset();
    syncDatasets();
    if (typeof hooks.onStageChange === 'function') hooks.onStageChange(true);

    $('scoreNum').textContent = '--';
    $('scoreNum').style.color = '';
    $('statusBadge').textContent = '점검 중';
    $('statusBadge').className = 'badge idle';
    resetGauges();
    $('guideBox').classList.remove('warn', 'bad');
    setBanner('good', mode === 'demo' ? '데모 시뮬레이션이 시작돼요. 잠시 후 상황이 바뀌어요.' : '작업물을 가운데 프레임 안에 두고 자세를 잡아 보세요.');
    setRecordBtn(false);

    resizeStage();
    updateGuideBox();
    requestAnimationFrame(() => { resizeStage(); updateGuideBox(); });
    updateTimerUI();
    updateMissionUI();
    startAnalysisLoop();

    if (mode === 'demo') {
      state.demoStart = performance.now();
      state.demoSceneIdx = -1;
      startDemoLoop();
      beginRecording(true);
    }
  }

  function beginRecording(auto) {
    state.session = 'recording';
    syncDatasets();
    resetSessionStats();
    state.elapsedMs = 0;
    state.startedAt = performance.now();
    state.goalNotified = false;
    state.thirtyNotified = false;
    state.cueLastSig = '';
    setRecordBtn(true);
    updateTimerUI();
    startTimerLoop();
    requestWakeLock();
    if (!auto) setBanner('good', '촬영을 시작했어요. 천천히 움직여 주세요.');
  }

  function endRecording() {
    if (state.session !== 'recording') return;
    const elapsed = nowElapsed();
    state.elapsedMs = elapsed;
    state.session = 'ready';
    stopTimerLoop();
    stopAnalysisLoop();
    stopDemoLoop();
    releaseWakeLock();
    if ('speechSynthesis' in window) { try { window.speechSynthesis.cancel(); } catch (e) {} }
    setRecordBtn(false);
    syncDatasets();
    updateTimerUI();
    showReport(elapsed);
  }

  function onRecordClick() {
    if (state.session === 'ready') beginRecording(false);
    else endRecording();
  }

  function handleBack() {
    if (state.session === 'recording') { endRecording(); return; }
    goReady();
  }

  // 촬영 화면을 닫고 촬영 탭(준비 화면)으로 돌아간다
  function goReady() {
    hideReport();
    stopAnalysisLoop();
    stopTimerLoop();
    stopDemoLoop();
    releaseWakeLock();
    if ('speechSynthesis' in window) { try { window.speechSynthesis.cancel(); } catch (e) {} }
    stopStream();

    state.screen = 'ready';
    state.mode = null;
    state.session = 'idle';
    state.elapsedMs = 0;
    $('stage').hidden = true;
    syncDatasets();
    $('stage').dataset.session = 'ready';
    $('scoreNum').textContent = '--';
    $('scoreNum').style.color = '';
    $('statusBadge').textContent = '대기';
    $('statusBadge').className = 'badge idle';
    resetGauges();
    hideError();
    updateTimerUI();
    if (typeof hooks.onStageChange === 'function') hooks.onStageChange(false);
  }

  function retryRecording() {
    hideReport();
    state.tracker.reset();
    resetSessionStats();
    state.elapsedMs = 0;
    state.session = 'ready';
    state.goalNotified = false;
    state.thirtyNotified = false;
    state.cueLastSig = '';
    $('scoreNum').textContent = '--';
    $('statusBadge').textContent = '점검 중';
    $('statusBadge').className = 'badge idle';
    resetGauges();
    $('guideBox').classList.remove('warn', 'bad');
    updateTimerUI();
    syncDatasets();

    if (state.mode === 'demo') {
      state.demoStart = performance.now();
      state.demoSceneIdx = -1;
      startAnalysisLoop();
      startDemoLoop();
      beginRecording(true);
      return;
    }
    // live
    if (!state.stream || !state.stream.active) {
      openCamera(state.facing).then((ok) => {
        if (ok) { startAnalysisLoop(); beginRecording(false); }
        else goReady();
      });
      return;
    }
    try { $('cam').play().catch(() => {}); } catch (e) {}
    startAnalysisLoop();
    beginRecording(false);
  }

  function isReportOpen() { return !$('reportOverlay').hidden; }
  function hideReport() { $('reportOverlay').hidden = true; }

  /* ---------- timer ---------- */
  function startTimerLoop() {
    stopTimerLoop();
    updateTimerUI();
    state.timerTimer = setInterval(updateTimerUI, 200);
  }
  function stopTimerLoop() {
    if (state.timerTimer) { clearInterval(state.timerTimer); state.timerTimer = 0; }
  }
  function updateTimerUI() {
    if (state.session === 'recording') state.elapsedMs = nowElapsed();
    const ms = state.elapsedMs || 0;
    const sec = Math.floor(ms / 1000);
    const tm = $('timer');
    if (!tm) return;
    tm.textContent = fmtTime(sec);
    const ratio = Math.min(1, sec / state.goal);
    $('timeProgressFill').style.width = (ratio * 100).toFixed(1) + '%';
    tm.classList.toggle('goal-done', sec >= state.goal);
  }

  /* ---------- analysis loop ---------- */
  function startAnalysisLoop() {
    stopAnalysisLoop();
    state.analysisTimer = setInterval(analysisTick, ANALYSIS_INTERVAL);
    analysisTick();
  }
  function stopAnalysisLoop() {
    if (state.analysisTimer) { clearInterval(state.analysisTimer); state.analysisTimer = 0; }
  }

  function getSource() {
    if (state.mode === 'demo') {
      const c = $('demoCanvas');
      if (!c || c.width < 2 || c.height < 2) return null;
      return c;
    }
    const v = $('cam');
    if (!v || v.readyState < 2 || !v.videoWidth || !v.videoHeight) return null;
    return v;
  }

  function analysisTick() {
    if (state.screen !== 'stage') return;
    const src = getSource();
    if (!src) return;
    let data;
    try {
      analysisCtx.drawImage(src, 0, 0, CoachCore.AW, CoachCore.AH);
      data = analysisCtx.getImageData(0, 0, CoachCore.AW, CoachCore.AH).data;
    } catch (e) { return; }
    const n = CoachCore.AW * CoachCore.AH;
    const gray = new Float32Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      gray[i] = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
    }
    const box = CoachCore.boxFor(stageIsPortrait());
    const res = state.tracker.push(gray, CoachCore.AW, CoachCore.AH, box, performance.now());
    renderAnalysis(res);
  }

  /* ---------- gauges / banner ---------- */
  const gaugeRefs = {};
  function initGaugeRefs() {
    gaugeRefs.light = { val: $('gLight'), fill: $('fLight'), box: $('gwLight') };
    gaugeRefs.stability = { val: $('gStab'), fill: $('fStab'), box: $('gwStability') };
    gaugeRefs.composition = { val: $('gComp'), fill: $('fComp'), box: $('gwComposition') };
    gaugeRefs.sharpness = { val: $('gSharp'), fill: $('fSharp'), box: $('gwSharpness') };
  }
  function resetGauges() {
    Object.keys(gaugeRefs).forEach((k) => {
      const g = gaugeRefs[k];
      g.val.textContent = '--';
      g.fill.style.width = '0%';
      g.box.classList.remove('warn', 'bad');
    });
  }
  function updateGauge(key, value) {
    const g = gaugeRefs[key];
    if (!g) return;
    const v = Math.round(CoachCore.clamp(value, 0, 100));
    g.val.textContent = String(v);
    g.fill.style.width = v + '%';
    const tone = v >= 68 ? 'good' : v >= 45 ? 'warn' : 'bad';
    g.box.classList.toggle('warn', tone === 'warn');
    g.box.classList.toggle('bad', tone === 'bad');
  }

  let bannerTone = '', bannerText = '';
  function setBanner(tone, text) {
    if (tone === bannerTone && text === bannerText) return;
    bannerTone = tone; bannerText = text;
    const b = $('banner');
    b.className = 'banner ' + tone;
    $('bannerText').textContent = text;
  }

  function renderAnalysis(res) {
    const sc = res.scores;
    const overall = Math.round(sc.overall);
    const tone = overall >= 76 ? 'good' : overall >= 50 ? 'warn' : 'bad';

    $('scoreNum').textContent = String(overall);
    $('scoreNum').style.color = '';
    const badge = $('statusBadge');
    badge.textContent = tone === 'good' ? '좋음' : tone === 'warn' ? '주의' : '반려 위험';
    badge.className = 'badge ' + tone;

    updateGauge('light', sc.light);
    updateGauge('stability', sc.stability);
    updateGauge('composition', sc.composition);
    updateGauge('sharpness', sc.sharpness);

    const gb = $('guideBox');
    const framingCrit = res.flags.framing && res.issues.some((i) => i.key === 'framing' && i.sev === 2);
    gb.classList.toggle('bad', framingCrit);
    gb.classList.toggle('warn', res.flags.framing && !framingCrit);

    updateCoaching(res);

    if (state.session === 'recording' && state.stats) accumulateStats(res);
  }

  function updateCoaching(res) {
    const issues = res.issues;
    const recording = state.session === 'recording';
    const elapsed = recording ? nowElapsed() : 0;

    let tone = 'good', text = '', alertKey = null, sev = 0;
    let timeCue = null;

    if (recording) {
      if (elapsed >= state.goal * 1000) timeCue = { key: 'goal', text: '목표 시간을 채웠어요! 지금 종료해도 좋아요.', tone: 'good' };
      else if (state.goal * 1000 - elapsed <= 30000) timeCue = { key: 'thirty', text: '30초 남았어요. 마무리해 주세요.', tone: 'good' };
    }

    if (issues.length) {
      const top = issues[0];
      alertKey = top.key; sev = top.sev;
      const a = ALERTS[top.key];
      text = top.sev === 2 ? a.crit : a.warn;
      tone = top.sev === 2 ? 'bad' : 'warn';
    } else if (timeCue) {
      alertKey = timeCue.key; text = timeCue.text; tone = timeCue.tone;
    } else if (recording) {
      text = res.scores.overall >= 76 ? '좋아요! 이대로 천천히 촬영하세요.' : '괜찮아요. 조금만 더 안정적으로 움직여 주세요.';
    } else {
      text = res.scores.overall >= 76 ? '구도가 좋아요. 촬영 시작을 눌러 주세요.' : '작업물을 가운데 프레임 안에 두고 자세를 잡아 보세요.';
    }

    setBanner(tone, text);

    // 오디오 안내: 경고와 시간 안내만, 6초 쿨다운 + 같은 경고 반복은 14초 간격
    if (alertKey && alertKey !== 'goal' && alertKey !== 'thirty') {
      const sig = alertKey + ':' + sev;
      const now = performance.now();
      if (state.audioMode !== 'silent' && now - state.cueLastAt >= CUE_COOLDOWN) {
        if (sig !== state.cueLastSig || now - state.cueLastAt >= CUE_REPEAT_GAP) {
          emitCue(tone, text, false);
          state.cueLastSig = sig;
        }
      }
    } else if (alertKey === 'goal') {
      if (!state.goalNotified) {
        state.goalNotified = true;
        emitCue('goal', '목표 시간을 채웠어요. 지금 종료해도 좋아요.', true);
      }
    } else if (alertKey === 'thirty') {
      if (!state.thirtyNotified) {
        state.thirtyNotified = true;
        emitCue('thirty', '30초 남았어요. 마무리해 주세요.', true);
      }
    } else {
      state.cueLastSig = '';
    }
  }

  /* ---------- stats ---------- */
  function resetSessionStats() {
    state.stats = {
      ticks: 0,
      sumOverall: 0, sumLight: 0, sumStability: 0, sumComp: 0, sumSharp: 0,
      episodes: {},   // key -> { count, ticks }
      epActive: {},   // key -> bool
      activeWarn: {}
    };
  }

  function accumulateStats(res) {
    const st = state.stats;
    if (!st) return;
    st.ticks++;
    st.sumOverall += res.scores.overall;
    st.sumLight += res.scores.light;
    st.sumStability += res.scores.stability;
    st.sumComp += res.scores.composition;
    st.sumSharp += res.scores.sharpness;

    const activeNow = {};
    for (const iss of res.issues) activeNow[iss.key] = true;

    for (const k of ALERT_KEYS) {
      if (activeNow[k]) {
        if (!st.episodes[k]) st.episodes[k] = { count: 0, ticks: 0 };
        if (!st.epActive[k]) { st.epActive[k] = true; st.episodes[k].count++; }
        st.episodes[k].ticks++;
      } else if (st.epActive[k]) {
        st.epActive[k] = false;
      }
    }
  }

  /* ---------- report ---------- */
  function buildReport(elapsedMs) {
    const st = state.stats || { ticks: 0, episodes: {} };
    const sens = CoachCore.SENSITIVITY[state.sensitivity] || CoachCore.SENSITIVITY[CoachCore.DEFAULT_SENS];
    const ticks = Math.max(1, st.ticks);
    const avg = {
      overall: st.ticks ? st.sumOverall / ticks : 0,
      light: st.ticks ? st.sumLight / ticks : 0,
      stability: st.ticks ? st.sumStability / ticks : 0,
      composition: st.ticks ? st.sumComp / ticks : 0,
      sharpness: st.ticks ? st.sumSharp / ticks : 0
    };
    const elapsedSec = elapsedMs / 1000;
    const goalSec = state.goal;
    const timeRatio = Math.min(1, elapsedSec / goalSec);
    const timeShort = elapsedSec < goalSec * 0.9;

    let verdict, tone, note;
    if (avg.overall < 55) {
      verdict = '반려 위험'; tone = 'bad';
      note = '지표가 낮아요. 아래 경고를 보고 다시 찍는 걸 추천해요.';
    } else if (avg.overall >= 78 && !timeShort) {
      verdict = '안전'; tone = 'good';
      note = '지금 그대로 제출해도 좋아요.';
    } else {
      verdict = '보완 권장'; tone = 'warn';
      note = timeShort && avg.overall >= 78
        ? '품질은 괜찮아요. 목표 시간을 채우면 더 안전해요.'
        : '조금만 더 다듬으면 안전해요.';
    }

    const warnings = ALERT_KEYS
      .filter((k) => st.episodes && st.episodes[k] && st.episodes[k].count > 0)
      .map((k) => {
        const e = st.episodes[k];
        return { key: k, title: ALERTS[k].title, count: e.count, ticks: e.ticks, ms: Math.round(e.ticks * ANALYSIS_INTERVAL) };
      })
      .sort((a, b) => (b.ticks - a.ticks) || (b.count - a.count))
      .slice(0, 3);

    return {
      avgOverall: Math.round(avg.overall),
      avgLight: Math.round(avg.light),
      avgStability: Math.round(avg.stability),
      avgComposition: Math.round(avg.composition),
      avgSharpness: Math.round(avg.sharpness),
      verdict, tone, note, timeShort, timeRatio,
      sensitivity: sens.id, sensitivityLabel: sens.label, sensitivityNote: sens.note,
      warnings,
      elapsedMs: Math.round(elapsedMs),
      goalSec, goalMin: state.goalMin, mode: state.mode,
      mission: { id: state.mission.id, name: state.mission.name, payout: state.mission.payout }
    };
  }

  function showReport(elapsedMs) {
    const r = buildReport(elapsedMs);

    $('rScore').textContent = String(r.avgOverall);
    $('rScore').style.color = '';
    const v = $('rVerdict');
    v.textContent = '통과 예상 · ' + r.verdict;
    v.className = 'verdict ' + r.tone;
    $('rNote').textContent = r.note;

    const rAudio = $('rAudio');
    if (rAudio) rAudio.textContent = AUDIO_LABELS[state.audioMode] || AUDIO_LABELS.chime;
    const rMode = $('rMode');
    if (rMode) {
      rMode.textContent = '';
      const lead = document.createElement('span');
      lead.textContent = '흔들림 감도 ·';
      const strong = document.createElement('b');
      strong.textContent = r.sensitivityLabel;
      const tail = document.createElement('span');
      tail.textContent = r.sensitivityNote;
      rMode.appendChild(lead); rMode.appendChild(strong); rMode.appendChild(tail);
    }

    updateMissionUI();

    $('rTime').textContent = fmtTime(Math.floor(elapsedMs / 1000));
    $('rGoal').textContent = fmtTime(state.goal);
    const fill = $('rTimeFill');
    fill.style.width = (r.timeRatio * 100).toFixed(1) + '%';
    fill.className = 'report-time-fill ' + (r.timeRatio >= 0.9 ? 'good' : r.timeRatio >= 0.5 ? 'warn' : 'bad');

    const metrics = [
      ['light', '조명', r.avgLight],
      ['stability', '흔들림', r.avgStability],
      ['composition', '구도', r.avgComposition],
      ['sharpness', '선명도', r.avgSharpness]
    ];
    $('rMetrics').innerHTML = metrics.map((m) => {
      const val = m[2];
      const t = val >= 70 ? 'good' : val >= 45 ? 'warn' : 'bad';
      return '<div class="r-metric">' +
        '<div class="r-metric-top"><span>' + m[1] + '</span><b>' + val + '</b></div>' +
        '<div class="r-track"><div class="r-fill ' + t + '" style="width:' + val + '%"></div></div>' +
        '</div>';
    }).join('');

    if (r.warnings.length) {
      $('rWarns').innerHTML = '<ol class="r-warns">' + r.warnings.map((w, i) => {
        const secText = (w.ms / 1000) < 10 ? (w.ms / 1000).toFixed(1) + '초' : Math.round(w.ms / 1000) + '초';
        return '<li><span class="rank">' + (i + 1) + '</span><div><b>' + ALERTS[w.key].warn + '</b>' +
          '<small>' + secText + ' · ' + w.count + '회</small></div></li>';
      }).join('') + '</ol>';
    } else {
      $('rWarns').innerHTML = '<p class="r-empty">큰 경고 없이 깔끔하게 촬영했어요.</p>';
    }

    const notes = [];
    if (elapsedMs / 1000 < state.goal) {
      const remain = Math.ceil(state.goal - elapsedMs / 1000);
      notes.push('목표 시간까지 ' + fmtTime(remain) + ' 남았어요.');
    }
    const worst = metrics.slice().sort((a, b) => a[2] - b[2])[0];
    if (worst[2] < 75 && TIPS[worst[0]]) notes.push('한 줄 팁 · ' + TIPS[worst[0]]);
    if (notes.length) {
      $('rNotes').innerHTML = notes.map((n) => '<li>' + n + '</li>').join('');
      $('rNotes').hidden = false;
    } else {
      $('rNotes').innerHTML = '';
      $('rNotes').hidden = true;
    }

    $('reportOverlay').hidden = false;
    try { $('btnSaveSub').focus({ preventScroll: true }); } catch (e) {}
  }

  // 리포트 → 제출함에 저장 (앱이 콜백으로 받아 localStorage에 등록)
  function saveReportToSubmissions() {
    const rep = buildReport(state.elapsedMs || nowElapsed());
    if (typeof hooks.onSaveReport === 'function') {
      try { hooks.onSaveReport(rep); } catch (e) {}
    }
    goReady();
  }

  /* ---------- demo simulation ---------- */
  function resizeStage() {
    updateGuideBox();
    if (state.mode !== 'demo') return;
    const cvs = $('demoCanvas');
    if (!cvs) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = cvs.clientWidth || window.innerWidth;
    const ch = cvs.clientHeight || window.innerHeight;
    const w = Math.max(2, Math.round(cw * dpr));
    const h = Math.max(2, Math.round(ch * dpr));
    if (cvs.width !== w || cvs.height !== h) { cvs.width = w; cvs.height = h; demoBackdrops.clear(); }
  }

  function updateGuideBox() {
    const boxEl = $('guideBox');
    const stage = $('stage');
    if (!boxEl || !stage || stage.hidden) return;
    const w = stage.clientWidth || window.innerWidth;
    const h = stage.clientHeight || window.innerHeight;
    const box = CoachCore.boxFor(h >= w);
    boxEl.style.left = (box.x0 * 100).toFixed(2) + '%';
    boxEl.style.top = (box.y0 * 100).toFixed(2) + '%';
    boxEl.style.width = ((box.x1 - box.x0) * 100).toFixed(2) + '%';
    boxEl.style.height = ((box.y1 - box.y0) * 100).toFixed(2) + '%';
  }

  /* ---------- demo simulation: minimal high-key studio still-life ---------- */
  const demoBackdrops = new Map();

  function bakeBackdrop(W, H, b) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d');
    const col = (r, g, bl, a) => 'rgba(' + Math.round(Math.min(255, r * b)) + ',' +
      Math.round(Math.min(255, g * b)) + ',' + Math.round(Math.min(255, bl * b)) + ',' +
      (a == null ? 1 : a) + ')';
    const horizon = H * 0.42;
    const tiny = Math.min(W, H) < 100;

    // warm greige studio wall
    const wall = x.createLinearGradient(0, 0, W * 0.3, horizon);
    wall.addColorStop(0, col(194, 189, 180));
    wall.addColorStop(1, col(152, 147, 139));
    x.fillStyle = wall;
    x.fillRect(0, 0, W, horizon + 1);

    // fluted plaster wall: soft vertical ribs across the backdrop
    if (!tiny) {
      const flN = 22;
      const fw = W / flN;
      for (let i = 0; i < flN; i++) {
        const fx0 = i * fw;
        const gBand = x.createLinearGradient(fx0, 0, fx0 + fw, 0);
        gBand.addColorStop(0, col(26, 22, 17, 0));
        gBand.addColorStop(0.40, col(255, 250, 240, 0.46));
        gBand.addColorStop(0.52, col(26, 22, 17, 0.46));
        gBand.addColorStop(1, col(26, 22, 17, 0));
        x.fillStyle = gBand;
        x.fillRect(fx0, 0, fw + 1, horizon);
      }
    }

    // soft key light from upper-left
    const glow = x.createRadialGradient(W * 0.30, H * 0.15, 0, W * 0.30, H * 0.15, Math.max(W, H) * 0.62);
    glow.addColorStop(0, col(255, 250, 240, 0.40));
    glow.addColorStop(0.55, col(255, 250, 240, 0.10));
    glow.addColorStop(1, col(255, 250, 240, 0));
    x.fillStyle = glow;
    x.fillRect(0, 0, W, H);

    // diagonal window light band (soft gobo)
    x.save();
    x.translate(W * 0.70, H * 0.16);
    x.rotate(-0.44);
    const band = x.createLinearGradient(-W * 0.44, 0, W * 0.44, 0);
    band.addColorStop(0, col(255, 252, 246, 0));
    band.addColorStop(0.5, col(255, 252, 246, 0.15));
    band.addColorStop(1, col(255, 252, 246, 0));
    x.fillStyle = band;
    x.fillRect(-W * 0.44, -H * 0.5, W * 0.88, H * 0.74);
    x.restore();

    // studio window light panes falling on the wall (soft but defined edges)
    if (!tiny) {
      x.save();
      x.translate(W * 0.66, H * 0.15);
      x.rotate(-0.28);
      const panes = [
        [-W * 0.30, -H * 0.13, W * 0.26, H * 0.11],
        [-W * 0.02, -H * 0.14, W * 0.26, H * 0.12],
        [-W * 0.30, H * 0.00, W * 0.26, H * 0.12],
        [-W * 0.02, -H * 0.00, W * 0.26, H * 0.13]
      ];
      for (const pn of panes) {
        x.fillStyle = col(255, 252, 246, 0.15);
        x.beginPath(); x.roundRect(pn[0], pn[1], pn[2], pn[3], Math.min(pn[2], pn[3]) * 0.06); x.fill();
        x.strokeStyle = col(255, 252, 246, 0.22);
        x.lineWidth = Math.max(1.5, W * 0.004);
        x.stroke();
      }
      x.restore();
    }

    // out-of-focus bokeh discs
    const bokeh = [
      [0.15, 0.13, 0.070, 0.18], [0.27, 0.085, 0.042, 0.24], [0.80, 0.12, 0.080, 0.18],
      [0.88, 0.23, 0.046, 0.15], [0.67, 0.065, 0.030, 0.20], [0.07, 0.27, 0.038, 0.13],
      [0.93, 0.35, 0.034, 0.11]
    ];
    for (const bk of bokeh) {
      const r = bk[2] * W * 1.7;
      const g = x.createRadialGradient(bk[0] * W, bk[1] * H, r * 0.15, bk[0] * W, bk[1] * H, r);
      g.addColorStop(0, col(255, 250, 238, bk[3]));
      g.addColorStop(0.72, col(255, 250, 238, bk[3] * 0.7));
      g.addColorStop(1, col(255, 250, 238, 0));
      x.fillStyle = g;
      x.beginPath(); x.arc(bk[0] * W, bk[1] * H, r, 0, Math.PI * 2); x.fill();
    }

    // matte stone table
    const table = x.createLinearGradient(0, horizon, 0, H);
    table.addColorStop(0, col(174, 168, 158));
    table.addColorStop(0.4, col(148, 142, 132));
    table.addColorStop(1, col(104, 99, 92));
    x.fillStyle = table;
    x.fillRect(0, horizon, W, H - horizon);

    // horizon seam: thin light edge + soft shadow
    const seamH = Math.max(10, H * 0.016);
    const seam = x.createLinearGradient(0, horizon - 2, 0, horizon + seamH);
    seam.addColorStop(0, col(255, 250, 240, 0));
    seam.addColorStop(0.22, col(255, 250, 240, 0.34));
    seam.addColorStop(0.38, col(38, 34, 28, 0.18));
    seam.addColorStop(1, col(38, 34, 28, 0));
    x.fillStyle = seam;
    x.fillRect(0, horizon - 2, W, seamH + 2);

    // fine linen weave on the table (subtle texture)
    if (!tiny) {
      x.save();
      x.strokeStyle = col(246, 241, 231, 0.55);
      x.lineWidth = Math.max(1, W * 0.0026);
      for (let yy = horizon + H * 0.03; yy < H; yy += H * 0.022) {
        x.beginPath(); x.moveTo(0, yy); x.lineTo(W, yy); x.stroke();
      }
      x.strokeStyle = col(28, 24, 18, 0.34);
      for (let xx = W * 0.014; xx < W; xx += W * 0.040) {
        x.beginPath(); x.moveTo(xx, horizon + 4); x.lineTo(xx, H); x.stroke();
      }
      x.restore();
    }

    // fine surface sheen lines on the table
    if (!tiny) {
      x.save();
      x.globalAlpha = 0.14;
      x.strokeStyle = col(245, 240, 232);
      x.lineWidth = Math.max(1, W * 0.002);
      for (let i = 0; i < 22; i++) {
        const yy = horizon + (H - horizon) * (0.055 + i * 0.042);
        x.beginPath();
        x.moveTo(0, yy);
        x.bezierCurveTo(W * 0.3, yy + H * 0.003, W * 0.7, yy - H * 0.003, W, yy + H * 0.002);
        x.stroke();
      }
      x.restore();
    }

    // static film grain (deterministic tile — does not change across frames)
    if (!tiny) {
      const gs = 96;
      const tile = document.createElement('canvas');
      tile.width = gs; tile.height = gs;
      const tg = tile.getContext('2d');
      const img = tg.createImageData(gs, gs);
      let seed = 20261224;
      for (let i = 0; i < gs * gs; i++) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        const v = (seed >> 8) & 255;
        img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v;
        img.data[i * 4 + 3] = 30;
      }
      tg.putImageData(img, 0, 0);
      x.save();
      x.globalAlpha = 0.5;
      x.fillStyle = x.createPattern(tile, 'repeat');
      x.fillRect(0, 0, W, H);
      x.restore();
    }

    // gentle vignette
    const vg = x.createRadialGradient(W / 2, H * 0.46, Math.min(W, H) * 0.34, W / 2, H * 0.5, Math.max(W, H) * 0.80);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.28)');
    x.fillStyle = vg;
    x.fillRect(0, 0, W, H);
    return c;
  }

  function getBackdrop(W, H, b) {
    const key = W + 'x' + H + '|' + b;
    let c = demoBackdrops.get(key);
    if (!c) {
      c = bakeBackdrop(W, H, b);
      if (demoBackdrops.size >= 8) demoBackdrops.clear();
      demoBackdrops.set(key, c);
    }
    return c;
  }

  function drawStillLife(ctx, W, H, t, sc, box, b) {
    const id = sc.id;
    const col = (r, g, bl, a) => 'rgba(' + Math.round(Math.min(255, r * b)) + ',' +
      Math.round(Math.min(255, g * b)) + ',' + Math.round(Math.min(255, bl * b)) + ',' +
      (a == null ? 1 : a) + ')';
    const tiny = Math.min(W, H) < 100;
    const fold = Math.sin(t * 1.4);

    let hxN = (box.x0 + box.x1) / 2;
    let hyN = box.y0 + (box.y1 - box.y0) * 0.44;
    let scale = 1;
    if (id === 'framing') {
      hxN = 0.19 + Math.sin(t * 3.4) * 0.07;
      hyN = 0.125 + Math.cos(t * 2.9) * 0.04;
      scale = 0.80;
    } else if (id === 'shake') {
      const fr = Math.floor(t * 60);
      hxN += Math.sin(t * 6.2) * 0.06 + (hash1(fr + 71) - 0.5) * 0.16;
      hyN += Math.cos(t * 5.4) * 0.05 + (hash1(fr + 79) - 0.5) * 0.10;
      scale = 1 + (hash1(fr + 83) - 0.5) * 0.18;
    } else if (id === 'good' || id === 'dark' || id === 'over' || id === 'blur') {
      hxN += Math.sin(t * 1.2) * 0.010;
      hyN += Math.cos(t * 1.05) * 0.006;
    }

    const bw = (box.x1 - box.x0) * W;
    const bh = (box.y1 - box.y0) * H;
    const cx = hxN * W, cy = hyN * H;
    const u = Math.min(bw, bh * 1.15) * scale;

    // soft contact shadow under the tray
    const shR = u * 0.58;
    ctx.save();
    ctx.translate(cx + u * 0.02, cy + u * 0.21);
    ctx.scale(1, 0.5);
    const sh = ctx.createRadialGradient(0, 0, shR * 0.18, 0, 0, shR);
    sh.addColorStop(0, 'rgba(22,18,14,0.36)');
    sh.addColorStop(0.55, 'rgba(22,18,14,0.16)');
    sh.addColorStop(1, 'rgba(22,18,14,0)');
    ctx.fillStyle = sh;
    ctx.beginPath(); ctx.arc(0, 0, shR, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // ribbed round placemat (ellipse)
    const rx = u * 0.50, ry = u * 0.215;
    ctx.save();
    ctx.translate(cx, cy + u * 0.09);
    const trayGrad = ctx.createLinearGradient(-rx, -ry, rx, ry);
    trayGrad.addColorStop(0, col(204, 195, 178));
    trayGrad.addColorStop(1, col(134, 126, 112));
    ctx.fillStyle = trayGrad;
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = col(242, 236, 224, 0.9);
    ctx.lineWidth = Math.max(1, u * 0.009);
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.save();
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.clip();
    if (!tiny) {
      const nRibs = 46;
      for (let i = 1; i < nRibs; i++) {
        const fx = -rx + (rx * 2) * (i / nRibs);
        ctx.strokeStyle = i % 2 === 0 ? col(40, 36, 30, 0.92) : col(250, 245, 235, 0.90);
        ctx.lineWidth = Math.max(1, u * 0.0055);
        ctx.beginPath();
        ctx.moveTo(fx, -ry);
        ctx.lineTo(fx, ry);
        ctx.stroke();
      }
      for (let j = 1; j <= 5; j++) {
        const fy = -ry + (ry * 2) * (j / 6);
        ctx.strokeStyle = col(36, 32, 27, 0.72);
        ctx.lineWidth = Math.max(1, u * 0.005);
        ctx.beginPath();
        ctx.moveTo(-rx, fy);
        ctx.lineTo(rx, fy);
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.restore();

    // ceramic bowl
    const r = u * 0.315;
    const bx = cx, by = cy - u * 0.03;
    const body = ctx.createRadialGradient(bx - r * 0.36, by - r * 0.42, r * 0.06, bx, by, r * 1.06);
    body.addColorStop(0, col(250, 247, 241));
    body.addColorStop(0.5, col(226, 221, 212));
    body.addColorStop(1, col(166, 160, 150));
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.ellipse(bx, by, r, r * 0.94, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = col(253, 251, 247, 0.95);
    ctx.lineWidth = Math.max(1.2, u * 0.010);
    ctx.beginPath(); ctx.ellipse(bx, by, r, r * 0.94, 0, 0, Math.PI * 2); ctx.stroke();

    // bowl inner well
    const well = ctx.createRadialGradient(bx + r * 0.18, by + r * 0.12, r * 0.05, bx, by + r * 0.02, r * 0.68);
    well.addColorStop(0, col(140, 133, 122));
    well.addColorStop(0.7, col(84, 78, 70));
    well.addColorStop(1, col(48, 44, 39));
    ctx.fillStyle = well;
    ctx.beginPath(); ctx.ellipse(bx, by + r * 0.02, r * 0.68, r * 0.62, 0, 0, Math.PI * 2); ctx.fill();
    // soft inner-wall reflection (soft ceramic sheen)
    ctx.strokeStyle = col(240, 236, 226, 0.30);
    ctx.lineWidth = Math.max(1, u * 0.014);
    ctx.beginPath(); ctx.ellipse(bx - r * 0.10, by + r * 0.02, r * 0.52, r * 0.46, 0, Math.PI * 1.02, Math.PI * 1.46); ctx.stroke();
    ctx.strokeStyle = col(238, 232, 221, 0.85);
    ctx.lineWidth = Math.max(1, u * 0.008);
    ctx.beginPath(); ctx.ellipse(bx, by + r * 0.02, r * 0.68, r * 0.62, 0, Math.PI * 0.98, Math.PI * 1.62); ctx.stroke();

    // fluted ceramic detail: fine radial grooves between well and rim
    if (!tiny) {
      const flutes = 26;
      for (let i = 0; i < flutes; i++) {
        const a = (i / flutes) * Math.PI * 2;
        const c0 = Math.cos(a), s0 = Math.sin(a);
        ctx.strokeStyle = i % 2 === 0 ? col(255, 252, 246, 0.72) : col(56, 51, 45, 0.68);
        ctx.lineWidth = Math.max(1, u * 0.0048);
        ctx.beginPath();
        ctx.moveTo(bx + c0 * r * 0.72, by + s0 * r * 0.66);
        ctx.lineTo(bx + c0 * r * 0.955, by + s0 * r * 0.90);
        ctx.stroke();
      }
    }

    // focus ring segments + fine gauge ticks around the bowl (camera AF feel)
    if (!tiny) {
      ctx.strokeStyle = col(255, 255, 255, 0.82);
      ctx.lineWidth = Math.max(1, u * 0.006);
      const fr = r * 1.09;
      for (let q = 0; q < 4; q++) {
        const a0 = q * Math.PI / 2 + 0.22 + fold * 0.004;
        ctx.beginPath();
        ctx.ellipse(bx, by, fr, fr * 0.94, 0, a0, a0 + 0.44);
        ctx.stroke();
      }
      ctx.strokeStyle = col(255, 255, 255, 0.68);
      ctx.lineWidth = Math.max(1, u * 0.0045);
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const c0 = Math.cos(a), s0 = Math.sin(a);
        ctx.beginPath();
        ctx.moveTo(bx + c0 * r * 1.01, by + s0 * r * 0.94 * 1.01);
        ctx.lineTo(bx + c0 * r * 1.055, by + s0 * r * 0.94 * 1.055);
        ctx.stroke();
      }
    }

    // slim matte spoon resting to the right
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.44);
    ctx.strokeStyle = col(52, 49, 44);
    ctx.lineWidth = Math.max(1.5, u * 0.016);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(u * 0.25, u * 0.135);
    ctx.lineTo(u * 0.475, u * 0.135);
    ctx.stroke();
    ctx.fillStyle = col(62, 59, 53);
    ctx.beginPath(); ctx.ellipse(u * 0.505, u * 0.135, u * 0.052, u * 0.034, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = col(214, 208, 196, 0.62);
    ctx.lineWidth = Math.max(1, u * 0.0055);
    ctx.beginPath();
    ctx.moveTo(u * 0.26, u * 0.130);
    ctx.lineTo(u * 0.455, u * 0.130);
    ctx.moveTo(u * 0.478, u * 0.123);
    ctx.lineTo(u * 0.528, u * 0.126);
    ctx.stroke();
    ctx.restore();
  }

  const triWave = (t, period) => { const u = t / period; return 4 * Math.abs(u - Math.floor(u + 0.5)) - 1; };
  const hash1 = (n) => {
    let x = (Math.floor(n) | 0) * 374761393 + 668265263;
    x = Math.imul(x ^ (x >>> 13), 1274126177);
    x = x ^ (x >>> 16);
    return ((x >>> 0) % 1000000) / 1000000;
  };

  function drawShakePass(ctx, base, W, H, t, sc, box, b, jx, jy, rot, zoom) {
    ctx.save();
    ctx.translate(W / 2 + jx, H / 2 + jy);
    ctx.rotate(rot);
    ctx.scale(zoom, zoom);
    ctx.translate(-W / 2, -H / 2);
    ctx.drawImage(base, -W * 0.60, -H * 0.48, W * 2.20, H * 1.96);
    drawStillLife(ctx, W, H, t, sc, box, b);
    ctx.restore();
  }

  function drawDemoScene(ctx, W, H, t, sc, box, portrait) {
    const id = sc.id;
    let b = 1, white = 0, jx = 0, jy = 0;

    if (id === 'dark') b = 0.20;
    else if (id === 'over') { b = 1.30; white = 0.60; }
    let shRot = 0, shZoom = 1, shFlick = 0;
    if (id === 'shake') {
      // 손떨림 느낌의 빠른 진동 + 매 프레임 미세한 랜덤 요동 (분석 샘플링 간격과 무관하게 항상 크게 흔들림)
      const fr = Math.floor(t * 60);
      const r1 = hash1(fr + 1), r2 = hash1(fr + 7), r3 = hash1(fr + 13), r4 = hash1(fr + 21), r5 = hash1(fr + 33);
      jx = (triWave(t, 0.36) * 0.45 + (r1 * 2 - 1) * 0.55) * W * 0.40;
      jy = (triWave(t, 0.41) * 0.45 + (r2 * 2 - 1) * 0.55) * H * 0.26;
      shRot = (triWave(t, 0.44) * 0.45 + (r3 * 2 - 1) * 0.55) * 0.12;
      shZoom = 1 + (triWave(t, 0.52) * 0.45 + (r4 * 2 - 1) * 0.55) * 0.11;
      shFlick = r5 * 2 - 1;
    }

    const base = getBackdrop(W, H, b);

    if (id === 'shake') {
      drawShakePass(ctx, base, W, H, t, sc, box, b, jx, jy, shRot, shZoom);
      // 흔들릴 때 카메라 자동노출이 흔들리는 느낌의 미세한 밝기 요동
      if (shFlick >= 0) ctx.fillStyle = 'rgba(255,250,244,' + (0.12 * shFlick).toFixed(3) + ')';
      else ctx.fillStyle = 'rgba(12,10,8,' + (0.13 * -shFlick).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    } else {
      ctx.save();
      ctx.drawImage(base, 0, 0, W, H);
      drawStillLife(ctx, W, H, t, sc, box, b);
      ctx.restore();
    }

    if (white > 0) {
      ctx.fillStyle = 'rgba(255,255,255,' + white + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  function startDemoLoop() {
    stopDemoLoop();
    const cvs = $('demoCanvas');
    const ctx = cvs.getContext('2d');
    const lowCvs = document.createElement('canvas');
    const lowCtx = lowCvs.getContext('2d');

    function frame(now) {
      if (state.screen !== 'stage' || state.mode !== 'demo') return;
      const elapsed = Math.max(0, now - state.demoStart);
      const t = elapsed / 1000;

      let tt = elapsed % DEMO_TOTAL;
      let idx = 0;
      for (let i = 0; i < DEMO_SCENES.length; i++) {
        if (tt < DEMO_SCENES[i].dur) { idx = i; break; }
        tt -= DEMO_SCENES[i].dur;
      }
      const sc = DEMO_SCENES[idx];
      if (idx !== state.demoSceneIdx) {
        state.demoSceneIdx = idx;
        $('modeChip').textContent = '데모 · ' + sc.label;
      }

      const W = cvs.width, H = cvs.height;
      if (W >= 2 && H >= 2) {
        const portrait = (cvs.clientHeight || window.innerHeight) >= (cvs.clientWidth || window.innerWidth);
        const box = CoachCore.boxFor(portrait);
        if (sc.id === 'blur') {
          const tw = Math.max(14, Math.round(W / 15));
          const th = Math.max(14, Math.round(H / 15));
          if (lowCvs.width !== tw || lowCvs.height !== th) { lowCvs.width = tw; lowCvs.height = th; }
          drawDemoScene(lowCtx, tw, th, t, sc, box, portrait);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(lowCvs, 0, 0, tw, th, 0, 0, W, H);
        } else {
          drawDemoScene(ctx, W, H, t, sc, box, portrait);
        }
      }
      state.demoRaf = requestAnimationFrame(frame);
    }
    state.demoRaf = requestAnimationFrame(frame);
  }
  function stopDemoLoop() {
    if (state.demoRaf) cancelAnimationFrame(state.demoRaf);
    state.demoRaf = 0;
  }

  /* ---------- record button ---------- */
  function setRecordBtn(rec) {
    $('recordLabel').textContent = rec ? '촬영 종료' : '촬영 시작';
    $('btnRecord').classList.toggle('is-rec', rec);
    $('btnRecord').setAttribute('aria-label', rec ? '촬영 종료' : '촬영 시작');
  }

  /* ---------- init ---------- */
  function init(options) {
    if (options) {
      if (typeof options.onSaveReport === 'function') hooks.onSaveReport = options.onSaveReport;
      if (typeof options.onGoalChange === 'function') hooks.onGoalChange = options.onGoalChange;
      if (typeof options.onStageChange === 'function') hooks.onStageChange = options.onStageChange;
    }
    initGaugeRefs();

    const savedGoal = Number(loadPref('goal'));
    if (GOALS.includes(savedGoal)) { state.goalMin = savedGoal; state.goal = savedGoal * 60; }
    const savedAudio = loadPref('audio');
    if (AUDIO_MODES.indexOf(savedAudio) !== -1) state.audioMode = savedAudio;
    else if (loadPref('tts') === '0') state.audioMode = 'silent'; // 기존 ON/OFF 설정 이전
    const savedSens = loadPref('sensitivity');
    if (CoachCore.SENSITIVITY[savedSens]) {
      state.sensitivity = savedSens;
      state.tracker.setSensitivity(savedSens);
    }
    applyGoalUI();
    applyAudioUI();
    applySensUI();

    document.querySelectorAll('.goal-chip').forEach((b) => {
      b.addEventListener('click', () => setGoal(Number(b.dataset.goal)));
    });
    document.querySelectorAll('.mode-chip').forEach((b) => {
      b.addEventListener('click', () => setSensitivity(b.dataset.sens));
    });
    document.querySelectorAll('[data-audio]').forEach((b) => {
      b.addEventListener('click', () => setAudioMode(b.dataset.audio));
    });
    $('btnStartCam').addEventListener('click', startLive);
    $('btnStartDemo').addEventListener('click', startDemo);
    $('btnBack').addEventListener('click', handleBack);
    $('btnSwitchCam').addEventListener('click', switchCamera);
    $('btnSens').addEventListener('click', toggleSensitivity);
    $('btnAudio').addEventListener('click', cycleAudio);
    $('btnRecord').addEventListener('click', onRecordClick);
    $('btnRetry').addEventListener('click', retryRecording);
    $('btnGoHome').addEventListener('click', goReady);
    $('btnSaveSub').addEventListener('click', saveReportToSubmissions);
    // 사용자 제스처 시점에 Web Audio를 깨워 둔다 (자동 재생 정책 대응)
    ['btnStartCam', 'btnStartDemo', 'btnRecord', 'btnAudio', 'btnSens'].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener('click', primeAudio, true);
    });

    window.addEventListener('resize', () => { resizeStage(); });
    window.addEventListener('orientationchange', () => {
      setTimeout(() => { resizeStage(); updateGuideBox(); }, 150);
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.session === 'recording') requestWakeLock();
    });

    syncDatasets();
    updateMissionUI();
  }

  /* ---------- debug / QA hook ---------- */
  window.SonilCoach = {
    core: CoachCore,
    state: state,
    alerts: ALERTS,
    audioModes: AUDIO_MODES,
    chimeNotes: CHIME_NOTES,
    init: init,
    get sensitivity() { return state.sensitivity; },
    setSensitivity(id, opts) { setSensitivity(id, opts); return state.sensitivity; },
    get audio() { return state.audioMode; },
    setAudio(mode, opts) { setAudioMode(mode, opts); return state.audioMode; },
    cycleAudio() { cycleAudio(); return state.audioMode; },
    get goalMin() { return state.goalMin; },
    get goal() { return state.goal; },
    setGoal(min, opts) { setGoal(min, opts); return state.goalMin; },
    setMission(ctx) { setMission(ctx); return Object.assign({}, state.mission); },
    get mission() { return Object.assign({}, state.mission); },
    playChime(kind) { return playChime(kind); },
    pickKoVoice: pickKoVoice,
    get cueStats() { return Object.assign({}, state.cueStats); },
    isStageOpen() { return state.screen === 'stage'; },
    isReportOpen: isReportOpen,
    jumpDemo(id) {
      const i = DEMO_SCENES.findIndex((s) => s.id === id);
      if (i < 0) return false;
      let cum = 0;
      for (let k = 0; k < i; k++) cum += DEMO_SCENES[k].dur;
      state.demoStart = performance.now() - cum;
      state.demoSceneIdx = -1;
      return true;
    },
    get report() { return buildReport(state.elapsedMs); },
    saveReportToSubmissions: saveReportToSubmissions
  };
})();
