import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Mic,
  Printer,
  Settings2,
} from 'lucide-react';
import { OralInterviewCard } from './components/OralInterviewCard';
import { PrintRecordSheet } from './components/PrintRecordSheet';
import { ReportUploadPanel } from './components/ReportUploadPanel';
import { SimilarityDiffModal } from './components/SimilarityDiffModal';
import { StudentQueueSidebar } from './components/StudentQueueSidebar';
import { useOralProbeSession } from './hooks/useOralProbeSession';
import { getStudentSimilaritySummary } from './services/analyzer/internalSimilarity';
import { downloadOralGradingCsv } from './services/export/oralCsvExporter';
import { downloadOralRecordHwpx } from './services/export/oralRecordHwpxBuilder';
import type { SimilarityAlert } from './types/authProbe';

type ActiveView = 'setup' | 'interview';

export function App() {
  const session = useOralProbeSession();
  const [activeView, setActiveView] = useState<ActiveView>('setup');
  const [activeDiffAlert, setActiveDiffAlert] = useState<SimilarityAlert | null>(null);
  const [exportToast, setExportToast] = useState<string>('');
  const [isExportingHwpx, setIsExportingHwpx] = useState(false);

  const showToast = (msg: string) => {
    setExportToast(msg);
    window.setTimeout(() => {
      setExportToast((prev) => (prev === msg ? '' : prev));
    }, 3500);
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
      showToast(
        `HWPX 생성 오류: ${err instanceof Error ? err.message : '알 수 없는 오류'}`
      );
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
      includeRealNames: session.showRealNames,
    });
    showToast(`수행평가 CSV 다운로드 완료: ${fileName}`);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleLoadDemoAndSwitch = () => {
    session.loadDemoDataset();
    setActiveView('interview');
    showToast('샘플 10건(내부 복붙 1쌍 + 문체 급변 2건 포함)이 준비되었습니다.');
  };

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
                  Zero-PII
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

          {/* 우측 컨트롤: 실명 표시 토글 + 출력 버튼 */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => session.setShowRealNames((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                session.showRealNames
                  ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-800'
              }`}
              title="교실 프로젝터/태블릿 화면 보호용: 익명 모드를 켜면 실명 대신 학생 01~35 코드만 표시됩니다."
            >
              {session.showRealNames ? (
                <>
                  <Eye className="h-3.5 w-3.5 text-slate-500" />
                  로컬 실명 표시
                </>
              ) : (
                <>
                  <EyeOff className="h-3.5 w-3.5 text-emerald-700" />
                  화면 익명 보호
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
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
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
                  <span className="hidden sm:inline">A4 인쇄</span>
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
            apiKey={session.apiKey}
            onApiKeyChange={session.setApiKey}
            apiKeyCheckStatus={session.apiKeyCheckStatus}
            onCheckApiKey={session.checkApiKey}
            config={session.config}
            onConfigChange={session.setConfig}
            reports={session.reports}
            identities={session.identities}
            similarityAlerts={session.similarityAlerts}
            showRealNames={session.showRealNames}
            isParsingFiles={session.isParsingFiles}
            parseFeedback={session.parseFeedback}
            restoredFromDb={session.restoredFromDb}
            analysisProgress={session.analysisProgress}
            stats={session.stats}
            onUploadFiles={session.uploadFiles}
            onLoadDemo={handleLoadDemoAndSwitch}
            onStartGemini={session.startGeminiAnalysis}
            onPauseGemini={session.pauseGeminiAnalysis}
            onGenerateLocalFallback={session.generateLocalFallbackCards}
            onClearSession={session.clearAllSession}
            onGoToInterview={() => setActiveView('interview')}
            onOpenSimilarityAlert={(alert) => setActiveDiffAlert(alert)}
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
                    onClick={handleLoadDemoAndSwitch}
                    className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
                  >
                    샘플 10건 불러오기
                  </button>
                </div>
              </div>
            ) : (
              /* 좌측 학생 큐(30%) + 우측 태블릿 구두 면담 카드(70%) */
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
                      report={selectedReport}
                      identity={session.identities[selectedReport.anonId]}
                      probeCard={session.probeCards[selectedReport.anonId]}
                      gradingRecord={session.gradingRecords[selectedReport.anonId]}
                      relatedAlerts={
                        getStudentSimilaritySummary(
                          selectedReport.anonId,
                          session.similarityAlerts
                        ).relatedAlerts
                      }
                      showRealNames={session.showRealNames}
                      onScoreChange={session.updateQuestionScore}
                      onVerdictChange={session.updateFinalVerdict}
                      onNoteChange={session.updateTeacherNote}
                      onToggleCompleted={session.toggleCompleted}
                      onRecordDuration={session.recordInterviewDuration}
                      onOpenSimilarityAlert={(alert) => setActiveDiffAlert(alert)}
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

      {/* 내부 복붙 병렬 대조 네이티브 모달 */}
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
