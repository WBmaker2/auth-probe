import React, { useEffect, useId, useRef, useState } from 'react';
import { Loader2, Plus, Trash2, Users, X } from 'lucide-react';
import type { GroupMemberInput, LocalStudentIdentity, StudentReportDoc } from '../types/authProbe';

interface GroupReportModalProps {
  open: boolean;
  reports: StudentReportDoc[];
  identities: Record<string, LocalStudentIdentity>;
  isExpanding: boolean;
  onClose: () => void;
  onExpandGroup: (
    baseAnonId: string,
    groupName: string,
    members: GroupMemberInput[]
  ) => Promise<void>;
}

const DEFAULT_ROLES = ['실험 설계·측정', '이론·자료 조사', '결과 분석·결론', '발표·보고서 통합'];

/**
 * 1건의 모둠 보고서를 2~5명의 모둠원별 역할 맞춤·비중복 구두 확인 카드로 분할하는 모달
 */
export const GroupReportModal: React.FC<GroupReportModalProps> = ({
  open,
  reports,
  identities,
  isExpanding,
  onClose,
  onExpandGroup,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [selectedBaseAnonId, setSelectedBaseAnonId] = useState<string>(reports[0]?.anonId ?? '');
  const [groupName, setGroupName] = useState('1모둠');
  const [members, setMembers] = useState<GroupMemberInput[]>([
    { studentNumber: '', studentName: '', assignedRole: DEFAULT_ROLES[0] },
    { studentNumber: '', studentName: '', assignedRole: DEFAULT_ROLES[1] },
    { studentNumber: '', studentName: '', assignedRole: DEFAULT_ROLES[2] },
  ]);

  useEffect(() => {
    if (reports.length > 0 && !reports.some((r) => r.anonId === selectedBaseAnonId)) {
      setSelectedBaseAnonId(reports[0].anonId);
    }
  }, [reports, selectedBaseAnonId]);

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

  const validMemberCount = members.filter((m) => m.studentName.trim().length > 0).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBaseAnonId || validMemberCount < 2) return;
    await onExpandGroup(selectedBaseAnonId, groupName, members);
    dialogRef.current?.close();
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
      className="m-auto w-[min(95vw,760px)] max-h-[88dvh] overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      {open && (
        <form onSubmit={handleSubmit} className="flex max-h-[88dvh] flex-col">
          <div className="flex items-center justify-between border-b border-slate-200 bg-indigo-50/60 px-5 py-4">
            <div>
              <h1 id={titleId} className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
                <Users className="h-5 w-5 text-indigo-600" />
                모둠(팀) 보고서 역할별 기여도 검증 설정
              </h1>
              <p className="text-xs text-slate-600">
                모둠 보고서 1건에서 모둠원 2~5명 각각의 역할에 맞는 비중복 구두 확인 질문 세트를 생성합니다.
              </p>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="모둠 설정 닫기"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="custom-scrollbar flex-1 space-y-4 overflow-y-auto p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-bold text-slate-700">
                <span>대상 모둠 보고서 선택</span>
                <select
                  value={selectedBaseAnonId}
                  onChange={(e) => setSelectedBaseAnonId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                >
                  {reports
                    .filter((r) => !r.groupParentId)
                    .map((r) => (
                      <option key={r.anonId} value={r.anonId}>
                        {r.anonId} — {identities[r.anonId]?.originalFileName ?? r.anonId}
                      </option>
                    ))}
                </select>
              </label>

              <label className="space-y-1 text-xs font-bold text-slate-700">
                <span>모둠 이름</span>
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="예: 1모둠, 탄소중립팀"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">
                  모둠원 및 담당 역할 (최소 2명, 최대 5명)
                </span>
                {members.length < 5 && (
                  <button
                    type="button"
                    onClick={() =>
                      setMembers((prev) => [
                        ...prev,
                        {
                          studentNumber: '',
                          studentName: '',
                          assignedRole: DEFAULT_ROLES[prev.length] ?? '공동 조사',
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    모둠원 추가
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {members.map((m, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5"
                  >
                    <input
                      type="text"
                      value={m.studentNumber}
                      onChange={(e) =>
                        setMembers((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, studentNumber: e.target.value } : item
                          )
                        )
                      }
                      placeholder="학번 (예: 10201)"
                      aria-label={`모둠원 ${idx + 1} 학번`}
                      className="col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={m.studentName}
                      onChange={(e) =>
                        setMembers((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, studentName: e.target.value } : item
                          )
                        )
                      }
                      placeholder="성명 (필수)"
                      aria-label={`모둠원 ${idx + 1} 성명`}
                      className="col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
                    />
                    <input
                      type="text"
                      value={m.assignedRole}
                      onChange={(e) =>
                        setMembers((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, assignedRole: e.target.value } : item
                          )
                        )
                      }
                      placeholder="담당 역할 (예: 실험 설계·측정)"
                      aria-label={`모둠원 ${idx + 1} 담당 역할`}
                      className="col-span-5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={members.length <= 2}
                      onClick={() => setMembers((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`모둠원 ${idx + 1} 삭제`}
                      className="col-span-1 flex justify-center text-slate-400 hover:text-rose-600 disabled:opacity-30"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3">
            <span className="text-[11px] text-slate-500">
              같은 모둠원끼리는 내부 유사도 중복 경보에서 자동 제외됩니다.
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={isExpanding || validMemberCount < 2}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-40"
              >
                {isExpanding ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Users className="h-3.5 w-3.5" />
                )}
                {validMemberCount}명 모둠 질문 세트 생성
              </button>
            </div>
          </div>
        </form>
      )}
    </dialog>
  );
};
