import React, { useEffect, useId, useRef, useState } from 'react';
import { Clock, ExternalLink, Mic, Monitor, ShieldCheck, X } from 'lucide-react';
import { useStudentDisplayReceiver } from '../hooks/useStudentDisplaySync';
import type { ProbeQuestionId, StudentDisplayPayload } from '../types/authProbe';

interface StudentViewBodyProps {
  payload: StudentDisplayPayload;
  focusQuestionId: ProbeQuestionId | 'ALL';
  onFocusQuestionChange?: (id: ProbeQuestionId | 'ALL') => void;
}

const StudentQuestionContent: React.FC<StudentViewBodyProps> = ({
  payload,
  focusQuestionId,
  onFocusQuestionChange,
}) => {
  const formattedTime = `${String(Math.floor(payload.secondsLeft / 60)).padStart(2, '0')}:${String(
    payload.secondsLeft % 60
  ).padStart(2, '0')}`;

  const timerTone =
    payload.secondsLeft <= 10
      ? 'bg-rose-600 text-white'
      : payload.secondsLeft <= 20
        ? 'bg-amber-500 text-white'
        : 'bg-indigo-600 text-white';

  const visibleQuestions =
    focusQuestionId === 'ALL'
      ? payload.questions
      : payload.questions.filter((q) => q.id === focusQuestionId);

  return (
    <div className="space-y-6">
      {/* 상단 학생용 안내 + 큰 60초 타이머 */}
      <div className="flex flex-col gap-4 rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-50 via-white to-sky-50 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-3 py-1 text-xs font-bold text-indigo-800">
            <Mic className="h-3.5 w-3.5" />
            {payload.subject} · 1분 구두 확인 면담
          </div>
          <h2 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
            {payload.displayLabel}
          </h2>
          <p className="text-xs text-slate-600 sm:text-sm">
            {payload.assignmentTitle} — 보고서에 직접 작성한 내용을 자신의 말로 편안하게 설명해 주세요.
          </p>
        </div>

        <div className={`flex shrink-0 items-center gap-2.5 rounded-2xl px-5 py-3.5 shadow-sm ${timerTone}`}>
          <Clock className="h-6 w-6" />
          <span className="text-3xl font-black tracking-tight tabular-nums sm:text-4xl">
            {formattedTime}
          </span>
        </div>
      </div>

      {/* 질문 집중 선택 탭 (단일 보기 / 전체 보기) */}
      {onFocusQuestionChange && (
        <div className="flex flex-wrap items-center gap-2">
          {(['ALL', 'Q1', 'Q2', 'Q3'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => onFocusQuestionChange(tab)}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                focusQuestionId === tab
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab === 'ALL' ? '질문 3개 모두 보기' : `${tab}만 크게 보기`}
            </button>
          ))}
        </div>
      )}

      {/* 학생에게 보여줄 깔끔한 질문 카드 (루브릭·예상 답변·유사도 경고 완전 비노출) */}
      <div className="space-y-4">
        {visibleQuestions.map((q) => (
          <article
            key={q.id}
            className="rounded-2xl border-2 border-slate-200 bg-white p-6 shadow-xs"
          >
            <div className="mb-3 flex items-center gap-2">
              <span className="rounded-lg bg-indigo-600 px-3 py-1 text-sm font-extrabold text-white">
                {q.id} · {q.categoryLabel}
              </span>
              <span className="text-xs font-semibold text-slate-500">
                권장 답변 시간 {q.timeLimitSec}초
              </span>
            </div>
            <p className="text-xl font-extrabold leading-relaxed text-slate-900 sm:text-2xl">
              &ldquo;{q.questionText}&rdquo;
            </p>
          </article>
        ))}
      </div>
    </div>
  );
};

interface StudentQuestionViewModalProps {
  open: boolean;
  payload: StudentDisplayPayload | null;
  onClose: () => void;
  onOpenExternalWindow: () => void;
}

/**
 * 단일 태블릿에서 학생 쪽으로 화면을 돌려 보여줄 때 쓰는 네이티브 <dialog> 학생 전용 뷰
 */
export const StudentQuestionViewModal: React.FC<StudentQuestionViewModalProps> = ({
  open,
  payload,
  onClose,
  onOpenExternalWindow,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [focusQ, setFocusQ] = useState<ProbeQuestionId | 'ALL'>('ALL');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && payload) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, payload]);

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

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={titleId}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
      className="m-auto w-[min(95vw,920px)] max-h-[90dvh] overflow-hidden rounded-3xl border border-slate-200 bg-slate-50 p-0 text-slate-900 shadow-2xl"
    >
      {payload && (
        <div className="flex max-h-[90dvh] flex-col">
          <div className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              <h1 id={titleId} className="text-base font-extrabold text-slate-900">
                학생 열람용 질문 화면 (루브릭·유사도 숨김)
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenExternalWindow}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                보조 모니터 창 열기
              </button>
              <form method="dialog">
                <button
                  type="submit"
                  autoFocus
                  aria-label="학생 화면 닫기"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </form>
            </div>
          </div>

          <div className="custom-scrollbar flex-1 overflow-y-auto p-6">
            <StudentQuestionContent
              payload={payload}
              focusQuestionId={focusQ}
              onFocusQuestionChange={setFocusQ}
            />
          </div>
        </div>
      )}
    </dialog>
  );
};

/**
 * 교사 노트북 ↔ 학생 보조 모니터/창 실시간 동기화 전용 페이지 (?view=student-display)
 */
export const StudentExternalDisplayPage: React.FC = () => {
  const payload = useStudentDisplayReceiver();

  return (
    <main className="flex min-h-dvh flex-col bg-slate-50 px-6 py-8 sm:px-10">
      <div className="mx-auto w-full max-w-4xl flex-1">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-extrabold text-indigo-700">
            <Monitor className="h-5 w-5" />
            AuthProbe 학생용 실시간 질문 화면
          </div>
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
            교사 화면 실시간 연동 중
          </span>
        </div>

        {!payload ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-14 text-center shadow-xs">
            <Mic className="mx-auto mb-4 h-12 w-12 text-indigo-500" />
            <h1 className="text-xl font-extrabold text-slate-900">
              교사 화면에서 학생을 선택하면 구두 확인 질문이 자동으로 표시됩니다
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              이 창에는 질문과 60초 타이머만 표시되며, 교사용 루브릭·유사도·채점 기록은 전혀 노출되지 않습니다.
            </p>
          </div>
        ) : (
          <StudentQuestionContent
            payload={payload}
            focusQuestionId={payload.activeQuestionId}
          />
        )}
      </div>
    </main>
  );
};
