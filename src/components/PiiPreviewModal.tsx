import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Play,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import { scanResidualPiiRisks } from '../services/parsers/reportAnonymizer';
import type { LocalStudentIdentity, StudentReportDoc } from '../types/authProbe';

interface PiiPreviewModalProps {
  open: boolean;
  reports: StudentReportDoc[];
  identities: Record<string, LocalStudentIdentity>;
  customRedactTerms: string[];
  hasApiKey: boolean;
  onClose: () => void;
  onApplyCustomTerms: (terms: string[]) => void;
  onProceedToGemini: () => void;
}

const MASK_TOKEN_REGEX =
  /(\[(?:학생명|학번|학년반번호|연락처|이메일|소속학교|고유식별번호|지정비식별)\])/g;

function renderHighlightedRedactedText(text: string): React.ReactNode {
  const parts = text.split(MASK_TOKEN_REGEX);
  return parts.map((part, idx) =>
    MASK_TOKEN_REGEX.test(part) ? (
      <span
        key={idx}
        className="mx-0.5 inline-block rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-bold text-emerald-800"
      >
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

/**
 * Gemini API 전송 직전 Zero-PII 익명화 결과를 전수 검사하고
 * 추가 비식별어를 즉시 적용할 수 있는 네이티브 <dialog> 안전 게이트 모달
 */
export const PiiPreviewModal: React.FC<PiiPreviewModalProps> = ({
  open,
  reports,
  identities,
  customRedactTerms,
  hasApiKey,
  onClose,
  onApplyCustomTerms,
  onProceedToGemini,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [selectedAnonId, setSelectedAnonId] = useState<string>(reports[0]?.anonId ?? '');
  const [newTermInput, setNewTermInput] = useState('');

  useEffect(() => {
    if (reports.length > 0 && !reports.some((r) => r.anonId === selectedAnonId)) {
      setSelectedAnonId(reports[0].anonId);
    }
  }, [reports, selectedAnonId]);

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

  const findings = useMemo(
    () => scanResidualPiiRisks(reports, identities),
    [reports, identities]
  );

  const totalRedactions = useMemo(
    () => reports.reduce((acc, r) => acc + r.redactionCount, 0),
    [reports]
  );

  const currentReport =
    reports.find((r) => r.anonId === selectedAnonId) ?? reports[0] ?? null;

  const handleAddTerm = () => {
    const additions = newTermInput
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);
    if (additions.length === 0) return;
    const merged = Array.from(new Set([...customRedactTerms, ...additions]));
    onApplyCustomTerms(merged);
    setNewTermInput('');
  };

  const handleRemoveTerm = (term: string) => {
    onApplyCustomTerms(customRedactTerms.filter((t) => t !== term));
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
      className="m-auto w-[min(95vw,980px)] max-h-[88dvh] overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      {open && (
        <div className="flex max-h-[88dvh] flex-col">
          {/* 헤더 */}
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-emerald-50/70 px-5 py-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                {findings.length === 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-bold text-white">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Zero-PII 전수 검사 통과 (실명·학번 잔존 0건)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-bold text-white">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    추가 확인 필요 {findings.length}건
                  </span>
                )}
                <span className="text-xs font-semibold tabular-nums text-emerald-900">
                  총 {reports.length}건 보고서 · {totalRedactions}곳 마스킹 완료
                </span>
              </div>
              <h1 id={titleId} className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
                <ShieldCheck className="h-5 w-5 text-emerald-600" />
                API 전송 전 Zero-PII 익명화 프리뷰 검사
              </h1>
            </div>
            <form method="dialog">
              <button
                type="submit"
                autoFocus
                aria-label="익명화 프리뷰 닫기"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </form>
          </div>

          {/* 커스텀 추가 비식별어 즉시 추가 바 */}
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-1 items-center gap-2">
                <input
                  type="text"
                  value={newTermInput}
                  onChange={(e) => setNewTermInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTerm();
                    }
                  }}
                  placeholder="추가로 가릴 단어 입력 (예: 동아리명, 지도교사명, 지역명 — 쉼표 구분)"
                  aria-label="추가 비식별 단어 입력"
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddTerm}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  즉시 마스킹
                </button>
              </div>
              {customRedactTerms.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {customRedactTerms.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => handleRemoveTerm(term)}
                      className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 hover:bg-rose-100 hover:text-rose-700"
                      title="클릭하여 제거"
                    >
                      {term} ×
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 본문 프리뷰 (좌측 학생 선택 + 우측 실제 전송 텍스트) */}
          <div className="grid min-h-0 flex-1 grid-cols-1 sm:grid-cols-12">
            <div className="custom-scrollbar max-h-48 overflow-y-auto border-b border-slate-200 bg-slate-50/50 p-3 sm:col-span-4 sm:max-h-none sm:border-b-0 sm:border-r">
              <p className="mb-2 text-[11px] font-bold text-slate-500">
                익명 전송 대상 ({reports.length}건)
              </p>
              <div className="space-y-1">
                {reports.map((rep) => {
                  const hasRisk = findings.some((f) => f.anonId === rep.anonId);
                  const active = currentReport?.anonId === rep.anonId;
                  return (
                    <button
                      key={rep.anonId}
                      type="button"
                      onClick={() => setSelectedAnonId(rep.anonId)}
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                        active
                          ? 'border-emerald-500 bg-emerald-50 font-bold text-emerald-900'
                          : 'border-transparent bg-white text-slate-700 hover:border-slate-200'
                      }`}
                    >
                      <span>{rep.anonId}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                          hasRisk
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {hasRisk ? '확인 필요' : `마스킹 ${rep.redactionCount}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="custom-scrollbar flex-1 overflow-y-auto p-5 sm:col-span-8">
              {currentReport ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900">
                      실제 API 페이로드 본문 — {currentReport.anonId}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      마스킹 항목:{' '}
                      {currentReport.redactedItemsSummary.length > 0
                        ? currentReport.redactedItemsSummary.join(', ')
                        : '개인정보 미검출'}
                    </span>
                  </div>
                  <div className="whitespace-pre-wrap rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-800">
                    {renderHighlightedRedactedText(currentReport.redactedText)}
                  </div>
                </div>
              ) : (
                <p className="text-center text-xs text-slate-500">검사할 보고서가 없습니다.</p>
              )}
            </div>
          </div>

          {/* 하단 액션 바 */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
            <span className="text-[11px] text-slate-500">
              실명·학번·파일명은 브라우저 로컬에만 유지되며 <code className="rounded bg-white px-1">store: false</code>로 요청됩니다.
            </span>
            <div className="flex items-center gap-2">
              <form method="dialog">
                <button
                  type="submit"
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  닫기
                </button>
              </form>
              {hasApiKey && (
                <button
                  type="button"
                  onClick={() => {
                    dialogRef.current?.close();
                    onProceedToGemini();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-700"
                >
                  <Play className="h-3.5 w-3.5" />
                  검증 완료 · Gemini 생성 시작
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
};
