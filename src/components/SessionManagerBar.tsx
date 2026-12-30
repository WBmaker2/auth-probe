import React, { useRef } from 'react';
import {
  Archive,
  Download,
  FolderPlus,
  Layers,
  Trash2,
  Upload,
} from 'lucide-react';
import type { SessionMeta } from '../types/authProbe';

interface SessionManagerBarProps {
  sessions: SessionMeta[];
  activeSessionId: string;
  activeSessionName: string;
  archiveCount: number;
  hasReports: boolean;
  onSwitchSession: (id: string) => void;
  onCreateSession: () => void;
  onRenameSession: (name: string) => void;
  onDeleteSession: (id: string) => void;
  onExportTransfer: (includeRealNames: boolean) => void;
  onImportTransfer: (file: File) => void;
  onExportArchive: () => void;
  onImportArchive: (file: File) => void;
  onClearArchive: () => void;
}

export const SessionManagerBar: React.FC<SessionManagerBarProps> = ({
  sessions,
  activeSessionId,
  activeSessionName,
  archiveCount,
  hasReports,
  onSwitchSession,
  onCreateSession,
  onRenameSession,
  onDeleteSession,
  onExportTransfer,
  onImportTransfer,
  onExportArchive,
  onImportArchive,
  onClearArchive,
}) => {
  const transferInputRef = useRef<HTMLInputElement | null>(null);
  const archiveInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* 멀티 학급/과제 세션 전환 */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <Layers className="h-4 w-4 text-indigo-600" />
            학급·과제 세션:
          </span>

          <select
            aria-label="저장된 학급 세션 선택"
            value={activeSessionId}
            onChange={(e) => onSwitchSession(e.target.value)}
            className="max-w-[240px] rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
          >
            {sessions.length === 0 ? (
              <option value={activeSessionId}>{activeSessionName}</option>
            ) : (
              sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.completedCount}/{s.reportCount}명)
                </option>
              ))
            )}
          </select>

          <input
            type="text"
            aria-label="현재 세션 이름"
            value={activeSessionName}
            onChange={(e) => onRenameSession(e.target.value)}
            placeholder="세션명 (예: 1학년 2반 통합과학)"
            className="w-44 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />

          <button
            type="button"
            onClick={onCreateSession}
            className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            새 반/과제
          </button>

          {sessions.length > 1 && (
            <button
              type="button"
              onClick={() => onDeleteSession(activeSessionId)}
              aria-label="현재 세션 삭제"
              className="inline-flex items-center justify-center rounded-xl border border-slate-200 p-1.5 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* PC↔태블릿 이관 & 타 반/과년도 비교 아카이브 */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={transferInputRef}
            type="file"
            accept=".json,.authprobe.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportTransfer(f);
              e.target.value = '';
            }}
          />
          <input
            ref={archiveInputRef}
            type="file"
            accept=".json,.authprobe-archive.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportArchive(f);
              e.target.value = '';
            }}
          />

          {hasReports && (
            <>
              <button
                type="button"
                onClick={() => onExportTransfer(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                title="교무실 PC에서 분석한 세션 전체(실명 포함)를 태블릿으로 옮길 .authprobe.json 파일로 저장합니다."
              >
                <Download className="h-3.5 w-3.5 text-indigo-600" />
                태블릿 이관 (실명)
              </button>
              <button
                type="button"
                onClick={() => onExportTransfer(false)}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                title="실명·학번을 완전히 제외한 익명 전용 .authprobe.json 이관 파일을 저장합니다."
              >
                <Download className="h-3.5 w-3.5 text-emerald-600" />
                익명 이관
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => transferInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
          >
            <Upload className="h-3.5 w-3.5 text-emerald-600" />
            이관 파일 열기
          </button>

          <span className="hidden h-4 w-px bg-slate-200 sm:inline-block" />

          {hasReports && (
            <button
              type="button"
              onClick={onExportArchive}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
              title="현재 반의 Zero-PII 익명 본문을 타 반/내년도 비교용 아카이브로 저장합니다."
            >
              <Archive className="h-3.5 w-3.5 text-slate-500" />
              비교 아카이브 저장
            </button>
          )}

          <button
            type="button"
            onClick={() => archiveInputRef.current?.click()}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition ${
              archiveCount > 0
                ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            {archiveCount > 0 ? `타 반 비교 중 (${archiveCount}건)` : '타 반/과년도 비교 추가'}
          </button>

          {archiveCount > 0 && (
            <button
              type="button"
              onClick={onClearArchive}
              className="text-[11px] font-semibold text-rose-600 hover:underline"
            >
              해제
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
