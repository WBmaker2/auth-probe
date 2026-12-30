import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getStudentSimilaritySummary,
  sortReportsForPriorityQueue,
} from '../services/analyzer/internalSimilarity';
import { runSemanticSimilarityWithGemini } from '../services/analyzer/semanticSimilarity';
import { runSimilarityAnalysisAsync } from '../services/analyzer/similarityRunner';
import { summarizeOralAudioAnswer } from '../services/gemini/audioAnswerSummarizer';
import { generateStudentFeedbackDraft } from '../services/gemini/feedbackDraftGenerator';
import { regenerateSingleQuestion, verifyGeminiApiKey } from '../services/gemini/geminiClient';
import {
  expandGroupReportToMembers,
  generateFollowUpRoundQuestions,
  generateGroupMemberProbeCards,
} from '../services/gemini/groupProbeGenerator';
import {
  buildLocalFallbackProbeCard,
  runOralProbePipeline,
} from '../services/gemini/oralProbeQueue';
import { parseAndAnonymizeFile } from '../services/parsers/extractReportFile';
import {
  computeLocalStyleMetrics,
  redactReportText,
} from '../services/parsers/reportAnonymizer';
import {
  DEFAULT_OBSERVATION_STAMPS,
  DEFAULT_SCORING_POLICY,
} from '../services/scoring/scoringCalculator';
import {
  countLocalAudioRecordings,
  purgeAllLocalAudioRecordings,
} from '../services/storage/audioBlobDb';
import {
  createNewSessionId,
  deleteSessionById,
  listSessionsMeta,
  loadInitialSession,
  loadSessionById,
  loadStoredApiKey,
  saveSessionById,
  saveStoredApiKey,
} from '../services/storage/probeDb';
import {
  downloadAnonymousArchiveFile,
  downloadSessionTransferFile,
  parseAnonymousArchiveJson,
  parseSessionTransferJson,
} from '../services/storage/sessionTransfer';
import type {
  AnalysisProgress,
  ArchiveReportEntry,
  AssignmentConfig,
  AudioSummaryResult,
  FinalVerdict,
  GradeLevel,
  GroupMemberInput,
  LocalStudentIdentity,
  OralGradingAttempt,
  OralGradingRecord,
  OralProbeCard,
  ProbeQuestionId,
  QueueFilterMode,
  RosterEntry,
  SessionCheckpoint,
  SessionMeta,
  SimilarityAlert,
  Stage1Signal,
  StudentFeedbackDraft,
  StudentReportDoc,
} from '../types/authProbe';

