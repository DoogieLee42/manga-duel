# 서약난투 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkboxes.

**Goal:** 로컬 브라우저에서 캐릭터를 만들고 AI와 1대1로 싸우는 첫 버전.
**Architecture:** `src/core`는 화면을 모르는 순수 규칙(고정 60Hz, 이벤트 출력). `src/render`는 상태와 이벤트를 그린다. `src/ui`는 DOM 화면. 의존 방향은 ui/render → core 뿐이다.
**Tech Stack:** TypeScript, Vite, Three.js, Vitest
**Spec:** `docs/superpowers/specs/2026-12-23-manga-duel-design.md`

## Global Constraints
- core는 three, DOM, Math.random, Date를 쓰지 않는다 (시드 난수).
- 등급 포인트 18/28/40/54/70. 상성 +15%. 기술당 제약 최대 2개, 신체 특징 최대 3개.
- 화면 문구는 한국어. 실행 중 외부 네트워크 요청 없음.

## Review Focus
1. 저장된 캐릭터가 깨졌거나 옛 형식일 때 → 고쳐서 불러오고 앱은 멈추지 않는다 (Task 1).
2. 등급을 낮춰 포인트가 초과될 때 → 대전은 막고 초과량을 알려준다 (Task 1).
3. 창 전환으로 키가 눌린 채 남을 때 → 조준이 취소되고, 돌아와도 시간이 건너뛰지 않는다 (Task 5).
4. 경직 연타로 아무것도 못 하는 상황 → 연속 경직은 점점 짧아진다 (Task 2).
5. 같은 순간에 둘 다 쓰러질 때 → 무승부로 끝난다 (Task 2).

## Tasks
- [ ] **1. 제작 규칙** `core/types.ts, build.ts, presets.ts`, `tests/build.test.ts`
  `compile(spec): Compiled`, `spent(spec)`, `budgetOf(rank)`, `sanitize(unknown): CharacterSpec`, `randomSpec(rng, rank)`.
  검증: 모든 체형 방향과 특징에 이득과 손해가 함께 있다. 모든 제약이 위력을 올린다. 무작위 캐릭터는 포인트를 넘지 않는다.
- [ ] **2. 전투 규칙** `core/sim.ts`, `tests/sim.test.ts`
  `class World { step(intents: [Intent, Intent]): void; events: GameEvent[] }`.
  검증: 10개 형태가 모두 제 역할을 한다. 제약별 대가, 회피 무적, 반격, 각성, 연속 경직 감소, 무승부.
- [ ] **3. AI** `core/ai.ts`, `tests/ai.test.ts`, `tests/balance.ts`
  `class Brain { think(world): Intent; assist(world, human, flags): Intent }`.
  검증: 경기가 끝난다. 어려움이 쉬움을 이긴다. 높은 등급이 유리하지만 약자도 이긴다.
- [ ] **4. 3D와 연출** `render/*` — 체형/특징이 보이는 모델, 외곽선, 예고 범위, 타격 정지, 효과음 글자, 집중선.
- [ ] **5. 화면과 입력** `ui/*, input.ts, audio.ts, main.ts` — 대전 준비, 제작, 전투 HUD, 결과.
- [ ] **6. 실제 플레이 검증** — 브라우저에서 제작 → 대전 → 결과를 직접 수행하고 균형을 수치로 조정한다.
