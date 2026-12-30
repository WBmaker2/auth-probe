import { GoogleGenAI } from '@google/genai';
import type { SimilarityAlert, StudentReportDoc } from '../../types/authProbe';

export const EMBEDDING_MODEL = 'gemini-embedding-001';

export function computeVectorCosine(vecA: number[], vecB: number[]): number {
  const len = Math.min(vecA.length, vecB.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * 로컬 3-gram 어휘 유사도 알림과 임베딩 기반 의미 유사도를 결합합니다.
 * - 기존 어휘 유사도 쌍에는 `semanticPercent` 보강
 * - `어휘 < 30%` 이면서 `의미 유사도 >= 82%` 인 쌍은 "패러프레이징(문장 재구성) 의심"으로 신규 경보 생성
 */
export function mergeSemanticSimilarityAlerts(
  reports: StudentReportDoc[],
  lexicalAlerts: SimilarityAlert[],
  embeddingCache: Record<string, number[]>,
  options?: { paraphraseThresholdPercent?: number }
): SimilarityAlert[] {
  const paraphraseThreshold = options?.paraphraseThresholdPercent ?? 82;
  const mergedAlerts = lexicalAlerts.map((a) => ({ ...a }));

  const findPairAlert = (idA: string, idB: string) =>
    mergedAlerts.find(
      (a) =>
        a.sourceType !== 'archive' &&
        ((a.studentAAnonId === idA && a.studentBAnonId === idB) ||
          (a.studentAAnonId === idB && a.studentBAnonId === idA))
    );

  for (let i = 0; i < reports.length; i += 1) {
    const repA = reports[i];
    const vecA = embeddingCache[repA.anonId];
    if (!vecA || vecA.length === 0) continue;

    for (let j = i + 1; j < reports.length; j += 1) {
      const repB = reports[j];
      // 동일 모둠원 제외
      if (repA.groupParentId && repA.groupParentId === repB.groupParentId) continue;

      const vecB = embeddingCache[repB.anonId];
      if (!vecB || vecB.length === 0) continue;

      const cosine = Math.max(0, Math.min(1, computeVectorCosine(vecA, vecB)));
      const semanticPercent = Math.round(cosine * 100);

      const existing = findPairAlert(repA.anonId, repB.anonId);
      if (existing) {
        existing.semanticPercent = semanticPercent;
        if (existing.similarityPercent < 30 && semanticPercent >= paraphraseThreshold) {
          existing.isParaphraseSuspect = true;
        }
      } else if (semanticPercent >= paraphraseThreshold) {
        mergedAlerts.push({
          id: `sem-${repA.anonId}-${repB.anonId}`,
          studentAAnonId: repA.anonId,
          studentBAnonId: repB.anonId,
          similarityPercent: semanticPercent,
          semanticPercent,
          isParaphraseSuspect: true,
          cosineScore: Number(cosine.toFixed(3)),
          jaccardScore: 0,
          matchedCoverage: 0,
          overlappingPairs: [],
          severity: semanticPercent >= 88 ? 'high' : 'medium',
          sourceType: 'semantic',
        });
      }
    }
  }

  return mergedAlerts.sort((a, b) => {
    const scoreA = Math.max(a.similarityPercent, a.semanticPercent ?? 0);
    const scoreB = Math.max(b.similarityPercent, b.semanticPercent ?? 0);
    return scoreB - scoreA;
  });
}

/**
 * Zero-PII 익명 보고서 본문에 대해 `gemini-embedding-001` 벡터를 추출하고
 * 패러프레이징(말바꾸기) 의미 유사도 하이브리드 분석을 실행합니다.
 */
export async function runSemanticSimilarityWithGemini(
  apiKey: string,
  reports: StudentReportDoc[],
  lexicalAlerts: SimilarityAlert[],
  existingCache: Record<string, number[]> = {}
): Promise<{
  embeddingCache: Record<string, number[]>;
  alerts: SimilarityAlert[];
  newlyEmbeddedCount: number;
}> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('의미 유사도 분석을 실행하려면 Google AI Studio API 키가 필요합니다.');
  }

  const ai = new GoogleGenAI({ apiKey: trimmedKey });
  const nextCache: Record<string, number[]> = { ...existingCache };
  const missing = reports.filter(
    (r) => !nextCache[r.anonId] && r.redactedText.trim().length >= 30
  );

  // 10건 단위 배치 임베딩 추출 (속도 및 할당량 최적화)
  const BATCH_SIZE = 10;
  let newlyEmbeddedCount = 0;

  for (let i = 0; i < missing.length; i += BATCH_SIZE) {
    const slice = missing.slice(i, i + BATCH_SIZE);
    const contents = slice.map((r) => r.redactedText.slice(0, 4000));
    const response = await ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents,
    });

    const embeddings = response.embeddings ?? [];
    slice.forEach((rep, idx) => {
      const vals = embeddings[idx]?.values;
      if (vals && vals.length > 0) {
        nextCache[rep.anonId] = vals;
        newlyEmbeddedCount += 1;
      }
    });
  }

  const alerts = mergeSemanticSimilarityAlerts(reports, lexicalAlerts, nextCache);
  return {
    embeddingCache: nextCache,
    alerts,
    newlyEmbeddedCount,
  };
}
