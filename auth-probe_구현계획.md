# 🎙️ AuthProbe (`auth-probe`) — 수행평가·탐구보고서 1분 구두 확인 질문 생성 & 이해도 검증기 구현 계획서

> [!NOTE]
> **프로젝트 개요**: Google AI Studio 무료 API 키(BYOK)와 **`gemini-3.5-flash-lite`** 모델의 **다건 학생 보고서(익명 PDF/`.hwpx`) 고속 배치 파싱 + `Code Execution`(유사도·어휘 수준 분석) + `Structured Outputs`**를 결합하여, 중·고교 수행평가·탐구보고서의 AI 대필·표절 우려를 오탐 논란이 큰 '단순 AI 확률 판정' 대신 **학생이 직접 썼다면 1분 내 답할 수 있는 보고서별 맞춤 구두 확인 질문 3개와 채점 기준**으로 공정하게 검증하고, **구두 확인 평가 기록지(`.hwpx`/CSV)**까지 출력하는 **Vite + React + TypeScript 기반 수행평가 지원 웹앱**입니다.
>
> * **영어 프로젝트명**: `AuthProbe`
> * **권장 프로젝트 폴더명**: `auth-probe`

> [!IMPORTANT]
> **비낙인·교육적 평가 원칙 & Zero-PII 설계**
> * **AI 탐지 오탐 낙인 배제:** 본 앱은 "AI 작성 확률 95%" 같은 불확실한 낙인 수치를 출력하지 않습니다. 대신 **① 학생 간 로컬 3-gram 복붙 유사도(객관적 사실)**, **② 학년 수준 초과 전문어·문체 급변 참고 신호**, **③ 교사가 학생과 1분 면담해 실제 이해도를 확인하는 맞춤 질문 3개**를 제공하여 교육적·법적으로 공정한 평가 근거를 확보합니다.
> * **Zero-PII 보호:** 제출 파일명(`홍길동_탐구보고서.pdf`)과 표지 성명은 브라우저 로컬 메모리(`LocalStudentMap`)에만 보관하고, 본문 텍스트 내 실명도 `piiRedactor`로 제거해 오직 **`학생 01 ~ 35` 익명 코드**로만 API에 전송합니다.

---

## 1. 기획 목표 및 수행평가 현장 가치

* **대상 사용자**: 중·고등학교 교과 교사(국어·사회·과학·정보·탐구 보고서·독후감·소논문형 수행평가 운영), 진로·창체 담당 교사
* **해결하는 현장 Pain Point**:
  1. **AI 대필 의심 보고서 대응 한계**: 생성형 AI로 작성한 듯한 매끄러운 탐구보고서가 쏟아지지만, AI 탐지기는 오탐률이 높아 학생·학부모 이의제기 시 객관적 근거로 쓰기 어려움.
  2. **30명 개별 구두 질문 준비 시간 부족**: 가장 공정한 해법은 "보고서 내용을 1분간 직접 물어보는 구두 확인 평가"이지만, 교사가 30~150명의 서로 다른 주제 보고서를 읽고 개인별 핵심 질문을 매번 따로 만들 시간이 절대적으로 부족함.
  3. **학생 간 돌려쓰기(내부 표절) 사전 적발**: 같은 학년 다른 반 학생끼리 보고서 문단을 살짝 바꿔 제출하는 내부 복붙을 로컬 유사도 매트릭스로 0.1초 만에 잡아내어 구두 확인 우선 대상으로 자동 정렬.

---

## 2. 시스템 아키텍처 및 기술 스택 (Vite + React + TypeScript)

