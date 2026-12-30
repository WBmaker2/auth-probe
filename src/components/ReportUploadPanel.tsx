import React, { useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BrainCircuit,
  CheckCircle2,
  ClipboardList,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Wand2,
} from 'lucide-react';
import { SUBJECT_PRESET_LIST } from '../data/subjectPresets';
import type {
  AnalysisProgress,
  AssignmentConfig,
  LocalStudentIdentity,
  SessionMeta,
  SimilarityAlert,
  StudentReportDoc,
} from '../types/authProbe';
import { ScoringRubricPanel } from './ScoringRubricPanel';
import { SessionManagerBar } from './SessionManagerBar';

interface ReportUploadPanelProps {
  sessionsList: SessionMeta[];
  activeSessionId: string;
  sessionName: string;
  archiveCount: number;
  onSwitchSession: (id: string) => void;
  onCreateSession: () => void;
  onRenameSession: (name: string) => void;
  onDeleteSession: (id: string) => void;
  onExportTransfer: (includeRealNames: boolean) => void;
  onImportTransfer: (file: File) => void;
  onExportArchive: () => void;
  onImportArchive: (file: File) => void;
  onClearArchive: () => void;
  apiKey: string;
  onApiKeyChange: (key: string) => void;
  apiKeyCheckStatus: { state: 'idle' | 'checking' | 'ok' | 'error'; message: string };
  onCheckApiKey: () => void;
  config: AssignmentConfig;
  onConfigChange: (next: AssignmentConfig) => void;
  onApplyCustomRedactTerms: (terms: string[]) => void;
  reports: StudentReportDoc[];
  identities: Record<string, LocalStudentIdentity>;
  similarityAlerts: SimilarityAlert[];
  showRealNames: boolean;
  isParsingFiles: boolean;
  isRunningOcr: boolean;
  parseFeedback: string;
  restoredFromDb: boolean;
  analysisProgress: AnalysisProgress;
  stats: {
    total: number;
    completed: number;
    cardsReady: number;
    priorityCount: number;
    highSimPairs: number;
    totalRedactions: number;
    needsOcrCount: number;
  };
  onUploadFiles: (files: FileList | File[]) => void;
  onRunScannedPdfOcr: (options: { skipFirstCoverPage: boolean; maskTopHeaderPercent: number }) => void;
  onLoadDemo: () => void;
  onStartGemini: (forceRegenerate?: boolean) => void;
  onPauseGemini: () => void;
  onGenerateLocalFallback: () => void;
  onClearSession: () => void;
  onGoToInterview: () => void;
  onOpenSimilarityAlert: (alert: SimilarityAlert) => void;
  onOpenPiiPreview: () => void;
  onOpenRosterModal: () => void;
  onOpenGroupModal: () => void;
  onRunSemanticSimilarity: () => void;
  isRunningSemanticSim: boolean;
  rosterCount: number;
}

