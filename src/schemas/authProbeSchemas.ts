import { z } from 'zod';

/**
 * Stage 1: 배치(3~5건) 보고서별 핵심 논리·전문어·출처·인용구 추출 스키마
 */
export const Stage1SignalSchema = z.object({
  anonId: z.string().min(1),
  coreClaims: z.array(z.string()).min(1).max(6),
  citedEvidence: z.array(z.string()).max(6),
  advancedTerms: z.array(z.string()).max(8),
  logicGaps: z.array(z.string()).max(5),
  threeLineSummary: z.array(z.string()).min(1).max(4),
  styleObservation: z.string().min(1),
  referenceQuotes: z.array(z.string()).max(5),
});

export const Stage1BatchResponseSchema = z.object({
  reports: z.array(Stage1SignalSchema).min(1),
});

/**
 * Stage 2: 학생별 1분 구두 확인 질문 3종(Q1/Q2/Q3) + 상/중/하 채점 루브릭 스키마
 */
export const RubricLevelsSchema = z.object({
  high: z.string().min(1),
  medium: z.string().min(1),
  low: z.string().min(1),
});

export const OralProbeQuestionSchema = z.object({
  id: z.enum(['Q1', 'Q2', 'Q3']),
  category: z.enum(['concept', 'evidence', 'process']),
  categoryLabel: z.string().min(1),
  timeLimitSec: z.number().int().min(10).max(60).default(20),
  questionText: z.string().min(5),
  targetExcerpt: z.string().default(''),
  expectedAnswerGuide: z.array(z.string()).min(1).max(5),
  rubricLevels: RubricLevelsSchema,
});

export const OralProbeCardPayloadSchema = z.object({
  anonId: z.string().min(1),
  threeLineSummary: z.array(z.string()).min(1).max(4),
  referenceQuotes: z.array(z.string()).max(5),
  advancedTerms: z.array(z.string()).max(8),
  styleObservation: z.string().default(''),
  questions: z.tuple([
    OralProbeQuestionSchema,
    OralProbeQuestionSchema,
    OralProbeQuestionSchema,
  ]),
});

/**
 * Gemini Interactions API (response_format.schema)용 JSON Schema 정의
 */
export const stage1BatchJsonSchema = {
  type: 'object',
  properties: {
    reports: {
      type: 'array',
      description: '배치로 전달된 익명 보고서별 분석 신호 목록',
      items: {
        type: 'object',
        properties: {
          anonId: { type: 'string', description: '익명 학생 코드 (예: 학생 01)' },
          coreClaims: {
            type: 'array',
            items: { type: 'string' },
            description: '보고서의 핵심 주장 2~4개',
          },
          citedEvidence: {
            type: 'array',
            items: { type: 'string' },
            description: '보고서에 등장한 구체적 수치, 통계, 실험 결과, 출처·인용 사례',
          },
          advancedTerms: {
            type: 'array',
            items: { type: 'string' },
            description: '해당 학년 수준을 초과하거나 학생이 직접 이해했는지 확인할 가치가 있는 전문 용어/개념',
          },
          logicGaps: {
            type: 'array',
            items: { type: 'string' },
            description: '근거와 결론 사이의 논리 비약 또는 추가 설명이 필요한 지점',
          },
          threeLineSummary: {
            type: 'array',
            items: { type: 'string' },
            description: '교사가 5초 만에 파악할 수 있는 보고서 3줄 핵심 요약',
          },
          styleObservation: {
            type: 'string',
            description: 'AI 확률 같은 낙인 표현 없이, 문체·어휘 수준 및 구두 확인 초점을 객관적으로 1문장 요약',
          },
          referenceQuotes: {
            type: 'array',
            items: { type: 'string' },
            description: '면담 시 교사가 짚어볼 보고서 원문 핵심 문장 인용 2~3개',
          },
        },
        required: [
          'anonId',
          'coreClaims',
          'citedEvidence',
          'advancedTerms',
          'logicGaps',
          'threeLineSummary',
          'styleObservation',
          'referenceQuotes',
        ],
      },
    },
  },
  required: ['reports'],
} as const;

export const oralProbeCardJsonSchema = {
  type: 'object',
  properties: {
    anonId: { type: 'string', description: '익명 학생 코드 (예: 학생 01)' },
    threeLineSummary: {
      type: 'array',
      items: { type: 'string' },
      description: '보고서 3줄 핵심 요약',
    },
    referenceQuotes: {
      type: 'array',
      items: { type: 'string' },
      description: '구두 확인 근거가 되는 보고서 원문 인용구 2~3개',
    },
    advancedTerms: {
      type: 'array',
      items: { type: 'string' },
      description: '확인 대상 전문 용어 및 핵심 개념 목록',
    },
    styleObservation: {
      type: 'string',
      description: '비낙인·교육적 관점의 구두 확인 포인트 1줄 안내',
    },
    questions: {
      type: 'array',
      minItems: 3,
      maxItems: 3,
      description: '정확히 3개의 1분 구두 확인 질문 (Q1 용어·개념, Q2 근거·자료, Q3 탐구 과정·확장)',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', enum: ['Q1', 'Q2', 'Q3'] },
          category: { type: 'string', enum: ['concept', 'evidence', 'process'] },
          categoryLabel: {
            type: 'string',
            description: '예: 용어·개념 이해, 자료·근거 검증, 탐구 과정·확장',
          },
          timeLimitSec: { type: 'integer', description: '권장 질문 시간(초), 기본 20' },
          questionText: {
            type: 'string',
            description: '학생에게 직접 건네는 중립적이고 교육적인 1~2문장 구두 질문',
          },
          targetExcerpt: {
            type: 'string',
            description: '질문과 연결된 보고서 본문의 실제 표현 또는 수치 인용',
          },
          expectedAnswerGuide: {
            type: 'array',
            items: { type: 'string' },
            description: '본인이 직접 작성·이해했을 때 답변에 포함될 핵심 키워드/요소 2~4개',
          },
          rubricLevels: {
            type: 'object',
            properties: {
              high: { type: 'string', description: '상(충분히 이해): 자기 말로 정확히 설명하고 맥락을 연결함' },
              medium: { type: 'string', description: '중(부분 이해): 핵심 개념은 아나 근거·예시 설명이 다소 모호함' },
              low: { type: 'string', description: '하(재확인 필요): 보고서 표현의 의미를 설명하지 못하거나 동문서답함' },
            },
            required: ['high', 'medium', 'low'],
          },
        },
        required: [
          'id',
          'category',
          'categoryLabel',
          'timeLimitSec',
          'questionText',
          'targetExcerpt',
          'expectedAnswerGuide',
          'rubricLevels',
        ],
      },
    },
  },
  required: [
    'anonId',
    'threeLineSummary',
    'referenceQuotes',
    'advancedTerms',
    'styleObservation',
    'questions',
  ],
} as const;

export function parseJsonSafely<T extends z.ZodTypeAny>(rawText: string, schema: T): z.output<T> {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed: unknown = JSON.parse(cleaned);
  return schema.parse(parsed);
}
