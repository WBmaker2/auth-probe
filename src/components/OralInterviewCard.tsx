import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  ExternalLink,
  FileSearch,
  Keyboard,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useVoiceMemo } from '../hooks/useVoiceMemo';
import type {
  AssignmentConfig,
  FinalVerdict,
  GradeLevel,
  LocalStudentIdentity,
  OralGradingRecord,
  OralProbeCard,
  ProbeQuestionId,
  SimilarityAlert,
  StudentDisplayPayload,
  StudentReportDoc,
} from '../types/authProbe';

interface OralInterviewCardProps {
  config: AssignmentConfig;
  report: StudentReportDoc;
  identity?: LocalStudentIdentity;
  probeCard?: OralProbeCard;
  gradingRecord?: OralGradingRecord;
  relatedAlerts: SimilarityAlert[];
  showRealNames: boolean;
  hasApiKey: boolean;
  regeneratingQuestionKey: string | null;
  onScoreChange: (anonId: string, qId: ProbeQuestionId, grade: GradeLevel) => void;
  onVerdictChange: (anonId: string, verdict: FinalVerdict) => void;
  onNoteChange: (anonId: string, note: string) => void;
  onToggleCompleted: (anonId: string) => void;
  onRecordDuration: (anonId: string, sec: number) => void;
  onEditQuestionText: (anonId: string, qId: ProbeQuestionId, newText: string) => void;
  onRegenerateQuestion: (anonId: string, qId: ProbeQuestionId) => void;
  onOpenSimilarityAlert: (alert: SimilarityAlert) => void;
  onOpenStudentModal: (payload: StudentDisplayPayload) => void;
  onBroadcastStudentDisplay: (payload: StudentDisplayPayload) => void;
  onOpenExternalStudentWindow: () => void;
  onPrevStudent: () => void;
  onNextStudent: () => void;
  onGenerateFallbackForMissing: () => void;
}

const TOTAL_SECONDS = 60;

function playGentleChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.25);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.55);
  } catch {
    // 오디오 자동재생 제한 시 무시
  }
}

const GRADE_BUTTONS: Array<{
  value: GradeLevel;
  activeClass: string;
  idleClass: string;
}> = [
  {
    value: '상',
    activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-sm',
    idleClass: 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50',
  },
  {
    value: '중',
    activeClass: 'bg-amber-500 text-white border-amber-500 shadow-sm',
    idleClass: 'bg-white text-amber-700 border-amber-200 hover:bg-amber-50',
  },
  {
    value: '하',
    activeClass: 'bg-rose-600 text-white border-rose-600 shadow-sm',
    idleClass: 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50',
  },
];

const VERDICT_OPTIONS: Array<{ value: FinalVerdict; style: string }> = [
  {
    value: '이해 확인',
    style:
      'data-[active=true]:bg-emerald-600 data-[active=true]:text-white data-[active=true]:border-emerald-600',
  },
  {
    value: '부분 이해(보완)',
    style:
      'data-[active=true]:bg-amber-500 data-[active=true]:text-white data-[active=true]:border-amber-500',
  },
  {
    value: '재확인 필요',
    style:
      'data-[active=true]:bg-rose-600 data-[active=true]:text-white data-[active=true]:border-rose-600',
  },
];