export const ReportUploadPanel: React.FC<ReportUploadPanelProps> = ({
  sessionsList,
  activeSessionId,
  sessionName,
  archiveCount,
  onSwitchSession,
  onCreateSession,
  onRenameSession,
  onDeleteSession,
  onExportTransfer,
  onImportTransfer,
  onExportArchive,
  onImportArchive,
  onClearArchive,
  apiKey,
  onApiKeyChange,
  apiKeyCheckStatus,
  onCheckApiKey,
  config,
  onConfigChange,
  onApplyCustomRedactTerms,
  reports,
  identities,
  similarityAlerts,
  showRealNames,
  isParsingFiles,
  isRunningOcr,
  parseFeedback,
  restoredFromDb,
  analysisProgress,
  stats,
  onUploadFiles,
  onRunScannedPdfOcr,
  onLoadDemo,
  onStartGemini,
  onPauseGemini,
  onGenerateLocalFallback,
  onClearSession,
  onGoToInterview,
  onOpenSimilarityAlert,
  onOpenPiiPreview,
  onOpenRosterModal,
  onOpenGroupModal,
  onRunSemanticSimilarity,
  isRunningSemanticSim,
  rosterCount,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [customTermsInput, setCustomTermsInput] = useState(
    (config.customRedactTerms ?? []).join(', ')
  );
  const [skipCoverPageOcr, setSkipCoverPageOcr] = useState(true);
  const apiKeyInputId = useId();

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files);
    }
  };

  const getStudentLabel = (anonId: string) => {
    if (!showRealNames) return anonId;
    const id = identities[anonId];
    if (!id) return anonId;
    return `${id.studentNumber ? `${id.studentNumber} ` : ''}${id.studentName} (${anonId})`;
  };

  const progressRatio =
    analysisProgress.totalCount > 0
      ? Math.round((analysisProgress.completedCount / analysisProgress.totalCount) * 100)
      : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6">
      {/* 멀티 학급 세션 & PC↔태블릿 이관 & 타 반 비교 바 */}
      <SessionManagerBar
        sessions={sessionsList}
        activeSessionId={activeSessionId}
        activeSessionName={sessionName}
        archiveCount={archiveCount}
        hasReports={reports.length > 0}
        onSwitchSession={onSwitchSession}
        onCreateSession={onCreateSession}
        onRenameSession={onRenameSession}
        onDeleteSession={onDeleteSession}
        onExportTransfer={onExportTransfer}
        onImportTransfer={onImportTransfer}
        onExportArchive={onExportArchive}
        onImportArchive={onImportArchive}
        onClearArchive={onClearArchive}
      />

      {/* 비낙인 원칙 & Zero-PII 안내 배너 */}
      <section className="rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50 via-white to-emerald-50/70 p-5 shadow-xs">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full bg-indigo-100/90 px-3 py-1 text-xs font-semibold text-indigo-800">
              <ShieldCheck className="h-3.5 w-3.5" />
              비낙인 공정 평가 · Zero-PII 브라우저 로컬 익명화
            </div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
              AI 확률 낙인 대신, 보고서별 <span className="text-indigo-700">1분 맞춤 구두 질문 3개</span>로 실제 이해도를 확인하세요
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              파일명과 표지의 실명·학번은 브라우저 로컬 메모리(<code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">LocalStudentMap</code>)에만 보관되며,
              Gemini API에는 <strong className="font-semibold text-slate-800">학생 01~35 익명 코드</strong>와 개인정보가 마스킹된 본문만 전송됩니다.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onLoadDemo}
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 shadow-xs transition hover:border-indigo-300 hover:bg-indigo-50 active:scale-[0.99]"
            >
              <Sparkles className="h-4 w-4" />
              샘플 10건 체험 (복붙 1쌍 포함)
            </button>
            {reports.length > 0 && (
              <button
                type="button"
                onClick={onGoToInterview}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.99]"
              >
                1분 구두 면담 시작
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 2단 구성: 과제 정보(교과 5대 프리셋 + 커스텀 PII) + BYOK API 설정 */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">1. 수행평가 과제 정보 &amp; 교과 프리셋</h3>
            <span className="text-xs text-slate-500">질문 초점·기록지(.hwpx) 자동 반영</span>
          </div>

          {/* 교과·과제 유형 5대 프리셋 */}
          <div className="mb-4">
            <p className="mb-1.5 text-xs font-semibold text-slate-600">
              수행평가 유형 프리셋 (Q1·Q2·Q3 질문 초점 자동 최적화)
            </p>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {SUBJECT_PRESET_LIST.map((preset) => {
                const active = config.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onConfigChange({
                        ...config,
                        presetId: preset.id,
                        subject: config.subject || preset.defaultSubject,
                      })
                    }
                    className={`rounded-xl border px-2.5 py-2 text-left transition ${
                      active
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-900 ring-1 ring-indigo-500/30'
                        : 'border-slate-200 bg-slate-50/50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <p className="text-xs font-bold">{preset.label}</p>
                    <p className="mt-0.5 line-clamp-1 text-[10px] text-slate-500">
                      {preset.shortDesc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-medium text-slate-600">
              <span>학교명</span>
              <input
                type="text"
                value={config.schoolName}
                onChange={(e) => onConfigChange({ ...config, schoolName: e.target.value })}
                placeholder="예: 한빛고등학교"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600">
              <span>교과</span>
              <input
                type="text"
                value={config.subject}
                onChange={(e) => onConfigChange({ ...config, subject: e.target.value })}
                placeholder="예: 통합과학, 국어, 사회문화"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600">
              <span>학년 수준 (전문어 기준)</span>
              <select
                value={config.grade}
                onChange={(e) => onConfigChange({ ...config, grade: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              >
                <option value="중학교 1학년">중학교 1학년</option>
                <option value="중학교 2학년">중학교 2학년</option>
                <option value="중학교 3학년">중학교 3학년</option>
                <option value="고등학교 1학년">고등학교 1학년</option>
                <option value="고등학교 2학년">고등학교 2학년</option>
                <option value="고등학교 3학년">고등학교 3학년</option>
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600">
              <span>평가 일자</span>
              <input
                type="date"
                value={config.evaluationDate}
                onChange={(e) => onConfigChange({ ...config, evaluationDate: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600 sm:col-span-2">
              <span>수행평가 과제 주제</span>
              <input
                type="text"
                value={config.assignmentTitle}
                onChange={(e) => onConfigChange({ ...config, assignmentTitle: e.target.value })}
                placeholder="예: 생활 속 탄소중립과 친환경 소재 탐구보고서"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600">
              <span>담당 교사 성명</span>
              <input
                type="text"
                value={config.teacherName}
                onChange={(e) => onConfigChange({ ...config, teacherName: e.target.value })}
                placeholder="예: 김민수"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </label>
            <div className="space-y-1 text-xs font-medium text-slate-600">
              <span>추가 비식별 단어 (동아리·지역명 쉼표 구분)</span>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={customTermsInput}
                  onChange={(e) => setCustomTermsInput(e.target.value)}
                  placeholder="예: 과학동아리, 분당구"
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const terms = customTermsInput
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean);
                    onApplyCustomRedactTerms(terms);
                  }}
                  className="shrink-0 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                >
                  마스킹 적용
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* BYOK Gemini API 키 설정 */}
        <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <KeyRound className="h-4 w-4 text-indigo-600" />
                2. Gemini API 키 (BYOK)
              </h3>
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                gemini-3.5-flash-lite
              </span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Google AI Studio 무료 API 키를 브라우저 <code className="rounded bg-slate-100 px-1 py-0.5">localStorage</code>에만 저장하며,
              Interactions API(<code className="rounded bg-slate-100 px-1 py-0.5">store: false</code>)로 서버 보관 없이 익명 분석합니다.
            </p>
            <div className="space-y-2">
              <label htmlFor={apiKeyInputId} className="block text-xs font-medium text-slate-700">
                Google AI Studio API Key
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    id={apiKeyInputId}
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => onApiKeyChange(e.target.value)}
                    placeholder="AIzaSy..."
                    autoComplete="off"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2 pl-3 pr-10 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((prev) => !prev)}
                    aria-label={showKey ? 'API 키 숨기기' : 'API 키 보기'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700"
                  >
                    {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onCheckApiKey}
                  disabled={apiKeyCheckStatus.state === 'checking'}
                  className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                >
                  {apiKeyCheckStatus.state === 'checking' ? '확인 중…' : '연결 테스트'}
                </button>
              </div>
              {apiKeyCheckStatus.message && (
                <p
                  className={`text-xs font-medium ${
                    apiKeyCheckStatus.state === 'ok'
                      ? 'text-emerald-700'
                      : apiKeyCheckStatus.state === 'error'
                        ? 'text-rose-600'
                        : 'text-slate-600'
                  }`}
                >
                  {apiKeyCheckStatus.message}
                </p>
              )}
            </div>
          </div>

          <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            <p className="font-semibold text-slate-800">v2.0 2단계 고속 배치 + 확장 기능</p>
            <ul className="mt-1 space-y-0.5 text-[11px] leading-relaxed">
              <li>• 교과 5대 프리셋 맞춤형 Stage 1(`minimal`) · Stage 2(`medium`)</li>
              <li>• 스캔 PDF 표지 보호 마스킹 + 멀티모달 OCR 자동 폴백</li>
              <li>• Web Worker 150건+ 고속 유사도 + 타 반/과년도 아카이브 비교</li>
              <li>• 구두 확인 기반 학생 성장 피드백 · NEIS 세특 참고 초안 생성</li>
            </ul>
          </div>
        </section>
      </div>

      {/* 수행평가 배점 환산 방식 (독립 배점 / 원점수 × 이해도 비율) */}
      <ScoringRubricPanel
        policy={config.scoringPolicy}
        onChange={(nextPolicy) => onConfigChange({ ...config, scoringPolicy: nextPolicy })}
      />

      {/* 다건 보고서 업로드 영역 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              3. 학생 탐구보고서 다건 업로드 (20~150건 · 모둠 보고서 지원)
            </h3>
            <p className="text-xs text-slate-500">
              PDF · HWPX · DOCX · TXT 파일을 끌어다 놓으면 브라우저에서 즉시 텍스트 추출, 실명 마스킹, Web Worker 3-gram 유사도를 계산합니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenRosterModal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100"
            >
              <ClipboardList className="h-3.5 w-3.5" />
              NEIS 명렬표 매칭{rosterCount > 0 ? ` (${rosterCount}명)` : ''}
            </button>
            {reports.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={onOpenGroupModal}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800 transition hover:bg-sky-100"
                >
                  <Users className="h-3.5 w-3.5" />
                  모둠 보고서 분할
                </button>
                <button
                  type="button"
                  disabled={isRunningSemanticSim || !apiKey.trim()}
                  onClick={onRunSemanticSimilarity}
                  title="어휘를 바꾼 패러프레이징 돌려쓰기까지 gemini-embedding-001로 정밀 점검합니다."
                  className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-bold text-violet-800 transition hover:bg-violet-100 disabled:opacity-40"
                >
                  {isRunningSemanticSim ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <BrainCircuit className="h-3.5 w-3.5" />
                  )}
                  임베딩 의미 유사도
                </button>
                <button
                  type="button"
                  onClick={onClearSession}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  세션 비우기
                </button>
              </>
            )}
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
            isDragging
              ? 'border-indigo-500 bg-indigo-50/70'
              : 'border-slate-300 bg-slate-50/60 hover:border-indigo-400 hover:bg-indigo-50/30'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.hwpx,.docx,.txt,.md"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) {
                onUploadFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-600">
            {isParsingFiles ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <Upload className="h-6 w-6" />
            )}
          </div>
          <p className="text-sm font-semibold text-slate-800">
            {isParsingFiles
              ? '로컬 파싱 및 Zero-PII 익명화 처리 중…'
              : '학생 보고서 파일들을 여기에 드래그하거나 선택하세요'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            예: <code className="rounded bg-white px-1.5 py-0.5">20315_홍길동_탐구보고서.pdf</code>,{' '}
            <code className="rounded bg-white px-1.5 py-0.5">10201_김도윤_보고서.hwpx</code>
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isParsingFiles}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-50"
            >
              <FileText className="h-4 w-4" />
              파일 여러 개 선택
            </button>
            <button
              type="button"
              onClick={onLoadDemo}
              disabled={isParsingFiles}
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-white px-4 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-50"
            >
              <Sparkles className="h-4 w-4" />
              샘플 10건으로 바로 체험
            </button>
          </div>
        </div>

        {(parseFeedback || restoredFromDb) && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              {parseFeedback ||
                '이전 작업 체크포인트가 IndexedDB에서 자동 복원되었습니다. 이어서 분석하거나 구두 면담을 진행하세요.'}
            </span>
          </div>
        )}

        {/* 스캔본 PDF 멀티모달 OCR 폴백 배너 */}
        {stats.needsOcrCount > 0 && (
          <div className="mt-3 flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50/80 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                <ScanLine className="h-4 w-4 text-amber-700" />
                텍스트가 없는 스캔본/이미지 PDF {stats.needsOcrCount}건이 감지되었습니다
              </p>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-800">
                <input
                  type="checkbox"
                  checked={skipCoverPageOcr}
                  onChange={(e) => setSkipCoverPageOcr(e.target.checked)}
                  className="rounded border-amber-400"
                />
                Zero-PII 보호: 1페이지 표지 제외(2쪽 이상 PDF) 및 상단 18% 자동 마스킹 후 OCR 전송
              </label>
            </div>
            <button
              type="button"
              disabled={isRunningOcr || !apiKey.trim()}
              onClick={() =>
                onRunScannedPdfOcr({
                  skipFirstCoverPage: skipCoverPageOcr,
                  maskTopHeaderPercent: 18,
                })
              }
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-amber-700 disabled:opacity-50"
            >
              {isRunningOcr ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ScanLine className="h-3.5 w-3.5" />
              )}
              {isRunningOcr ? 'OCR 복원 중…' : 'Gemini 안전 OCR 실행'}
            </button>
          </div>
        )}

        {/* 요약 지표 + 내부 유사도 알림 + Gemini 실행 컨트롤 */}
        {reports.length > 0 && (
          <div className="mt-5 space-y-4 border-t border-slate-100 pt-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <p className="text-[11px] font-medium text-slate-500">업로드 보고서</p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-slate-900">
                  {stats.total}건
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3">
                <p className="text-[11px] font-medium text-emerald-700">로컬 PII 마스킹</p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-emerald-800">
                  {stats.totalRedactions}곳
                </p>
              </div>
              <div className="rounded-xl border border-rose-200/80 bg-rose-50/50 p-3">
                <p className="text-[11px] font-medium text-rose-700">유사도 50%↑ 쌍</p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-rose-700">
                  {stats.highSimPairs}쌍
                </p>
              </div>
              <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3">
                <p className="text-[11px] font-medium text-indigo-700">질문 카드 준비</p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-indigo-800">
                  {stats.cardsReady} / {stats.total}
                </p>
              </div>
            </div>

            {/* 내부/아카이브 복붙 유사도 즉시 탐지 알림 목록 */}
            {similarityAlerts.length > 0 && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4">
                <div className="mb-2.5 flex items-center gap-2 text-sm font-bold text-rose-900">
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                  로컬 3-gram 문단 중복 알림 ({similarityAlerts.length}쌍 검출 — 우선 확인 큐 최상단 자동 정렬)
                </div>
                <div className="space-y-2">
                  {similarityAlerts.map((alert) => (
                    <div
                      key={alert.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200/80 bg-white px-3 py-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 font-bold tabular-nums ${
                            alert.severity === 'high'
                              ? 'bg-rose-600 text-white'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          유사도 {alert.similarityPercent}%
                        </span>
                        {alert.sourceType === 'archive' && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                            타 반/과년도 아카이브
                          </span>
                        )}
                        <span className="font-semibold text-slate-900">
                          {getStudentLabel(alert.studentAAnonId)}
                        </span>
                        <span className="text-slate-400">↔</span>
                        <span className="font-semibold text-slate-900">
                          {alert.sourceType === 'archive'
                            ? alert.studentBAnonId
                            : getStudentLabel(alert.studentBAnonId)}
                        </span>
                        <span className="text-slate-500">
                          (겹침 문장 {alert.overlappingPairs.length}건)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenSimilarityAlert(alert)}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 font-semibold text-rose-700 transition hover:bg-rose-100"
                      >
                        겹침 문장 병렬 대조
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Gemini 2단계 파이프라인 실행 박스 */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      Gemini 2단계 구두 확인 질문 생성 파이프라인
                    </span>
                    {analysisProgress.rateLimitedSequential && (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                        429 순차 폴백 활성
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">{analysisProgress.statusMessage}</p>
                  {analysisProgress.errorMessage && (
                    <p className="text-xs font-semibold text-rose-600">
                      {analysisProgress.errorMessage}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {analysisProgress.status === 'running' ? (
                    <button
                      type="button"
                      onClick={onPauseGemini}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-amber-600"
                    >
                      <Pause className="h-4 w-4" />
                      일시 중지 (체크포인트 저장)
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={onOpenPiiPreview}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        전송 전 PII 프리뷰
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartGemini(false)}
                        disabled={!apiKey.trim()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                      >
                        <Play className="h-4 w-4" />
                        {stats.cardsReady > 0 && stats.cardsReady < stats.total
                          ? `이어서 생성 (${stats.total - stats.cardsReady}건 남음)`
                          : 'Gemini 질문 3종 생성'}
                      </button>
                      {stats.cardsReady > 0 && apiKey.trim() && (
                        <button
                          type="button"
                          onClick={() => onStartGemini(true)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          전체 재생성
                        </button>
                      )}
                      {stats.cardsReady < stats.total && (
                        <button
                          type="button"
                          onClick={onGenerateLocalFallback}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                        >
                          <Wand2 className="h-3.5 w-3.5" />
                          오프라인 기본 질문 채우기
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="mt-3">
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full transition-all duration-300 ${
                      analysisProgress.status === 'error'
                        ? 'bg-rose-500'
                        : analysisProgress.status === 'completed'
                          ? 'bg-emerald-500'
                          : 'bg-indigo-600'
                    }`}
                    style={{ width: `${progressRatio}%` }}
                  />
                </div>
                <div className="mt-1 flex justify-between text-[11px] tabular-nums text-slate-500">
                  <span>
                    {analysisProgress.currentBatchAnonIds.length > 0
                      ? `처리 중: ${analysisProgress.currentBatchAnonIds.join(', ')}`
                      : `IndexedDB 멀티 세션 자동 저장 활성`}
                  </span>
                  <span>
                    {analysisProgress.completedCount} / {analysisProgress.totalCount} ({progressRatio}%)
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
