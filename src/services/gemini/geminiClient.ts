import { GoogleGenAI } from '@google/genai';
import {
  OralProbeCardPayloadSchema,
  Stage1BatchResponseSchema,
  oralProbeCardJsonSchema,
  parseJsonSafely,
  stage1BatchJsonSchema,
} from '../../schemas/authProbeSchemas';
import type {
  AssignmentConfig,
  OralProbeCard,
  Stage1Signal,
  StudentReportDoc,
} from '../../types/authProbe';

export const GEMINI_MODEL = 'gemini-3.5-flash-lite';

export class RateLimitError extends Error {
  readonly retryAfterMs: number;

  constructor(message: string, retryAfterMs = 4000) {
    super(message);
    this.name = 'RateLimitError';
    this.retryAfterMs = retryAfterMs;
  }
}

export function isRateLimitError(err: unknown): boolean {
  if (err instanceof RateLimitError) return true;
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests')
  );
}

function createClient(apiKey: string): GoogleGenAI {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    throw new Error('Google AI Studio API 키가 입력되지 않았습니다.');
  }
  return new GoogleGenAI({ apiKey: trimmed });
}

function truncateForTokenBudget(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const head = text.slice(0, Math.floor(maxChars * 0.65));
  const tail = text.slice(-Math.floor(maxChars * 0.3));
  return `${head}\n\n[... 중간 일부 생략 ...]\n\n${tail}`;
}

/**
 * Stage 1: 3~5건 익명 보고서 배치에서 핵심 주장·인용 근거·학년 초과 전문어·논리 비약을
 * thinking_level: "minimal" + Structured Outputs로 고속 추출합니다.
 */
export async function runStage1BatchAnalysis(
  apiKey: string,
  config: AssignmentConfig,
  batchReports: StudentReportDoc[]
): Promise<Stage1Signal[]> {
  const ai = createClient(apiKey);

  const anonymizedBundle = batchReports
    .map(
      (rep) =>
        `=== [${rep.anonId}] ===\n${truncateForTokenBudget(rep.redactedText, 4200)}`
    )
    .join('\n\n');

  const prompt = `당신은 대한민국 중·고등학교 수행평가 및 탐구보고서 공정 평가 지원 전문가입니다.
교과/학년: ${config.subject} (${config.grade})
과제 주제: ${config.assignmentTitle}

아래 ${batchReports.length}건의 익명 학생 보고서 본문을 읽고, 각 보고서별로 교사가 1분 구두 확인 면담을 준비하는 데 필요한 핵심 신호를 JSON으로 추출하세요.

[필수 원칙]
1. "AI 작성 확률 OO%" 같은 불확실한 낙인 표현이나 단정적 추궁 문구를 절대 사용하지 마세요.
2. 학생의 실제 이해도를 확인할 수 있도록 보고서 본문에 실제로 등장한 핵심 주장, 구체적 수치/사례/출처, ${config.grade} 수준을 초과하거나 뜻풀이를 확인할 만한 전문 용어, 근거-결론 간 보충 설명이 필요한 논리 비약 지점을 정확히 추출하세요.
3. anonId는 입력된 익명 코드(예: "학생 01")를 한 글자도 바꾸지 말고 그대로 반환하세요.
4. 모든 내용은 한국어로 간결하고 객관적으로 작성하세요.

[익명 보고서 배치]
${anonymizedBundle}`;

  try {
    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: stage1BatchJsonSchema as unknown as Record<string, unknown>,
      },
      generation_config: {
        thinking_level: 'minimal',
      },
    });

    const rawText = interaction.output_text ?? '';
    if (!rawText.trim()) {
      throw new Error('Stage 1 응답 텍스트가 비어 있습니다.');
    }

    const parsed = parseJsonSafely(rawText, Stage1BatchResponseSchema);
    return parsed.reports;
  } catch (err) {
    if (isRateLimitError(err)) {
      throw new RateLimitError('Gemini API 요청 한도(429)에 도달했습니다. 순차 처리 모드로 전환합니다.');
    }
    throw err;
  }
}

/**
 * Stage 2: 보고서 본문 + Stage 1 추출 신호 + 로컬 유사도 참고 정보를 바탕으로
 * 학생별 1분 구두 확인 맞춤 질문 3종(Q1 용어·개념, Q2 자료·근거, Q3 탐구 과정·확장)과
 * 상/중/하 채점 기준을 thinking_level: "medium"으로 생성합니다.
 */
