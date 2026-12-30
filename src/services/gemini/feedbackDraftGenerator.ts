import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { parseJsonSafely } from '../../schemas/authProbeSchemas';
import type {
  AssignmentConfig,
  OralGradingRecord,
  OralProbeCard,
  StudentFeedbackDraft,
} from '../../types/authProbe';
import { GEMINI_MODEL } from './geminiClient';

const FeedbackDraftPayloadSchema = z.object({
  studentFeedback: z.string().min(10),
  neisDraft: z.string().min(20),
  strengths: z.array(z.string()).min(1).max(4),
  nextSteps: z.array(z.string()).min(1).max(4),
});

const feedbackDraftJsonSchema = {
  type: 'object',
  properties: {
    studentFeedback: {
      type: 'string',
      description: '학생에게 직접 전달할 따뜻하고 구체적인 성장 중심 피드백 (2~3문장, 비낙인)',
    },
    neisDraft: {
      type: 'string',
      description:
        'NEIS 교과 세부능력 및 특기사항(세특) 참고 초안 (명사형/관찰 서술형 ~함/~임 어미, 220~360자, 학생 실명·AI 의심 표현 절대 금지)',
    },
    strengths: {
      type: 'array',
      items: { type: 'string' },
      description: '구두 확인에서 드러난 학생의 강점 2~3개',
    },
    nextSteps: {
      type: 'array',
      items: { type: 'string' },
      description: '후속 탐구 및 보완 제안 1~3개',
    },
  },
  required: ['studentFeedback', 'neisDraft', 'strengths', 'nextSteps'],
} as const;

/**
 * API 키가 없거나 오프라인 상태에서 즉시 활용할 수 있는 로컬 초안 생성기
 */
export function buildLocalFallbackFeedbackDraft(
  config: AssignmentConfig,
  card: OralProbeCard,
  record: OralGradingRecord
): StudentFeedbackDraft {
  const q1 = record.scores.Q1 ?? '중';
  const q2 = record.scores.Q2 ?? '중';
  const q3 = record.scores.Q3 ?? '중';
  const summaryCore = card.threeLineSummary[0] ?? `${config.assignmentTitle} 주제를 탐구함`;
  const termHint = card.advancedTerms.slice(0, 2).join(', ') || `${config.subject} 핵심 개념`;

  const strengths: string[] = [];
  const nextSteps: string[] = [];

  if (q1 === '상') strengths.push(`${termHint} 등 보고서 핵심 개념을 자기 말로 정확히 설명함`);
  else nextSteps.push(`${termHint}의 정의와 원리를 일상 언어로 정리해 보는 연습 권장`);

  if (q2 === '상') strengths.push('제시한 자료·수치의 출처와 결론 연결 근거를 논리적으로 소명함');
  else nextSteps.push('인용한 수치·실험 자료의 출처와 변인 통제 근거를 명확히 기록할 필요 있음');

  if (q3 === '상') strengths.push('탐구 과정의 시행착오와 반론에 대한 주체적인 보완 아이디어를 제시함');
  else nextSteps.push('탐구 한계와 반대 관점에 대한 보완 방안을 스스로 확장해 보길 권장함');

  if (strengths.length === 0) {
    strengths.push(`${config.assignmentTitle} 주제에 관심을 갖고 자료를 조사·정리함`);
  }
  if (nextSteps.length === 0) {
    nextSteps.push('후속 심화 실험이나 다른 조건에서의 비교 탐구로 확장해 볼 것을 권장함');
  }

  const noteClause = record.teacherNote.trim()
    ? ` 구두 확인 과정에서 ${record.teacherNote.trim()} 점이 돋보임.`
    : '';

  const verdictLine =
    record.finalVerdict === '재확인 필요'
      ? '핵심 용어와 조사 근거를 자신의 언어로 재정리하는 보완 면담을 통해 탐구 이해도를 한층 높일 수 있음.'
      : record.finalVerdict === '부분 이해(보완)'
        ? '주요 탐구 흐름을 이해하고 있으며, 근거 자료의 출처와 한계 분석을 보완하면 완성도가 더욱 높아질 것으로 기대됨.'
        : '보고서 핵심 개념과 자료 근거를 자기 언어로 명확히 설명하여 깊이 있는 주제 이해도를 보임.';

  const studentFeedback = `${summaryCore} 탐구에서 ${strengths[0]} 점이 인상적이었습니다. ${
    nextSteps[0]
  } 방향으로 한 걸음 더 발전시켜 보면 더욱 탄탄한 탐구로 이어질 것입니다.`;

  const neisDraft = `'${config.assignmentTitle}' 수행평가에서 ${summaryCore.replace(/\.$/, '')} 과정을 체계적으로 정리함. 특히 ${termHint}과 관련된 구두 확인 평가에서 ${verdictLine}${noteClause}`;

  return {
    anonId: card.anonId,
    studentFeedback,
    neisDraft,
    strengths,
    nextSteps,
    generatedAt: Date.now(),
    source: 'local-fallback',
  };
}

