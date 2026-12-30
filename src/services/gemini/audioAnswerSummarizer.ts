import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { parseJsonSafely } from '../../schemas/authProbeSchemas';
import type { AudioSummaryResult, OralProbeCard } from '../../types/authProbe';
import { blobToBase64 } from '../storage/audioBlobDb';
import { GEMINI_MODEL } from './geminiClient';

const AudioSummaryPayloadSchema = z.object({
  threeLineSummary: z.array(z.string()).min(1).max(4),
  keywordChecks: z
    .array(
      z.object({
        keyword: z.string().min(1),
        met: z.boolean(),
        evidence: z.string(),
      })
    )
    .min(1)
    .max(10),
  suggestedGradeNote: z.string().min(5),
});

const audioSummaryJsonSchema = {
  type: 'object',
  properties: {
    threeLineSummary: {
      type: 'array',
      items: { type: 'string' },
      description: '학생의 실제 구두 답변 핵심 내용 3줄 요약 (객관적 사실 중심)',
    },
    keywordChecks: {
      type: 'array',
      description: '기대 답변 핵심 키워드별 학생 구두 답변 충족 여부 체크리스트',
      items: {
        type: 'object',
        properties: {
          keyword: { type: 'string', description: '기대 답변 핵심 키워드' },
          met: { type: 'boolean', description: '학생이 자기 말로 의미상 충족하여 설명했는지 여부' },
          evidence: { type: 'string', description: '학생의 실제 발언 근거 요약 (미충족 시 미언급/모호 사유)' },
        },
        required: ['keyword', 'met', 'evidence'],
      },
    },
    suggestedGradeNote: {
      type: 'string',
      description: '교사 관찰 소견란에 바로 반영할 수 있는 비낙인·객관적 1줄 평가 메모',
    },
  },
  required: ['threeLineSummary', 'keywordChecks', 'suggestedGradeNote'],
} as const;

/**
 * 교사가 명시적으로 요청한 1건의 구두 면담 녹음 오디오를 gemini-3.5-flash-lite(store: false)로
 * 분석해 3줄 답변 요약 + 기대 답변 키워드 충족 체크리스트를 생성합니다.
 */
export async function summarizeOralAudioAnswer(params: {
  apiKey: string;
  anonId: string;
  round: number;
  audioBlob: Blob;
  mimeType: string;
  probeCard: OralProbeCard;
}): Promise<AudioSummaryResult> {
  const trimmedKey = params.apiKey.trim();
  if (!trimmedKey) {
    throw new Error('AI 구두 답변 요약 및 키워드 체크를 실행하려면 Gemini API 키가 필요합니다.');
  }

  const base64Audio = await blobToBase64(params.audioBlob);
  const cleanMime = params.mimeType.split(';')[0] || 'audio/webm';

  const expectedKeywords = params.probeCard.questions.flatMap((q) =>
    q.expectedAnswerGuide.map((kw) => `[${q.id}] ${kw}`)
  );

  const questionsList = params.probeCard.questions
    .map((q) => `- ${q.id} (${q.categoryLabel}): ${q.questionText}`)
    .join('\n');

  const ai = new GoogleGenAI({ apiKey: trimmedKey });
  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    store: false,
    input: [
      {
        type: 'audio',
        mime_type: cleanMime,
        data: base64Audio,
      },
      {
        type: 'text',
        text: `위 오디오는 교사가 익명 학생(${params.anonId})과 진행한 1분 구두 확인 면담(${params.round}차) 녹음입니다.
아래 질문 목록과 기대 답변 핵심 키워드를 기준으로, 학생의 실제 구두 답변을 객관적으로 요약하고 각 키워드 충족 여부를 JSON으로 정리해 주세요.

[구두 확인 질문]
${questionsList}

[기대 답변 핵심 키워드]
${expectedKeywords.map((k) => `- ${k}`).join('\n')}

[필수 원칙]
1. 학생 성명이 들리더라도 출력 JSON에는 절대 포함하지 마세요.
2. AI 대필 여부 같은 낙인 표현 대신, 학생이 실제로 무엇을 정확히 설명했고 무엇이 미흡했는지 객관적 사실만 기록하세요.`,
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: audioSummaryJsonSchema as unknown as Record<string, unknown>,
    },
    generation_config: {
      thinking_level: 'minimal',
    },
  });

  const parsed = parseJsonSafely(interaction.output_text ?? '', AudioSummaryPayloadSchema);
  return {
    ...parsed,
    anonId: params.anonId,
    round: params.round,
    generatedAt: Date.now(),
  };
}