export async function runStage2ProbeCardGeneration(
  apiKey: string,
  config: AssignmentConfig,
  report: StudentReportDoc,
  stage1Signal?: Stage1Signal,
  similarityHint?: string
): Promise<OralProbeCard> {
  const ai = createClient(apiKey);

  const stage1Context = stage1Signal
    ? `\n[Stage 1 사전 추출 신호]\n- 핵심 주장: ${stage1Signal.coreClaims.join(' / ')}\n- 인용·수치·근거: ${stage1Signal.citedEvidence.join(' / ') || '특이 수치 없음'}\n- 확인 대상 전문 용어: ${stage1Signal.advancedTerms.join(', ') || '없음'}\n- 보충 확인 지점: ${stage1Signal.logicGaps.join(' / ') || '없음'}`
    : '';

  const simContext = similarityHint ? `\n[로컬 유사도 참고]\n${similarityHint}` : '';

  const prompt = `교과/학년: ${config.subject} (${config.grade}) / 과제 주제: ${config.assignmentTitle}
아래 익명 학생(${report.anonId})의 탐구보고서 본문에서 교사가 1분 구두 면담으로 실제 이해도와 본인 작성 여부를 공정하게 확인할 수 있는 맞춤 질문 3개를 JSON으로 생성해줘.

[엄격한 교육적 질문 설계 원칙]
- 주의: "AI가 썼는지 추궁하는 유도심문"이나 낙인성 표현을 절대 금지하고, 교육적으로 보고서 내용의 진짜 이해도를 확인하는 중립적이고 따뜻한 구두 확인 질문으로 작성할 것.
- Q1 (id: "Q1", category: "concept", categoryLabel: "용어·개념 이해", timeLimitSec: 20): 보고서 본문에 실제 등장한 핵심 용어나 개념을 직접 인용하며 학생 자기 말로 쉽게 설명해 보도록 요청.
- Q2 (id: "Q2", category: "evidence", categoryLabel: "자료·근거 검증", timeLimitSec: 20): 보고서에 쓰인 구체적 수치·사례·그래프·결론의 근거를 어디서 찾았고 왜 선택했는지 묻는 질문.
- Q3 (id: "Q3", category: "process", categoryLabel: "탐구 과정·확장", timeLimitSec: 20): 조사·작성 과정에서 가장 고민했던 지점이나 반론/다른 조건에 대한 본인 생각을 묻는 질문(단순 요약 암기만으로는 답하기 어려운 질문).
- 각 질문마다 targetExcerpt(보고서 실제 표현 인용), expectedAnswerGuide(본인 작성 시 나올 핵심 키워드 2~4개), rubricLevels(상/중/하 판정 기준)을 구체적으로 포함할 것.
- anonId는 반드시 "${report.anonId}"로 반환할 것.
${stage1Context}${simContext}

[보고서 본문(익명)]
${truncateForTokenBudget(report.redactedText, 6500)}`;

  try {
    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: oralProbeCardJsonSchema as unknown as Record<string, unknown>,
      },
      generation_config: {
        thinking_level: 'medium',
      },
    });

    const rawText = interaction.output_text ?? '';
    if (!rawText.trim()) {
      throw new Error(`${report.anonId} Stage 2 응답 텍스트가 비어 있습니다.`);
    }

    const parsed = parseJsonSafely(rawText, OralProbeCardPayloadSchema);

    return {
      ...parsed,
      anonId: report.anonId,
      generatedAt: Date.now(),
      source: 'gemini',
    };
  } catch (err) {
    if (isRateLimitError(err)) {
      throw new RateLimitError('Gemini API 요청 한도(429)에 도달했습니다. 순차 처리 모드로 전환합니다.');
    }
    throw err;
  }
}

/**
 * API 키 연결 간단 확인 (Zero-PII 핑)
 */
export async function verifyGeminiApiKey(apiKey: string): Promise<{ ok: boolean; message: string }> {
  try {
    const ai = createClient(apiKey);
    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: 'Reply with OK only.',
      store: false,
      generation_config: {
        thinking_level: 'minimal',
      },
    });
    if (interaction.output_text) {
      return {
        ok: true,
        message: `${GEMINI_MODEL} 연결 확인 완료`,
      };
    }
    return { ok: false, message: '응답이 비어 있습니다. API 키 권한을 확인해 주세요.' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '알 수 없는 오류';
    return { ok: false, message: `연결 실패: ${msg}` };
  }
}
