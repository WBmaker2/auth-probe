import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildSampleDataset, SAMPLE_ASSIGNMENT_CONFIG } from '../data/sampleReports';
import {
  analyzeInternalSimilarity,
  getStudentSimilaritySummary,
  sortReportsForPriorityQueue,
} from '../services/analyzer/internalSimilarity';
import { verifyGeminiApiKey } from '../services/gemini/geminiClient';
import {
  buildLocalFallbackProbeCard,
  runOralProbePipeline,
} from '../services/gemini/oralProbeQueue';
import { parseAndAnonymizeFile } from '../services/parsers/extractReportFile';
import {
  clearSessionCheckpoint,
  loadSessionCheckpoint,
  loadStoredApiKey,
  saveSessionCheckpoint,
  saveStoredApiKey,
} from '../services/storage/probeDb';
import type {
  AnalysisProgress,
  AssignmentConfig,
  FinalVerdict,
  GradeLevel,
  LocalStudentIdentity,
  OralGradingRecord,
  OralProbeCard,
  ProbeQuestionId,
  QueueFilterMode,
  SimilarityAlert,
  Stage1Signal,
  StudentReportDoc,
} from '../types/authProbe';

const INITIAL_PROGRESS: AnalysisProgress = {
  status: 'idle',
  stage: 'idle',
  totalCount: 0,
  completedCount: 0,
  failedAnonIds: [],
  rateLimitedSequential: false,
  currentBatchAnonIds: [],
  statusMessage: '보고서를 업로드하거나 샘플 10건을 불러와 시작하세요.',
};

function computeSuggestedVerdict(
  scores: Partial<Record<ProbeQuestionId, GradeLevel>>
): FinalVerdict | undefined {
  const vals = [scores.Q1, scores.Q2, scores.Q3].filter(Boolean) as GradeLevel[];
  if (vals.length === 0) return undefined;
  const lowCount = vals.filter((v) => v === '하').length;
  const highCount = vals.filter((v) => v === '상').length;
  if (lowCount >= 2) return '재확인 필요';
  if (vals.length === 3 && highCount >= 2 && lowCount === 0) return '이해 확인';
  if (lowCount === 1 || vals.includes('중')) return '부분 이해(보완)';
  return '이해 확인';
}

