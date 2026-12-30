export type ReportFileType = 'pdf' | 'hwpx' | 'docx' | 'txt';

export type SubjectPresetId =
  | 'general-inquiry'
  | 'science-lab'
  | 'social-policy'
  | 'korean-essay'
  | 'cs-coding';

export interface AssignmentConfig {
  schoolName: string;
  subject: string;
  grade: string;
  assignmentTitle: string;
  teacherName: string;
  evaluationDate: string;
  presetId: SubjectPresetId;
  customRedactTerms: string[]; // 교사 추가 비식별 단어 (동아리명·지역명·지도교사명 등)
}

/**
 * Zero-PII 핵심: 브라우저 로컬 메모리/IndexedDB에만 보관되며
 * Gemini API 페이로드에는 절대 포함되지 않습니다.
 */
export interface LocalStudentIdentity {
  anonId: string; // 예: "학생 01"
  studentNumber: string; // 예: "20315" (미검출 시 빈 문자열)
  studentName: string; // 예: "홍길동" (미검출 시 파일명 기반 라벨)
  originalFileName: string;
  fileType: ReportFileType;
}

export interface TextStyleMetrics {
  charCount: number;
  sentenceCount: number;
  avgSentenceLength: number;
  sentenceLengthStdDev: number;
  formalEndingsRatio: number;
  advancedTermCount: number;
  advancedTermDensity: number; // 100어절당 전문/고급 어휘 수
  styleShiftScore: number; // 0~100 (문단 간 문체/문장길이 급변 참고 지표)
  styleShiftFlag: boolean;
  styleShiftNote: string;
}

export interface StudentReportDoc {
  id: string;
  anonId: string;
  extractedRawText: string; // 로컬 병렬 대조 / 원문 확인용
  redactedText: string; // API 전송용 Zero-PII 본문
  redactionCount: number;
  redactedItemsSummary: string[];
  styleMetrics: TextStyleMetrics;
  wordCount: number;
  uploadedAt: number;
  parseWarning?: string;
  needsOcr?: boolean;
  ocrCompleted?: boolean;
}

export interface OverlapSentencePair {
  sourceSentence: string;
  targetSentence: string;
  jaccardScore: number; // 0~1
  sharedGrams: string[];
}

export interface SimilarityAlert {
  id: string;
  studentAAnonId: string;
  studentBAnonId: string;
  similarityPercent: number; // 0~100
  cosineScore: number; // 0~1
  jaccardScore: number; // 0~1
  matchedCoverage: number; // 0~1
  overlappingPairs: OverlapSentencePair[];
  severity: 'high' | 'medium'; // high >= 50%, medium >= 25%
  sourceType?: 'internal' | 'archive'; // 현재 학급 내 vs 타 반/과년도 아카이브
  archiveLabel?: string; // 예: "2025 1학년 3반 아카이브"
}

export interface ArchiveReportEntry {
  archiveId: string;
  archiveLabel: string;
  anonId: string;
  redactedText: string;
}

export interface Stage1Signal {
  anonId: string;
  coreClaims: string[];
  citedEvidence: string[];
  advancedTerms: string[];
  logicGaps: string[];
  threeLineSummary: string[];
  styleObservation: string;
  referenceQuotes: string[];
}

export interface RubricLevels {
  high: string;
  medium: string;
  low: string;
}

export type ProbeQuestionId = 'Q1' | 'Q2' | 'Q3';
export type ProbeQuestionCategory = 'concept' | 'evidence' | 'process';

export interface OralProbeQuestion {
  id: ProbeQuestionId;
  category: ProbeQuestionCategory;
  categoryLabel: string;
  timeLimitSec: number;
  questionText: string;
  targetExcerpt: string;
  expectedAnswerGuide: string[];
  rubricLevels: RubricLevels;
}

export interface OralProbeCard {
  anonId: string;
  threeLineSummary: string[];
  referenceQuotes: string[];
  advancedTerms: string[];
  styleObservation: string;
  questions: [OralProbeQuestion, OralProbeQuestion, OralProbeQuestion];
  generatedAt: number;
  source: 'gemini' | 'demo' | 'local-fallback';
  editedByTeacher?: boolean;
}

export type GradeLevel = '상' | '중' | '하';
export type FinalVerdict = '이해 확인' | '부분 이해(보완)' | '재확인 필요';

export interface StudentFeedbackDraft {
  anonId: string;
  studentFeedback: string; // 학생에게 전달하는 성장 중심 피드백 2~3문장
  neisDraft: string; // 교과 세특/과정 중심 관찰 기록 참고 초안 (NEIS 500바이트 내외)
  strengths: string[];
  nextSteps: string[];
  generatedAt: number;
  source: 'gemini' | 'local-fallback';
}

export interface OralGradingRecord {
  anonId: string;
  scores: Partial<Record<ProbeQuestionId, GradeLevel>>;
  finalVerdict?: FinalVerdict;
  teacherNote: string;
  interviewDurationSec?: number;
  completed: boolean;
  updatedAt: number;
}

export interface AnalysisProgress {
  status: 'idle' | 'running' | 'paused' | 'completed' | 'error';
  stage: 'idle' | 'stage1' | 'stage2' | 'done';
  totalCount: number;
  completedCount: number;
  failedAnonIds: string[];
  rateLimitedSequential: boolean;
  currentBatchAnonIds: string[];
  statusMessage: string;
  errorMessage?: string;
}

export interface SessionMeta {
  id: string;
  name: string;
  subject: string;
  grade: string;
  reportCount: number;
  completedCount: number;
  updatedAt: number;
}

export interface SessionCheckpoint {
  id: string;
  name: string;
  updatedAt: number;
  config: AssignmentConfig;
  identities: Record<string, LocalStudentIdentity>;
  reports: StudentReportDoc[];
  similarityAlerts: SimilarityAlert[];
  archiveEntries: ArchiveReportEntry[];
  stage1Signals: Record<string, Stage1Signal>;
  probeCards: Record<string, OralProbeCard>;
  gradingRecords: Record<string, OralGradingRecord>;
  feedbackDrafts: Record<string, StudentFeedbackDraft>;
}

export interface StudentDisplayPayload {
  type: 'SYNC_STUDENT_DISPLAY';
  assignmentTitle: string;
  subject: string;
  anonId: string;
  displayLabel: string; // 실명 비노출 기본, 익명 코드 중심
  secondsLeft: number;
  isTimerRunning: boolean;
  activeQuestionId: ProbeQuestionId | 'ALL';
  questions: Array<{
    id: ProbeQuestionId;
    categoryLabel: string;
    timeLimitSec: number;
    questionText: string;
  }>;
  updatedAt: number;
}

export type QueueFilterMode = 'all' | 'priority' | 'pending' | 'completed';
