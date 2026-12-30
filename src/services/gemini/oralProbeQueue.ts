import type {
  AnalysisProgress,
  AssignmentConfig,
  OralProbeCard,
  SimilarityAlert,
  Stage1Signal,
  StudentReportDoc,
} from '../../types/authProbe';
import { getStudentSimilaritySummary, splitReportSentences } from '../analyzer/internalSimilarity';
import {
  isRateLimitError,
  runStage1BatchAnalysis,
  runStage2ProbeCardGeneration,
} from './geminiClient';

export interface QueueExecutionCallbacks {
  onProgress: (progress: AnalysisProgress) => void;
  onStage1BatchDone: (signals: Stage1Signal[]) => Promise<void> | void;
  onStage2CardDone: (card: OralProbeCard) => Promise<void> | void;
}

export interface RunQueueOptions {
  apiKey: string;
  config: AssignmentConfig;
  reports: StudentReportDoc[];
  similarityAlerts: SimilarityAlert[];
  existingStage1: Record<string, Stage1Signal>;
  existingCards: Record<string, OralProbeCard>;
  batchSize?: number; // 기본 4 (3~5건 배치)
  maxConcurrency?: number; // 기본 2병렬, 429 시 1(순차)로 자동 폴백
  signal?: AbortSignal;
  callbacks: QueueExecutionCallbacks;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('작업이 중단되었습니다.', 'AbortError'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('작업이 중단되었습니다.', 'AbortError'));
      },
      { once: true }
    );
  });
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * API 키 없이 오프라인 테스트하거나 특정 보고서 실패 시 사용하는 로컬 휴리스틱 폴백 카드 생성기
 */
export function buildLocalFallbackProbeCard(
  report: StudentReportDoc,
  config: AssignmentConfig,
  similarityAlerts: SimilarityAlert[]
): OralProbeCard {
  const sentences = splitReportSentences(report.redactedText);
  const summary = sentences.slice(0, 3).map((s) => (s.length > 90 ? `${s.slice(0, 88)}…` : s));
  const numericSentence =
    sentences.find((s) => /\d+(?:\.\d+)?\s*(?:%|명|건|배|원|℃|ppm|mg|km|년)/.test(s)) ??
    sentences[Math.min(1, Math.max(0, sentences.length - 1))] ??
    '보고서 본문 핵심 근거 문장';

  const termMatches =
    report.redactedText.match(
      /[가-힣]{2,}(?:메커니즘|패러다임|알고리즘|상관관계|인과관계|최적화|효율성|지속가능성|탄소중립|생분해성|외부효과|기회비용|한계효용|광촉매|촉매작용|엔트로피|항상성|양극화)/g
    ) ?? [];
  const uniqueTerms = Array.from(new Set(termMatches)).slice(0, 5);
  const primaryTerm = uniqueTerms[0] ?? `${config.subject} 핵심 개념`;

  const simInfo = getStudentSimilaritySummary(report.anonId, similarityAlerts);
  const styleObservation =
    simInfo.maxPercent >= 50
      ? `로컬 3-gram 유사도 ${simInfo.maxPercent}% 구간이 확인되어 본인 이해 여부와 작성 경위 확인을 권장합니다.`
      : report.styleMetrics.styleShiftNote;

  return {
    anonId: report.anonId,
    threeLineSummary:
      summary.length > 0
        ? summary
        : ['보고서 본문이 짧아 핵심 문장을 직접 확인하며 구두 면담을 진행해 주세요.'],
    referenceQuotes: sentences.slice(0, 3),
    advancedTerms: uniqueTerms,
    styleObservation,
    questions: [
      {
        id: 'Q1',
        category: 'concept',
        categoryLabel: '용어·개념 이해',
        timeLimitSec: 20,
        questionText: `보고서에서 '${primaryTerm}' 개념을 활용했는데, 이 표현을 친구에게 1~2문장으로 쉽게 설명한다면 어떻게 말할 수 있을까요?`,
        targetExcerpt: sentences[0] ?? primaryTerm,
        expectedAnswerGuide: [
          `${primaryTerm}의 핵심 뜻을 일상 언어로 풀어 설명`,
          '본인 보고서 주제와의 연결 관계 언급',
        ],
        rubricLevels: {
          high: '보고서 문장을 그대로 외우지 않고 자기만의 쉬운 말과 예시로 정확히 설명함',
          medium: '개념의 대략적 방향은 말하나 보고서 맥락과의 연결이 다소 불분명함',
          low: '용어의 뜻을 설명하지 못하거나 보고서 내용과 다른 의미를 제시함',
        },
      },
      {
        id: 'Q2',
        category: 'evidence',
        categoryLabel: '자료·근거 검증',
        timeLimitSec: 20,
        questionText: `보고서에 제시한 근거("${numericSentence.slice(0, 55)}${numericSentence.length > 55 ? '…' : ''}")는 어떤 자료나 과정을 통해 찾았고, 왜 이 근거가 결론을 뒷받침한다고 생각했나요?`,
        targetExcerpt: numericSentence,
        expectedAnswerGuide: [
          '자료를 조사한 출처나 실험/관찰 과정 구체적 언급',
          '근거가 결론으로 이어지는 인과·논리 설명',
        ],
        rubricLevels: {
          high: '출처·조사 경로와 근거 채택 이유를 논리적으로 명확히 설명함',
          medium: '출처나 근거 중 한 가지만 기억하고 세부 논리 연결이 부족함',
          low: '해당 근거가 보고서에 있는지 모르거나 출처·이유를 전혀 설명하지 못함',
        },
      },
      {
        id: 'Q3',
        category: 'process',
        categoryLabel: '탐구 과정·확장',
        timeLimitSec: 20,
        questionText: `이 탐구보고서를 작성하면서 가장 고민했거나 방향을 수정한 부분은 무엇이며, 누군가 결론에 반론을 제기한다면 어떻게 보완하겠나요?`,
        targetExcerpt: sentences[sentences.length - 1] ?? '결론 및 제언',
        expectedAnswerGuide: [
          '실제 작성·조사 중 겪은 시행착오나 자료 선별 기준 서술',
          '한계점 인식 및 현실적인 보완 방안 제시',
        ],
        rubricLevels: {
          high: '구체적인 탐구 고민과 한계·반론에 대한 주체적인 보완 아이디어를 제시함',
          medium: '일반적인 소감 수준으로 답하며 보고서 고유의 탐구 과정 언급이 약함',
          low: '작성 과정의 판단이나 반론 대응에 대해 구체적인 답변을 하지 못함',
        },
      },
    ],
    generatedAt: Date.now(),
    source: 'local-fallback',
  };
}