```mermaid
flowchart TD
    subgraph Client["🖥️ auth-probe (Vite + React + TypeScript Zero-PII BYOK SPA)"]
        Upload["📁 학생 보고서 다건 업로드 (20~150건)<br/>PDF · HWPX · DOCX/TXT (익명 번호 자동 부여)"]
        Parse["🧩 로컬 텍스트 추출 & 익명화 게이트<br/>HWPX(JSZip) · PDF(pdfjs-dist) · 파일명/표지 실명 분리 · piiRedactor"]
        LocalSim["🧬 100% 로컬 학생 간 유사도 & 참고 지표<br/>문장 3-gram Cosine/Jaccard 중복 탐지 · 문장 길이·전문어 밀도 계산"]
        OralUI["🎙️ 태블릿 친화 1분 구두 확인 평가 UI<br/>우선 확인 큐 · 학생별 질문 3개 · 예상 답변 기준 · 상/중/하 원터치 채점"]
        Export["📦 평가 기록 출력 엔진<br/>구두 확인 평가 기록지 .hwpx · 실명 재결합 수행평가 CSV · A4 인쇄"]
        DB[("💾 IndexedDB & localStorage<br/>API 키 · 150건 배치 체크포인트 · 구두 평가 채점 기록")]
    end

    subgraph Gemini["⚡ Gemini 3.5 Flash-Lite 2단계 보고서 분석 & 질문 생성 파이프라인"]
        S1["Stage 1: 보고서별 핵심 논리·어휘·출처 신호 추출<br/>3~5건 배치 · thinking: minimal · JSON Schema<br/>핵심 주장 · 인용 데이터/출처 · 학년 초과 전문어 · 논리 비약 포인트"]
        S2["Stage 2: 1분 구두 확인 맞춤 질문 3종 & 채점 루브릭 생성<br/>response_format: JSON Schema · thinking: medium<br/>Q1(핵심 개념/용어) · Q2(논리/자료 근거) · Q3(작성 과정/확장) + 상/중/하 기준"]
    end

    Upload --> Parse --> LocalSim
    Parse -->|"익명 보고서 배치"| S1 -->|"체크포인트 저장"| DB
    LocalSim --> S2
    S1 --> S2 --> OralUI --> Export
    Parse -.->|"출력 시 브라우저 로컬에서만 실명 재결합"| Export
    OralUI <--> DB
```

### 핵심 기술 스택

| 영역 | 기술 / 라이브러리 | 선정 이유 |
| :--- | :--- | :--- |
| **프레임워크 / 빌드** | **Vite 6 + React 19 + TypeScript** | 태블릿/노트북 교실 면담용 반응형 UI, 150명 필터링 성능, GitHub Pages 배포 |
| **스타일링** | **Tailwind CSS v4** + `lucide-react` | 1분 타이머 내장 구두 면담 카드, 유사도 경고 배지, A4 인쇄 |
| **Gemini API 연동** | **`@google/genai` (최신 Interactions API)** | `gemini-3.5-flash-lite` 고속 배치 JSON 생성, `thinking_level` 이원화 |
| **파싱 / 저장 / 스키마** | **`pdfjs-dist`** + **`jszip`** + **Zod** + **`idb`** | PDF·`.hwpx` 로컬 텍스트 추출(개인정보 사전 제거 가능), `IndexedDB` 체크포인트 보관 |
| **`.hwpx` 출력** | **`jszip`** + 커스텀 **OWPML(KS X 6101) `.hwpx` 빌더** | 수행평가 이의제기 대비 객관적 **구두 확인 평가 기록지 `.hwpx`** 생성 |
| **테스트** | **Vitest** + **Playwright** | 내부 표절 3-gram 유사도, Zero-PII 마스킹, 질문 3유형 스키마, HWPX 빌더 검증 |

---

## 3. `gemini-3.5-flash-lite` 2단계 분석 & 구두 질문 생성 파이프라인

> [!IMPORTANT]
> **대량 배치 처리 및 공정 질문 설계 원칙**
> * **3가지 축의 1분 구두 질문 설계**:
>   1. **Q1 [용어·개념 이해 — 20초]:** 보고서에 학생이 직접 쓴 전문 용어나 핵심 개념을 자기 말로 쉽게 설명해 보게 하는 질문.
>   2. **Q2 [자료·근거 검증 — 20초]:** 보고서 속 특정 수치·그래프·인용 사례를 어디서 찾았고 왜 선택했는지 묻는 질문.
>   3. **Q3 [탐구 과정·확장 — 20초]:** 작성 중 가장 어려웠던 점이나 반론 상황에서의 생각을 묻는 질문(AI 요약만 외워온 경우 즉시 판별 가능).
> * **배치 처리 최적화:** 3~5건 단위 배치(최대 2병렬, `429` 시 순차 폴백 + `IndexedDB` 체크포인트)로 100명분도 안정 처리하며, 구형 파라미터(`temperature`, `top_p`, `top_k`)는 사용하지 않습니다.

### 3.1. 단계별 API 호출 시퀀스

