import type {
  GradeLevel,
  OralGradingRecord,
  ScoringPolicy,
} from '../../types/authProbe';

export const DEFAULT_SCORING_POLICY: ScoringPolicy = {
  mode: 'independent',
  qWeights: {
    Q1: 5,
    Q2: 5,
    Q3: 5,
  },
  gradeRatios: {
    상: 1.0,
    중: 0.75,
    하: 0.5,
  },
  baseReportMaxScore: 20,
  verdictMultipliers: {
    '이해 확인': 1.0,
    '부분 이해(보완)': 0.85,
    '재확인 필요': 0.6,
  },
};

export const DEFAULT_OBSERVATION_STAMPS: string[] = [
  '핵심 개념을 자기 말로 명쾌히 설명함',
  '수치·자료 출처와 근거를 정확히 소명함',
  '탐구 한계와 반론에 창의적 보완안을 제시함',
  '용어 뜻풀이는 다소 모호하나 전체 흐름을 이해함',
  '수치·출처 기억이 불명확하여 보완 확인 필요',
  '2차 보완 면담을 통해 본인 이해도 최종 확인함',
];

export interface CalculatedScoreResult {
  scored: boolean;
  finalScore: number;
  maxScore: number;
  percentage: number;
  displayText: string;
  breakdownText: string;
}

function roundScore(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * 구두 확인 응답 수준(Q1/Q2/Q3) 및 최종 판정을 학교 수행평가 배점으로 환산합니다.
 * - independent 모드: Q1·Q2·Q3 문항별 가중치 × 상/중/하 반영 비율 합산 (예: 15점 만점)
 * - multiplier 모드: 보고서 원점수 × 최종 판정 반영 비율 (예: 20점 × 85% = 17점)
 */
export function calculateStudentScore(
  policyInput?: ScoringPolicy,
  record?: OralGradingRecord
): CalculatedScoreResult {
  const policy = policyInput ?? DEFAULT_SCORING_POLICY;

  if (policy.mode === 'multiplier') {
    const maxScore = Math.max(1, policy.baseReportMaxScore);
    const rawScore = record?.rawReportScore ?? maxScore;

    if (!record || (!record.finalVerdict && !record.scores.Q1 && !record.scores.Q2 && !record.scores.Q3)) {
      return {
        scored: false,
        finalScore: 0,
        maxScore,
        percentage: 0,
        displayText: `- / ${maxScore}점`,
        breakdownText: '채점 대기 중',
      };
    }

    let multiplier = 1.0;
    let label = '';
    if (record.finalVerdict) {
      multiplier = policy.verdictMultipliers[record.finalVerdict] ?? 1.0;
      label = `${record.finalVerdict} (${Math.round(multiplier * 100)}%)`;
    } else {
      const vals = [record.scores.Q1, record.scores.Q2, record.scores.Q3].filter(
        Boolean
      ) as GradeLevel[];
      const avgRatio =
        vals.reduce((sum, g) => sum + policy.gradeRatios[g], 0) / Math.max(1, vals.length);
      multiplier = avgRatio;
      label = `평균 비율 (${Math.round(multiplier * 100)}%)`;
    }

    const finalScore = roundScore(rawScore * multiplier);
    const percentage = Math.round((finalScore / maxScore) * 100);
    return {
      scored: true,
      finalScore,
      maxScore,
      percentage,
      displayText: `${finalScore} / ${maxScore}점`,
      breakdownText: `원점수 ${rawScore}점 × ${label}`,
    };
  }

  // independent 모드 (독립 배점)
  const maxScore = roundScore(policy.qWeights.Q1 + policy.qWeights.Q2 + policy.qWeights.Q3);
  if (!record || (!record.scores.Q1 && !record.scores.Q2 && !record.scores.Q3)) {
    return {
      scored: false,
      finalScore: 0,
      maxScore,
      percentage: 0,
      displayText: `- / ${maxScore}점`,
      breakdownText: '채점 대기 중',
    };
  }

  const parts: string[] = [];
  let sum = 0;

  (['Q1', 'Q2', 'Q3'] as const).forEach((qId) => {
    const grade = record.scores[qId];
    if (grade) {
      const pts = roundScore(policy.qWeights[qId] * policy.gradeRatios[grade]);
      sum += pts;
      parts.push(`${qId}:${pts}`);
    } else {
      parts.push(`${qId}:-`);
    }
  });

  const finalScore = roundScore(sum);
  const percentage = maxScore > 0 ? Math.round((finalScore / maxScore) * 100) : 0;

  return {
    scored: true,
    finalScore,
    maxScore,
    percentage,
    displayText: `${finalScore} / ${maxScore}점`,
    breakdownText: parts.join(' + '),
  };
}
