import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { getSubjectPreset } from '../../data/subjectPresets';
import {
  OralProbeCardPayloadSchema,
  OralProbeQuestionSchema,
  oralProbeCardJsonSchema,
  parseJsonSafely,
} from '../../schemas/authProbeSchemas';
import type {
  AssignmentConfig,
  GroupMemberInput,
  LocalStudentIdentity,
  OralGradingRecord,
  OralProbeCard,
  OralProbeQuestion,
  StudentReportDoc,
} from '../../types/authProbe';
import { splitReportSentences } from '../analyzer/internalSimilarity';
import { GEMINI_MODEL } from './geminiClient';

const MEMBER_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

/**
 * 모둠 보고서 1건을 모둠원 N명(2~6명)의 개별 구두 확인 대상(StudentReportDoc + LocalStudentIdentity)으로 전개합니다.
 * 동일 모둠원은 같은 groupParentId를 공유하므로 내부 표절 검사에서 서로 오탐되지 않습니다.
 */
export function expandGroupReportToMembers(
  baseReport: StudentReportDoc,
  baseIdentity: LocalStudentIdentity,
  groupName: string,
  members: GroupMemberInput[]
): {
  memberIdentities: Record<string, LocalStudentIdentity>;
  memberReports: StudentReportDoc[];
} {
  const validMembers = members.filter((m) => m.studentName.trim().length > 0);
  const groupParentId = baseReport.groupParentId || `grp-${baseReport.id}`;
  const safeGroupName = groupName.trim() || `${baseReport.anonId} 모둠`;

  const memberIdentities: Record<string, LocalStudentIdentity> = {};
  const memberReports: StudentReportDoc[] = [];

  validMembers.forEach((member, idx) => {
    const suffix = MEMBER_LETTERS[idx] ?? String(idx + 1);
    const memberAnonId = `${safeGroupName}-${suffix}`;
    const assignedRole = member.assignedRole.trim() || `역할 ${suffix}`;

    memberIdentities[memberAnonId] = {
      anonId: memberAnonId,
      studentNumber: member.studentNumber.trim(),
      studentName: member.studentName.trim(),
      originalFileName: baseIdentity.originalFileName,
      fileType: baseIdentity.fileType,
      groupName: safeGroupName,
      memberRole: assignedRole,
    };

    memberReports.push({
      ...baseReport,
      id: `${groupParentId}-m${idx + 1}`,
      anonId: memberAnonId,
      groupParentId,
      groupName: safeGroupName,
      memberRole: assignedRole,
    });
  });

  return { memberIdentities, memberReports };
}

/**
 * 오프라인/API 키 미입력 시 모둠원 역할별 비중복 구두 확인 카드를 로컬에서 생성합니다.
 */
