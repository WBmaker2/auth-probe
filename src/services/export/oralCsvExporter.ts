import type {
  AssignmentConfig,
  LocalStudentIdentity,
  OralGradingRecord,
  SimilarityAlert,
  StudentFeedbackDraft,
  StudentReportDoc,
} from '../../types/authProbe';
import { getStudentSimilaritySummary } from '../analyzer/internalSimilarity';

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
  // Excel 수식 주입 방지 및 쉼표·개행·쌍따옴표 이스케이프
  const neutralized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

/**
 * 수행평가 점수 반영용 UTF-8 BOM CSV 문자열을 브라우저 로컬에서만 생성합니다.
 * 출력 시점에만 로컬 LocalStudentIdentity(학번·성명)를 재결합합니다.
 */
export function buildOralGradingCsv(input: OralCsvExportInput): string {
  const {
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
    '내부 유사도(%)',
    '문체 급변 참고',
    'Q1(용어·개념)',
    'Q2(자료·근거)',
    'Q3(탐구 과정)',
    '최종 판정',
    '면담 완료',
    '교사 메모',
    '학생 성장 피드백',
    'NEIS 세특 참고 초안',
  ];

  const rows: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const report of reports) {
    const id = identities[report.anonId];
    const sim = getStudentSimilaritySummary(report.anonId, similarityAlerts);
    const rec = gradingRecords[report.anonId];
    const draft = feedbackDrafts[report.anonId];

    const row = [
      report.anonId,
      includeRealNames ? id?.studentNumber ?? '' : '',
      includeRealNames ? id?.studentName ?? report.anonId : report.anonId,
      sim.maxPercent,
      report.styleMetrics.styleShiftFlag ? '확인 권장' : '일관적',
      rec?.scores.Q1 ?? '',
      rec?.scores.Q2 ?? '',
      rec?.scores.Q3 ?? '',
      rec?.finalVerdict ?? (rec?.completed ? '판정 완료' : '미실시'),
      rec?.completed ? 'Y' : 'N',
      rec?.teacherNote ?? '',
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
