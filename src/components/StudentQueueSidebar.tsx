import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Search,
  Sparkles,
} from 'lucide-react';
import { getStudentSimilaritySummary } from '../services/analyzer/internalSimilarity';
import type {
  GradeLevel,
  LocalStudentIdentity,
  OralGradingRecord,
  OralProbeCard,
  QueueFilterMode,
  SimilarityAlert,
  StudentReportDoc,
} from '../types/authProbe';

interface StudentQueueSidebarProps {
  reports: StudentReportDoc[];
  allReportsCount: number;
  identities: Record<string, LocalStudentIdentity>;
  similarityAlerts: SimilarityAlert[];
  probeCards: Record<string, OralProbeCard>;
  gradingRecords: Record<string, OralGradingRecord>;
  selectedAnonId: string | null;
  filterMode: QueueFilterMode;
  searchQuery: string;
  showRealNames: boolean;
  priorityCount: number;
  completedCount: number;
  onSelectStudent: (anonId: string) => void;
  onFilterChange: (mode: QueueFilterMode) => void;
  onSearchChange: (q: string) => void;
}

const GRADE_BADGE_STYLE: Record<GradeLevel, string> = {
  상: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  중: 'bg-amber-100 text-amber-800 border-amber-200',
  하: 'bg-rose-100 text-rose-800 border-rose-200',
};

export const StudentQueueSidebar: React.FC<StudentQueueSidebarProps> = ({
  reports,
  allReportsCount,
  identities,
  similarityAlerts,
  probeCards,
  gradingRecords,
  selectedAnonId,
  filterMode,
  searchQuery,
  showRealNames,
  priorityCount,
  completedCount,
  onSelectStudent,
  onFilterChange,
  onSearchChange,
}) => {
  const pendingCount = Math.max(0, allReportsCount - completedCount);

  return (
    <aside
      aria-label="학생 구두 확인 대기열"
      className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white shadow-xs"
    >
      {/* 헤더 및 검색 */}
      <div className="space-y-3 border-b border-slate-100 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">
            구두 확인 큐
            <span className="ml-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-600">
              {reports.length}명
            </span>
          </h2>
          <span className="text-xs font-medium tabular-nums text-emerald-700">
            완료 {completedCount}/{allReportsCount}
          </span>
        </div>

        {/* 검색창 */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={showRealNames ? '학번·성명·학생 코드 검색' : '익명 코드 검색 (예: 학생 03)'}
            aria-label="학생 검색"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>

        {/* 필터 칩 */}
        <div className="grid grid-cols-2 gap-1.5">
          {[
            { id: 'all' as const, label: `전체 (${allReportsCount})` },
            { id: 'priority' as const, label: `우선 확인 (${priorityCount})` },
            { id: 'pending' as const, label: `미완료 (${pendingCount})` },
            { id: 'completed' as const, label: `완료 (${completedCount})` },
          ].map((tab) => {
            const active = filterMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onFilterChange(tab.id)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? tab.id === 'priority'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 학생 목록 */}
      <div className="custom-scrollbar flex-1 space-y-2 overflow-y-auto p-3">
        {reports.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500">
            조건에 해당하는 학생이 없습니다.
          </div>
        ) : (
          reports.map((rep) => {
            const id = identities[rep.anonId];
            const sim = getStudentSimilaritySummary(rep.anonId, similarityAlerts);
            const rec = gradingRecords[rep.anonId];
            const hasCard = Boolean(probeCards[rep.anonId]);
            const isSelected = selectedAnonId === rep.anonId;

            return (
              <button
                key={rep.anonId}
                type="button"
                onClick={() => onSelectStudent(rep.anonId)}
                className={`w-full rounded-xl border p-3 text-left transition ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/20'
                    : 'border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-indigo-700">{rep.anonId}</span>
                      {showRealNames && id && (
                        <span className="truncate text-sm font-bold text-slate-900">
                          {id.studentName}
                        </span>
                      )}
                      {showRealNames && id?.studentNumber && (
                        <span className="text-[11px] tabular-nums text-slate-500">
                          {id.studentNumber}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">
                      {showRealNames && id ? id.originalFileName : `${rep.wordCount}어절 · 익명 보호 중`}
                    </p>
                  </div>

                  {rec?.completed ? (
                    <CheckCircle2
                      className="h-5 w-5 shrink-0 text-emerald-600"
                      aria-label="면담 완료"
                    />
                  ) : (
                    <Circle className="h-5 w-5 shrink-0 text-slate-300" aria-label="면담 대기" />
                  )}
                </div>

                {/* 참고 배지 줄 */}
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {sim.maxPercent >= 50 && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-rose-700">
                      <AlertTriangle className="h-3 w-3" />
                      유사도 {sim.maxPercent}%
                    </span>
                  )}
                  {sim.maxPercent >= 25 && sim.maxPercent < 50 && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-amber-800">
                      유사도 {sim.maxPercent}%
                    </span>
                  )}
                  {rep.styleMetrics.styleShiftFlag && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-violet-100 px-1.5 py-0.5 text-[11px] font-semibold text-violet-800">
                      문체·어휘 확인
                    </span>
                  )}
                  {!hasCard && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">
                      <Sparkles className="h-3 w-3" />
                      질문 대기
                    </span>
                  )}
                </div>

                {/* Q1/Q2/Q3 채점 미니 표시 */}
                {rec && (rec.scores.Q1 || rec.scores.Q2 || rec.scores.Q3) && (
                  <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2">
                    <div className="flex items-center gap-1">
                      {(['Q1', 'Q2', 'Q3'] as const).map((qId) => {
                        const g = rec.scores[qId];
                        return (
                          <span
                            key={qId}
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                              g
                                ? GRADE_BADGE_STYLE[g]
                                : 'border-slate-200 bg-slate-50 text-slate-400'
                            }`}
                          >
                            {qId}:{g ?? '-'}
                          </span>
                        );
                      })}
                    </div>
                    {rec.finalVerdict && (
                      <span className="text-[11px] font-semibold text-slate-700">
                        {rec.finalVerdict}
                      </span>
                    )}
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
};
