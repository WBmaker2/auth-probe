import type { ArchiveReportEntry, SimilarityAlert, StudentReportDoc } from '../../types/authProbe';
import { analyzeInternalSimilarity } from './internalSimilarity';
import type { SimilarityWorkerRequest, SimilarityWorkerResponse } from './similarityWorker';

let workerInstance: Worker | null = null;
let requestCounter = 0;

/**
 * 150~300건 대용량 보고서 비교 시 메인 UI 스레드가 멈추지 않도록
 * Web Worker에서 비동기로 3-gram 유사도를 연산합니다.
 * (Worker 미지원 환경/Vitest에서는 자동으로 동기 폴백)
 */
export function runSimilarityAnalysisAsync(
  reports: StudentReportDoc[],
  archiveEntries: ArchiveReportEntry[] = []
): Promise<SimilarityAlert[]> {
  if (reports.length === 0) return Promise.resolve([]);

  // 소규모(15건 이하) 또는 Worker 미지원 환경에서는 즉시 실행
  if (typeof Worker === 'undefined' || (reports.length <= 15 && archiveEntries.length === 0)) {
    return Promise.resolve(analyzeInternalSimilarity(reports, { archiveEntries }));
  }

  return new Promise((resolve) => {
    try {
      if (!workerInstance) {
        workerInstance = new Worker(new URL('./similarityWorker.ts', import.meta.url), {
          type: 'module',
        });
      }

      requestCounter += 1;
      const myReqId = requestCounter;

      const handleMessage = (event: MessageEvent<SimilarityWorkerResponse>) => {
        if (event.data.requestId !== myReqId) return;
        workerInstance?.removeEventListener('message', handleMessage);
        workerInstance?.removeEventListener('error', handleError);
        resolve(event.data.alerts);
      };

      const handleError = () => {
        workerInstance?.removeEventListener('message', handleMessage);
        workerInstance?.removeEventListener('error', handleError);
        workerInstance?.terminate();
        workerInstance = null;
        resolve(analyzeInternalSimilarity(reports, { archiveEntries }));
      };

      workerInstance.addEventListener('message', handleMessage);
      workerInstance.addEventListener('error', handleError);

      const payload: SimilarityWorkerRequest = {
        requestId: myReqId,
        reports,
        archiveEntries,
      };
      workerInstance.postMessage(payload);
    } catch {
      resolve(analyzeInternalSimilarity(reports, { archiveEntries }));
    }
  });
}