export function buildLocalGroupMemberCard(
  memberReport: StudentReportDoc,
  memberIndex: number,
  config: AssignmentConfig
): OralProbeCard {
  const sentences = splitReportSentences(memberReport.redactedText);
  const pickSentence = (offset: number) =>
    sentences[(memberIndex * 2 + offset) % Math.max(1, sentences.length)] ??
    '모둠 보고서 본문 핵심 구절';

  const role = memberReport.memberRole || '담당 영역';
  const groupLabel = memberReport.groupName || '모둠';

  return {
    anonId: memberReport.anonId,
    threeLineSummary: [
      `[${groupLabel} · 담당 역할: ${role}] 모둠 공동 보고서의 개인별 실제 기여도와 이해도를 검증합니다.`,
      sentences[0]?.slice(0, 95) ?? `${config.assignmentTitle} 모둠 탐구 보고서`,
      sentences[sentences.length - 1]?.slice(0, 95) ?? '결론 및 모둠 제언 영역',
    ],
    referenceQuotes: sentences.slice(0, 3),
    advancedTerms: [role, `${config.subject} 핵심 개념`],
    styleObservation: `모둠 보고서 기여도 확인 모드 — 담당 역할('${role}') 중심의 비중복 질문으로 설계되었습니다.`,
    questions: [
      {
        id: 'Q1',
        category: 'concept',
        categoryLabel: `역할 핵심 개념 (${role})`,
        timeLimitSec: 20,
        questionText: `이번 모둠 탐구에서 맡은 '${role}' 영역과 관련해, 보고서에 정리된 핵심 원리나 용어를 자기 말로 쉽게 설명해 볼까요?`,
        targetExcerpt: pickSentence(0),
        expectedAnswerGuide: [`'${role}' 영역의 핵심 개념 정확히 이해`, '본인 담당 부분의 원리 설명'],
        rubricLevels: {
          high: '본인이 맡은 역할 영역의 핵심 원리를 막힘없이 자기 언어로 설명함',
          medium: '큰 주제는 알지만 담당 영역의 세부 개념 설명이 다소 모호함',
          low: '담당 역할 영역의 핵심 개념을 설명하지 못함',
        },
      },
      {
        id: 'Q2',
        category: 'evidence',
        categoryLabel: '본인 기여·근거 검증',
        timeLimitSec: 20,
        questionText: `보고서의 "${pickSentence(1).slice(0, 52)}…" 부분을 작성하거나 검증할 때, 본인이 직접 조사·측정·정리한 구체적 기여는 무엇이었나요?`,
        targetExcerpt: pickSentence(1),
        expectedAnswerGuide: ['본인이 직접 수행한 조사/실험/분석 작업 구체적 언급', '자료 출처 또는 판단 근거 제시'],
        rubricLevels: {
          high: '본인이 직접 수행한 작업과 그 근거 자료를 구체적 수치·경험과 함께 제시함',
          medium: '모둠이 함께 했다는 수준으로 답하며 본인 고유 기여 설명이 약함',
          low: '보고서 해당 내용의 작성 경위나 본인 기여를 설명하지 못함',
        },
      },
      {
        id: 'Q3',
        category: 'process',
        categoryLabel: '모둠 협업·결론 연결',
        timeLimitSec: 20,
        questionText: `다른 모둠원이 맡은 파트와 본인의 '${role}' 결과가 합쳐져 최종 결론으로 이어질 때, 의견 조율이나 수정이 필요했던 지점은 무엇이었나요?`,
        targetExcerpt: sentences[sentences.length - 1] ?? '모둠 최종 결론',
        expectedAnswerGuide: ['타 모둠원 파트와의 연결성 이해', '협업 과정의 수정·보완 경험 서술'],
        rubricLevels: {
          high: '본인 역할뿐 아니라 모둠 전체 결론의 논리적 연결과 협업 조율 과정을 구체적으로 말함',
          medium: '본인 파트만 단편적으로 답하고 전체 결론과의 연결이 약함',
          low: '모둠 전체 탐구 흐름과 결론을 파악하지 못함',
        },
      },
    ],
    generatedAt: Date.now(),
    source: 'local-fallback',
  };
}

const GroupCardsResponseSchema = z.object({
  memberCards: z.array(OralProbeCardPayloadSchema).min(1),
});

const groupCardsJsonSchema = {
  type: 'object',
  properties: {
    memberCards: {
      type: 'array',
      items: oralProbeCardJsonSchema,
      description: '모둠원별 서로 겹치지 않는 1분 구두 확인 질문 카드 목록',
    },
  },
  required: ['memberCards'],
} as const;

/**
 * 모둠 보고서 1건에서 모둠원 N명 각각의 역할에 맞춘 '서로 겹치지 않는(non-overlapping)'
 * 구두 확인 질문 카드를 Gemini 3.5 Flash-Lite로 한 번에 생성합니다.
 */