```mermaid
sequenceDiagram
    autonumber
    actor Teacher as 교과 교사
    participant App as auth-probe 앱 (Zero-PII)
    participant Local as 로컬 유사도·전처리 엔진
    participant S1 as Stage 1: 핵심 논리·신호 추출<br/>(minimal + JSON 배치)
    participant S2 as Stage 2: 1분 구두 질문 3종 생성<br/>(medium + JSON)

    Teacher->>App: 수행평가 과제 기준 + 학생 보고서 30건(PDF/HWPX) 업로드
    App->>Local: PDF/HWPX 로컬 텍스트 추출 + 파일명/표지 실명 분리(학생 01~30)
    App->>Local: 30명 전체 문장 3-gram 유사도 매트릭스 산출 (내부 복붙 쌍 즉시 식별)
    loop 3~5건 보고서 배치 (429 시 순차 폴백, IndexedDB 체크포인트)
        App->>S1: 익명 보고서 본문 + 학년/교과 수준 전달
        S1-->>App: 핵심 주장 · 학년 초과 전문어 · 검증 필요 인용구 JSON
        App->>S2: 추출 논리 포인트 + 보고서 요약 → 구두 질문 3개 + 상/중/하 채점 기준
        S2-->>App: 학생별 1분 구두 확인 카드 JSON
    end
    App-->>Teacher: 태블릿 구두 면담 UI(1분 타이머 + 원터치 채점) & 기록지(.hwpx/CSV) 활성화
```

### 3.2. 핵심 Interactions API 요청 코드 스니펫

```typescript
// Stage 2: 보고서별 1분 구두 확인 질문 3개 & 상/중/하 평가 기준 생성 (thinking_level: medium)
const stage2Response = await ai.interactions.create({
  model: "gemini-3.5-flash-lite",
  input: `교과/학년: ${config.subject} (${config.grade}) / 과제 주제: ${config.assignmentTitle}
아래 익명 학생(${studentAnonId})의 탐구보고서 본문에서 교사가 1분 구두 면담으로 실제 이해도와 본인 작성 여부를 공정하게 확인할 수 있는 맞춤 질문 3개를 JSON으로 생성해줘.
- 주의: "AI가 썼는지 추궁하는 유도심문"을 금지하고, 교육적으로 보고서 내용의 진짜 이해도를 확인하는 중립적 질문으로 작성할 것.
- Q1 (용어·개념): 보고서 본문에 실제 등장한 핵심 용어/개념을 인용하며 쉽게 설명하도록 요청
- Q2 (근거·자료): 보고서에 쓰인 구체적 수치·사례·결론의 근거를 묻는 질문
- Q3 (탐구 과정): 조사·작성 과정에서 내린 판단이나 반론에 대한 본인 생각을 묻는 질문
- 각 질문마다 expectedAnswerGuide(본인 작성 시 나올 핵심 키워드)와 rubricLevels(상/중/하 판정 기준) 포함.

보고서 본문(익명):
${redactedReportText}`,
  response_format: {
    type: "text",
    mime_type: "application/json",
    schema: oralProbeCardJsonSchema,
  },
  generation_config: { thinking_level: "medium" },
});
```

---

## 4. 출력 엔진 설계 (구두 확인 평가 기록지 `.hwpx` & 수행평가 CSV)

* **구두 확인 평가 기록지 `.hwpx` (`oralRecordHwpxBuilder.ts`)**: `JSZip` + `mimetype` 무압축(`STORE`), A4 공문 여백, XML 특수문자 이스케이프. ① 수행평가 개요 및 내부 유사도 점검 요약 표, ② **학생별 구두 확인 질문·응답 수준(상/중/하)·교사 관찰 소견 기록 표(`<hp:tbl>`)**, ③ 면담 미실시/재확인 필요 학생 요약 및 평가 교사 서명란.
* **수행평가 점수 반영용 CSV**: 브라우저 로컬에서 실명·학번 재결합 후 `학번 | 성명 | 내부 유사도(%) | Q1/Q2/Q3 구두 점수 | 최종 판정 | 교사 메모` UTF-8 BOM CSV 출력.

---

## 5. UI/UX 화면 구성 명세 및 프로젝트 디렉토리 구조 (`auth-probe/`)

### 화면 레이아웃
* **좌측 학생 큐 (30%)**: `우선 확인 필요(내부 유사도 ≥ 50% / 문체 급변)` 필터, 면담 완료 체크 표시, 검색
* **우측 태블릿 구두 면담 카드 (70%)**:
  * 상단 **60초 카운트다운 타이머** + 보고서 3줄 요약 + 원문 참고 인용구 펼치기
  * **Q1 / Q2 / Q3 질문 카드**: 각 질문 옆 `[상]` `[중]` `[하]` 원터치 채점 버튼 + 교사 1줄 메모 입력창 + `[다음 학생 →]`
  * 유사도 경고 학생 클릭 시 **비교 대상 학생 보고서 겹침 문장 병렬 모달**