export const OralInterviewCard: React.FC<OralInterviewCardProps> = ({
  config,
  report,
  identity,
  probeCard,
  gradingRecord,
  relatedAlerts,
  showRealNames,
  hasApiKey,
  regeneratingQuestionKey,
  onScoreChange,
  onVerdictChange,
  onNoteChange,
  onToggleCompleted,
  onRecordDuration,
  onEditQuestionText,
  onRegenerateQuestion,
  onOpenSimilarityAlert,
  onOpenStudentModal,
  onBroadcastStudentDisplay,
  onOpenExternalStudentWindow,
  onPrevStudent,
  onNextStudent,
  onGenerateFallbackForMissing,
}) => {
  const [secondsLeft, setSecondsLeft] = useState(TOTAL_SECONDS);
  const [isRunning, setIsRunning] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [editingQId, setEditingQId] = useState<ProbeQuestionId | null>(null);
  const [editingDraftText, setEditingDraftText] = useState('');
  const [showShortcutHint, setShowShortcutHint] = useState(false);
  const elapsedRef = useRef(0);

  // 5초 교사 음성 관찰 메모 (Web Speech API)
  const voiceMemo = useVoiceMemo((spoken) => {
    const prev = gradingRecord?.teacherNote?.trim() ?? '';
    const merged = prev ? `${prev} ${spoken}` : spoken;
    onNoteChange(report.anonId, merged);
  });

  // 학생이 바뀔 때 타이머 및 편집 상태 초기화
  useEffect(() => {
    setIsRunning(false);
    setSecondsLeft(TOTAL_SECONDS);
    elapsedRef.current = 0;
    setEditingQId(null);
    voiceMemo.stopListening();
  }, [report.anonId]);

  useEffect(() => {
    if (!isRunning) return;
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        elapsedRef.current += 1;
        if (prev <= 1) {
          setIsRunning(false);
          onRecordDuration(report.anonId, TOTAL_SECONDS);
          if (soundEnabled) playGentleChime();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isRunning, report.anonId, soundEnabled, onRecordDuration]);

  // 학생 열람용 페이로드 (교사용 루브릭·유사도 경고·메모는 원천 제외)
  const studentDisplayPayload = useMemo<StudentDisplayPayload | null>(() => {
    if (!probeCard) return null;
    return {
      type: 'SYNC_STUDENT_DISPLAY',
      assignmentTitle: config.assignmentTitle,
      subject: config.subject,
      anonId: report.anonId,
      displayLabel:
        showRealNames && identity
          ? `${identity.studentNumber ? `${identity.studentNumber} ` : ''}${identity.studentName}`
          : report.anonId,
      secondsLeft,
      isTimerRunning: isRunning,
      activeQuestionId: 'ALL',
      questions: probeCard.questions.map((q) => ({
        id: q.id,
        categoryLabel: q.categoryLabel,
        timeLimitSec: q.timeLimitSec,
        questionText: q.questionText,
      })),
      updatedAt: Date.now(),
    };
  }, [
    probeCard,
    config.assignmentTitle,
    config.subject,
    report.anonId,
    showRealNames,
    identity,
    secondsLeft,
    isRunning,
  ]);

  // 교사 창 ↔ 학생 보조 모니터 창 실시간 동기화
  useEffect(() => {
    if (studentDisplayPayload) {
      onBroadcastStudentDisplay(studentDisplayPayload);
    }
  }, [studentDisplayPayload, onBroadcastStudentDisplay]);

  const handleToggleTimer = () => {
    if (isRunning) {
      setIsRunning(false);
      if (elapsedRef.current > 0) {
        onRecordDuration(report.anonId, elapsedRef.current);
      }
    } else {
      if (secondsLeft === 0) {
        setSecondsLeft(TOTAL_SECONDS);
        elapsedRef.current = 0;
      }
      setIsRunning(true);
    }
  };

  const handleResetTimer = () => {
    setIsRunning(false);
    setSecondsLeft(TOTAL_SECONDS);
    elapsedRef.current = 0;
  };

  // 초고속 키보드 단축키 (입력 필드 포커스 시 무시)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (document.querySelector('dialog[open]')) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsRunning((prev) => {
          if (!prev && secondsLeft === 0) {
            setSecondsLeft(TOTAL_SECONDS);
            elapsedRef.current = 0;
          }
          return !prev;
        });
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        setIsRunning(false);
        setSecondsLeft(TOTAL_SECONDS);
        elapsedRef.current = 0;
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        onNextStudent();
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        onPrevStudent();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [secondsLeft, onNextStudent, onPrevStudent]);

  const topAlert = relatedAlerts[0];
  const progressPct = Math.round((secondsLeft / TOTAL_SECONDS) * 100);
  const formattedTime = `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(
    secondsLeft % 60
  ).padStart(2, '0')}`;

  const timerTone =
    secondsLeft <= 10
      ? 'text-rose-600 bg-rose-50 border-rose-200'
      : secondsLeft <= 20
        ? 'text-amber-700 bg-amber-50 border-amber-200'
        : 'text-indigo-700 bg-indigo-50 border-indigo-200';

  const progressBarColor =
    secondsLeft <= 10 ? 'bg-rose-500' : secondsLeft <= 20 ? 'bg-amber-500' : 'bg-indigo-600';

  return (
    <section
      aria-label="1분 구두 확인 면담 카드"
      className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white shadow-xs"
    >
      {/* 상단 고정 헤더: 학생 정보 + 학생 화면 동기화 + 60초 카운트다운 타이머 */}
      <div className="border-b border-slate-100 p-4 sm:p-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          {/* 학생 식별 및 참고 신호 */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-bold text-white">
                {report.anonId}
              </span>
              {showRealNames && identity ? (
                <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
                  {identity.studentNumber ? `${identity.studentNumber} ` : ''}
                  {identity.studentName}
                </h2>
              ) : (
                <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
                  익명 보호 모드
                </h2>
              )}
              {gradingRecord?.completed && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  면담 완료
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {topAlert && (
                <button
                  type="button"
                  onClick={() => onOpenSimilarityAlert(topAlert)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-bold transition ${
                    topAlert.severity === 'high'
                      ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100'
                      : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  }`}
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {topAlert.sourceType === 'archive' ? '아카이브 유사도' : '내부 유사도'}{' '}
                  {topAlert.similarityPercent}% · 겹침 문장 비교
                </button>
              )}
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium ${
                  report.styleMetrics.styleShiftFlag
                    ? 'bg-violet-50 text-violet-800'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                <FileSearch className="h-3.5 w-3.5" />
                {report.styleMetrics.styleShiftNote}
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700">
                <ShieldCheck className="h-3 w-3" />
                PII {report.redactionCount}건 마스킹됨
              </span>
            </div>

            {/* 학생 열람용 질문 화면 & 보조 모니터 연동 버튼 */}
            {studentDisplayPayload && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenStudentModal(studentDisplayPayload)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-[11px] font-bold text-indigo-700 transition hover:bg-indigo-100"
                >
                  <Monitor className="h-3.5 w-3.5" />
                  학생 보기 전환 (질문만 표시)
                </button>
                <button
                  type="button"
                  onClick={onOpenExternalStudentWindow}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50"
                  title="보조 모니터나 학생용 창을 열어 질문과 타이머만 실시간으로 동기화합니다."
                >
                  <ExternalLink className="h-3 w-3" />
                  학생 보조 창 연동
                </button>
                <button
                  type="button"
                  onClick={() => setShowShortcutHint((p) => !p)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-50"
                >
                  <Keyboard className="h-3 w-3" />
                  단축키
                </button>
              </div>
            )}
            {showShortcutHint && (
              <p className="text-[11px] text-slate-500">
                단축키: <kbd className="rounded bg-slate-100 px-1 py-0.5 font-mono">Space</kbd> 타이머 시작/정지 ·{' '}
                <kbd className="rounded bg-slate-100 px-1 py-0.5 font-mono">R</kbd> 초기화 ·{' '}
                <kbd className="rounded bg-slate-100 px-1 py-0.5 font-mono">Alt+←/→</kbd> 이전/다음 학생
              </p>
            )}
          </div>

          {/* 60초 카운트다운 타이머 */}
          <div className={`shrink-0 rounded-2xl border p-3 ${timerTone}`}>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <Clock className="h-5 w-5" />
                <span
                  aria-live="off"
                  className="text-2xl font-extrabold tracking-tight tabular-nums"
                >
                  {formattedTime}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleTimer}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-slate-800 active:scale-[0.98]"
                >
                  {isRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {isRunning ? '일시정지' : secondsLeft === 0 ? '다시 시작' : '1분 시작'}
                </button>
                <button
                  type="button"
                  onClick={handleResetTimer}
                  aria-label="타이머 초기화"
                  className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-current/20 bg-white/80 text-slate-700 transition hover:bg-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSoundEnabled((prev) => !prev)}
                  aria-label={soundEnabled ? '종료 알림음 끄기' : '종료 알림음 켜기'}
                  className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-current/20 bg-white/80 text-slate-700 transition hover:bg-white"
                >
                  {soundEnabled ? (
                    <Volume2 className="h-3.5 w-3.5" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/70">
              <div
                className={`h-full transition-all duration-500 ${progressBarColor}`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 본문 스크롤 영역 */}
      <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
        {!probeCard ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-12 text-center">
            <Sparkles className="mb-3 h-8 w-8 text-indigo-500" />
            <h3 className="text-base font-bold text-slate-900">
              아직 {report.anonId}의 맞춤 구두 질문 카드가 생성되지 않았습니다
            </h3>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-600">
              상단 &lsquo;업로드·분석 설정&rsquo;에서 Gemini 3.5 Flash-Lite 2단계 생성을 실행하거나,
              아래 버튼으로 로컬 본문 기반 기본 구두 확인 질문을 즉시 생성할 수 있습니다.
            </p>
            <button
              type="button"
              onClick={onGenerateFallbackForMissing}
              className="mt-4 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700"
            >
              지금 로컬 기본 구두 질문 3개 생성
            </button>
          </div>
        ) : (
          <>
            {/* 보고서 3줄 핵심 요약 & 원문 참고 펼치기 */}
            <div className="rounded-2xl border border-slate-200/90 bg-slate-50/80 p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
                  <BookOpen className="h-4 w-4 text-indigo-600" />
                  보고서 3줄 요약 (교사 5초 파악용)
                </h3>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-500">
                  {probeCard.editedByTeacher
                    ? '교사 수정 반영됨'
                    : probeCard.source === 'gemini'
                      ? 'Gemini 3.5 Flash-Lite 생성'
                      : probeCard.source === 'demo'
                        ? '체험 샘플 카드'
                        : '로컬 기본 카드'}
                </span>
              </div>
              <ul className="space-y-1.5 text-sm leading-relaxed text-slate-800">
                {probeCard.threeLineSummary.map((line, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>

              {probeCard.advancedTerms.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500">확인 대상 용어:</span>
                  {probeCard.advancedTerms.map((term) => (
                    <span
                      key={term}
                      className="rounded-md border border-indigo-200/70 bg-white px-2 py-0.5 text-xs font-medium text-indigo-800"
                    >
                      {term}
                    </span>
                  ))}
                </div>
              )}

              <details className="mt-3 rounded-xl border border-slate-200 bg-white">
                <summary className="cursor-pointer select-none px-3.5 py-2 text-xs font-semibold text-slate-700 hover:text-indigo-700">
                  원문 참고 인용구 및 익명화 본문 펼치기 ({report.wordCount}어절)
                </summary>
                <div className="space-y-3 border-t border-slate-100 p-3.5 text-xs">
                  {probeCard.referenceQuotes.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="font-bold text-slate-700">핵심 인용구</p>
                      {probeCard.referenceQuotes.map((quote, idx) => (
                        <blockquote
                          key={idx}
                          className="border-l-2 border-indigo-400 bg-indigo-50/40 py-1 pl-3 text-slate-700"
                        >
                          &ldquo;{quote}&rdquo;
                        </blockquote>
                      ))}
                    </div>
                  )}
                  <div className="space-y-1">
                    <p className="font-bold text-slate-700">
                      API 전송용 Zero-PII 익명화 본문 (마스킹 {report.redactionCount}건)
                    </p>
                    <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans leading-relaxed text-slate-700">
                      {report.redactedText}
                    </pre>
                  </div>
                </div>
              </details>
            </div>

            {/* Q1 / Q2 / Q3 구두 확인 질문 카드 (개별 편집 + 개별 재생성 지원) */}
            <div className="space-y-4">
              {probeCard.questions.map((q) => {
                const currentScore = gradingRecord?.scores[q.id];
                const isEditing = editingQId === q.id;
                const isRegenerating = regeneratingQuestionKey === `${report.anonId}:${q.id}`;
                const badgeTone =
                  q.id === 'Q1'
                    ? 'bg-indigo-100 text-indigo-800'
                    : q.id === 'Q2'
                      ? 'bg-sky-100 text-sky-800'
                      : 'bg-teal-100 text-teal-800';

                return (
                  <article
                    key={q.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs transition hover:border-indigo-200 sm:p-5"
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      {/* 질문 본문 영역 */}
                      <div className="min-w-0 flex-1 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-lg px-2.5 py-0.5 text-xs font-extrabold ${badgeTone}`}
                            >
                              {q.id} · {q.categoryLabel}
                            </span>
                            <span className="text-xs font-medium tabular-nums text-slate-400">
                              권장 {q.timeLimitSec}초
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                if (isEditing) {
                                  if (editingDraftText.trim()) {
                                    onEditQuestionText(
                                      report.anonId,
                                      q.id,
                                      editingDraftText.trim()
                                    );
                                  }
                                  setEditingQId(null);
                                } else {
                                  setEditingQId(q.id);
                                  setEditingDraftText(q.questionText);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                            >
                              {isEditing ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-600" />
                                  저장
                                </>
                              ) : (
                                <>
                                  <Edit3 className="h-3 w-3" />
                                  수정
                                </>
                              )}
                            </button>
                            {hasApiKey && (
                              <button
                                type="button"
                                disabled={isRegenerating}
                                onClick={() => onRegenerateQuestion(report.anonId, q.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50"
                                title="이 질문 1개만 Gemini로 새로 생성합니다."
                              >
                                {isRegenerating ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <RefreshCw className="h-3 w-3" />
                                )}
                                재생성
                              </button>
                            )}
                          </div>
                        </div>

                        {isEditing ? (
                          <textarea
                            rows={2}
                            value={editingDraftText}
                            onChange={(e) => setEditingDraftText(e.target.value)}
                            aria-label={`${q.id} 질문 수정`}
                            className="w-full rounded-xl border border-indigo-400 bg-indigo-50/30 p-2.5 text-sm font-semibold text-slate-900 focus:outline-none"
                          />
                        ) : (
                          <p className="text-base font-bold leading-snug text-slate-900 sm:text-[17px]">
                            &ldquo;{q.questionText}&rdquo;
                          </p>
                        )}

                        {q.targetExcerpt && (
                          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                            <span className="mr-1.5 font-semibold text-slate-500">보고서 근거:</span>
                            {q.targetExcerpt}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span className="text-[11px] font-semibold text-slate-500">
                            기대 답변 핵심:
                          </span>
                          {q.expectedAnswerGuide.map((kw, idx) => (
                            <span
                              key={idx}
                              className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800"
                            >
                              ✓ {kw}
                            </span>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 gap-1.5 pt-1 text-[11px] sm:grid-cols-3">
                          <div className="rounded-lg border border-emerald-100 bg-emerald-50/40 px-2.5 py-1.5 text-slate-700">
                            <span className="font-bold text-emerald-700">상</span>{' '}
                            {q.rubricLevels.high}
                          </div>
                          <div className="rounded-lg border border-amber-100 bg-amber-50/40 px-2.5 py-1.5 text-slate-700">
                            <span className="font-bold text-amber-700">중</span>{' '}
                            {q.rubricLevels.medium}
                          </div>
                          <div className="rounded-lg border border-rose-100 bg-rose-50/40 px-2.5 py-1.5 text-slate-700">
                            <span className="font-bold text-rose-700">하</span>{' '}
                            {q.rubricLevels.low}
                          </div>
                        </div>
                      </div>

                      {/* 태블릿 원터치 [상] [중] [하] 채점 버튼 */}
                      <div
                        role="group"
                        aria-label={`${q.id} 응답 수준 채점`}
                        className="flex shrink-0 flex-row gap-2 lg:flex-col"
                      >
                        {GRADE_BUTTONS.map((btn) => {
                          const isSelected = currentScore === btn.value;
                          return (
                            <button
                              key={btn.value}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => onScoreChange(report.anonId, q.id, btn.value)}
                              className={`min-h-[48px] min-w-[64px] flex-1 rounded-xl border-2 text-base font-extrabold transition active:scale-[0.97] lg:flex-none ${
                                isSelected ? btn.activeClass : btn.idleClass
                              }`}
                            >
                              {btn.value}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* 하단 고정 바: 최종 판정 + 음성/텍스트 1줄 메모 + 이전/다음 학생 */}
      <div className="border-t border-slate-200 bg-slate-50/90 p-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-bold text-slate-700">최종 판정:</span>
              {VERDICT_OPTIONS.map((opt) => {
                const active = gradingRecord?.finalVerdict === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-active={active}
                    onClick={() => onVerdictChange(report.anonId, opt.value)}
                    className={`min-h-[36px] rounded-xl border border-slate-300 bg-white px-3 py-1 text-xs font-bold text-slate-700 transition hover:bg-slate-100 ${opt.style}`}
                  >
                    {opt.value}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => onToggleCompleted(report.anonId)}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-bold transition ${
                gradingRecord?.completed
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {gradingRecord?.completed ? '면담 완료됨' : '면담 완료 체크'}
            </button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex flex-1 items-center gap-1.5">
              <div className="relative flex-1">
                <MessageSquareText className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={
                    voiceMemo.interimText
                      ? `${gradingRecord?.teacherNote ?? ''} ${voiceMemo.interimText}`.trim()
                      : gradingRecord?.teacherNote ?? ''
                  }
                  onChange={(e) => onNoteChange(report.anonId, e.target.value)}
                  placeholder="교사 1줄 관찰 소견 입력 또는 우측 마이크 버튼으로 5초 음성 메모"
                  aria-label="교사 1줄 관찰 소견"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={voiceMemo.toggleListening}
                disabled={!voiceMemo.isSupported}
                aria-label={voiceMemo.isListening ? '음성 메모 중지' : '음성 관찰 메모 시작'}
                title={
                  voiceMemo.isSupported
                    ? '마이크로 5초간 말하면 교사 관찰 소견이 자동 입력됩니다.'
                    : '현재 브라우저는 음성 인식을 지원하지 않습니다.'
                }
                className={`inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  voiceMemo.isListening
                    ? 'animate-pulse border-rose-600 bg-rose-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-indigo-50 hover:text-indigo-700'
                }`}
              >
                {voiceMemo.isListening ? (
                  <>
                    <MicOff className="h-4 w-4" />
                    녹음 중
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" />
                    음성 메모
                  </>
                )}
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={onPrevStudent}
                className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
              >
                <ChevronLeft className="h-4 w-4" />
                이전
              </button>
              <button
                type="button"
                onClick={() => {
                  if (elapsedRef.current > 0) {
                    onRecordDuration(report.anonId, elapsedRef.current);
                  }
                  onNextStudent();
                }}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 active:scale-[0.98]"
              >
                다음 학생
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {voiceMemo.errorMessage && (
            <p className="text-[11px] font-medium text-rose-600">{voiceMemo.errorMessage}</p>
          )}
        </div>
      </div>
    </section>
  );
};
