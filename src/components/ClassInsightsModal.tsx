import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  Copy,
  FileArchive,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AssignmentConfig,
  GradeLevel,
  LocalStudentIdentity,
  OralGradingRecord,
  OralProbeCard,
  ProbeQuestionId,
  StudentFeedbackDraft,
  StudentReportDoc,
} from '../types/authProbe';

interface ClassInsightsModalProps {
  open: boolean;
  config: AssignmentConfig;
  reports: StudentReportDoc[];
  identities: Record<string, LocalStudentIdentity>;
  probeCards: Record<string, OralProbeCard>;
  gradingRecords: Record<string, OralGradingRecord>;
  feedbackDrafts: Record<string, StudentFeedbackDraft>;
  selectedAnonId: string | null;
  showRealNames: boolean;
  isGeneratingFeedback: boolean;
  onClose: () => void;
  onGenerateSingleFeedback: (anonId: string) => void;
  onGenerateBatchFeedback: () => void;
  onDownloadIndividualZip: () => void;
}

function getUtf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

export const ClassInsightsModal: React.FC<ClassInsightsModalProps> = ({
  open,
  config,
  reports,
  identities,
  probeCards,
  gradingRecords,
  feedbackDrafts,
  selectedAnonId,
  showRealNames,
  isGeneratingFeedback,
  onClose,
  onGenerateSingleFeedback,
  onGenerateBatchFeedback,
  onDownloadIndividualZip,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [activeStudentId, setActiveStudentId] = useState<string>(
    selectedAnonId ?? reports[0]?.anonId ?? ''
  );
  const [copiedKey, setCopiedKey] = useState<string>('');

  useEffect(() => {
    if (selectedAnonId) setActiveStudentId(selectedAnonId);
    else if (reports[0]) setActiveStudentId(reports[0].anonId);
  }, [selectedAnonId, reports]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype) {
      return;
    }
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const metrics = useMemo(() => {
    const verdicts = {
      '이해 확인': 0,
      '부분 이해(보완)': 0,
      '재확인 필요': 0,
      미실시: 0,
    };

    const byQuestion: Record<ProbeQuestionId, Record<GradeLevel, number>> = {
      Q1: { 상: 0, 중: 0, 하: 0 },
      Q2: { 상: 0, 중: 0, 하: 0 },
      Q3: { 상: 0, 중: 0, 하: 0 },
    };

    for (const rep of reports) {
      const rec = gradingRecords[rep.anonId];
      if (!rec?.completed) {
        verdicts.미실시 += 1;
      } else if (rec.finalVerdict && rec.finalVerdict in verdicts) {
        verdicts[rec.finalVerdict] += 1;
      } else {
        verdicts['이해 확인'] += 1;
      }

      if (rec) {
        (['Q1', 'Q2', 'Q3'] as const).forEach((qId) => {
          const g = rec.scores[qId];
          if (g) byQuestion[qId][g] += 1;
        });
      }
    }

    return { verdicts, byQuestion };
  }, [reports, gradingRecords]);

  const activeDraft = activeStudentId ? feedbackDrafts[activeStudentId] : undefined;
  const activeCard = activeStudentId ? probeCards[activeStudentId] : undefined;
  const activeRecord = activeStudentId ? gradingRecords[activeStudentId] : undefined;

  const formatStudent = (anonId: string) => {
    if (!showRealNames) return anonId;
    const id = identities[anonId];
    if (!id) return anonId;
    return `${id.studentNumber ? `${id.studentNumber} ` : ''}${id.studentName} (${anonId})`;
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={titleId}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
      className="m-auto w-[min(95vw,1060px)] max-h-[90dvh] overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      {open && (
        <div className="flex max-h-[90dvh] flex-col">
          {/* 헤더 */}
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-slate-50 px-5 py-4">
            <div>
              <h1 id={titleId} className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
                <BarChart3 className="h-5 w-5 text-indigo-600" />
                학급 이해도 인사이트 &amp; 세특·성장 피드백 초안
              </h1>
              <p className="text-xs text-slate-500">
                {config.subject} ({config.grade}) · {config.assignmentTitle}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onDownloadIndividualZip}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                <FileArchive className="h-3.5 w-3.5" />
                개별 확인서 .hwpx (ZIP)
              </button>
              <form method="dialog">
                <button
                  type="submit"
                  autoFocus
                  aria-label="인사이트 모달 닫기"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </form>
            </div>
          </div>

          <div className="custom-scrollbar flex-1 space-y-6 overflow-y-auto p-5">
            {/* 1. 최종 판정 분포 카드 */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                <p className="text-xs font-semibold text-emerald-700">이해 확인</p>
                <p className="mt-1 text-2xl font-black tabular-nums text-emerald-800">
                  {metrics.verdicts['이해 확인']}명
                </p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
                <p className="text-xs font-semibold text-amber-700">부분 이해(보완)</p>
                <p className="mt-1 text-2xl font-black tabular-nums text-amber-800">
                  {metrics.verdicts['부분 이해(보완)']}명
                </p>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3.5">
                <p className="text-xs font-semibold text-rose-700">재확인 필요</p>
                <p className="mt-1 text-2xl font-black tabular-nums text-rose-800">
                  {metrics.verdicts['재확인 필요']}명
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="text-xs font-semibold text-slate-600">면담 미실시</p>
                <p className="mt-1 text-2xl font-black tabular-nums text-slate-800">
                  {metrics.verdicts.미실시}명
                </p>
              </div>
            </div>

            {/* 2. Q1/Q2/Q3 영역별 이해도 분포 차트 */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <h2 className="mb-3 text-sm font-bold text-slate-900">
                질문 축별 학급 이해도 분포 (취약 역량 파악)
              </h2>
              <div className="space-y-3">
                {[
                  { id: 'Q1' as const, label: 'Q1 용어·개념 이해' },
                  { id: 'Q2' as const, label: 'Q2 자료·근거 검증' },
                  { id: 'Q3' as const, label: 'Q3 탐구 과정·확장' },
                ].map((axis) => {
                  const counts = metrics.byQuestion[axis.id];
                  const total = counts.상 + counts.중 + counts.하;
                  const highPct = total ? Math.round((counts.상 / total) * 100) : 0;
                  const midPct = total ? Math.round((counts.중 / total) * 100) : 0;
                  const lowPct = total ? Math.max(0, 100 - highPct - midPct) : 0;

                  return (
                    <div key={axis.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-800">{axis.label}</span>
                        <span className="tabular-nums text-slate-500">
                          상 {counts.상} · 중 {counts.중} · 하 {counts.하} (채점 {total}명)
                        </span>
                      </div>
                      <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-slate-100">
                        {total > 0 ? (
                          <>
                            <div style={{ width: `${highPct}%` }} className="bg-emerald-500" />
                            <div style={{ width: `${midPct}%` }} className="bg-amber-400" />
                            <div style={{ width: `${lowPct}%` }} className="bg-rose-500" />
                          </>
                        ) : (
                          <div className="w-full bg-slate-200/70" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 3. 구두 확인 기반 학생 성장 피드백 & NEIS 세특 참고 초안 */}
            <section className="rounded-2xl border border-indigo-200/80 bg-indigo-50/30 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                    <Sparkles className="h-4 w-4 text-indigo-600" />
                    구두 확인 기반 성장 피드백 &amp; NEIS 세특 참고 초안 (비낙인·Zero-PII)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    면담 결과(Q1~Q3 수준·교사 관찰 메모)를 바탕으로 학생 피드백과 세특 기재용 참고 문장을 생성합니다.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onGenerateBatchFeedback}
                  disabled={isGeneratingFeedback}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
                >
                  {isGeneratingFeedback ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  면담 완료 학생 일괄 초안 생성
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* 좌측 학생 선택 */}
                <div className="space-y-1.5 lg:col-span-4">
                  <label className="text-xs font-bold text-slate-700">학생 선택</label>
                  <select
                    value={activeStudentId}
                    onChange={(e) => setActiveStudentId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
                  >
                    {reports.map((r) => (
                      <option key={r.anonId} value={r.anonId}>
                        {formatStudent(r.anonId)}{' '}
                        {feedbackDrafts[r.anonId] ? '✓ 초안 있음' : ''}
                      </option>
                    ))}
                  </select>

                  {activeStudentId && (
                    <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
                      <p className="font-bold text-slate-800">
                        현재 채점: Q1({activeRecord?.scores.Q1 ?? '-'}) · Q2(
                        {activeRecord?.scores.Q2 ?? '-'}) · Q3({activeRecord?.scores.Q3 ?? '-'})
                      </p>
                      <p className="mt-1 text-slate-500">
                        관찰 메모: {activeRecord?.teacherNote || '없음'}
                      </p>
                      <button
                        type="button"
                        disabled={!activeCard || isGeneratingFeedback}
                        onClick={() => onGenerateSingleFeedback(activeStudentId)}
                        className="mt-3 w-full rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                      >
                        이 학생 피드백·세특 초안 생성
                      </button>
                    </div>
                  )}
                </div>

                {/* 우측 생성된 초안 표시 & 복사 */}
                <div className="space-y-3 lg:col-span-8">
                  {!activeDraft ? (
                    <div className="flex h-full min-h-[160px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
                      선택한 학생의 피드백·세특 초안이 아직 없습니다. 좌측 버튼을 눌러 즉시 생성해 보세요.
                    </div>
                  ) : (
                    <>
                      <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-xs font-bold text-emerald-700">
                            학생 전달용 성장 피드백
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy('feedback', activeDraft.studentFeedback)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                          >
                            {copiedKey === 'feedback' ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedKey === 'feedback' ? '복사됨' : '복사'}
                          </button>
                        </div>
                        <p className="text-xs leading-relaxed text-slate-800">
                          {activeDraft.studentFeedback}
                        </p>
                      </div>

                      <div className="rounded-xl border border-indigo-200 bg-white p-3.5">
                        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-indigo-700">
                              NEIS 세특 · 과정 중심 평가 참고 초안
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-slate-600">
                              {activeDraft.neisDraft.length}자 / {getUtf8ByteLength(activeDraft.neisDraft)}B
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy('neis', activeDraft.neisDraft)}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                          >
                            {copiedKey === 'neis' ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedKey === 'neis' ? '복사됨' : '세특 초안 복사'}
                          </button>
                        </div>
                        <p className="text-xs leading-relaxed text-slate-800">
                          {activeDraft.neisDraft}
                        </p>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </section>
          </div>
        </div>
      )}
    </dialog>
  );
};