### 프로젝트 디렉토리 구조

```text
auth-probe/
├── index.html
├── package.json                        # react, vite, tailwindcss, @google/genai, zod, jszip, pdfjs-dist, idb, lucide-react, vitest
├── vite.config.ts
├── tsconfig.json
└── src/
    ├── main.tsx
    ├── App.tsx
    ├── types/
    │   └── authProbe.ts                # StudentReportDoc, SimilarityAlert, OralProbeCard, OralGradingRecord
    ├── schemas/
    │   └── authProbeSchemas.ts         # Stage 1·2 JSON Schema & Zod 검증기
    ├── services/
    │   ├── parsers/
    │   │   ├── pdfTextExtractor.ts     # pdfjs-dist 로컬 PDF 본문 추출
    │   │   ├── hwpxTextExtractor.ts    # JSZip .hwpx 본문·표 추출
    │   │   └── reportAnonymizer.ts     # 파일명/표지 실명 분리 + piiRedactor
    │   ├── analyzer/
    │   │   └── internalSimilarity.ts   # 전체 보고서 간 문장 3-gram 유사도 매트릭스
    │   ├── gemini/
    │   │   ├── geminiClient.ts         # @google/genai 래퍼, 429 순차 폴백
    │   │   └── oralProbeQueue.ts       # 3~5건 배치 큐 + IndexedDB 체크포인트 이어하기
    │   ├── export/
    │   │   ├── oralRecordHwpxBuilder.ts # 구두 확인 평가 기록지 .hwpx 빌더 (mimetype STORE)
    │   │   ├── oralCsvExporter.ts
    │   │   └── templates/              # containerXml.ts, contentHpf.ts, headerXml.ts, oralSectionXml.ts
    │   └── storage/
    │       └── probeDb.ts              # IndexedDB 체크포인트 & 구두 평가 채점 저장
    ├── hooks/
    │   └── useOralProbeSession.ts
    ├── components/
    │   ├── ReportUploadPanel.tsx
    │   ├── StudentQueueSidebar.tsx
    │   ├── OralInterviewCard.tsx       # 60초 타이머 + Q1/Q2/Q3 원터치 채점 UI
    │   └── SimilarityDiffModal.tsx     # 내부 복붙 의심 보고서 병렬 대조 모달
    └── __tests__/
        ├── internalSimilarity.test.ts  # 70% 복붙 보고서 쌍 검출 테스트
        ├── reportAnonymizer.test.ts    # Zero-PII 단언 테스트
        └── oralRecordHwpxBuilder.test.ts # .hwpx ZIP 구조(mimetype STORE) 및 XML 유효성 테스트
```

---

## 6. 단계별 개발 로드맵 및 검증 체크리스트

```mermaid
flowchart LR
    P1["Phase 1<br/>PDF/HWPX 추출 · 익명화 &<br/>내부 유사도 매트릭스"] --> P2["Phase 2<br/>Stage 1·2 배치 큐 &<br/>1분 구두 질문 생성"]
    P2 --> P3["Phase 3<br/>태블릿 면담 UI · 타이머 &<br/>병렬 유사도 모달"]
    P3 --> P4["Phase 4<br/>평가 기록지 .hwpx &<br/>실명 재결합 CSV"]
    P4 --> P5["Phase 5<br/>Vitest/Playwright 검증 &<br/>배포"]
```

* **자동화 검증 (`npx vitest run` / Playwright)**:
  * `internalSimilarity`: 30건 중 2문단을 베낀 학생 쌍을 정확히 우선 확인 큐 최상단에 올리는지 검증.
  * `reportAnonymizer`: 표지 실명·학번이 API 페이로드에서 100% 제거됨을 단언 검증.
  * `oralRecordHwpxBuilder`: `mimetype` 무압축 최우선 배치 및 채점 기록표 XML 유효성 검증.
* **수동 실사용 검증**: 중·고등 탐구보고서 샘플 10건(직접 작성 7건 + AI 생성 스타일 2건 + 내부 복붙 1쌍)으로 ① 생성된 질문 3개가 실제 보고서 속 용어·수치를 정확히 겨냥하는지, ② 태블릿 화면에서 60초 타이머와 원터치 채점이 매끄러운지, ③ 한컴 한글에서 구두 확인 기록지 `.hwpx`가 정상 열리는지 확인.
