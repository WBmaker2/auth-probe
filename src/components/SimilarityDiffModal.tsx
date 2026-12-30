import React, { useEffect, useId, useRef } from 'react';
import { AlertTriangle, Columns2, ShieldAlert, X } from 'lucide-react';
import type { LocalStudentIdentity, SimilarityAlert } from '../types/authProbe';

interface SimilarityDiffModalProps {
  alert: SimilarityAlert | null;
  identities: Record<string, LocalStudentIdentity>;
  showRealNames: boolean;
  onClose: () => void;
  onSelectStudent: (anonId: string) => void;
}

/**
 * 네이티브 <dialog> (showModal + closedby="any" + Safari fallback) 기반
 * 내부 복붙 의심 보고서 겹침 문장 병렬 대조 모달
 */
export const SimilarityDiffModal: React.FC<SimilarityDiffModalProps> = ({
  alert,
  identities,
  showRealNames,
  onClose,
  onSelectStudent,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (alert) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [alert]);

  // Safari 등 closedby 미지원 브라우저용 안전한 백드롭 클릭 폴백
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
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const formatStudent = (anonId: string) => {
    if (!showRealNames) return anonId;
    const id = identities[anonId];
    if (!id) return anonId;
    return `${id.studentNumber ? `${id.studentNumber} ` : ''}${id.studentName} (${anonId})`;
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={titleId}
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = '';
        }
        onClose();
      }}
      className="m-auto w-[min(94vw,980px)] max-h-[88dvh] overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      {alert && (
        <div className="flex max-h-[88dvh] flex-col">
          {/* 모달 헤더 */}
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-rose-50/70 px-5 py-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-bold tabular-nums text-white">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {alert.sourceType === 'semantic'
                    ? `의미 유사도 ${alert.semanticPercent ?? alert.similarityPercent}%`
                    : `3-gram 어휘 유사도 ${alert.similarityPercent}%`}
                </span>
                {alert.semanticPercent !== undefined && alert.sourceType !== 'semantic' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-xs font-bold tabular-nums text-white">
                    의미 유사도 {alert.semanticPercent}%
                  </span>
                )}
                {alert.isParaphraseSuspect && (
                  <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-bold text-violet-800">
                    문장 재구성(패러프레이징) 참고 신호
                  </span>
                )}
                <span className="text-xs font-medium tabular-nums text-slate-600">
                  Cosine {(alert.cosineScore * 100).toFixed(1)}% · 문장 커버리지{' '}
                  {(alert.matchedCoverage * 100).toFixed(1)}%
                </span>
              </div>
              <h1 id={titleId} className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
                <Columns2 className="h-5 w-5 text-rose-600" />
                내부 보고서 겹침 문장 병렬 대조
              </h1>
            </div>
            <form method="dialog">
              <button
                type="submit"
                aria-label="모달 닫기"
                autoFocus
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </form>
          </div>

          {/* 교육적 활용 안내 */}
          <div className="flex items-center gap-2 border-b border-slate-100 bg-amber-50/60 px-5 py-2.5 text-xs text-amber-900">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              표절 단정 대신, 아래 겹침 구간의 핵심 개념·실험 수치·조사 경로를 두 학생에게 각각 1분 구두 질문으로 확인해 공정한 근거를 남기세요.
            </span>
          </div>

          {/* 학생 헤더 바 */}
          <div className="grid grid-cols-1 gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2">
              <span className="text-xs font-bold text-slate-900">
                A: {formatStudent(alert.studentAAnonId)}
              </span>
              <button
                type="button"
                onClick={() => {
                  onSelectStudent(alert.studentAAnonId);
                  dialogRef.current?.close();
                }}
                className="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
              >
                면담 카드 열기
              </button>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2">
              <span className="text-xs font-bold text-slate-900">
                B:{' '}
                {alert.sourceType === 'archive'
                  ? alert.studentBAnonId
                  : formatStudent(alert.studentBAnonId)}
              </span>
              {alert.sourceType !== 'archive' ? (
                <button
                  type="button"
                  onClick={() => {
                    onSelectStudent(alert.studentBAnonId);
                    dialogRef.current?.close();
                  }}
                  className="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                >
                  면담 카드 열기
                </button>
              ) : (
                <span className="rounded-lg bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                  아카이브 참조
                </span>
              )}
            </div>
          </div>

          {/* 겹침 문장 병렬 리스트 */}
          <div className="custom-scrollbar flex-1 space-y-3 overflow-y-auto p-5">
            {alert.overlappingPairs.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                어휘 3-gram 유사도는 높으나 단일 문장 단위 완전 일치는 검출되지 않았습니다.
              </p>
            ) : (
              alert.overlappingPairs.map((pair, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-rose-200/80 bg-rose-50/30 p-3.5"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-rose-700">
                      겹침 구간 #{idx + 1} (문장 일치도 {Math.round(pair.jaccardScore * 100)}%)
                    </span>
                    {pair.sharedGrams.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {pair.sharedGrams.slice(0, 4).map((g, gIdx) => (
                          <span
                            key={gIdx}
                            className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-medium text-rose-800"
                          >
                            {g}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-rose-200 bg-white p-3 text-xs leading-relaxed text-slate-800">
                      <span className="mb-1 block text-[10px] font-bold text-slate-400">
                        {alert.studentAAnonId}
                      </span>
                      <mark className="rounded bg-rose-100/90 px-0.5 text-slate-900">
                        {pair.sourceSentence}
                      </mark>
                    </div>
                    <div className="rounded-lg border border-rose-200 bg-white p-3 text-xs leading-relaxed text-slate-800">
                      <span className="mb-1 block text-[10px] font-bold text-slate-400">
                        {alert.studentBAnonId}
                      </span>
                      <mark className="rounded bg-amber-100/90 px-0.5 text-slate-900">
                        {pair.targetSentence}
                      </mark>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* 하단 닫기 */}
          <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
            <form method="dialog">
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                닫기
              </button>
            </form>
          </div>
        </div>
      )}
    </dialog>
  );
};
