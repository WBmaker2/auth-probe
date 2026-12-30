import type {
  ArchiveReportEntry,
  OverlapSentencePair,
  SimilarityAlert,
  StudentReportDoc,
} from '../../types/authProbe';

interface PreprocessedReport {
  anonId: string;
  sentences: Array<{
    raw: string;
    normalized: string;
    charLen: number;
    grams: Set<string>;
  }>;
  docWordTrigrams: Map<string, number>;
  docCharNgrams: Map<string, number>;
  docWordNorm: number;
  docCharNorm: number;
  totalSentenceChars: number;
}

function normalizeForComparison(text: string): string {
  return text
    .toLowerCase()
    .replace(/\[(?:학생명|학번|학년반번호|연락처|이메일|소속학교|고유식별번호|지정비식별)\]/g, ' ')
    .replace(/[^가-힣a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitReportSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.replace(/\s/g, '').length >= 12);
}

/**
 * 어절(단어) 3-gram 빈도 맵 생성 — 한국어 문단 복붙 탐지에 오탐이 극히 낮고 정확함
 */
export function buildWordTrigrams(normalizedText: string): Map<string, number> {
  const words = normalizedText.split(' ').filter((w) => w.length >= 1);
  const map = new Map<string, number>();
  if (words.length < 3) {
    if (words.length > 0) {
      map.set(words.join(' '), 1);
    }
    return map;
  }
  for (let i = 0; i <= words.length - 3; i += 1) {
    const gram = `${words[i]} ${words[i + 1]} ${words[i + 2]}`;
    map.set(gram, (map.get(gram) ?? 0) + 1);
  }
  return map;
}

/**
 * 공백 제거 4-gram 문자 슁글 — 조사·띄어쓰기 살짝 수정한 복붙도 검출
 */
export function buildCharShingles(normalizedText: string, n = 4): Map<string, number> {
  const compact = normalizedText.replace(/\s+/g, '');
  const map = new Map<string, number>();
  if (compact.length < n) {
    if (compact.length > 0) map.set(compact, 1);
    return map;
  }
  for (let i = 0; i <= compact.length - n; i += 1) {
    const gram = compact.slice(i, i + n);
    map.set(gram, (map.get(gram) ?? 0) + 1);
  }
  return map;
}

function buildSentenceTrigramSet(normalizedSentence: string): Set<string> {
  const words = normalizedSentence.split(' ').filter(Boolean);
  const set = new Set<string>();
  if (words.length >= 3) {
    for (let i = 0; i <= words.length - 3; i += 1) {
      set.add(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
    }
  }
  const compact = normalizedSentence.replace(/\s+/g, '');
  for (let i = 0; i <= compact.length - 3; i += 1) {
    set.add(`#${compact.slice(i, i + 3)}`);
  }
  return set;
}

function computeNorm(map: Map<string, number>): number {
  let sumSq = 0;
  for (const v of map.values()) {
    sumSq += v * v;
  }
  return Math.sqrt(sumSq);
}

export function computeCosineSimilarity(
  mapA: Map<string, number>,
  normA: number,
  mapB: Map<string, number>,
  normB: number
): number {
  if (normA === 0 || normB === 0) return 0;
  const [smaller, larger] = mapA.size <= mapB.size ? [mapA, mapB] : [mapB, mapA];
  let dot = 0;
  for (const [k, v] of smaller.entries()) {
    const other = larger.get(k);
    if (other !== undefined) {
      dot += v * other;
    }
  }
  return dot / (normA * normB);
}

export function computeSetJaccard(setA: Set<string>, setB: Set<string>): {
  score: number;
  shared: string[];
} {
  if (setA.size === 0 || setB.size === 0) return { score: 0, shared: [] };
  const [smaller, larger] = setA.size <= setB.size ? [setA, setB] : [setB, setA];
  const shared: string[] = [];
  let intersection = 0;
  for (const item of smaller) {
    if (larger.has(item)) {
      intersection += 1;
      if (!item.startsWith('#') && shared.length < 8) {
        shared.push(item);
      }
    }
  }
  const union = setA.size + setB.size - intersection;
  return {
    score: union === 0 ? 0 : intersection / union,
    shared,
  };
}

function preprocessText(anonId: string, redactedText: string): PreprocessedReport {
  const normalizedDoc = normalizeForComparison(redactedText);
  const docWordTrigrams = buildWordTrigrams(normalizedDoc);
  const docCharNgrams = buildCharShingles(normalizedDoc, 4);

  const rawSentences = splitReportSentences(redactedText);
  const sentences = rawSentences.map((raw) => {
    const normalized = normalizeForComparison(raw);
    return {
      raw,
      normalized,
      charLen: normalized.replace(/\s/g, '').length,
      grams: buildSentenceTrigramSet(normalized),
    };
  });

  const totalSentenceChars = sentences.reduce((acc, s) => acc + s.charLen, 0);

  return {
    anonId,
    sentences,
    docWordTrigrams,
    docCharNgrams,
    docWordNorm: computeNorm(docWordTrigrams),
    docCharNorm: computeNorm(docCharNgrams),
    totalSentenceChars,
  };
}

function compareTwoPrepared(
  repA: PreprocessedReport,
  repB: PreprocessedReport,
  minPercentThreshold: number,
  sentenceMatchThreshold: number,
  meta: { sourceType: 'internal' | 'archive'; archiveLabel?: string; idPrefix: string }
): SimilarityAlert | null {
  if (repA.docWordTrigrams.size === 0 || repB.docWordTrigrams.size === 0) return null;

  const wordCosine = computeCosineSimilarity(
    repA.docWordTrigrams,
    repA.docWordNorm,
    repB.docWordTrigrams,
    repB.docWordNorm
  );
  const charCosine = computeCosineSimilarity(
    repA.docCharNgrams,
    repA.docCharNorm,
    repB.docCharNgrams,
    repB.docCharNorm
  );

  if (wordCosine < 0.08 && charCosine < 0.14) return null;

  const docSetA = new Set(repA.docWordTrigrams.keys());
  const docSetB = new Set(repB.docWordTrigrams.keys());
  const docJaccard = computeSetJaccard(docSetA, docSetB).score;

  const overlappingPairs: OverlapSentencePair[] = [];
  let matchedCharsA = 0;
  const usedTargetIdx = new Set<number>();

  for (const sentA of repA.sentences) {
    let bestIdx = -1;
    let bestScore = 0;
    let bestShared: string[] = [];

    for (let k = 0; k < repB.sentences.length; k += 1) {
      if (usedTargetIdx.has(k)) continue;
      const sentB = repB.sentences[k];
      const lenRatio =
        Math.min(sentA.charLen, sentB.charLen) / Math.max(sentA.charLen, sentB.charLen, 1);
      if (lenRatio < 0.4) continue;

      const { score, shared } = computeSetJaccard(sentA.grams, sentB.grams);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = k;
        bestShared = shared;
      }
    }

    if (bestIdx !== -1 && bestScore >= sentenceMatchThreshold) {
      usedTargetIdx.add(bestIdx);
      matchedCharsA += sentA.charLen;
      overlappingPairs.push({
        sourceSentence: sentA.raw,
        targetSentence: repB.sentences[bestIdx].raw,
        jaccardScore: Number(bestScore.toFixed(2)),
        sharedGrams: bestShared,
      });
    }
  }

  const minTotalChars = Math.max(Math.min(repA.totalSentenceChars, repB.totalSentenceChars), 1);
  const matchedCoverage = Math.min(1, matchedCharsA / minTotalChars);

  const combinedScore = Math.max(
    wordCosine,
    docJaccard,
    matchedCoverage * 0.95,
    overlappingPairs.length >= 2 ? (wordCosine + matchedCoverage) / 2 : 0
  );
  const similarityPercent = Math.min(100, Math.round(combinedScore * 100));

  if (similarityPercent >= minPercentThreshold || overlappingPairs.length >= 2) {
    const effectivePercent = Math.max(
      similarityPercent,
      overlappingPairs.length >= 2 ? Math.round(matchedCoverage * 100) : 0
    );
    if (effectivePercent >= minPercentThreshold) {
      return {
        id: `${meta.idPrefix}-${repA.anonId}-${repB.anonId}`,
        studentAAnonId: repA.anonId,
        studentBAnonId: repB.anonId,
        similarityPercent: effectivePercent,
        cosineScore: Number(wordCosine.toFixed(3)),
        jaccardScore: Number(docJaccard.toFixed(3)),
        matchedCoverage: Number(matchedCoverage.toFixed(3)),
        overlappingPairs: overlappingPairs.sort((a, b) => b.jaccardScore - a.jaccardScore),
        severity: effectivePercent >= 50 ? 'high' : 'medium',
        sourceType: meta.sourceType,
        archiveLabel: meta.archiveLabel,
      };
    }
  }

  return null;
}

/**
 * 전체 보고서 간 100% 로컬 문장 3-gram 유사도 매트릭스 산출 +
 * 선택적 타 반/과년도 익명 아카이브(archiveEntries) 교차 대조 지원
 */
export function analyzeInternalSimilarity(
  reports: StudentReportDoc[],
  options?: {
    minPercentThreshold?: number;
    sentenceMatchThreshold?: number;
    archiveEntries?: ArchiveReportEntry[];
  }
): SimilarityAlert[] {
  const minPercentThreshold = options?.minPercentThreshold ?? 25;
  const sentenceMatchThreshold = options?.sentenceMatchThreshold ?? 0.45;
  const archiveEntries = options?.archiveEntries ?? [];

  if (reports.length === 0) return [];

  const prepared = reports.map((r) => preprocessText(r.anonId, r.redactedText));
  const alerts: SimilarityAlert[] = [];

  // 1) 현재 학급 내 보고서 간 교차 비교 (동일 모둠원끼리는 제외)
  for (let i = 0; i < prepared.length; i += 1) {
    for (let j = i + 1; j < prepared.length; j += 1) {
      const parentA = reports[i].groupParentId;
      const parentB = reports[j].groupParentId;
      if (parentA && parentB && parentA === parentB) continue;

      const alert = compareTwoPrepared(
        prepared[i],
        prepared[j],
        minPercentThreshold,
        sentenceMatchThreshold,
        { sourceType: 'internal', idPrefix: 'sim' }
      );
      if (alert) alerts.push(alert);
    }
  }

  // 2) 타 반/과년도 익명 아카이브 대조
  if (archiveEntries.length > 0) {
    const preparedArchive = archiveEntries.map((entry) => ({
      entry,
      prep: preprocessText(`[${entry.archiveLabel}] ${entry.anonId}`, entry.redactedText),
    }));

    for (const repA of prepared) {
      for (const { entry, prep: repArc } of preparedArchive) {
        const alert = compareTwoPrepared(
          repA,
          repArc,
          minPercentThreshold,
          sentenceMatchThreshold,
          {
            sourceType: 'archive',
            archiveLabel: entry.archiveLabel,
            idPrefix: `arc-${entry.archiveId}`,
          }
        );
        if (alert) alerts.push(alert);
      }
    }
  }

  return alerts.sort((a, b) => b.similarityPercent - a.similarityPercent);
}

/**
 * 특정 학생의 최고 내부/아카이브 유사도(%) 및 관련 알림 목록 반환
 */
export function getStudentSimilaritySummary(
  anonId: string,
  alerts: SimilarityAlert[]
): { maxPercent: number; relatedAlerts: SimilarityAlert[] } {
  const relatedAlerts = alerts
    .filter((a) => a.studentAAnonId === anonId || a.studentBAnonId === anonId)
    .sort((a, b) => b.similarityPercent - a.similarityPercent);

  return {
    maxPercent: relatedAlerts.length > 0 ? relatedAlerts[0].similarityPercent : 0,
    relatedAlerts,
  };
}

/**
 * 교사 우선 확인 큐 정렬:
 * 1순위: 내부/아카이브 유사도 ≥ 50% (높은 순)
 * 2순위: 유사도 25~49% 또는 문체 급변/전문어 밀도 주의 신호
 * 3순위: 익명 번호 순 (학생 01, 학생 02, ...)
 */
export function sortReportsForPriorityQueue(
  reports: StudentReportDoc[],
  alerts: SimilarityAlert[]
): StudentReportDoc[] {
  const maxSimMap = new Map<string, number>();
  for (const r of reports) {
    maxSimMap.set(r.anonId, getStudentSimilaritySummary(r.anonId, alerts).maxPercent);
  }

  return [...reports].sort((a, b) => {
    const simA = maxSimMap.get(a.anonId) ?? 0;
    const simB = maxSimMap.get(b.anonId) ?? 0;

    const prioA = simA >= 50 ? 3 : simA >= 25 || a.styleMetrics.styleShiftFlag ? 2 : 1;
    const prioB = simB >= 50 ? 3 : simB >= 25 || b.styleMetrics.styleShiftFlag ? 2 : 1;

    if (prioA !== prioB) return prioB - prioA;
    if (simA !== simB) return simB - simA;
    if (a.styleMetrics.styleShiftScore !== b.styleMetrics.styleShiftScore) {
      return b.styleMetrics.styleShiftScore - a.styleMetrics.styleShiftScore;
    }
    return a.anonId.localeCompare(b.anonId, 'ko', { numeric: true });
  });
}