export async function generateGroupMemberProbeCards(
  apiKey: string,
  config: AssignmentConfig,
  memberReports: StudentReportDoc[]
): Promise<Record<string, OralProbeCard>> {
  if (memberReports.length === 0) return {};

  if (!apiKey.trim()) {
    const fallbackMap: Record<string, OralProbeCard> = {};
    memberReports.forEach((rep, idx) => {
      fallbackMap[rep.anonId] = buildLocalGroupMemberCard(rep, idx, config);
    });
    return fallbackMap;
  }

  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
  const preset = getSubjectPreset(config.presetId);
  const baseText = memberReports[0].redactedText.slice(0, 6500);

  const memberRosterDesc = memberReports
    .map((m) => `- anonId: "${m.anonId}" / 담당 역할: "${m.memberRole || '공동 참여'}"`)
    .join('\n');

  const prompt = `교과/학년: ${config.subject} (${config.grade}) / 유형: ${preset.label} / 과제 주제: ${config.assignmentTitle}
아래 1건의 모둠 공동 탐구보고서에 대해, 모둠원 ${memberReports.length}명 각각의 실제 기여도와 이해도를 공정하게 검증할 수 있는 구두 확인 질문 카드를 JSON으로 생성해 주세요.

[모둠원 목록 (익명 코드 및 담당 역할)]
${memberRosterDesc}

[필수 원칙]
1. 모둠원끼리 질문이 중복되지 않도록 서로 다른 용어·수치·문단·협업 관점을 배분하세요.
2. 각 모둠원의 Q1·Q2는 본인이 맡은 역할과 직결된 개념/근거를, Q3는 다른 모둠원 결과와의 연결 및 협업 과정을 묻도록 설계하세요.
3. "무임승차했는지" 추궁하는 유도심문을 금지하고 교육적·중립적 어조를 유지하세요.
4. 각 카드의 anonId는 위 목록의 문자열과 정확히 일치해야 합니다.

[모둠 보고서 본문(익명)]
${baseText}`;

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: prompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: groupCardsJsonSchema as unknown as Record<string, unknown>,
    },
    generation_config: {
      thinking_level: 'medium',
    },
  });

  const rawText = interaction.output_text ?? '';
  const parsed = parseJsonSafely(rawText, GroupCardsResponseSchema);
  const result: Record<string, OralProbeCard> = {};

  for (const card of parsed.memberCards) {
    result[card.anonId] = {
      ...card,
      generatedAt: Date.now(),
      source: 'gemini',
    };
  }

  // 누락된 모둠원이 있다면 로컬 폴백 보완
  memberReports.forEach((rep, idx) => {
    if (!result[rep.anonId]) {
      result[rep.anonId] = buildLocalGroupMemberCard(rep, idx, config);
    }
  });

  return result;
}

const FollowUpQuestionsSchema = z.object({
  questions: z.array(OralProbeQuestionSchema).min(2).max(3),
});

const followUpJsonSchema = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      minItems: 3,
      maxItems: 3,
      items: oralProbeCardJsonSchema.properties.questions.items,
    },
  },
  required: ['questions'],
} as const;

/**
 * 1차 면담에서 '재확인 필요' 또는 '부분 이해(보완)' 판정을 받은 학생을 위해
 * 1차 질문과 겹치지 않는 2차 보완 재면담 전용 질문 3종을 생성합니다.
 */
