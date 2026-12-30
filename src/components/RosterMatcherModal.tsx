import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, CheckCircle2, ClipboardList, Copy, Link2, UserX, X } from 'lucide-react';
import { matchRosterToIdentities, parseRosterText } from '../services/roster/rosterMatcher';
import type { LocalStudentIdentity, RosterEntry } from '../types/authProbe';

interface RosterMatcherModalProps {
  open: boolean;
  rosterEntries: RosterEntry[];
  identities: Record<string, LocalStudentIdentity>;
  onClose: () => void;
  onSaveRoster: (entries: RosterEntry[]) => void;
  onLinkIdentity: (anonId: string, studentNumber: string, studentName: string) => void;
}

/**
 * NEIS/엑셀 명렬표 붙여넣기 자동 매칭 + 미제출 학생 추출 + 미기재 보고서 원클릭 연결 모달
 */
export const RosterMatcherModal: React.FC<RosterMatcherModalProps> = ({
  open,
  rosterEntries,
  identities,
  onClose,
  onSaveRoster,
  onLinkIdentity,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [pasteInput, setPasteInput] = useState('');
  const [copiedMissing, setCopiedMissing] = useState(false);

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

  const matchReport = useMemo(
    () => matchRosterToIdentities(rosterEntries, identities),
    [rosterEntries, identities]
  );

  const handleApplyPaste = () => {
    const parsed = parseRosterText(pasteInput);
    if (parsed.length === 0) return;
    const matched = matchRosterToIdentities(parsed, identities);
    onSaveRoster(matched.entries);
    setPasteInput('');
  };

  const handleCopyMissing = async () => {
    const text = matchReport.missingStudents
      .map((s) => `${s.studentNumber} ${s.studentName}`.trim())
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMissing(true);
      window.setTimeout(() => setCopiedMissing(false), 1800);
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
      className="m-auto w-[min(95vw,920px)] max-h-[88dvh] overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      {open && (
        <div className="flex max-h-[88dvh] flex-col">
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
            <div>
              <h1 id={titleId} className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
                <ClipboardList className="h-5 w-5 text-indigo-600" />
                NEIS 명렬표 매칭 &amp; 미제출 학생 자동 추출
              </h1>
              <p className="text-xs text-slate-500">
                명렬표는 브라우저 로컬에만 보관되며 API에 전송되지 않습니다.
              </p>
            </div>
            <form method="dialog">
              <button
                type="submit"
                autoFocus
                aria-label="명렬표 모달 닫기"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </form>
          </div>

          <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-5">
            {/* 명렬표 붙여넣기 입력 영역 */}
            <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
              <label className="block text-xs font-bold text-slate-700">
                엑셀/NEIS 학번·성명 붙여넣기 (줄바꿈 구분)
              </label>
              <textarea
                rows={4}
                value={pasteInput}
                onChange={(e) => setPasteInput(e.target.value)}
                placeholder={`10201\t김도윤\n10202\t이서진\n10203\t박준호\n10211\t신예린`}
                aria-label="NEIS 명렬표 붙여넣기"
                className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">
                  탭, 쉼표, 공백 구분 모두 자동 인식합니다.
                </span>
                <div className="flex gap-2">
                  {rosterEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onSaveRoster([])}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                    >
                      명렬표 비우기
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleApplyPaste}
                    className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
                  >
                    명렬표 적용 및 자동 매칭
                  </button>
                </div>
              </div>
            </div>

            {rosterEntries.length > 0 && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* 매칭 완료 + 미매칭 보고서 수동 연결 */}
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/30 p-4">
                  <h2 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    제출 확인됨 ({matchReport.matchedCount} / {rosterEntries.length}명)
                  </h2>
                  <div className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
                    {matchReport.entries
                      .filter((e) => e.matchedAnonId)
                      .map((entry) => (
                        <div
                          key={`${entry.studentNumber}-${entry.studentName}`}
                          className="flex items-center justify-between rounded-lg bg-white px-3 py-1.5 shadow-2xs"
                        >
                          <span className="font-semibold text-slate-800">
                            {entry.studentNumber} {entry.studentName}
                          </span>
                          <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                            {entry.matchedAnonId}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>

                {/* 미제출 학생 목록 + 수동 연결 */}
                <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <h2 className="flex items-center gap-1.5 text-xs font-bold text-rose-800">
                      <UserX className="h-4 w-4 text-rose-600" />
                      미제출 / 미매칭 학생 ({matchReport.missingStudents.length}명)
                    </h2>
                    {matchReport.missingStudents.length > 0 && (
                      <button
                        type="button"
                        onClick={handleCopyMissing}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50"
                      >
                        {copiedMissing ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedMissing ? '복사됨' : '명단 복사'}
                      </button>
                    )}
                  </div>

                  {matchReport.missingStudents.length === 0 ? (
                    <p className="py-8 text-center text-xs font-semibold text-emerald-700">
                      전원 제출 및 매칭이 완료되었습니다!
                    </p>
                  ) : (
                    <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
                      {matchReport.missingStudents.map((s) => (
                        <div
                          key={`${s.studentNumber}-${s.studentName}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 shadow-2xs"
                        >
                          <span className="font-bold text-rose-900">
                            {s.studentNumber} {s.studentName}
                          </span>
                          {matchReport.unmatchedReportAnonIds.length > 0 && (
                            <select
                              aria-label={`${s.studentName} 보고서 수동 연결`}
                              defaultValue=""
                              onChange={(e) => {
                                if (e.target.value) {
                                  onLinkIdentity(e.target.value, s.studentNumber, s.studentName);
                                }
                              }}
                              className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] text-slate-700"
                            >
                              <option value="">미매칭 보고서 연결…</option>
                              {matchReport.unmatchedReportAnonIds.map((anonId) => (
                                <option key={anonId} value={anonId}>
                                  {anonId} ({identities[anonId]?.originalFileName})
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {matchReport.unmatchedReportAnonIds.length > 0 && (
                    <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-600">
                      <Link2 className="h-3 w-3" />
                      파일명 미기재 등 명렬표 미매칭 보고서 {matchReport.unmatchedReportAnonIds.length}건을 위 드롭다운에서 바로 연결할 수 있습니다.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
};
