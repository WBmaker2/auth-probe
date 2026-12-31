import { useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Contrast,
  Download,
  Eye,
  EyeOff,
  FileArchive,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Mic,
  Moon,
  Printer,
  Settings2,
  Smartphone,
  Sun,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { ApiKeyModal } from './components/ApiKeyModal';
import { ClassInsightsModal } from './components/ClassInsightsModal';
import { GroupReportModal } from './components/GroupReportModal';
import { OralInterviewCard } from './components/OralInterviewCard';
import { PiiPreviewModal } from './components/PiiPreviewModal';
import { PrintRecordSheet } from './components/PrintRecordSheet';
import { ReportUploadPanel } from './components/ReportUploadPanel';
import { RosterMatcherModal } from './components/RosterMatcherModal';
import { SimilarityDiffModal } from './components/SimilarityDiffModal';
import {
  StudentExternalDisplayPage,
  StudentQuestionViewModal,
} from './components/StudentQuestionDisplay';
import { StudentQueueSidebar } from './components/StudentQueueSidebar';
import { useOralProbeSession } from './hooks/useOralProbeSession';
import { usePwaStatus } from './hooks/usePwaStatus';
import { useStudentDisplayBroadcaster } from './hooks/useStudentDisplaySync';
import { useUiTheme } from './hooks/useUiTheme';
import { getStudentSimilaritySummary } from './services/analyzer/internalSimilarity';
import { downloadIndividualNoticesZip } from './services/export/individualNoticeHwpxBuilder';
import { downloadOralGradingCsv } from './services/export/oralCsvExporter';
import { downloadOralRecordHwpx } from './services/export/oralRecordHwpxBuilder';
import type { SimilarityAlert, StudentDisplayPayload } from './types/authProbe';

type ActiveView = 'setup' | 'interview';

function isStudentDisplayRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('view') === 'student-display';
}

export function App() {
  if (isStudentDisplayRoute()) {
    return <StudentExternalDisplayPage />;
  }
  return <TeacherWorkspaceApp />;
}

