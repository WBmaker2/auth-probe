import { describe, expect, it } from 'vitest';
import { buildSampleDataset } from '../data/sampleReports';
import { analyzeInternalSimilarity } from '../services/analyzer/internalSimilarity';
import {
  computeVectorCosine,
  mergeSemanticSimilarityAlerts,
} from '../services/analyzer/semanticSimilarity';
import { buildOralGradingCsv } from '../services/export/oralCsvExporter';
import {
  buildLocalGroupMemberCard,
  expandGroupReportToMembers,
  generateFollowUpRoundQuestions,
} from '../services/gemini/groupProbeGenerator';
import { matchRosterToIdentities, parseRosterText } from '../services/roster/rosterMatcher';
import {
  DEFAULT_SCORING_POLICY,
  calculateStudentScore,
} from '../services/scoring/scoringCalculator';
import type { OralGradingRecord, ScoringPolicy } from '../types/authProbe';

describe('AuthProbe v3.0 4대 트랙 단위 테스트', () => {
  it('Track 1: NEIS 탭/공백 명렬표를 파싱하고 제출 매칭·미제출 학생을 정확히 추출한다', () => {
    const demo = buildSampleDataset();
    const rawRoster = `학번\t성명
10201\t김도윤
10202\t이서진
10299\t미제출학생`;

    const parsed = parseRosterText(rawRoster);
    expect(parsed).toHaveLength(3);

    const match = matchRosterToIdentities(parsed, demo.identities);
    expect(match.matchedCount).toBe(2);
    expect(match.missingStudents).toHaveLength(1);
    expect(match.missingStudents[0].studentName).toBe('미제출학생');
  });

  it('Track 1: 모둠 보고서 1건을 3명으로 분할해도 모둠원 간 내부 표절 오탐이 없고 역할별 카드와 2차 보완 질문이 생성된다', async () => {
    const demo = buildSampleDataset();
    const baseReport = demo.reports[0];
    const baseIdentity = demo.identities[baseReport.anonId];

    const { memberIdentities, memberReports } = expandGroupReportToMembers(
      baseReport,
      baseIdentity,
      '1모둠',
      [
        { studentNumber: '10201', studentName: '김도윤', assignedRole: '실험 설계·측정' },
        { studentNumber: '10212', studentName: '서지우', assignedRole: '이론·자료 조사' },
        { studentNumber: '10213', studentName: '임하준', assignedRole: '결과 분석·결론' },
      ]
    );

    expect(memberReports).toHaveLength(3);
    expect(Object.keys(memberIdentities)).toEqual(['1모둠-A', '1모둠-B', '1모둠-C']);

    // 동일 모둠원끼리는 본문이 같아도 내부 표절 알림에서 제외되어야 함
    const alerts = analyzeInternalSimilarity(memberReports);
    expect(alerts).toHaveLength(0);

    // 역할별 로컬 카드 생성
    const cardA = buildLocalGroupMemberCard(memberReports[0], 0, demo.config);
    expect(cardA.questions[0].questionText).toContain('실험 설계·측정');

    // 2차 보완 재면담 신규 질문 생성 (오프라인 모드)
    const followUps = await generateFollowUpRoundQuestions(
      '',
      demo.config,
      baseReport,
      demo.demoCards['학생 01'],
      {
        anonId: '학생 01',
        scores: { Q1: '하', Q2: '중', Q3: '중' },
        finalVerdict: '재확인 필요',
        teacherNote: '열분해 개념 보완 필요',
        completed: true,
        updatedAt: Date.now(),
      }
    );
    expect(followUps).toHaveLength(3);
    expect(followUps[0].categoryLabel).toContain('2차 보완');
  });

  it('Track 2: 어휘 유사도 <30%이지만 임베딩 의미 유사도 >=82%인 쌍을 패러프레이징 참고 신호로 검출한다', () => {
    const demo = buildSampleDataset();
    const pair = [demo.reports[0], demo.reports[3]]; // 서로 어휘가 다른 2건
    const lexicalAlerts = analyzeInternalSimilarity(pair);
    expect(lexicalAlerts).toHaveLength(0);

    // 매우 유사한 의미 벡터 시뮬레이션 (코사인 ~0.94)
    const vecA = [0.8, 0.5, 0.3, 0.1];
    const vecB = [0.78, 0.52, 0.33, 0.08];
    expect(computeVectorCosine(vecA, vecB)).toBeGreaterThan(0.95);

    const merged = mergeSemanticSimilarityAlerts(pair, lexicalAlerts, {
      [pair[0].anonId]: vecA,
      [pair[1].anonId]: vecB,
    });

    expect(merged).toHaveLength(1);
    expect(merged[0].sourceType).toBe('semantic');
    expect(merged[0].isParaphraseSuspect).toBe(true);
    expect(merged[0].semanticPercent).toBeGreaterThanOrEqual(95);
  });

  it('Track 3: 독립 배점 모드와 보고서 원점수×이해도 비율 모드 모두 정확히 환산하고 CSV에 이력과 함께 반영한다', () => {
    const demo = buildSampleDataset();
    const record: OralGradingRecord = {
      anonId: '학생 01',
      scores: { Q1: '상', Q2: '중', Q3: '상' },
      finalVerdict: '이해 확인',
      teacherNote: '2차 보완 면담으로 최종 확인',
      rawReportScore: 18,
      completed: true,
      activeRound: 2,
      attempts: [
        {
          round: 1,
          conductedAt: Date.now() - 86400000,
          scores: { Q1: '중', Q2: '하', Q3: '중' },
          finalVerdict: '재확인 필요',
          teacherNote: '1차 수치 출처 불명확',
        },
      ],
      updatedAt: Date.now(),
    };

    // 1) 독립 배점 (5*1 + 5*0.75 + 5*1 = 13.75 / 15점)
    const indep = calculateStudentScore(DEFAULT_SCORING_POLICY, record);
    expect(indep.finalScore).toBe(13.75);
    expect(indep.maxScore).toBe(15);

    // 2) 비율 환산 모드 (원점수 18 * 부분 이해 85% = 15.3 / 20점)
    const multPolicy: ScoringPolicy = {
      ...DEFAULT_SCORING_POLICY,
      mode: 'multiplier',
    };
    const mult = calculateStudentScore(multPolicy, {
      ...record,
      finalVerdict: '부분 이해(보완)',
    });
    expect(mult.finalScore).toBe(15.3);
    expect(mult.maxScore).toBe(20);

    // 3) CSV 출력에 환산 점수, 2차 차수, 1차 이력 포함 검증
    const csv = buildOralGradingCsv({
      config: { ...demo.config, scoringPolicy: DEFAULT_SCORING_POLICY },
      identities: demo.identities,
      reports: [demo.reports[0]],
      similarityAlerts: [],
      gradingRecords: { '학생 01': record },
      includeRealNames: true,
    });
    expect(csv).toContain('환산 점수');
    expect(csv).toContain('13.75');
    expect(csv).toContain('2차');
    expect(csv).toContain('1차 수치 출처 불명확');
  });
});