const DEFAULT_CONFIG: AssignmentConfig = {
  schoolName: '한빛고등학교',
  subject: '통합과학',
  grade: '고등학교 1학년',
  assignmentTitle: '생활 속 탄소중립과 친환경 소재 탐구보고서',
  teacherName: '김민수',
  evaluationDate: new Date().toISOString().slice(0, 10),
  presetId: 'science-lab',
  customRedactTerms: [],
  scoringPolicy: DEFAULT_SCORING_POLICY,
  customStamps: DEFAULT_OBSERVATION_STAMPS,
};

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

  const [sessionsList, setSessionsList] = useState<SessionMeta[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => createNewSessionId());
  const [sessionName, setSessionName] = useState<string>('1학년 2반 통합과학');

  const [config, setConfig] = useState<AssignmentConfig>(DEFAULT_CONFIG);
  const [identities, setIdentities] = useState<Record<string, LocalStudentIdentity>>({});
  const [reports, setReports] = useState<StudentReportDoc[]>([]);
  const [similarityAlerts, setSimilarityAlerts] = useState<SimilarityAlert[]>([]);
  const [archiveEntries, setArchiveEntries] = useState<ArchiveReportEntry[]>([]);
  const [rosterEntries, setRosterEntries] = useState<RosterEntry[]>([]);
  const [embeddingCache, setEmbeddingCache] = useState<Record<string, number[]>>({});
  const [stage1Signals, setStage1Signals] = useState<Record<string, Stage1Signal>>({});
  const [probeCards, setProbeCards] = useState<Record<string, OralProbeCard>>({});
  const [gradingRecords, setGradingRecords] = useState<Record<string, OralGradingRecord>>({});
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, StudentFeedbackDraft>>({});
  const [audioSummaries, setAudioSummaries] = useState<Record<string, AudioSummaryResult>>({});
  const [localAudioCount, setLocalAudioCount] = useState<number>(0);

  const [analysisProgress, setAnalysisProgress] = useState<AnalysisProgress>(INITIAL_PROGRESS);
  const [isParsingFiles, setIsParsingFiles] = useState(false);
  const [isRunningOcr, setIsRunningOcr] = useState(false);
  const [isRunningSemanticSim, setIsRunningSemanticSim] = useState(false);
  const [isExpandingGroup, setIsExpandingGroup] = useState(false);
  const [isGeneratingFollowUp, setIsGeneratingFollowUp] = useState(false);
  const [isSummarizingAudio, setIsSummarizingAudio] = useState(false);
  const [isGeneratingFeedback, setIsGeneratingFeedback] = useState(false);
  const [regeneratingQuestionKey, setRegeneratingQuestionKey] = useState<string | null>(null);
  const [parseFeedback, setParseFeedback] = useState<string>('');
  const [restoredFromDb, setRestoredFromDb] = useState(false);

  const [selectedAnonId, setSelectedAnonId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<QueueFilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showRealNames, setShowRealNames] = useState(true);

  const abortControllerRef = useRef<AbortController | null>(null);
  const scannedFileMapRef = useRef<Record<string, File>>({});
  const hydrationDoneRef = useRef(false);

  const refreshSessionsList = useCallback(async () => {
    const list = await listSessionsMeta();
    setSessionsList(list);
  }, []);

  const refreshLocalAudioCount = useCallback(async () => {
    const cnt = await countLocalAudioRecordings();
    setLocalAudioCount(cnt);
  }, []);

  const hydrateFromSession = useCallback((saved: SessionCheckpoint, fromDb = false) => {
    setActiveSessionId(saved.id);
    setSessionName(saved.name || saved.config.assignmentTitle || '수행평가 세션');
    setConfig({
      ...DEFAULT_CONFIG,
      ...saved.config,
      scoringPolicy: saved.config.scoringPolicy ?? DEFAULT_SCORING_POLICY,
      customStamps: saved.config.customStamps ?? DEFAULT_OBSERVATION_STAMPS,
    });
    setIdentities(saved.identities);
    setReports(saved.reports);
    setSimilarityAlerts(saved.similarityAlerts);
    setArchiveEntries(saved.archiveEntries ?? []);
    setRosterEntries(saved.rosterEntries ?? []);
    setEmbeddingCache(saved.embeddingCache ?? {});
    setStage1Signals(saved.stage1Signals ?? {});
    setProbeCards(saved.probeCards ?? {});
    setGradingRecords(saved.gradingRecords ?? {});
    setFeedbackDrafts(saved.feedbackDrafts ?? {});
    setAudioSummaries(saved.audioSummaries ?? {});
    setRestoredFromDb(fromDb);
    const sorted = sortReportsForPriorityQueue(saved.reports, saved.similarityAlerts);
    setSelectedAnonId(sorted[0]?.anonId ?? null);
    const cardCnt = Object.keys(saved.probeCards ?? {}).length;
    setAnalysisProgress({
      ...INITIAL_PROGRESS,
      status:
        saved.reports.length === 0
          ? 'idle'
          : cardCnt >= saved.reports.length
            ? 'completed'
            : 'paused',
      stage: cardCnt >= saved.reports.length && saved.reports.length > 0 ? 'done' : 'idle',
      totalCount: saved.reports.length,
      completedCount: cardCnt,
      statusMessage:
        saved.reports.length === 0
          ? '새 세션이 준비되었습니다. 보고서를 업로드해 주세요.'
          : cardCnt >= saved.reports.length
            ? `세션 복원 완료 (${saved.reports.length}건)`
            : `세션 복원됨 (${cardCnt}/${saved.reports.length}건 생성 완료 · 이어하기 가능)`,
    });
  }, []);

  // 초기 로드 시 IndexedDB 멀티 세션 및 로컬 오디오 건수 복원
  useEffect(() => {
    let active = true;
    Promise.all([loadInitialSession(), listSessionsMeta(), countLocalAudioRecordings()]).then(
      ([saved, list, audioCnt]) => {
        if (!active) return;
        hydrationDoneRef.current = true;
        setSessionsList(list);
        setLocalAudioCount(audioCnt);
        if (saved) {
          hydrateFromSession(saved, saved.reports.length > 0);
        }
      }
    );
    return () => {
      active = false;
    };
  }, [hydrateFromSession]);

  const buildCurrentSnapshot = useCallback(
    (): SessionCheckpoint => ({
      id: activeSessionId,
      name: sessionName,
      updatedAt: Date.now(),
      config,
      identities,
      reports,
      similarityAlerts,
      archiveEntries,
      rosterEntries,
      embeddingCache,
      stage1Signals,
      probeCards,
      gradingRecords,
      feedbackDrafts,
      audioSummaries,
    }),
    [
      activeSessionId,
      sessionName,
      config,
      identities,
      reports,
      similarityAlerts,
      archiveEntries,
      rosterEntries,
      embeddingCache,
      stage1Signals,
      probeCards,
      gradingRecords,
      feedbackDrafts,
      audioSummaries,
    ]
  );

  // 주요 상태 변경 시 현재 세션 자동 저장
  useEffect(() => {
    if (!hydrationDoneRef.current) return;
    if (reports.length === 0 && sessionsList.every((s) => s.id !== activeSessionId)) return;
    const timer = setTimeout(() => {
      void saveSessionById({
        id: activeSessionId,
        name: sessionName,
        config,
        identities,
        reports,
        similarityAlerts,
        archiveEntries,
        rosterEntries,
        embeddingCache,
        stage1Signals,
        probeCards,
        gradingRecords,
        feedbackDrafts,
        audioSummaries,
      }).then(() => refreshSessionsList());
    }, 300);
    return () => clearTimeout(timer);
  }, [
    activeSessionId,
    sessionName,
    config,
    identities,
    reports,
    similarityAlerts,
    archiveEntries,
    rosterEntries,
    embeddingCache,
    stage1Signals,
    probeCards,
    gradingRecords,
    feedbackDrafts,
    audioSummaries,
    sessionsList,
    refreshSessionsList,
  ]);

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
      const isPriority =
        sim.maxPercent >= 50 ||
        rep.styleMetrics.styleShiftFlag ||
        sim.relatedAlerts.some((a) => a.isParaphraseSuspect);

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
          rep.groupName ?? '',
          rep.memberRole ?? '',
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [sortedReports, similarityAlerts, gradingRecords, filterMode, searchQuery, identities]);

  // --- 멀티 세션 관리 ---
  const switchSession = useCallback(
    async (id: string) => {
      abortControllerRef.current?.abort();
      const loaded = await loadSessionById(id);
      if (loaded) {
        hydrateFromSession(loaded, true);
        setParseFeedback(`'${loaded.name}' 세션으로 전환했습니다.`);
      }
    },
    [hydrateFromSession]
  );

  const createNewSession = useCallback(async () => {
    abortControllerRef.current?.abort();
    const newId = createNewSessionId();
    const nextNum = sessionsList.length + 1;
    const newSession: SessionCheckpoint = {
      id: newId,
      name: `새 수행평가 세션 #${nextNum}`,
      updatedAt: Date.now(),
      config: { ...DEFAULT_CONFIG },
      identities: {},
      reports: [],
      similarityAlerts: [],
      archiveEntries: [],
      rosterEntries: [],
      embeddingCache: {},
      stage1Signals: {},
      probeCards: {},
      gradingRecords: {},
      feedbackDrafts: {},
      audioSummaries: {},
    };
    await saveSessionById(newSession);
    hydrateFromSession(newSession, false);
    await refreshSessionsList();
    setParseFeedback(`'${newSession.name}' 새 세션을 만들었습니다.`);
  }, [sessionsList.length, hydrateFromSession, refreshSessionsList]);

  const deleteSession = useCallback(
    async (id: string) => {
      abortControllerRef.current?.abort();
      await deleteSessionById(id);
      const remaining = await listSessionsMeta();
      setSessionsList(remaining);
      if (remaining.length > 0) {
        const next = await loadSessionById(remaining[0].id);
        if (next) {
          hydrateFromSession(next, true);
          return;
        }
      }
      const freshId = createNewSessionId();
      setActiveSessionId(freshId);
      setSessionName('새 수행평가 세션');
      setIdentities({});
      setReports([]);
      setSimilarityAlerts([]);
      setArchiveEntries([]);
      setRosterEntries([]);
      setEmbeddingCache({});
      setStage1Signals({});
      setProbeCards({});
      setGradingRecords({});
      setFeedbackDrafts({});
      setAudioSummaries({});
      setSelectedAnonId(null);
      setAnalysisProgress(INITIAL_PROGRESS);
    },
    [hydrateFromSession]
  );

  // --- Track 1: NEIS 명렬표 수동 매핑 연결 ---
  const linkStudentIdentity = useCallback(
    (anonId: string, studentNumber: string, studentName: string) => {
      setIdentities((prev) => {
        const cur = prev[anonId];
        if (!cur) return prev;
        return {
          ...prev,
          [anonId]: {
            ...cur,
            studentNumber,
            studentName,
          },
        };
      });
    },
    []
  );

  // --- Track 1: 모둠 보고서 1건 → N명 역할별 분할 및 비중복 질문 생성 ---
  const expandGroupReport = useCallback(
    async (baseAnonId: string, groupName: string, members: GroupMemberInput[]): Promise<string> => {
      const baseReport = reports.find((r) => r.anonId === baseAnonId);
      const baseIdentity = identities[baseAnonId];
      if (!baseReport || !baseIdentity) return '대상 보고서를 찾지 못했습니다.';

      setIsExpandingGroup(true);
      try {
        const { memberIdentities, memberReports } = expandGroupReportToMembers(
          baseReport,
          baseIdentity,
          groupName,
          members
        );
        if (memberReports.length < 2) {
          return '모둠원은 최소 2명 이상 입력해 주세요.';
        }

        const newCards = await generateGroupMemberProbeCards(apiKey, config, memberReports);

        const nextIdentities = { ...identities };
        delete nextIdentities[baseAnonId];
        Object.assign(nextIdentities, memberIdentities);

        const nextReports = [
          ...reports.filter((r) => r.anonId !== baseAnonId),
          ...memberReports,
        ];
        const nextAlerts = await runSimilarityAnalysisAsync(nextReports, archiveEntries);

        setIdentities(nextIdentities);
        setReports(nextReports);
        setSimilarityAlerts(nextAlerts);
        setProbeCards((prev) => {
          const copy = { ...prev };
          delete copy[baseAnonId];
          return { ...copy, ...newCards };
        });
        setSelectedAnonId(memberReports[0].anonId);

        return `'${groupName}' 모둠 보고서를 ${memberReports.length}명의 역할별 비중복 구두 확인 카드로 분할 완료했습니다.`;
      } catch (err) {
        return `모둠 분할 오류: ${err instanceof Error ? err.message : '알 수 없는 오류'}`;
      } finally {
        setIsExpandingGroup(false);
      }
    },
    [apiKey, config, identities, reports, archiveEntries]
  );

  // --- Track 1: 1차 → 2차 보완 재면담 이력 누적 & 신규 질문 생성 ---
  const startSecondRoundFollowUp = useCallback(
    async (anonId: string): Promise<string> => {
      const report = reports.find((r) => r.anonId === anonId);
      const card = probeCards[anonId];
      if (!report || !card) return '질문 카드를 찾을 수 없습니다.';

      setIsGeneratingFollowUp(true);
      try {
        const currentRec = gradingRecords[anonId];
        const round1Attempt: OralGradingAttempt = {
          round: 1,
          conductedAt: currentRec?.updatedAt ?? Date.now(),
          scores: { ...(currentRec?.scores ?? {}) },
          finalVerdict: currentRec?.finalVerdict,
          teacherNote: currentRec?.teacherNote ?? '',
          interviewDurationSec: currentRec?.interviewDurationSec,
        };

        const followUpQs = await generateFollowUpRoundQuestions(
          apiKey,
          config,
          report,
          card,
          currentRec
        );

        setProbeCards((prev) => ({
          ...prev,
          [anonId]: {
            ...card,
            followUpQuestions: followUpQs,
          },
        }));

        setGradingRecords((prev) => {
          const existing = prev[anonId];
          const existingAttempts = existing?.attempts ?? [];
          const hasRound1 = existingAttempts.some((a) => a.round === 1);
          return {
            ...prev,
            [anonId]: {
              anonId,
              scores: {},
              finalVerdict: undefined,
              teacherNote: '',
              rawReportScore: existing?.rawReportScore,
              completed: false,
              updatedAt: Date.now(),
              attempts: hasRound1 ? existingAttempts : [round1Attempt, ...existingAttempts],
              activeRound: 2,
            },
          };
        });

        return `${anonId} 1차 기록을 보존하고 2차 보완 재면담 전용 질문 3종을 준비했습니다.`;
      } catch (err) {
        return `2차 보완 질문 생성 실패: ${err instanceof Error ? err.message : '오류'}`;
      } finally {
        setIsGeneratingFollowUp(false);
      }
    },
    [apiKey, config, reports, probeCards, gradingRecords]
  );

  // --- Track 2: gemini-embedding-001 하이브리드 패러프레이징 의미 유사도 분석 ---
  const runSemanticSimilarity = useCallback(async (): Promise<string> => {
    if (reports.length < 2) return '의미 유사도 분석에는 최소 2건 이상의 보고서가 필요합니다.';
    if (!apiKey.trim()) return '의미 유사도 분석을 위해 먼저 Gemini API 키를 입력해 주세요.';

    setIsRunningSemanticSim(true);
    try {
      const lexicalOnly = similarityAlerts.filter((a) => a.sourceType !== 'semantic');
      const result = await runSemanticSimilarityWithGemini(
        apiKey,
        reports,
        lexicalOnly,
        embeddingCache
      );
      setEmbeddingCache(result.embeddingCache);
      setSimilarityAlerts(result.alerts);
      const paraphraseCnt = result.alerts.filter((a) => a.isParaphraseSuspect).length;
      return `임베딩 의미 유사도 정밀 점검 완료 (신규 벡터 ${result.newlyEmbeddedCount}건 · 패러프레이징 참고 쌍 ${paraphraseCnt}건)`;
    } catch (err) {
      return `의미 유사도 오류: ${err instanceof Error ? err.message : '알 수 없는 오류'}`;
    } finally {
      setIsRunningSemanticSim(false);
    }
  }, [apiKey, reports, similarityAlerts, embeddingCache]);

  // --- Track 4: 로컬 녹음 오디오 AI 3줄 요약 & 기대 답변 키워드 충족 체크 ---
  const summarizeRecordedAudio = useCallback(
    async (
      anonId: string,
      round: number,
      audioBlob: Blob,
      mimeType: string
    ): Promise<string> => {
      const card = probeCards[anonId];
      if (!card) return '질문 카드가 없어 키워드 체크를 진행할 수 없습니다.';
      if (!apiKey.trim()) return 'AI 답변 요약·키워드 체크를 위해 Gemini API 키를 입력해 주세요.';

      setIsSummarizingAudio(true);
      try {
        const effectiveCard: OralProbeCard =
          round >= 2 && card.followUpQuestions?.length === 3
            ? {
                ...card,
                questions: card.followUpQuestions as OralProbeCard['questions'],
              }
            : card;

        const summary = await summarizeOralAudioAnswer({
          apiKey,
          anonId,
          round,
          audioBlob,
          mimeType,
          probeCard: effectiveCard,
        });
        const key = `${anonId}::r${round}`;
        setAudioSummaries((prev) => ({ ...prev, [key]: summary }));
        return `${anonId} (${round}차) 구두 답변 3줄 요약 및 키워드 충족 체크 완료`;
      } catch (err) {
        return `오디오 분석 오류: ${err instanceof Error ? err.message : '알 수 없는 오류'}`;
      } finally {
        setIsSummarizingAudio(false);
      }
    },
    [apiKey, probeCards]
  );

  const purgeAllLocalAudio = useCallback(async (): Promise<string> => {
    await purgeAllLocalAudioRecordings();
    setLocalAudioCount(0);
    return '브라우저 로컬에 저장된 모든 학생 면담 녹음 파일이 영구 파기되었습니다.';
  }, []);

  // --- 커스텀 PII 비식별어 즉시 재적용 ---
  const applyCustomRedactTerms = useCallback(
    async (terms: string[]) => {
      const nextConfig = { ...config, customRedactTerms: terms };
      setConfig(nextConfig);
      if (reports.length === 0) return;

      const updatedReports = reports.map((rep) => {
        const id = identities[rep.anonId];
        if (!id) return rep;
        const redaction = redactReportText(rep.extractedRawText, id, terms);
        return {
          ...rep,
          redactedText: redaction.redactedText,
          redactionCount: redaction.redactionCount,
          redactedItemsSummary: redaction.redactedItemsSummary,
          styleMetrics: computeLocalStyleMetrics(redaction.redactedText),
        };
      });

      const nextAlerts = await runSimilarityAnalysisAsync(updatedReports, archiveEntries);
      setReports(updatedReports);
      setSimilarityAlerts(nextAlerts);
      setParseFeedback(
        `추가 비식별어(${terms.length}개)가 전체 ${updatedReports.length}건 보고서에 즉시 재적용되었습니다.`
      );
    },
    [config, reports, identities, archiveEntries]
  );

  // --- 다건 파일 업로드 ---
  const uploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      setIsParsingFiles(true);
      setParseFeedback(`파일 ${files.length}건 로컬 추출 및 Zero-PII 익명화 처리 중…`);

      try {
        const startIdx = reports.length;
        const parsedList = await Promise.all(
          files.map((file, idx) =>
            parseAndAnonymizeFile(file, startIdx + idx, config.customRedactTerms)
          )
        );

        const nextIdentities = { ...identities };
        const nextReports = [...reports];
        let totalRedactions = 0;
        let ocrNeededCount = 0;

        for (const item of parsedList) {
          nextIdentities[item.identity.anonId] = item.identity;
          nextReports.push(item.report);
          totalRedactions += item.report.redactionCount;
          if (item.report.needsOcr && item.rawFile) {
            scannedFileMapRef.current[item.identity.anonId] = item.rawFile;
            ocrNeededCount += 1;
          }
        }

        const nextAlerts = await runSimilarityAnalysisAsync(nextReports, archiveEntries);
        const sorted = sortReportsForPriorityQueue(nextReports, nextAlerts);

        setIdentities(nextIdentities);
        setReports(nextReports);
        setSimilarityAlerts(nextAlerts);
        setRestoredFromDb(false);
        if (!selectedAnonId && sorted[0]) {
          setSelectedAnonId(sorted[0].anonId);
        }

        const ocrMsg = ocrNeededCount > 0 ? ` · 스캔본 PDF ${ocrNeededCount}건 OCR 대기` : '';
        setParseFeedback(
          `신규 ${parsedList.length}건 추출 완료 (총 ${nextReports.length}건 · PII ${totalRedactions}곳 마스킹 · 유사도 알림 ${nextAlerts.length}쌍${ocrMsg})`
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
    [identities, reports, selectedAnonId, config.customRedactTerms, archiveEntries]
  );

  // --- 스캔 PDF 표지 블러 + 멀티모달 OCR 폴백 ---
  const runScannedPdfOcrAll = useCallback(
    async (options?: { skipFirstCoverPage?: boolean; maskTopHeaderPercent?: number }) => {
      if (!apiKey.trim()) {
        setParseFeedback('스캔 PDF OCR을 실행하려면 먼저 Gemini API 키를 입력해 주세요.');
        return;
      }
      const targetReports = reports.filter(
        (r) => r.needsOcr && !r.ocrCompleted && scannedFileMapRef.current[r.anonId]
      );
      if (targetReports.length === 0) {
        setParseFeedback('OCR 대상 스캔 PDF가 없습니다.');
        return;
      }

      setIsRunningOcr(true);
      setParseFeedback(`스캔 PDF ${targetReports.length}건 표지 보호 마스킹 후 멀티모달 OCR 실행 중…`);

      try {
        const { extractScannedPdfWithOcr } = await import('../services/parsers/scannedPdfOcr');
        const nextReports = [...reports];
        let doneCount = 0;

        for (const target of targetReports) {
          const rawFile = scannedFileMapRef.current[target.anonId];
          if (!rawFile) continue;
          const ocr = await extractScannedPdfWithOcr(rawFile, {
            apiKey,
            skipFirstCoverPage: options?.skipFirstCoverPage ?? false,
            maskTopHeaderPercent: options?.maskTopHeaderPercent ?? 18,
          });
          const id = identities[target.anonId];
          const redaction = redactReportText(ocr.extractedText, id, config.customRedactTerms);
          const idx = nextReports.findIndex((r) => r.anonId === target.anonId);
          if (idx !== -1) {
            nextReports[idx] = {
              ...nextReports[idx],
              extractedRawText: ocr.extractedText,
              redactedText: redaction.redactedText,
              redactionCount: redaction.redactionCount,
              redactedItemsSummary: redaction.redactedItemsSummary,
              styleMetrics: computeLocalStyleMetrics(redaction.redactedText),
              wordCount: redaction.redactedText.split(/\s+/).filter(Boolean).length,
              parseWarning: undefined,
              needsOcr: false,
              ocrCompleted: true,
            };
            doneCount += 1;
          }
        }

        const nextAlerts = await runSimilarityAnalysisAsync(nextReports, archiveEntries);
        setReports(nextReports);
        setSimilarityAlerts(nextAlerts);
        setParseFeedback(`스캔 PDF ${doneCount}건 멀티모달 OCR 복원 및 Zero-PII 마스킹 완료!`);
      } catch (err) {
        setParseFeedback(
          `OCR 오류: ${err instanceof Error ? err.message : '스캔 PDF OCR 처리에 실패했습니다.'}`
        );
      } finally {
        setIsRunningOcr(false);
      }
    },
    [apiKey, reports, identities, config.customRedactTerms, archiveEntries]
  );

  // --- 동적 임포트 샘플 10건 체험 ---
  const loadDemoDataset = useCallback(async () => {
    abortControllerRef.current?.abort();
    const { buildSampleDataset } = await import('../data/sampleReports');
    const demo = buildSampleDataset();
    const alerts = await runSimilarityAnalysisAsync(demo.reports, archiveEntries);
    const sorted = sortReportsForPriorityQueue(demo.reports, alerts);

    setSessionName('샘플 체험 · 1학년 2반 통합과학');
    setConfig({
      ...DEFAULT_CONFIG,
      ...demo.config,
      scoringPolicy: DEFAULT_SCORING_POLICY,
      customStamps: DEFAULT_OBSERVATION_STAMPS,
    });
    setIdentities(demo.identities);
    setReports(demo.reports);
    setSimilarityAlerts(alerts);
    setEmbeddingCache({});
    setStage1Signals({});
    setProbeCards(demo.demoCards);
    setGradingRecords({});
    setFeedbackDrafts({});
    setAudioSummaries({});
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
  }, [archiveEntries]);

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
              await saveSessionById({
                id: activeSessionId,
                name: sessionName,
                config,
                identities,
                reports,
                similarityAlerts,
                archiveEntries,
                rosterEntries,
                embeddingCache,
                stage1Signals: { ...stage1Accumulator },
                probeCards: { ...cardsAccumulator },
                gradingRecords,
                feedbackDrafts,
                audioSummaries,
              });
            },
            onStage2CardDone: async (card) => {
              cardsAccumulator[card.anonId] = card;
              setProbeCards({ ...cardsAccumulator });
              await saveSessionById({
                id: activeSessionId,
                name: sessionName,
                config,
                identities,
                reports,
                similarityAlerts,
                archiveEntries,
                rosterEntries,
                embeddingCache,
                stage1Signals: { ...stage1Accumulator },
                probeCards: { ...cardsAccumulator },
                gradingRecords,
                feedbackDrafts,
                audioSummaries,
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
      activeSessionId,
      sessionName,
      apiKey,
      config,
      identities,
      reports,
      sortedReports,
      similarityAlerts,
      archiveEntries,
      rosterEntries,
      embeddingCache,
      stage1Signals,
      probeCards,
      gradingRecords,
      feedbackDrafts,
      audioSummaries,
    ]
  );

  const pauseGeminiAnalysis = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  // --- 질문 개별 인라인 편집 & 개별 재생성 ---
  const editQuestionText = useCallback(
    (anonId: string, qId: ProbeQuestionId, newText: string, round = 1) => {
      setProbeCards((prev) => {
        const card = prev[anonId];
        if (!card) return prev;
        if (round >= 2 && card.followUpQuestions) {
          return {
            ...prev,
            [anonId]: {
              ...card,
              followUpQuestions: card.followUpQuestions.map((q) =>
                q.id === qId ? { ...q, questionText: newText } : q
              ),
              editedByTeacher: true,
            },
          };
        }
        const nextQuestions = card.questions.map((q) =>
          q.id === qId ? { ...q, questionText: newText } : q
        ) as OralProbeCard['questions'];
        return {
          ...prev,
          [anonId]: {
            ...card,
            questions: nextQuestions,
            editedByTeacher: true,
          },
        };
      });
    },
    []
  );

  const regenerateOneQuestion = useCallback(
    async (anonId: string, qId: ProbeQuestionId, teacherHint = ''): Promise<string> => {
      const report = reports.find((r) => r.anonId === anonId);
      const card = probeCards[anonId];
      if (!report || !card) return '질문 카드를 찾을 수 없습니다.';
      const targetQ = card.questions.find((q) => q.id === qId);
      if (!targetQ) return '대상 문항을 찾을 수 없습니다.';
      if (!apiKey.trim()) return '문항 재생성을 위해 Gemini API 키를 입력해 주세요.';

      const key = `${anonId}:${qId}`;
      setRegeneratingQuestionKey(key);
      try {
        const nextQ = await regenerateSingleQuestion(apiKey, config, report, targetQ, teacherHint);
        setProbeCards((prev) => {
          const cur = prev[anonId];
          if (!cur) return prev;
          const nextQs = cur.questions.map((q) =>
            q.id === qId ? nextQ : q
          ) as OralProbeCard['questions'];
          return {
            ...prev,
            [anonId]: { ...cur, questions: nextQs, source: 'gemini' },
          };
        });
        return `${anonId} ${qId} 문항이 새로 생성되었습니다.`;
      } catch (err) {
        return `문항 재생성 실패: ${err instanceof Error ? err.message : '오류 발생'}`;
      } finally {
        setRegeneratingQuestionKey(null);
      }
    },
    [apiKey, config, reports, probeCards]
  );

  // --- 구두 확인 기반 성장 피드백 & NEIS 세특 참고 초안 ---
  const generateFeedbackForStudent = useCallback(
    async (anonId: string): Promise<string> => {
      const card = probeCards[anonId];
      if (!card) return '먼저 구두 확인 질문 카드를 생성해 주세요.';
      const record: OralGradingRecord = gradingRecords[anonId] ?? {
        anonId,
        scores: {},
        teacherNote: '',
        completed: false,
        updatedAt: Date.now(),
      };
      setIsGeneratingFeedback(true);
      try {
        const id = identities[anonId];
        const draft = await generateStudentFeedbackDraft(
          apiKey,
          config,
          card,
          record,
          id?.studentName ?? ''
        );
        setFeedbackDrafts((prev) => ({ ...prev, [anonId]: draft }));
        return `${anonId} 성장 피드백·세특 참고 초안 생성 완료`;
      } catch (err) {
        return `초안 생성 오류: ${err instanceof Error ? err.message : '알 수 없는 오류'}`;
      } finally {
        setIsGeneratingFeedback(false);
      }
    },
    [apiKey, config, identities, probeCards, gradingRecords]
  );

  const generateFeedbackForAllCompleted = useCallback(async (): Promise<string> => {
    const targets = reports.filter(
      (r) =>
        probeCards[r.anonId] &&
        (gradingRecords[r.anonId]?.completed ||
          Object.keys(gradingRecords[r.anonId]?.scores ?? {}).length > 0)
    );
    const effectiveTargets =
      targets.length > 0 ? targets : reports.filter((r) => probeCards[r.anonId]);
    if (effectiveTargets.length === 0) return '초안을 생성할 학생이 없습니다.';

    setIsGeneratingFeedback(true);
    try {
      const nextDrafts = { ...feedbackDrafts };
      for (const rep of effectiveTargets) {
        const card = probeCards[rep.anonId];
        if (!card) continue;
        const rec: OralGradingRecord = gradingRecords[rep.anonId] ?? {
          anonId: rep.anonId,
          scores: {},
          teacherNote: '',
          completed: false,
          updatedAt: Date.now(),
        };
        const id = identities[rep.anonId];
        nextDrafts[rep.anonId] = await generateStudentFeedbackDraft(
          apiKey,
          config,
          card,
          rec,
          id?.studentName ?? ''
        );
      }
      setFeedbackDrafts(nextDrafts);
      return `${effectiveTargets.length}명 성장 피드백·세특 참고 초안 생성 완료`;
    } catch (err) {
      return `일괄 초안 생성 오류: ${err instanceof Error ? err.message : '알 수 없는 오류'}`;
    } finally {
      setIsGeneratingFeedback(false);
    }
  }, [apiKey, config, identities, reports, probeCards, gradingRecords, feedbackDrafts]);

  // --- PC ↔ 태블릿 이관 & 타 반/과년도 비교 아카이브 ---
  const exportTransferFile = useCallback(
    (includeRealNames: boolean) => {
      return downloadSessionTransferFile(buildCurrentSnapshot(), includeRealNames);
    },
    [buildCurrentSnapshot]
  );

  const importTransferFile = useCallback(
    async (file: File): Promise<string> => {
      const text = await file.text();
      const { session: imported, includesRealNames } = parseSessionTransferJson(text);
      const newId = createNewSessionId();
      const normalized: SessionCheckpoint = {
        ...imported,
        id: newId,
        name: `${imported.name || imported.config.assignmentTitle} (이관됨)`,
        updatedAt: Date.now(),
      };
      await saveSessionById(normalized);
      hydrateFromSession(normalized, false);
      await refreshSessionsList();
      return `이관 파일 불러오기 완료 (${normalized.reports.length}건 · ${
        includesRealNames ? '실명 포함' : '익명 전용'
      })`;
    },
    [hydrateFromSession, refreshSessionsList]
  );

  const exportArchiveFile = useCallback(() => {
    const label = `${sessionName || config.assignmentTitle} (${config.evaluationDate})`;
    return downloadAnonymousArchiveFile(buildCurrentSnapshot(), label);
  }, [buildCurrentSnapshot, sessionName, config.assignmentTitle, config.evaluationDate]);

  const importArchiveFile = useCallback(
    async (file: File): Promise<string> => {
      const text = await file.text();
      const { archiveLabel, entries } = parseAnonymousArchiveJson(text);
      const merged = [...archiveEntries, ...entries];
      setArchiveEntries(merged);
      const nextAlerts = await runSimilarityAnalysisAsync(reports, merged);
      setSimilarityAlerts(nextAlerts);
      const archiveAlertCount = nextAlerts.filter((a) => a.sourceType === 'archive').length;
      return `타 반/과년도 아카이브 '${archiveLabel}' (${entries.length}건) 대조 완료 — 교차 유사도 ${archiveAlertCount}건 검출`;
    },
    [archiveEntries, reports]
  );

  const clearArchiveEntries = useCallback(async () => {
    setArchiveEntries([]);
    const nextAlerts = await runSimilarityAnalysisAsync(reports, []);
    setSimilarityAlerts(nextAlerts);
  }, [reports]);

  // --- 채점 핸들러 ---
  const updateQuestionScore = useCallback(
    (anonId: string, qId: ProbeQuestionId, grade: GradeLevel) => {
      setGradingRecords((prev) => {
        const current = prev[anonId] ?? {
          anonId,
          scores: {},
          teacherNote: '',
          completed: false,
          updatedAt: Date.now(),
          activeRound: 1,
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
        activeRound: 1,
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
        activeRound: 1,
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

  const updateRawReportScore = useCallback((anonId: string, rawScore: number) => {
    setGradingRecords((prev) => {
      const current = prev[anonId] ?? {
        anonId,
        scores: {},
        teacherNote: '',
        completed: false,
        updatedAt: Date.now(),
        activeRound: 1,
      };
      return {
        ...prev,
        [anonId]: {
          ...current,
          rawReportScore: rawScore,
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
        activeRound: 1,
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
        activeRound: 1,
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
    const prevIdx = idx <= 0 ? filteredReports.length - 1 : idx - 1;
    setSelectedAnonId(filteredReports[prevIdx].anonId);
  }, [filteredReports, selectedAnonId]);

  const clearAllSession = useCallback(async () => {
    abortControllerRef.current?.abort();
    scannedFileMapRef.current = {};
    setIdentities({});
    setReports([]);
    setSimilarityAlerts([]);
    setArchiveEntries([]);
    setRosterEntries([]);
    setEmbeddingCache({});
    setStage1Signals({});
    setProbeCards({});
    setGradingRecords({});
    setFeedbackDrafts({});
    setAudioSummaries({});
    setSelectedAnonId(null);
    setParseFeedback('');
    setRestoredFromDb(false);
    setAnalysisProgress(INITIAL_PROGRESS);
    await deleteSessionById(activeSessionId);
    await refreshSessionsList();
  }, [activeSessionId, refreshSessionsList]);

  const stats = useMemo(() => {
    const total = reports.length;
    const completed = reports.filter((r) => gradingRecords[r.anonId]?.completed).length;
    const cardsReady = reports.filter((r) => Boolean(probeCards[r.anonId])).length;
    const priorityCount = reports.filter((r) => {
      const sim = getStudentSimilaritySummary(r.anonId, similarityAlerts);
      return (
        sim.maxPercent >= 50 ||
        r.styleMetrics.styleShiftFlag ||
        sim.relatedAlerts.some((a) => a.isParaphraseSuspect)
      );
    }).length;
    const highSimPairs = similarityAlerts.filter((a) => a.similarityPercent >= 50).length;
    const totalRedactions = reports.reduce((sum, r) => sum + r.redactionCount, 0);
    const needsOcrCount = reports.filter((r) => r.needsOcr && !r.ocrCompleted).length;
    return {
      total,
      completed,
      cardsReady,
      priorityCount,
      highSimPairs,
      totalRedactions,
      needsOcrCount,
    };
  }, [reports, gradingRecords, probeCards, similarityAlerts]);

  return {
    apiKey,
    setApiKey,
    apiKeyCheckStatus,
    checkApiKey,
    sessionsList,
    activeSessionId,
    sessionName,
    setSessionName,
    switchSession,
    createNewSession,
    deleteSession,
    config,
    setConfig,
    identities,
    reports,
    sortedReports,
    filteredReports,
    similarityAlerts,
    archiveEntries,
    rosterEntries,
    setRosterEntries,
    linkStudentIdentity,
    embeddingCache,
    stage1Signals,
    probeCards,
    gradingRecords,
    feedbackDrafts,
    audioSummaries,
    localAudioCount,
    refreshLocalAudioCount,
    purgeAllLocalAudio,
    summarizeRecordedAudio,
    analysisProgress,
    isParsingFiles,
    isRunningOcr,
    isRunningSemanticSim,
    isExpandingGroup,
    isGeneratingFollowUp,
    isSummarizingAudio,
    isGeneratingFeedback,
    regeneratingQuestionKey,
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
    applyCustomRedactTerms,
    uploadFiles,
    runScannedPdfOcrAll,
    runSemanticSimilarity,
    expandGroupReport,
    startSecondRoundFollowUp,
    loadDemoDataset,
    generateLocalFallbackCards,
    startGeminiAnalysis,
    pauseGeminiAnalysis,
    editQuestionText,
    regenerateOneQuestion,
    generateFeedbackForStudent,
    generateFeedbackForAllCompleted,
    exportTransferFile,
    importTransferFile,
    exportArchiveFile,
    importArchiveFile,
    clearArchiveEntries,
    updateQuestionScore,
    updateFinalVerdict,
    updateTeacherNote,
    updateRawReportScore,
    toggleCompleted,
    recordInterviewDuration,
    selectNextStudent,
    selectPrevStudent,
    clearAllSession,
  };
}
