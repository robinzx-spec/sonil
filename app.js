/* SONIL · 손일 — language toggle, mailto builder, menu, copy */
(function () {
  'use strict';

  var EMAIL = 'limuijin12@gmail.com';
  var STORAGE_KEY = 'sonil-lang';

  var META = {
    ko: {
      title: '손일(SONIL) — 1인칭(POV) 작업 영상 수집 | AI·로봇 팀을 위한 파일럿',
      desc: '손일(SONIL)은 서울 기반의 초기 1인칭(POV) 영상 수집 팀입니다. 가정 내 일상 작업과 사전 허락을 받은 상업 현장을 개인정보를 최소화해 촬영하고, AI·로봇 팀과 파일럿을 협의합니다.'
    },
    en: {
      title: 'SONIL — First-person (POV) video collection for AI & robotics teams',
      desc: 'SONIL is an early-stage POV video collection team based in Seoul, South Korea, recording everyday household tasks and permitted commercial scenes for AI and robotics pilots.'
    }
  };

  var TEMPLATES = {
    pilot: {
      ko: {
        subject: '파일럿 문의 — [회사/팀명]',
        body: [
          '안녕하세요, 손일(SONIL) 팀.',
          '아래 요청서로 파일럿을 문의드립니다.',
          '',
          '· 회사/팀:',
          '· 작업 내용:',
          '· 영상 규격(해상도·길이·편수):',
          '· 검수 기준:',
          '· 사용 범위·기간:',
          '· 희망 납기:',
          '· 연락처:',
          '',
          '감사합니다.'
        ]
      },
      en: {
        subject: 'Pilot inquiry — [Company / team]',
        body: [
          'Hello SONIL team,',
          'I would like to discuss a POV video pilot.',
          '',
          '· Company / team:',
          '· Task:',
          '· Spec (resolution, length, number of clips):',
          '· Review criteria:',
          '· Usage & duration:',
          '· Target delivery:',
          '· Contact:',
          '',
          'Thank you.'
        ]
      }
    },
    contributor: {
      ko: {
        subject: '촬영 참여 문의 — [이름]',
        body: [
          '안녕하세요, 손일(SONIL) 팀.',
          '촬영 참여를 문의드립니다.',
          '',
          '· 이름:',
          '· 지역:',
          '· 촬영 가능한 작업:',
          '· 사용 기기:',
          '· 가능한 시간대:',
          '· 연락처:',
          '',
          '감사합니다.'
        ]
      },
      en: {
        subject: 'Contributor inquiry — [Name]',
        body: [
          'Hello SONIL team,',
          'I would like to ask about contributing footage.',
          '',
          '· Name:',
          '· Area:',
          '· Tasks I can shoot:',
          '· Device:',
          '· Availability:',
          '· Contact:',
          '',
          'Thank you.'
        ]
      }
    }
  };

  var html = document.documentElement;
  var current = 'ko';

  function detectLang() {
    try {
      var q = new URLSearchParams(window.location.search).get('lang');
      if (q === 'ko' || q === 'en') return q;
      var saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'ko' || saved === 'en') return saved;
    } catch (e) { /* ignore */ }
    var nav = (navigator.language || navigator.userLanguage || 'ko').toLowerCase();
    return nav.indexOf('ko') === 0 ? 'ko' : 'en';
  }

  function buildMailto(kind, lang) {
    var t = (TEMPLATES[kind] || TEMPLATES.pilot)[lang] || TEMPLATES.pilot.ko;
    return 'mailto:' + EMAIL +
      '?subject=' + encodeURIComponent(t.subject) +
      '&body=' + encodeURIComponent(t.body.join('\r\n'));
  }

  function updateMailtos(lang) {
    var links = document.querySelectorAll('a[data-mailto]');
    for (var i = 0; i < links.length; i++) {
      var kind = links[i].getAttribute('data-mailto') || 'pilot';
      links[i].setAttribute('href', buildMailto(kind, lang));
    }
  }

  function applyLang(lang) {
    current = lang === 'en' ? 'en' : 'ko';
    html.setAttribute('lang', current);
    html.setAttribute('data-lang', current);
    document.title = META[current].title;
    var desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute('content', META[current].desc);
    var ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', META[current].title);

    var btns = document.querySelectorAll('[data-lang-btn]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-pressed', btns[i].getAttribute('data-lang-btn') === current ? 'true' : 'false');
    }
    var menuBtn = document.getElementById('menu-btn');
    if (menuBtn) {
      var open = menuBtn.getAttribute('aria-expanded') === 'true';
      menuBtn.setAttribute('aria-label', current === 'ko' ? (open ? '메뉴 닫기' : '메뉴 열기') : (open ? 'Close menu' : 'Open menu'));
    }
    updateMailtos(current);
    try { window.localStorage.setItem(STORAGE_KEY, current); } catch (e) { /* ignore */ }
  }

  var btns = document.querySelectorAll('[data-lang-btn]');
  for (var i = 0; i < btns.length; i++) {
    btns[i].addEventListener('click', function () {
      applyLang(this.getAttribute('data-lang-btn'));
    });
  }

  /* Mobile menu */
  var menuBtn = document.getElementById('menu-btn');
  var mobileMenu = document.getElementById('mobile-menu');
  function setMenu(open) {
    if (!menuBtn || !mobileMenu) return;
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    menuBtn.setAttribute('aria-label', current === 'ko' ? (open ? '메뉴 닫기' : '메뉴 열기') : (open ? 'Close menu' : 'Open menu'));
    if (open) { mobileMenu.removeAttribute('hidden'); } else { mobileMenu.setAttribute('hidden', ''); }
  }
  if (menuBtn && mobileMenu) {
    menuBtn.addEventListener('click', function () {
      setMenu(menuBtn.getAttribute('aria-expanded') !== 'true');
    });
    mobileMenu.addEventListener('click', function (e) {
      if (e.target.closest('a')) setMenu(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') setMenu(false);
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 1020) setMenu(false);
    });
  }

  /* Copy email */
  var toastTimer = null;
  function showToast() {
    var toast = document.getElementById('toast');
    if (!toast) return;
    toast.removeAttribute('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.setAttribute('hidden', ''); }, 2200);
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
  var copyBtn = document.getElementById('copy-email');
  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      var text = copyBtn.getAttribute('data-copy') || EMAIL;
      var done = function () { showToast(); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () {
          if (fallbackCopy(text)) done();
        });
      } else if (fallbackCopy(text)) {
        done();
      }
    });
  }

  /* FAQ accordion — keep one open at a time */
  var faqItems = document.querySelectorAll('.faq-item');
  for (var j = 0; j < faqItems.length; j++) {
    faqItems[j].addEventListener('toggle', function () {
      if (!this.open) return;
      for (var k = 0; k < faqItems.length; k++) {
        if (faqItems[k] !== this && faqItems[k].open) faqItems[k].open = false;
      }
    });
  }

  /* Header border/shadow on scroll */
  var header = document.querySelector('.site-header');
  function onScroll() {
    if (!header) return;
    if (window.scrollY > 8) header.classList.add('scrolled');
    else header.classList.remove('scrolled');
  }
  window.addEventListener('scroll', onScroll, { passive: true });

  applyLang(detectLang());
  onScroll();
})();