export async function generateFollowUpRoundQuestions(
  apiKey: string,
  config: AssignmentConfig,
  report: StudentReportDoc,
  existingCard: OralProbeCard,
  previousRecord?: OralGradingRecord
): Promise<OralProbeQuestion[]> {
  const weakAreas = (['Q1', 'Q2', 'Q3'] as const)
    .filter((qId) => {
      const g = previousRecord?.scores[qId];
      return g === '하' || g === '중';
    })
    .join(', ');

  if (!apiKey.trim()) {
    const sentences = splitReportSentences(report.redactedText);
    return [
      {
        id: 'Q1',
        category: 'concept',
        categoryLabel: '2차 보완 · 핵심 개념 재확인',
        timeLimitSec: 20,
        questionText: `1차 면담 이후 보고서를 다시 살펴보며 정리한 핵심 개념 1가지를 고르고, 처음보다 더 쉬운 비유로 다시 설명해 볼까요?`,
        targetExcerpt: sentences[0] ?? '보고서 핵심 개념',
        expectedAnswerGuide: ['보완 학습한 개념의 핵심 의미', '자기만의 예시·비유 제시'],
        rubricLevels: {
          high: '1차 때 미흡했던 개념을 스스로 보완해 정확하고 쉽게 설명함',
          medium: '개념 방향은 잡았으나 예시 연결이 다소 부족함',
          low: '보완 면담에서도 핵심 개념을 설명하지 못함',
        },
      },
      {
        id: 'Q2',
        category: 'evidence',
        categoryLabel: '2차 보완 · 근거·출처 소명',
        timeLimitSec: 20,
        questionText: `보고서에서 가장 중요하다고 생각하는 근거 자료나 수치 1가지를 직접 짚어보고, 그 근거가 결론을 어떻게 지지하는지 단계별로 설명해 볼까요?`,
        targetExcerpt: sentences[Math.floor(sentences.length / 2)] ?? '본문 근거 문장',
        expectedAnswerGuide: ['구체적 근거·수치 선택', '근거→결론 인과 설명'],
        rubricLevels: {
          high: '근거와 결론의 논리적 연결을 명확하게 소명함',
          medium: '근거는 찾았으나 결론과의 연결 설명이 부분적임',
          low: '근거 자료의 의미를 설명하지 못함',
        },
      },
      {
        id: 'Q3',
        category: 'process',
        categoryLabel: '2차 보완 · 자기 성찰 및 수정안',
        timeLimitSec: 20,
        questionText: `지금 이 보고서에서 단 한 문단만 자신의 언어로 새로 고쳐 쓴다면 어느 부분을 어떻게 바꾸고 싶나요?`,
        targetExcerpt: sentences[sentences.length - 1] ?? '결론 문단',
        expectedAnswerGuide: ['보고서 취약/어려운 문단 스스로 식별', '구체적 개선 방향 제시'],
        rubricLevels: {
          high: '보고서의 구체적 한계를 짚고 자신만의 언어로 개선안을 제시함',
          medium: '일반적 수정 의향만 밝힘',
          low: '보고서 내용과 연결된 수정안을 제시하지 못함',
        },
      },
    ];
  }

  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
  const prevQuestionsDesc = existingCard.questions
    .map((q) => `- ${q.id}: ${q.questionText}`)
    .join('\n');

  const prompt = `교과/학년: ${config.subject} (${config.grade}) / 과제 주제: ${config.assignmentTitle}
익명 학생(${report.anonId})의 1차 구두 면담 이후, 실제 이해도 향상 여부를 확인하기 위한 **2차 보완 재면담 전용 질문 3개(Q1, Q2, Q3)**를 JSON으로 생성해 주세요.

[1차 면담 기존 질문 (중복 회피 필수)]
${prevQuestionsDesc}
- 1차 보완 필요 영역: ${weakAreas || '전반적 이해도 재확인'}
- 1차 교사 관찰 메모: ${previousRecord?.teacherNote || '없음'}

[설계 원칙]
1. 1차 질문과 다른 각도·구절에서 접근하되, 학생이 1차 면담 이후 스스로 보고서를 다시 공부하고 이해했는지 공정하게 확인할 수 있는 질문으로 작성하세요.
2. categoryLabel에는 "2차 보완 · ..." 형태로 표기하고 비낙인·성장 중심 어조를 유지하세요.

[보고서 본문(익명)]
${report.redactedText.slice(0, 6000)}`;

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: prompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: followUpJsonSchema as unknown as Record<string, unknown>,
    },
    generation_config: {
      thinking_level: 'medium',
    },
  });

  const parsed = parseJsonSafely(interaction.output_text ?? '', FollowUpQuestionsSchema);
  return parsed.questions;
}
