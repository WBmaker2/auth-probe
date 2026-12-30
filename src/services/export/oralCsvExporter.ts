import type {
  AssignmentConfig,
  LocalStudentIdentity,
  OralGradingRecord,
  SimilarityAlert,
  StudentFeedbackDraft,
  StudentReportDoc,
} from '../../types/authProbe';
import { getStudentSimilaritySummary } from '../analyzer/internalSimilarity';
import { calculateStudentScore } from '../scoring/scoringCalculator';

export interface OralCsvExportInput {
  config: AssignmentConfig;
  identities: Record<string, LocalStudentIdentity>;
  reports: StudentReportDoc[];
  similarityAlerts: SimilarityAlert[];
  gradingRecords: Record<string, OralGradingRecord>;
  feedbackDrafts?: Record<string, StudentFeedbackDraft>;
  includeRealNames: boolean;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

/**
 * 수행평가 점수 반영용 UTF-8 BOM CSV 문자열을 브라우저 로컬에서만 생성합니다.
 * 출력 시점에만 로컬 LocalStudentIdentity(학번·성명), 환산 점수, 1차→2차 면담 이력을 결합합니다.
 */
export function buildOralGradingCsv(input: OralCsvExportInput): string {
  const {
    config,
    identities,
    reports,
    similarityAlerts,
    gradingRecords,
    feedbackDrafts = {},
    includeRealNames,
  } = input;

  const headers = [
    '익명코드',
    '학번',
    '성명',
    '모둠/역할',
    '내부 유사도(%)',
    '의미 유사도(%)',
    '문체 급변 참고',
    '면담 차수',
    'Q1(용어·개념)',
    'Q2(자료·근거)',
    'Q3(탐구 과정)',
    '최종 판정',
    '환산 점수',
    '배점 만점',
    '면담 완료',
    '교사 메모',
    '1차 면담 이력',
    '학생 성장 피드백',
    'NEIS 세특 참고 초안',
  ];

  const rows: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const report of reports) {
    const id = identities[report.anonId];
    const sim = getStudentSimilaritySummary(report.anonId, similarityAlerts);
    const maxSemantic = sim.relatedAlerts.reduce(
      (max, a) => Math.max(max, a.semanticPercent ?? 0),
      0
    );
    const rec = gradingRecords[report.anonId];
    const draft = feedbackDrafts[report.anonId];
    const scoreResult = calculateStudentScore(config.scoringPolicy, rec);

    const groupRole = report.groupName
      ? `${report.groupName}${report.memberRole ? ` (${report.memberRole})` : ''}`
      : '';

    const roundLabel = `${rec?.activeRound ?? 1}차`;
    const firstAttempt = rec?.attempts?.find((a) => a.round === 1);
    const firstAttemptSummary = firstAttempt
      ? `1차(${firstAttempt.finalVerdict ?? '-'}): Q1:${firstAttempt.scores.Q1 ?? '-'}/Q2:${
          firstAttempt.scores.Q2 ?? '-'
        }/Q3:${firstAttempt.scores.Q3 ?? '-'} ${firstAttempt.teacherNote || ''}`.trim()
      : '';

    const row = [
      report.anonId,
      includeRealNames ? id?.studentNumber ?? '' : '',
      includeRealNames ? id?.studentName ?? report.anonId : report.anonId,
      groupRole,
      sim.maxPercent,
      maxSemantic || '',
      report.styleMetrics.styleShiftFlag ? '확인 권장' : '일관적',
      roundLabel,
      rec?.scores.Q1 ?? '',
      rec?.scores.Q2 ?? '',
      rec?.scores.Q3 ?? '',
      rec?.finalVerdict ?? (rec?.completed ? '판정 완료' : '미실시'),
      scoreResult.scored ? scoreResult.finalScore : '',
      scoreResult.maxScore,
      rec?.completed ? 'Y' : 'N',
      rec?.teacherNote ?? '',
      firstAttemptSummary,
      draft?.studentFeedback ?? '',
      draft?.neisDraft ?? '',
    ];

    rows.push(row.map(escapeCsvCell).join(','));
  }

  return `\uFEFF${rows.join('\r\n')}`;
}

export function downloadOralGradingCsv(input: OralCsvExportInput): string {
  const csv = buildOralGradingCsv(input);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const safeTitle = `${input.config.subject}_${input.config.assignmentTitle}_구두평가점수`
    .replace(/[^\w가-힣-]+/g, '_')
    .slice(0, 60);
  const fileName = `${safeTitle}_${input.config.evaluationDate.replace(/-/g, '')}.csv`;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}