/**
 * 구두 확인 결과(익명 요약 + Q1/Q2/Q3 수준 + 교사 관찰 메모)를 바탕으로
 * 비낙인 성장 피드백 및 NEIS 세특 참고 초안을 생성합니다. (Zero-PII · store: false)
 */
export async function generateStudentFeedbackDraft(
  apiKey: string,
  config: AssignmentConfig,
  card: OralProbeCard,
  record: OralGradingRecord,
  studentRealNameToStrip = ''
): Promise<StudentFeedbackDraft> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    return buildLocalFallbackFeedbackDraft(config, card, record);
  }

  // 교사 메모에 실수로 학생 실명이 적혔더라도 API 전송 전 제거
  let safeTeacherNote = record.teacherNote.trim();
  if (studentRealNameToStrip && studentRealNameToStrip.length >= 2) {
    safeTeacherNote = safeTeacherNote.split(studentRealNameToStrip).join('학생');
  }

  const ai = new GoogleGenAI({ apiKey: trimmedKey });
  const prompt = `당신은 대한민국 중·고등학교 교과 교사의 과정 중심 평가 및 학교생활기록부 세부능력 및 특기사항(세특) 작성을 돕는 교육 전문가입니다.

[평가 정보]
- 교과/학년: ${config.subject} (${config.grade})
- 과제 주제: ${config.assignmentTitle}
- 학생 익명 코드: ${card.anonId}
- 보고서 3줄 요약: ${card.threeLineSummary.join(' / ')}
- 주요 확인 용어: ${card.advancedTerms.join(', ') || '없음'}
- 1분 구두 확인 응답 수준: Q1(용어·개념)=${record.scores.Q1 ?? '미채점'}, Q2(자료·근거)=${record.scores.Q2 ?? '미채점'}, Q3(탐구 과정)=${record.scores.Q3 ?? '미채점'}
- 최종 판정: ${record.finalVerdict ?? '판정 진행 중'}
- 교사 관찰 메모: ${safeTeacherNote || '특이 메모 없음'}

[필수 작성 원칙]
1. "AI 대필 의심", "표절", "부정행위" 같은 낙인성 표현을 절대 쓰지 마세요.
2. '재확인 필요'나 '하' 수준이 있는 경우에도 교육적·성장 관점에서 "추가 보완이 필요한 영역" 중심으로 객관적이고 절제되게 서술하세요.
3. neisDraft는 학교생활기록부 기재 요령에 맞춰 학생 실명·학교명 없이 명사형 종결(~함, ~보임, ~제시함)로 220~350자 분량으로 작성하세요.
4. studentFeedback은 학생에게 직접 건넬 수 있는 따뜻하고 구체적인 피드백 2~3문장으로 작성하세요.`;

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: prompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: feedbackDraftJsonSchema as unknown as Record<string, unknown>,
    },
    generation_config: {
      thinking_level: 'minimal',
    },
  });

  const rawText = interaction.output_text ?? '';
  if (!rawText.trim()) {
    return buildLocalFallbackFeedbackDraft(config, card, record);
  }

  const parsed = parseJsonSafely(rawText, FeedbackDraftPayloadSchema);
  return {
    ...parsed,
    anonId: card.anonId,
    generatedAt: Date.now(),
    source: 'gemini',
  };
}
