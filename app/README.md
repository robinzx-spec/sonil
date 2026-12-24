# SONIL 손일 — 모바일 앱 (PWA) v2

손일(SONIL) 1인칭(POV) 촬영 참여자를 위한 **처음 하는 사람 온보딩 + 촬영 가이드(하는 방법) + 5탭(홈 · 촬영 · 제출 · 수익 · MY)** PWA입니다.
디자인은 [손일 홈페이지](https://robinzx-spec.github.io/sonil/)의 디자인 시스템을 그대로 계승했습니다 —
`#FAF9F7` 배경 · `#FFFFFF` 표면 · `#14161A` 잉크 · `#2C4A6B` 포인트 · 1px `#E5E2DB` 헤어라인 · Pretendard/시스템 한글 폰트 · 실사 사진 중심의 에디토리얼 톤.

- **라이브**: https://robinzx-spec.github.io/sonil/app/
- **촬영 코치 단독 화면**: https://robinzx-spec.github.io/sonil/coach/
- **비용 0원**: 서버·외부 API·CDN·외부 폰트 요청 0건. 모든 자산은 상대경로 정적 파일.
- **개인정보**: 카메라 프레임 분석과 모든 기록(제출·수익·계좌 입력)은 기기 안에서만 처리·저장됩니다.
- **중요(정직 표기)**: 이 MVP의 검수 상태·정산·출금·헤드마운트 환급은 전부 **로컬 시뮬레이션 데모**입니다.
  실제 송금이나 지급을 약속하지 않습니다. 초기 제출 3건은 `데모 예시` 배지로 구분되고,
  사진은 모두 이해를 돕는 예시 이미지(AI 생성)로 표기됩니다.

## 파일 구조

```
sonil-app/
├── index.html          온보딩 · 가이드 · 5탭 · 촬영 스테이지 · 리포트 · 바텀시트 (인라인 SVG 아이콘)
├── app.css             sonil-site 디자인 시스템 기반 라이트 에디토리얼 UI (모바일 우선 · 데스크톱 중앙 프레임)
├── app.js              온보딩/가이드 · 탭 렌더링 · localStorage 상태 · 미션/제출/수익/프로필 로직
├── coach.js            AI 촬영 코치(CoachCore 분석 엔진 · 차임/음성/무음 · 실사 사진 데모 시뮬레이션 · 품질 리포트)
├── manifest.json       PWA 매니페스트 (name: SONIL — 손일, standalone, #FAF9F7, start_url: ./)
├── sw.js               오프라인 캐시 서비스 워커 (sonil-app-v2.0.0 · 실사 사진 포함 프리캐시 · github.io/localhost에서만 등록)
├── icons/              SONIL 모노그램 아이콘 (icon.svg · icon-192.png · icon-512.png · apple-touch-icon.png)
├── legal/              법무 페이지 3종 (privacy.html · terms.html · data-deletion.html · legal.css) — Play 스토어 필수 URL
├── assets/             실사 사진 에셋 + favicon.svg
│   ├── hero-pov-towel.webp      홈페이지 히어로 (온보딩 1 · 빨래 개기 미션)
│   ├── pov-kitchen-dishes.webp  홈페이지 예시 (온보딩 3 · 설거지 · 가이드 · 데모 배경)
│   ├── pov-headmount-setup.jpg  온보딩 2 · 홈 가이드 히어로 · 가이드 (거실 테이블 위 스마트폰+헤드마운트)
│   ├── pov-prep-veggies.jpg     식재료 손질 미션
│   ├── pov-desk-tidy.jpg        책상 정돈 미션
│   ├── pov-vacuum-floor.jpg     청소기 밀기 미션
│   ├── pov-fridge-organize.jpg  냉장고 정리 미션
│   ├── pov-recycle-bag.jpg      분리수거 미션
│   └── pov-bed-making.jpg       이불 정리 미션
├── README.md           이 문서
├── release/            Play 스토어 출시 패키지 (배포·미니앱 번들에서 제외)
│   ├── store-listing.md          스토어 문구(글자 수 실측) · 기본 설정 · 콘텐츠 등급 · 데이터 보안 설문 · 권한
│   ├── description-full.txt      자세한 설명 원문(2,613자)
│   ├── launch-checklist.md       출시 체크리스트 · 일정·비용표
│   ├── graphics/                 icon-512-play.png · feature-graphic-1024x500.png · screenshot-01~06 (1080×1920)
│   └── android-twa/              twa-manifest.json · assetlinks.json.template · README-BUILD.md · icon-512.png
└── qa/                 검수 스크립트와 v2 QA 스크린샷 · 스토어 그래픽 소스(store-src/) (배포·미니앱 번들에서 제외)
```

## 화면 흐름

### 0. 온보딩 (최초 실행 시 자동 · MY `처음부터 다시 보기`로 재생 · 상단 `건너뛰기`)
1. **Slide 1 — 손일 소개**: 풀블리드 실사 히어로(`hero-pov-towel.webp`) + *"평소 하는 집안일을, 가치 있는 데이터로"* + `승인된 시간만큼 투명하게 · 내 폰만으로 시작`
2. **Slide 2 — 처음 하는 사람 3단계 방법**: `pov-headmount-setup.jpg` + ① 장비 준비(초광각 0.5x + 헤드마운트) → ② 촬영하기(눈높이 · 양손 프레임 안 · 밝은 조명) → ③ 검수 · 정산(승인 시간 기준 지급 · 60분 달성 시 장비 환급 안내)
3. **Slide 3 — 승인 잘 받는 체크 & 시작**: `pov-kitchen-dishes.webp` + 꼭 지킬 3가지(얼굴·신분증 미노출 / 음성·GPS 주의 / 천천히 안정적으로) + **`손일 시작하기`** CTA → 홈 진입, `sonil:onboarded=1` 저장

### 1. 홈
- 상단 `SONIL · 손일` 워드마크 + 기기 호환 pill(`초광각 지원 확인`) · 날짜 eyebrow + 인사말
- **큰 실사 히어로 카드** — *"처음 찍으시나요? 3분 만에 익히는 촬영 가이드"* → 탭하면 **촬영 가이드(하는 방법)** 열림
- 이번 달 진행 현황(월 목표 50시간 · 500,000원) · **스타터 혜택**(승인 60분 달성 시 헤드마운트 10,000원 환급) 진행률
- 필터 칩(전체 / 집안일 / 주방·요리 / 정리·세탁 / 고단가) · **오늘의 미션 8종 — 전부 실사 썸네일 카드**
  (설거지 15분·2,500원 / 빨래 개기 15분·2,500원 / 식재료 손질 20분·4,000원·고단가 / 청소기 밀기 15분·2,500원 /
  냉장고 정리 20분·4,000원·고단가 / 책상 정돈 10분·1,700원 / 분리수거 10분·1,700원 / 이불 정리 10분·1,700원)
- 카드 탭 → 미션 상세 시트(실사 예시 · 승인 조건 · 반려 사유 TOP 3 · 개인정보 주의 · `바로 촬영 시작` · `이 미션 촬영 가이드 보기`)
- 카드의 ▶ 버튼 → 목표 시간이 세팅된 채로 `촬영` 탭으로 즉시 이동

### 2. 하는 방법 · 촬영 가이드 (홈 히어로 · 미션 상세 · MY · 촬영 탭에서 열림)
- 히어로(*"3분이면, 첫 촬영 준비 끝"* + `pov-headmount-setup.jpg`) · 목차 칩 5개
- `01 기기 설정` — 초광각 0.5x 켜는 법 · 헤드마운트 각도 · 조명은 손 쪽에서 · 무음·GPS (4단계 + 사진)
- `02 촬영 각도` — 프레임 박스가 그려진 `pov-kitchen-dishes.webp` + **좋은 예 vs 아쉬운 예** 4/4 체크리스트
- `03 피해야 할 실수` — 얼굴·신분증 미노출 / 음성·GPS 주의 / 천천히·안정적으로
- `04 검수 · 정산` — 5단계 흐름 + **예상 정산표**(10분 1,700원 · 15분 2,500원 · 20분 4,000원 고단가 · 60분 10,000/12,000원)
- `05 FAQ` — 아코디언 6문항 · 하단 CTA `첫 촬영 시작하기`

### 3. 촬영
- 현재 미션 컨텍스트(실사 썸네일 · 목표 · 예상 정산) · **촬영 전 30초 준비** 3항목(+ 가이드 링크)
- 설정: 목표 촬영 시간(5/10/15/20분) · 흔들림 감도(`집안일 기본` 2.2배+3초 / `꼼꼼 모드` 1.4초) · 오디오 안내(`차임`/`음성`/`무음`)
- `카메라로 촬영 시작`(getUserMedia) / `데모로 먼저 체험하기`
- **촬영 스테이지**: 실제 카메라 뷰파인더처럼 L자 프레임 코너 · 크로스헤어 · 종합 점수/배지 · 4대 지표 게이지 · 셔터 독 · 3단 오디오
- **데모 시뮬레이션은 실사 사진(`pov-kitchen-dishes.webp`) 위에** 조명(어두움/과다노출) · 손떨림(지터·회전·줌) · 손 이탈(양손+그릇 패치) · 초점 흐림(저해상도 업스케일)을 매 프레임 실시간 적용 → `CoachCore`가 실제로 분석(만화·추상 도형 0%)
- 촬영 종료 → **품질 리포트** 모달(평균 점수 · 통과 예상 · 4지표 · 경고 TOP 3 · 예상 정산) → **`제출함에 저장`** → 검수 대기 등록 + 토스트 + 탭 배지

### 4. 제출
- 요약 4칸(전체 / 검수 대기 / 승인 완료 / 보완 필요 — 탭하면 필터) · 에디토리얼 카드 리스트(실사 썸네일 · 상태 배지 · 점수 · 촬영일 · 예상 정산)
- 초기 샘플 3건은 `데모 예시` 배지 · 새 저장 건은 맨 위
- 카드 탭 → **상세 리포트** 바텀시트(점수 · 판정 · 4지표 · 경고 TOP 3) · `검수 대기`엔 **`승인 시뮬레이션`** + `삭제`(두 번 눌러 확인)

### 5. 수익
- 다크 잉크 히어로 카드: 출금 가능 잔액 · 승인 대기 금액 · 누적 승인 시간
- 월간 목표 게이지 · **순수 SVG 주간 차트** · 정산 · 출금(최소 25,000원 진행률 · 계좌 데모 입력/마스킹 · `출금 요청 (데모)` 두 번 확인)
- 적립 · 출금 내역(`미션 승인` · `헤드마운트 환급` · `출금 신청`) · 모든 금액이 로컬 데모임을 명시

### 6. MY
- 프로필 카드 · **`처음부터 다시 보기`**(온보딩 재생) · **`하는 방법 · 촬영 가이드`** · AI 촬영 코치 단독 링크(절대 https)
- 촬영 준비 체크리스트 4종(진행률 · 항목별 저장) · 내 기기 호환 진단 · PWA 설치 안내 · 샘플 복원 / 전체 초기화 · 개인정보 보호 안내 · **정책 및 법무 안내 3줄**(개인정보처리방침 · 서비스 이용약관 · 계정 및 데이터 삭제 → 절대 HTTPS URL)

## 저장 키 (localStorage)

| 키 | 내용 |
|---|---|
| `sonil:onboarded` | 온보딩 완료 (`1`) — 최초 1회만 자동 표시 |
| `sonil:submissions` | 제출 목록 (상태·품질 지표·경고·예상 정산액·제출 시각) |
| `sonil:tx` | 적립·환급·출금 내역 |
| `sonil:milestone` | 헤드마운트 환급 수령 여부 (`1`) |
| `sonil:seeded` | 샘플 시드 완료 표시 |
| `sonil:mission` | 현재 미션 id (`''` = 자유 촬영) |
| `sonil:device` | 선택한 기기 id |
| `sonil:account` | 데모 계좌 정보 (기기 안에만 저장) |
| `sonil:chk:<id>` | 체크리스트 항목별 상태 (`1`) |
| `sonil-coach:goal` / `sensitivity` / `audio` | 촬영 설정 (단독 코치 `../coach/`와 공유) |

## 로컬 실행

```bash
cd sonil-app
python3 -m http.server 8080
# http://localhost:8080
```

## 검수 (qa/)

```bash
NODE=/workspace/node-v22.14.0-linux-x64/bin/node
$NODE --check coach.js && $NODE --check app.js && $NODE --check sw.js   # 문법
$NODE qa/core.test.mjs                                                # 코치 코어 단위 테스트 31건
LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu python3 qa/e2e_app.py   # E2E 102 검사
LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu python3 qa/live_check.py # 라이브 실접속
python3 qa/render_icons.py                                            # 아이콘 재생성(SVG → PNG)
LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu python3 qa/make_store_graphics.py # Play 그래픽 8종 재생성
```

`qa/e2e_app.py`는 헤드리스 Chromium으로 온보딩 3슬라이드 → 완료 → 홈 → 가이드 → 미션 상세 → 촬영(실사 데모 6장면 분석)
→ 리포트 → 제출함 저장 → 승인 시뮬레이션 → 수익(환급·계좌·출금) → MY → 영속성/초기화 → 360/390/1280 넘침 0 →
manifest·서비스 워커 → 콘솔 오류 0 · 외부 요청 0을 검사하고 QA 스크린샷(`v2-*.png`)을 `qa/`에 저장합니다.

> 참고: 이 리눅스 헤드리스 환경에는 굵은 라틴 산세리프 글꼴이 없어 QA 스크린샷의 영문(예: SONIL, MY)이 세리프로 보일 수 있습니다.
> 실제 휴대폰(Pretendard/Noto Sans KR/Roboto)에서는 정상 산세리프로 표시됩니다. 외부 폰트는 쓰지 않습니다.

## 배포

`robinzx-spec/sonil` 저장소 `main` 브랜치의 `app/` 폴더에 정적 파일(`qa/` · `release/` 제외, `legal/` 포함)을 복사해 push하면
GitHub Pages(`https://robinzx-spec.github.io/sonil/app/`)로 바로 서빙됩니다. 빌드 단계 없음.
기존 루트 홈페이지(`/`)와 `/coach/`는 그대로 둡니다.

- 법무 페이지: `https://robinzx-spec.github.io/sonil/app/legal/privacy.html` · `terms.html` · `data-deletion.html`
- Play 스토어 출시 준비물은 `release/` — `release/launch-checklist.md`부터 보세요.

## 로드맵 (다음 단계 제안)

1. **Supabase 무료 DB 연동**: 제출 메타데이터(점수·경고·시간)·미션 목록·승인 상태를 테이블로 옮겨
   기기를 바꿔도 기록이 따라오게 하고, 운영자가 검수 상태를 바꿀 수 있게 합니다(무료 티어, 영상 아님 — 영상은 여전히 업로드하지 않음).
2. **계정/로그인**: 카카오 또는 이메일 매직링크로 참여자 식별. 승인 알림은 이메일/앱 푸시로.
3. **실제 영상 제출 파이프라인**: 편집·용량 문제를 피하려고 클립 분할 업로드 + 체크섬, Storage 무료 한도 설계 후 도입.
4. **APK 패키징**(Capacitor/TWA): Play 스토어 없이도 홈 화면 앱처럼 설치, 카메라 권한 UX 개선.
5. **정산 연동**: 25,000원 이상 출금 요청을 운영자 확인 후 수동 이체하는 관리자 화면(무료 Firestore/Supabase Functions).
