import React, { useEffect, useId, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

interface ApiKeyModalProps {
  open: boolean;
  apiKey: string;
  apiKeyCheckStatus: { state: 'idle' | 'checking' | 'ok' | 'error'; message: string };
  onApiKeyChange: (key: string) => void;
  onCheckApiKey: () => void;
  onClose: () => void;
}

const GEMINI_API_KEY_GUIDE_URL = 'https://aistudio.google.com/apikey';

/**
 * 네이티브 <dialog> (showModal + closedby="any" + Safari 백드롭 폴백) 기반
 * Gemini API 키(BYOK) 입력·발급 안내·연결 테스트 오버레이 팝업
 */
export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({
  open,
  apiKey,
  apiKeyCheckStatus,
  onApiKeyChange,
  onCheckApiKey,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const inputId = useId();
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Safari 등 closedby 미지원 브라우저용 백드롭 클릭 폴백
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
      className="m-auto w-[min(94vw,540px)] overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      {open && (
        <div className="flex flex-col">
          {/* 헤더 */}
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-indigo-50/70 px-5 py-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                  gemini-3.5-flash-lite · BYOK
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  store: false
                </span>
              </div>
              <h1 id={titleId} className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
                <KeyRound className="h-5 w-5 text-indigo-600" />
                Gemini API 키 설정
              </h1>
            </div>
            <form method="dialog">
              <button
                type="submit"
                aria-label="API 키 설정 닫기"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </form>
          </div>

          {/* 본문 */}
          <div className="space-y-4 p-5">
            {/* API 키 발급 링크 카드 */}
            <div className="flex flex-col gap-2.5 rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-slate-900">
                  아직 Gemini API 키가 없으신가요?
                </p>
                <p className="text-[11px] leading-relaxed text-slate-600">
                  Google AI Studio에서 무료 API 키를 발급받아 복사한 뒤 아래에 붙여넣으세요.
                </p>
              </div>
              <a
                href={GEMINI_API_KEY_GUIDE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700"
              >
                API 키 발급받기
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            {/* 키 입력 + 보기/삭제 + 간단 연결 테스트 */}
            <div className="space-y-2">
              <label htmlFor={inputId} className="block text-xs font-bold text-slate-700">
                Google AI Studio API Key
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    id={inputId}
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => onApiKeyChange(e.target.value)}
                    placeholder="AIzaSy..."
                    autoComplete="off"
                    autoFocus
                    className="w-full rounded-xl border border-slate-300 bg-slate-50/60 py-2.5 pl-3 pr-10 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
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
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
                >
                  {apiKeyCheckStatus.state === 'checking' && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  {apiKeyCheckStatus.state === 'checking' ? '테스트 중…' : '연결 테스트'}
                </button>
              </div>

              {/* 테스트 결과 피드백 */}
              {apiKeyCheckStatus.message && (
                <div
                  role="status"
                  className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold ${
                    apiKeyCheckStatus.state === 'ok'
                      ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                      : apiKeyCheckStatus.state === 'error'
                        ? 'border border-rose-200 bg-rose-50 text-rose-700'
                        : 'border border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  {apiKeyCheckStatus.state === 'ok' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  ) : apiKeyCheckStatus.state === 'error' ? (
                    <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                  ) : (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-600" />
                  )}
                  <span>{apiKeyCheckStatus.message}</span>
                </div>
              )}
            </div>

            {/* Zero-PII & 로컬 저장 안내 */}
            <div className="rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600">
              <p className="font-bold text-slate-800">보안 및 Zero-PII 안내</p>
              <ul className="mt-1 space-y-0.5">
                <li>• 입력한 API 키는 현재 브라우저의 <code className="rounded bg-white px-1">localStorage</code>에만 저장되며 외부 서버로 전송되지 않습니다.</li>
                <li>• 학생 실명·학번은 로컬에서 마스킹되고, <code className="rounded bg-white px-1">store: false</code> 옵션으로 Google 서버 보관 없이 분석합니다.</li>
              </ul>
            </div>
          </div>

          {/* 하단 버튼 */}
          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3">
            {apiKey.trim() ? (
              <button
                type="button"
                onClick={() => onApiKeyChange('')}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                저장된 키 삭제
              </button>
            ) : (
              <span className="text-[11px] text-slate-400">키를 입력하면 자동 저장됩니다</span>
            )}
            <form method="dialog">
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                완료
              </button>
            </form>
          </div>
        </div>
      )}
    </dialog>
  );
};