/**
 * 3~5건 배치 + 최대 2병렬 실행 + 429 발생 시 순차 폴백 + 체크포인트 이어하기를 지원하는
 * Gemini 3.5 Flash-Lite 2단계 보고서 분석 큐 엔진입니다.
 */
export async function runOralProbePipeline({
  apiKey,
  config,
  reports,
  similarityAlerts,
  existingStage1,
  existingCards,
  batchSize = 4,
  maxConcurrency = 2,
  signal,
  callbacks,
}: RunQueueOptions): Promise<{ failedAnonIds: string[] }> {
  const totalCount = reports.length;
  const stage1Map: Record<string, Stage1Signal> = { ...existingStage1 };
  const cardMap: Record<string, OralProbeCard> = { ...existingCards };
  const failedAnonIds: string[] = [];

  let concurrency = Math.max(1, Math.min(2, maxConcurrency));
  let rateLimitedSequential = false;

  const emitProgress = (
    stage: AnalysisProgress['stage'],
    status: AnalysisProgress['status'],
    currentBatchAnonIds: string[],
    statusMessage: string,
    errorMessage?: string
  ) => {
    callbacks.onProgress({
      status,
      stage,
      totalCount,
      completedCount: Object.keys(cardMap).filter((id) =>
        reports.some((r) => r.anonId === id)
      ).length,
      failedAnonIds: [...failedAnonIds],
      rateLimitedSequential,
      currentBatchAnonIds,
      statusMessage,
      errorMessage,
    });
  };

  // --- Stage 1: 미분석 보고서만 3~5건 배치로 고속 신호 추출 (thinking: minimal) ---
  const pendingStage1 = reports.filter((r) => !stage1Map[r.anonId]);
  const stage1Batches = chunkArray(pendingStage1, Math.max(3, Math.min(5, batchSize)));

  if (stage1Batches.length > 0) {
    emitProgress(
      'stage1',
      'running',
      stage1Batches[0].map((r) => r.anonId),
      `Stage 1: 익명 보고서 핵심 논리·전문어 추출 중 (남은 ${pendingStage1.length}건, ${stage1Batches.length}개 배치)`
    );

    let batchCursor = 0;

    const processStage1Batch = async (batch: StudentReportDoc[]) => {
      const batchIds = batch.map((r) => r.anonId);
      let attempt = 0;
      while (attempt < 3) {
        if (signal?.aborted) {
          throw new DOMException('분석이 일시 중지되었습니다.', 'AbortError');
        }
        attempt += 1;
        try {
          emitProgress(
            'stage1',
            'running',
            batchIds,
            `Stage 1 배치 분석 중: ${batchIds.join(', ')} (thinking: minimal)`
          );
          const signals = await runStage1BatchAnalysis(apiKey, config, batch);
          for (const sig of signals) {
            stage1Map[sig.anonId] = sig;
          }
          await callbacks.onStage1BatchDone(signals);
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') throw err;
          if (isRateLimitError(err)) {
            concurrency = 1;
            rateLimitedSequential = true;
            const waitMs = 3500 * attempt;
            emitProgress(
              'stage1',
              'running',
              batchIds,
              `API 요청 한도(429) 감지 → 순차 폴백 전환 (${Math.round(waitMs / 1000)}초 대기 후 재시도)`
            );
            await sleep(waitMs, signal);
            continue;
          }
          if (attempt >= 2) {
            // Stage 1 실패 시에도 Stage 2에서 원문 기반 질문 생성이 가능하도록 경고 후 진행
            return;
          }
          await sleep(1200, signal);
        }
      }
    };

    while (batchCursor < stage1Batches.length) {
      if (signal?.aborted) {
        emitProgress('stage1', 'paused', [], '사용자 요청으로 일시 중지됨 (체크포인트 저장 완료)');
        return { failedAnonIds };
      }
      const slice = stage1Batches.slice(batchCursor, batchCursor + concurrency);
      batchCursor += slice.length;
      await Promise.all(slice.map((b) => processStage1Batch(b)));
    }
  }

  // --- Stage 2: 미생성 학생별 1분 구두 확인 질문 3종 생성 (thinking: medium) ---
  const pendingStage2 = reports.filter((r) => !cardMap[r.anonId]);
  let repCursor = 0;

  const processStage2Report = async (report: StudentReportDoc) => {
    const simSummary = getStudentSimilaritySummary(report.anonId, similarityAlerts);
    const similarityHint =
      simSummary.maxPercent >= 25
        ? `동일 과제 타 학생 보고서와 로컬 3-gram 문장 유사도 ${simSummary.maxPercent}% 구간이 존재함. 표절 추궁이 아니라 해당 구간 핵심 개념과 조사 과정을 학생이 실제 이해했는지 확인하는 질문에 자연스럽게 반영할 것.`
        : undefined;

    let attempt = 0;
    while (attempt < 3) {
      if (signal?.aborted) {
        throw new DOMException('분석이 일시 중지되었습니다.', 'AbortError');
      }
      attempt += 1;
      try {
        emitProgress(
          'stage2',
          'running',
          [report.anonId],
          `Stage 2: ${report.anonId} 1분 구두 질문 3종·루브릭 생성 중 (thinking: medium)`
        );
        const card = await runStage2ProbeCardGeneration(
          apiKey,
          config,
          report,
          stage1Map[report.anonId],
          similarityHint
        );
        cardMap[report.anonId] = card;
        await callbacks.onStage2CardDone(card);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        if (isRateLimitError(err)) {
          concurrency = 1;
          rateLimitedSequential = true;
          const waitMs = 4000 * attempt;
          emitProgress(
            'stage2',
            'running',
            [report.anonId],
            `API 요청 한도(429) 감지 → 순차 폴백 전환 (${Math.round(waitMs / 1000)}초 대기 후 재시도)`
          );
          await sleep(waitMs, signal);
          continue;
        }
        if (attempt >= 2) {
          failedAnonIds.push(report.anonId);
          return;
        }
        await sleep(1500, signal);
      }
    }
  };

  try {
    while (repCursor < pendingStage2.length) {
      if (signal?.aborted) {
        emitProgress('stage2', 'paused', [], '일시 중지됨 — 체크포인트에서 이어하기 가능');
        return { failedAnonIds };
      }
      const slice = pendingStage2.slice(repCursor, repCursor + concurrency);
      repCursor += slice.length;
      await Promise.all(slice.map((r) => processStage2Report(r)));
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      emitProgress('stage2', 'paused', [], '일시 중지됨 — 체크포인트에서 이어하기 가능');
      return { failedAnonIds };
    }
    throw err;
  }

  emitProgress(
    'done',
    failedAnonIds.length > 0 ? 'error' : 'completed',
    [],
    failedAnonIds.length > 0
      ? `생성 완료 (일부 실패 ${failedAnonIds.length}건 — 재시도 가능)`
      : `전체 ${totalCount}명 1분 구두 확인 질문 카드 생성 완료`,
    failedAnonIds.length > 0
      ? `실패 대상: ${failedAnonIds.join(', ')}`
      : undefined
  );

  return { failedAnonIds };
}