function TeacherWorkspaceApp() {
  const session = useOralProbeSession();
  const displaySync = useStudentDisplayBroadcaster();
  const pwa = usePwaStatus();
  const { theme, cycleTheme } = useUiTheme();

  const [activeView, setActiveView] = useState<ActiveView>('setup');
  const [activeDiffAlert, setActiveDiffAlert] = useState<SimilarityAlert | null>(null);
  const [studentModalPayload, setStudentModalPayload] = useState<StudentDisplayPayload | null>(
    null
  );
  const [insightsOpen, setInsightsOpen] = useState(false);
  const [piiPreviewOpen, setPiiPreviewOpen] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(false);
  const [exportToast, setExportToast] = useState<string>('');
  const [isExportingHwpx, setIsExportingHwpx] = useState(false);

  const showToast = (msg: string) => {
    setExportToast(msg);
    window.setTimeout(() => {
      setExportToast((prev) => (prev === msg ? '' : prev));
    }, 3800);
  };

  const selectedReport =
    session.reports.find((r) => r.anonId === session.selectedAnonId) ??
    session.filteredReports[0] ??
    session.sortedReports[0] ??
    null;

  const handleExportHwpx = async () => {
    if (session.reports.length === 0) return;
    setIsExportingHwpx(true);
    try {
      const fileName = await downloadOralRecordHwpx({
        config: session.config,
        identities: session.identities,
        reports: session.sortedReports,
        similarityAlerts: session.similarityAlerts,
        probeCards: session.probeCards,
        gradingRecords: session.gradingRecords,
        includeRealNames: session.showRealNames,
      });
      showToast(`구두 확인 평가 기록지(.hwpx) 다운로드 완료: ${fileName}`);
    } catch (err) {
      showToast(`HWPX 생성 오류: ${err instanceof Error ? err.message : '알 수 없는 오류'}`);
    } finally {
      setIsExportingHwpx(false);
    }
  };

  const handleExportIndividualZip = async () => {
    if (session.reports.length === 0) return;
    setIsExportingHwpx(true);
    try {
      const fileName = await downloadIndividualNoticesZip({
        config: session.config,
        identities: session.identities,
        reports: session.sortedReports,
        probeCards: session.probeCards,
        gradingRecords: session.gradingRecords,
        feedbackDrafts: session.feedbackDrafts,
        includeRealNames: session.showRealNames,
      });
      showToast(`개별 구두 확인서(.hwpx) 일괄 ZIP 다운로드 완료: ${fileName}`);
    } catch (err) {
      showToast(`개별 확인서 ZIP 오류: ${err instanceof Error ? err.message : '알 수 없는 오류'}`);
    } finally {
      setIsExportingHwpx(false);
    }
  };

  const handleExportCsv = () => {
    if (session.reports.length === 0) return;
    const fileName = downloadOralGradingCsv({
      config: session.config,
      identities: session.identities,
      reports: session.sortedReports,
      similarityAlerts: session.similarityAlerts,
      gradingRecords: session.gradingRecords,
      feedbackDrafts: session.feedbackDrafts,
      includeRealNames: session.showRealNames,
    });
    showToast(`수행평가 CSV 다운로드 완료: ${fileName}`);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleLoadDemoAndSwitch = async () => {
    await session.loadDemoDataset();
    setActiveView('interview');
    showToast('샘플 10건(내부 복붙 1쌍 + 문체 급변 2건 포함)이 준비되었습니다.');
  };

  const themeLabel =
    theme === 'light' ? '라이트' : theme === 'high-contrast' ? '고대비' : '다크';

  const selectedRound = selectedReport
    ? session.gradingRecords[selectedReport.anonId]?.activeRound ?? 1
    : 1;
  const selectedAudioSummary = selectedReport
    ? session.audioSummaries[`${selectedReport.anonId}::r${selectedRound}`]
    : undefined;

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      {/* 상단 네비게이션 바 */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* 브랜드 로고 */}
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Mic className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold tracking-tight text-slate-900">
                  AuthProbe
                </h1>
                <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                  v3.0 Zero-PII
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                수행평가·탐구보고서 1분 구두 확인 평가기
              </p>
            </div>
          </div>

          {/* 화면 탭 스위치 */}
          <nav aria-label="작업 단계" className="flex items-center rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setActiveView('setup')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                activeView === 'setup'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Settings2 className="h-3.5 w-3.5" />
              1. 업로드·분석
              {session.stats.total > 0 && (
                <span className="rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10px] tabular-nums text-indigo-700">
                  {session.stats.total}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveView('interview')}
              disabled={session.reports.length === 0}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                activeView === 'interview'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Mic className="h-3.5 w-3.5" />
              2. 1분 구두 면담
              {session.stats.total > 0 && (
                <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] tabular-nums text-emerald-700">
                  {session.stats.completed}/{session.stats.total}
                </span>
              )}
            </button>
          </nav>

          {/* 우측 컨트롤: 오프라인 · 테마 · 로컬 오디오 파기 · 인사이트 · 실명 토글 · 출력 */}
          <div className="flex flex-wrap items-center gap-1.5">
            {!pwa.isOnline && (
              <span className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-800">
                <WifiOff className="h-3.5 w-3.5" />
                오프라인
              </span>
            )}

            {pwa.canInstall && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await pwa.triggerInstall();
                  if (ok) showToast('AuthProbe 태블릿/데스크톱 앱으로 설치되었습니다.');
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
              >
                <Smartphone className="h-3.5 w-3.5" />
                앱 설치
              </button>
            )}

            <button
              type="button"
              onClick={() => setApiKeyModalOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                session.apiKeyCheckStatus.state === 'ok'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : session.apiKey.trim()
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                    : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              {session.apiKeyCheckStatus.state === 'ok'
                ? 'API 키 연결됨'
                : session.apiKey.trim()
                  ? 'API 키 설정됨'
                  : 'API 키 설정'}
            </button>

            <button
              type="button"
              onClick={cycleTheme}
              aria-label={`화면 테마 전환 (현재: ${themeLabel})`}
              title="라이트 → 고대비(햇빛 교실) → 다크 모드 전환"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {theme === 'light' ? (
                <Sun className="h-3.5 w-3.5 text-amber-500" />
              ) : theme === 'high-contrast' ? (
                <Contrast className="h-3.5 w-3.5 text-indigo-600" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-indigo-400" />
              )}
              <span className="hidden sm:inline">{themeLabel}</span>
            </button>

            {session.localAudioCount > 0 && (
              <button
                type="button"
                onClick={async () => {
                  const msg = await session.purgeAllLocalAudio();
                  showToast(msg);
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                title="평가 완료 후 브라우저 로컬 IndexedDB의 모든 면담 녹음 파일을 영구 삭제합니다."
              >
                <Trash2 className="h-3.5 w-3.5" />
                녹음 영구파기 ({session.localAudioCount})
              </button>
            )}

            {session.reports.length > 0 && (
              <button
                type="button"
                onClick={() => setInsightsOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                인사이트·세특
              </button>
            )}

            <button
              type="button"
              onClick={() => session.setShowRealNames((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                session.showRealNames
                  ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-800'
              }`}
            >
              {session.showRealNames ? (
                <>
                  <Eye className="h-3.5 w-3.5 text-slate-500" />
                  로컬 실명
                </>
              ) : (
                <>
                  <EyeOff className="h-3.5 w-3.5 text-emerald-700" />
                  화면 익명
                </>
              )}
            </button>

            {session.reports.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleExportHwpx}
                  disabled={isExportingHwpx}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-50"
                >
                  <FileText className="h-3.5 w-3.5" />
                  기록지 .hwpx
                </button>
                <button
                  type="button"
                  onClick={handleExportIndividualZip}
                  disabled={isExportingHwpx}
                  title="학생 1인 1매 개별 구두 확인서(.hwpx, 서명란 포함)를 ZIP으로 일괄 저장합니다."
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  <FileArchive className="h-3.5 w-3.5 text-indigo-600" />
                  <span className="hidden xl:inline">개별 ZIP</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  aria-label="A4 인쇄"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* 출력/알림 토스트 */}
      {exportToast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-xl border border-emerald-200 bg-slate-900 px-4 py-3 text-xs font-semibold text-white shadow-lg"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{exportToast}</span>
        </div>
      )}

      {/* 메인 콘텐츠 */}
      <main className="no-print">
        {activeView === 'setup' ? (
          <ReportUploadPanel
            sessionsList={session.sessionsList}
            activeSessionId={session.activeSessionId}
            sessionName={session.sessionName}
            archiveCount={session.archiveEntries.length}
            onSwitchSession={(id) => void session.switchSession(id)}
            onCreateSession={() => void session.createNewSession()}
            onRenameSession={session.setSessionName}
            onDeleteSession={(id) => void session.deleteSession(id)}
            onExportTransfer={(inc) => {
              const fn = session.exportTransferFile(inc);
              showToast(`태블릿 이관 파일 저장 완료: ${fn}`);
            }}
            onImportTransfer={async (file) => {
              try {
                const msg = await session.importTransferFile(file);
                showToast(msg);
              } catch (err) {
                showToast(`이관 파일 오류: ${err instanceof Error ? err.message : '형식 오류'}`);
              }
            }}
            onExportArchive={() => {
              const fn = session.exportArchiveFile();
              showToast(`타 반 비교용 익명 아카이브 저장 완료: ${fn}`);
            }}
            onImportArchive={async (file) => {
              try {
                const msg = await session.importArchiveFile(file);
                showToast(msg);
              } catch (err) {
                showToast(`아카이브 오류: ${err instanceof Error ? err.message : '형식 오류'}`);
              }
            }}
            onClearArchive={() => {
              void session.clearArchiveEntries();
              showToast('타 반/과년도 비교 아카이브를 해제했습니다.');
            }}
            apiKey={session.apiKey}
            onOpenApiKeyModal={() => setApiKeyModalOpen(true)}
            config={session.config}
            onConfigChange={session.setConfig}
            onApplyCustomRedactTerms={(terms) => void session.applyCustomRedactTerms(terms)}
            reports={session.reports}
            identities={session.identities}
            similarityAlerts={session.similarityAlerts}
            showRealNames={session.showRealNames}
            isParsingFiles={session.isParsingFiles}
            isRunningOcr={session.isRunningOcr}
            parseFeedback={session.parseFeedback}
            restoredFromDb={session.restoredFromDb}
            analysisProgress={session.analysisProgress}
            stats={session.stats}
            onUploadFiles={session.uploadFiles}
            onRunScannedPdfOcr={(opts) => void session.runScannedPdfOcrAll(opts)}
            onLoadDemo={() => void handleLoadDemoAndSwitch()}
            onStartGemini={session.startGeminiAnalysis}
            onPauseGemini={session.pauseGeminiAnalysis}
            onGenerateLocalFallback={session.generateLocalFallbackCards}
            onClearSession={session.clearAllSession}
            onGoToInterview={() => setActiveView('interview')}
            onOpenSimilarityAlert={(alert) => setActiveDiffAlert(alert)}
            onOpenPiiPreview={() => setPiiPreviewOpen(true)}
            onOpenRosterModal={() => setRosterOpen(true)}
            onOpenGroupModal={() => setGroupModalOpen(true)}
            onRunSemanticSimilarity={async () => {
              const msg = await session.runSemanticSimilarity();
              showToast(msg);
            }}
            isRunningSemanticSim={session.isRunningSemanticSim}
            rosterCount={session.rosterEntries.length}
          />
        ) : (
          <div className="mx-auto max-w-[1440px] px-4 py-4 sm:px-6">
            {session.reports.length === 0 ? (
              <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-xs">
                <Download className="mx-auto mb-3 h-8 w-8 text-indigo-500" />
                <h2 className="text-base font-bold text-slate-900">불러온 보고서가 없습니다</h2>
                <p className="mt-1 text-xs text-slate-600">
                  학생 보고서를 업로드하거나 체험용 샘플 10건을 불러와 1분 구두 면담을 시작하세요.
                </p>
                <div className="mt-4 flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveView('setup')}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    업로드 화면으로 이동
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLoadDemoAndSwitch()}
                    className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
                  >
                    샘플 10건 불러오기
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:h-[calc(100dvh-96px)] lg:grid-cols-12">
                <div className="lg:col-span-4 xl:col-span-3 lg:h-full lg:overflow-hidden">
                  <StudentQueueSidebar
                    reports={session.filteredReports}
                    allReportsCount={session.reports.length}
                    identities={session.identities}
                    similarityAlerts={session.similarityAlerts}
                    probeCards={session.probeCards}
                    gradingRecords={session.gradingRecords}
                    selectedAnonId={selectedReport?.anonId ?? null}
                    filterMode={session.filterMode}
                    searchQuery={session.searchQuery}
                    showRealNames={session.showRealNames}
                    priorityCount={session.stats.priorityCount}
                    completedCount={session.stats.completed}
                    onSelectStudent={(id) => session.setSelectedAnonId(id)}
                    onFilterChange={session.setFilterMode}
                    onSearchChange={session.setSearchQuery}
                  />
                </div>
                <div className="lg:col-span-8 xl:col-span-9 lg:h-full lg:overflow-hidden">
                  {selectedReport && (
                    <OralInterviewCard
                      sessionId={session.activeSessionId}
                      config={session.config}
                      report={selectedReport}
                      identity={session.identities[selectedReport.anonId]}
                      probeCard={session.probeCards[selectedReport.anonId]}
                      gradingRecord={session.gradingRecords[selectedReport.anonId]}
                      audioSummary={selectedAudioSummary}
                      relatedAlerts={
                        getStudentSimilaritySummary(
                          selectedReport.anonId,
                          session.similarityAlerts
                        ).relatedAlerts
                      }
                      showRealNames={session.showRealNames}
                      hasApiKey={Boolean(session.apiKey.trim())}
                      regeneratingQuestionKey={session.regeneratingQuestionKey}
                      isGeneratingFollowUp={session.isGeneratingFollowUp}
                      isSummarizingAudio={session.isSummarizingAudio}
                      onScoreChange={session.updateQuestionScore}
                      onVerdictChange={session.updateFinalVerdict}
                      onNoteChange={session.updateTeacherNote}
                      onRawScoreChange={session.updateRawReportScore}
                      onToggleCompleted={session.toggleCompleted}
                      onRecordDuration={session.recordInterviewDuration}
                      onEditQuestionText={(anonId, qId, text, round) => {
                        session.editQuestionText(anonId, qId, text, round);
                        showToast(`${anonId} ${qId} 질문 수정이 저장되었습니다.`);
                      }}
                      onRegenerateQuestion={async (anonId, qId) => {
                        const msg = await session.regenerateOneQuestion(anonId, qId);
                        showToast(msg);
                      }}
                      onStartSecondRound={async (anonId) => {
                        const msg = await session.startSecondRoundFollowUp(anonId);
                        showToast(msg);
                      }}
                      onSummarizeAudio={async (anonId, round, blob, mimeType) => {
                        const msg = await session.summarizeRecordedAudio(
                          anonId,
                          round,
                          blob,
                          mimeType
                        );
                        showToast(msg);
                      }}
                      onAudioCountChanged={() => void session.refreshLocalAudioCount()}
                      onOpenSimilarityAlert={(alert) => setActiveDiffAlert(alert)}
                      onOpenStudentModal={(payload) => setStudentModalPayload(payload)}
                      onBroadcastStudentDisplay={displaySync.broadcast}
                      onOpenExternalStudentWindow={() => {
                        displaySync.openExternalStudentWindow();
                        showToast('학생용 보조 창을 열었습니다. 교사 화면과 실시간 동기화됩니다.');
                      }}
                      onPrevStudent={session.selectPrevStudent}
                      onNextStudent={session.selectNextStudent}
                      onGenerateFallbackForMissing={session.generateLocalFallbackCards}
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* 내부/아카이브/의미 복붙 병렬 대조 모달 */}
      <SimilarityDiffModal
        alert={activeDiffAlert}
        identities={session.identities}
        showRealNames={session.showRealNames}
        onClose={() => setActiveDiffAlert(null)}
        onSelectStudent={(anonId) => {
          session.setSelectedAnonId(anonId);
          setActiveView('interview');
        }}
      />

      {/* 단일 태블릿용 학생 열람 전용 질문 화면 모달 */}
      <StudentQuestionViewModal
        open={Boolean(studentModalPayload)}
        payload={studentModalPayload}
        onClose={() => setStudentModalPayload(null)}
        onOpenExternalWindow={() => {
          displaySync.openExternalStudentWindow();
          setStudentModalPayload(null);
        }}
      />

      {/* 학급 이해도 인사이트 & 세특·성장 피드백 초안 모달 */}
      <ClassInsightsModal
        open={insightsOpen}
        config={session.config}
        reports={session.sortedReports}
        identities={session.identities}
        probeCards={session.probeCards}
        gradingRecords={session.gradingRecords}
        feedbackDrafts={session.feedbackDrafts}
        selectedAnonId={selectedReport?.anonId ?? null}
        showRealNames={session.showRealNames}
        isGeneratingFeedback={session.isGeneratingFeedback}
        onClose={() => setInsightsOpen(false)}
        onGenerateSingleFeedback={async (anonId) => {
          const msg = await session.generateFeedbackForStudent(anonId);
          showToast(msg);
        }}
        onGenerateBatchFeedback={async () => {
          const msg = await session.generateFeedbackForAllCompleted();
          showToast(msg);
        }}
        onDownloadIndividualZip={() => void handleExportIndividualZip()}
      />

      {/* 전송 전 Zero-PII 익명화 전수 검사 프리뷰 모달 */}
      <PiiPreviewModal
        open={piiPreviewOpen}
        reports={session.sortedReports}
        identities={session.identities}
        customRedactTerms={session.config.customRedactTerms}
        hasApiKey={Boolean(session.apiKey.trim())}
        onClose={() => setPiiPreviewOpen(false)}
        onApplyCustomTerms={(terms) => {
          void session.applyCustomRedactTerms(terms);
          showToast(`추가 비식별어(${terms.length}개)가 전체 보고서에 재적용되었습니다.`);
        }}
        onProceedToGemini={() => void session.startGeminiAnalysis(false)}
      />

      {/* Track 1: NEIS 명렬표 매칭 & 미제출자 자동 추출 모달 */}
      <RosterMatcherModal
        open={rosterOpen}
        rosterEntries={session.rosterEntries}
        identities={session.identities}
        onClose={() => setRosterOpen(false)}
        onSaveRoster={(entries) => {
          session.setRosterEntries(entries);
          showToast(`NEIS 명렬표 ${entries.length}명이 저장 및 자동 매칭되었습니다.`);
        }}
        onLinkIdentity={(anonId, num, name) => {
          session.linkStudentIdentity(anonId, num, name);
          showToast(`${anonId}에 ${num} ${name} 학생을 연결했습니다.`);
        }}
      />

      {/* Track 1: 모둠 보고서 역할별 분할 모달 */}
      <GroupReportModal
        open={groupModalOpen}
        reports={session.sortedReports}
        identities={session.identities}
        isExpanding={session.isExpandingGroup}
        onClose={() => setGroupModalOpen(false)}
        onExpandGroup={async (baseAnonId, groupName, members) => {
          const msg = await session.expandGroupReport(baseAnonId, groupName, members);
          showToast(msg);
          setActiveView('interview');
        }}
      />

      {/* Gemini API 키 입력·발급 안내·연결 테스트 오버레이 팝업 */}
      <ApiKeyModal
        open={apiKeyModalOpen}
        apiKey={session.apiKey}
        apiKeyCheckStatus={session.apiKeyCheckStatus}
        onApiKeyChange={session.setApiKey}
        onCheckApiKey={session.checkApiKey}
        onClose={() => setApiKeyModalOpen(false)}
      />

      {/* A4 인쇄 전용 기록지 */}
      <PrintRecordSheet
        config={session.config}
        identities={session.identities}
        reports={session.sortedReports}
        similarityAlerts={session.similarityAlerts}
        probeCards={session.probeCards}
        gradingRecords={session.gradingRecords}
        includeRealNames={session.showRealNames}
      />
    </div>
  );
}

export default App;