export function useOralProbeSession() {
  const [apiKey, setApiKeyState] = useState<string>(() => loadStoredApiKey());
  const [apiKeyCheckStatus, setApiKeyCheckStatus] = useState<{
    state: 'idle' | 'checking' | 'ok' | 'error';
    message: string;
  }>({ state: 'idle', message: '' });

  const [config, setConfig] = useState<AssignmentConfig>(SAMPLE_ASSIGNMENT_CONFIG);
  const [identities, setIdentities] = useState<Record<string, LocalStudentIdentity>>({});
  const [reports, setReports] = useState<StudentReportDoc[]>([]);
  const [similarityAlerts, setSimilarityAlerts] = useState<SimilarityAlert[]>([]);
  const [stage1Signals, setStage1Signals] = useState<Record<string, Stage1Signal>>({});
  const [probeCards, setProbeCards] = useState<Record<string, OralProbeCard>>({});
  const [gradingRecords, setGradingRecords] = useState<Record<string, OralGradingRecord>>({});

  const [analysisProgress, setAnalysisProgress] = useState<AnalysisProgress>(INITIAL_PROGRESS);
  const [isParsingFiles, setIsParsingFiles] = useState(false);
  const [parseFeedback, setParseFeedback] = useState<string>('');
  const [restoredFromDb, setRestoredFromDb] = useState(false);

  const [selectedAnonId, setSelectedAnonId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<QueueFilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showRealNames, setShowRealNames] = useState(true);

  const abortControllerRef = useRef<AbortController | null>(null);
  const hydrationDoneRef = useRef(false);

  // 초기 로드 시 IndexedDB 체크포인트 복원
  useEffect(() => {
    let active = true;
    loadSessionCheckpoint().then((saved) => {
      if (!active) return;
      hydrationDoneRef.current = true;
      if (saved && saved.reports.length > 0) {
        setConfig(saved.config);
        setIdentities(saved.identities);
        setReports(saved.reports);
        setSimilarityAlerts(saved.similarityAlerts);
        setStage1Signals(saved.stage1Signals);
        setProbeCards(saved.probeCards);
        setGradingRecords(saved.gradingRecords);
        setRestoredFromDb(true);
        const sorted = sortReportsForPriorityQueue(saved.reports, saved.similarityAlerts);
        setSelectedAnonId(sorted[0]?.anonId ?? null);
        const cardCnt = Object.keys(saved.probeCards).length;
        setAnalysisProgress({
          ...INITIAL_PROGRESS,
          status: cardCnt >= saved.reports.length ? 'completed' : 'paused',
          stage: cardCnt >= saved.reports.length ? 'done' : 'idle',
          totalCount: saved.reports.length,
          completedCount: cardCnt,
          statusMessage:
            cardCnt >= saved.reports.length
              ? `저장된 체크포인트 복원 완료 (${saved.reports.length}건)`
              : `저장된 체크포인트 복원됨 (${cardCnt}/${saved.reports.length}건 생성 완료 · 이어하기 가능)`,
        });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // 주요 상태 변경 시 IndexedDB 체크포인트 자동 저장
  useEffect(() => {
    if (!hydrationDoneRef.current || reports.length === 0) return;
    const timer = setTimeout(() => {
      void saveSessionCheckpoint({
        config,
        identities,
        reports,
        similarityAlerts,
        stage1Signals,
        probeCards,
        gradingRecords,
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [config, identities, reports, similarityAlerts, stage1Signals, probeCards, gradingRecords]);

  const setApiKey = useCallback((nextKey: string) => {
    setApiKeyState(nextKey);
    saveStoredApiKey(nextKey);
    setApiKeyCheckStatus({ state: 'idle', message: '' });
  }, []);

  const checkApiKey = useCallback(async () => {
    if (!apiKey.trim()) {
      setApiKeyCheckStatus({ state: 'error', message: 'API 키를 먼저 입력해 주세요.' });
      return;
    }
    setApiKeyCheckStatus({ state: 'checking', message: 'gemini-3.5-flash-lite 연결 확인 중…' });
    const res = await verifyGeminiApiKey(apiKey);
    setApiKeyCheckStatus({
      state: res.ok ? 'ok' : 'error',
      message: res.message,
    });
  }, [apiKey]);

  const sortedReports = useMemo(
    () => sortReportsForPriorityQueue(reports, similarityAlerts),
    [reports, similarityAlerts]
  );

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedReports.filter((rep) => {
      const sim = getStudentSimilaritySummary(rep.anonId, similarityAlerts);
      const rec = gradingRecords[rep.anonId];
      const isPriority = sim.maxPercent >= 50 || rep.styleMetrics.styleShiftFlag;

      if (filterMode === 'priority' && !isPriority) return false;
      if (filterMode === 'completed' && !rec?.completed) return false;
      if (filterMode === 'pending' && rec?.completed) return false;

      if (q) {
        const id = identities[rep.anonId];
        const hay = [
          rep.anonId,
          id?.studentName ?? '',
          id?.studentNumber ?? '',
          id?.originalFileName ?? '',
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [sortedReports, similarityAlerts, gradingRecords, filterMode, searchQuery, identities]);

  const uploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      setIsParsingFiles(true);
      setParseFeedback(`파일 ${files.length}건 로컬 추출 및 Zero-PII 익명화 처리 중…`);

      try {
        const startIdx = reports.length;
        const parsedList = await Promise.all(
          files.map((file, idx) => parseAndAnonymizeFile(file, startIdx + idx))
        );

        const nextIdentities = { ...identities };
        const nextReports = [...reports];
        let totalRedactions = 0;

        for (const item of parsedList) {
          nextIdentities[item.identity.anonId] = item.identity;
          nextReports.push(item.report);
          totalRedactions += item.report.redactionCount;
        }

        const nextAlerts = analyzeInternalSimilarity(nextReports);
        const sorted = sortReportsForPriorityQueue(nextReports, nextAlerts);

        setIdentities(nextIdentities);
        setReports(nextReports);
        setSimilarityAlerts(nextAlerts);
        setRestoredFromDb(false);
        if (!selectedAnonId && sorted[0]) {
          setSelectedAnonId(sorted[0].anonId);
        }
        setParseFeedback(
          `신규 ${parsedList.length}건 추출 완료 (총 ${nextReports.length}건 · 개인정보 ${totalRedactions}곳 로컬 마스킹 · 내부 유사도 알림 ${nextAlerts.length}쌍)`
        );
        setAnalysisProgress((prev) => ({
          ...prev,
          totalCount: nextReports.length,
          status: 'idle',
          statusMessage: `${nextReports.length}건 준비 완료 — Gemini 2단계 구두 질문 생성을 실행할 수 있습니다.`,
        }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : '파일 추출 중 오류가 발생했습니다.';
        setParseFeedback(`추출 오류: ${msg}`);
      } finally {
        setIsParsingFiles(false);
      }
    },
    [identities, reports, selectedAnonId]
  );

  const loadDemoDataset = useCallback(() => {
    abortControllerRef.current?.abort();
    const demo = buildSampleDataset();
    const alerts = analyzeInternalSimilarity(demo.reports);
    const sorted = sortReportsForPriorityQueue(demo.reports, alerts);

    setConfig(demo.config);
    setIdentities(demo.identities);
    setReports(demo.reports);
    setSimilarityAlerts(alerts);
    setStage1Signals({});
    setProbeCards(demo.demoCards);
    setGradingRecords({});
    setSelectedAnonId(sorted[0]?.anonId ?? null);
    setFilterMode('all');
    setSearchQuery('');
    setRestoredFromDb(false);
    setParseFeedback(
      `샘플 10건 불러오기 완료 (직접 작성 6건 + 문체 급변·고급 어휘 2건 + 내부 복붙 1쌍 검출)`
    );
    setAnalysisProgress({
      status: 'completed',
      stage: 'done',
      totalCount: demo.reports.length,
      completedCount: demo.reports.length,
      failedAnonIds: [],
      rateLimitedSequential: false,
      currentBatchAnonIds: [],
      statusMessage: '체험용 10건 질문 카드 준비 완료! (API 키 입력 시 Gemini로 실시간 재생성 가능)',
    });
  }, []);

  const generateLocalFallbackCards = useCallback(() => {
    if (reports.length === 0) return;
    const nextCards: Record<string, OralProbeCard> = { ...probeCards };
    for (const rep of reports) {
      if (!nextCards[rep.anonId]) {
        nextCards[rep.anonId] = buildLocalFallbackProbeCard(rep, config, similarityAlerts);
      }
    }
    setProbeCards(nextCards);
    setAnalysisProgress({
      status: 'completed',
      stage: 'done',
      totalCount: reports.length,
      completedCount: reports.length,
      failedAnonIds: [],
      rateLimitedSequential: false,
      currentBatchAnonIds: [],
      statusMessage: `오프라인 기본 구두 확인 질문 ${reports.length}건 생성 완료`,
    });
  }, [reports, probeCards, config, similarityAlerts]);

  const startGeminiAnalysis = useCallback(
    async (forceRegenerate = false) => {
      if (reports.length === 0) return;
      if (!apiKey.trim()) {
        setAnalysisProgress((prev) => ({
          ...prev,
          status: 'error',
          errorMessage: 'Google AI Studio API 키를 입력한 뒤 실행해 주세요.',
          statusMessage: 'API 키가 필요합니다.',
        }));
        return;
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const baseStage1 = forceRegenerate ? {} : stage1Signals;
      const baseCards = forceRegenerate ? {} : probeCards;
      if (forceRegenerate) {
        setStage1Signals({});
        setProbeCards({});
      }

      const stage1Accumulator: Record<string, Stage1Signal> = { ...baseStage1 };
      const cardsAccumulator: Record<string, OralProbeCard> = { ...baseCards };

      try {
        await runOralProbePipeline({
          apiKey,
          config,
          reports: sortedReports,
          similarityAlerts,
          existingStage1: baseStage1,
          existingCards: baseCards,
          batchSize: 4,
          maxConcurrency: 2,
          signal: controller.signal,
          callbacks: {
            onProgress: (prog) => setAnalysisProgress(prog),
            onStage1BatchDone: async (signals) => {
              for (const sig of signals) {
                stage1Accumulator[sig.anonId] = sig;
              }
              setStage1Signals({ ...stage1Accumulator });
              await saveSessionCheckpoint({
                config,
                identities,
                reports,
                similarityAlerts,
                stage1Signals: { ...stage1Accumulator },
                probeCards: { ...cardsAccumulator },
                gradingRecords,
              });
            },
            onStage2CardDone: async (card) => {
              cardsAccumulator[card.anonId] = card;
              setProbeCards({ ...cardsAccumulator });
              await saveSessionCheckpoint({
                config,
                identities,
                reports,
                similarityAlerts,
                stage1Signals: { ...stage1Accumulator },
                probeCards: { ...cardsAccumulator },
                gradingRecords,
              });
            },
          },
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '분석 중 오류가 발생했습니다.';
        setAnalysisProgress((prev) => ({
          ...prev,
          status: 'error',
          errorMessage: msg,
          statusMessage: `분석 중단: ${msg}`,
        }));
      }
    },
    [
      apiKey,
      config,
      identities,
      reports,
      sortedReports,
      similarityAlerts,
      stage1Signals,
      probeCards,
      gradingRecords,
    ]
  );

  const pauseGeminiAnalysis = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const updateQuestionScore = useCallback(
    (anonId: string, qId: ProbeQuestionId, grade: GradeLevel) => {
      setGradingRecords((prev) => {
        const current = prev[anonId] ?? {
          anonId,
          scores: {},
          teacherNote: '',
          completed: false,
          updatedAt: Date.now(),
        };
        const nextScores = { ...current.scores, [qId]: grade };
        const allThreeScored = Boolean(nextScores.Q1 && nextScores.Q2 && nextScores.Q3);
        const suggested = computeSuggestedVerdict(nextScores);
        return {
          ...prev,
          [anonId]: {
            ...current,
            scores: nextScores,
            finalVerdict: current.finalVerdict ?? suggested,
            completed: allThreeScored ? true : current.completed,
            updatedAt: Date.now(),
          },
        };
      });
    },
    []
  );

  const updateFinalVerdict = useCallback((anonId: string, verdict: FinalVerdict) => {
    setGradingRecords((prev) => {
      const current = prev[anonId] ?? {
        anonId,
        scores: {},
        teacherNote: '',
        completed: false,
        updatedAt: Date.now(),
      };
      return {
        ...prev,
        [anonId]: {
          ...current,
          finalVerdict: verdict,
          completed: true,
          updatedAt: Date.now(),
        },
      };
    });
  }, []);

  const updateTeacherNote = useCallback((anonId: string, teacherNote: string) => {
    setGradingRecords((prev) => {
      const current = prev[anonId] ?? {
        anonId,
        scores: {},
        teacherNote: '',
        completed: false,
        updatedAt: Date.now(),
      };
      return {
        ...prev,
        [anonId]: {
          ...current,
          teacherNote,
          updatedAt: Date.now(),
        },
      };
    });
  }, []);

  const toggleCompleted = useCallback((anonId: string) => {
    setGradingRecords((prev) => {
      const current = prev[anonId] ?? {
        anonId,
        scores: {},
        teacherNote: '',
        completed: false,
        updatedAt: Date.now(),
      };
      return {
        ...prev,
        [anonId]: {
          ...current,
          completed: !current.completed,
          updatedAt: Date.now(),
        },
      };
    });
  }, []);

  const recordInterviewDuration = useCallback((anonId: string, seconds: number) => {
    setGradingRecords((prev) => {
      const current = prev[anonId] ?? {
        anonId,
        scores: {},
        teacherNote: '',
        completed: false,
        updatedAt: Date.now(),
      };
      return {
        ...prev,
        [anonId]: {
          ...current,
          interviewDurationSec: seconds,
          updatedAt: Date.now(),
        },
      };
    });
  }, []);

  const selectNextStudent = useCallback(() => {
    if (filteredReports.length === 0) return;
    const idx = filteredReports.findIndex((r) => r.anonId === selectedAnonId);
    const nextIdx = idx === -1 ? 0 : (idx + 1) % filteredReports.length;
    setSelectedAnonId(filteredReports[nextIdx].anonId);
  }, [filteredReports, selectedAnonId]);

  const selectPrevStudent = useCallback(() => {
    if (filteredReports.length === 0) return;
    const idx = filteredReports.findIndex((r) => r.anonId === selectedAnonId);
    const prevIdx =
      idx <= 0 ? filteredReports.length - 1 : idx - 1;
    setSelectedAnonId(filteredReports[prevIdx].anonId);
  }, [filteredReports, selectedAnonId]);

  const clearAllSession = useCallback(async () => {
    abortControllerRef.current?.abort();
    await clearSessionCheckpoint();
    setIdentities({});
    setReports([]);
    setSimilarityAlerts([]);
    setStage1Signals({});
    setProbeCards({});
    setGradingRecords({});
    setSelectedAnonId(null);
    setParseFeedback('');
    setRestoredFromDb(false);
    setAnalysisProgress(INITIAL_PROGRESS);
  }, []);

  const stats = useMemo(() => {
    const total = reports.length;
    const completed = reports.filter((r) => gradingRecords[r.anonId]?.completed).length;
    const cardsReady = reports.filter((r) => Boolean(probeCards[r.anonId])).length;
    const priorityCount = reports.filter((r) => {
      const sim = getStudentSimilaritySummary(r.anonId, similarityAlerts);
      return sim.maxPercent >= 50 || r.styleMetrics.styleShiftFlag;
    }).length;
    const highSimPairs = similarityAlerts.filter((a) => a.similarityPercent >= 50).length;
    const totalRedactions = reports.reduce((sum, r) => sum + r.redactionCount, 0);
    return {
      total,
      completed,
      cardsReady,
      priorityCount,
      highSimPairs,
      totalRedactions,
    };
  }, [reports, gradingRecords, probeCards, similarityAlerts]);

  return {
    apiKey,
    setApiKey,
    apiKeyCheckStatus,
    checkApiKey,
    config,
    setConfig,
    identities,
    reports,
    sortedReports,
    filteredReports,
    similarityAlerts,
    stage1Signals,
    probeCards,
    gradingRecords,
    analysisProgress,
    isParsingFiles,
    parseFeedback,
    restoredFromDb,
    selectedAnonId,
    setSelectedAnonId,
    filterMode,
    setFilterMode,
    searchQuery,
    setSearchQuery,
    showRealNames,
    setShowRealNames,
    stats,
    uploadFiles,
    loadDemoDataset,
    generateLocalFallbackCards,
    startGeminiAnalysis,
    pauseGeminiAnalysis,
    updateQuestionScore,
    updateFinalVerdict,
    updateTeacherNote,
    toggleCompleted,
    recordInterviewDuration,
    selectNextStudent,
    selectPrevStudent,
    clearAllSession,
  };
}
