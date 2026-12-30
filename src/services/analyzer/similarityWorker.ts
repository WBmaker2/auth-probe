import type { ArchiveReportEntry, SimilarityAlert, StudentReportDoc } from '../../types/authProbe';
import { analyzeInternalSimilarity } from './internalSimilarity';

export interface SimilarityWorkerRequest {
  requestId: number;
  reports: StudentReportDoc[];
  archiveEntries: ArchiveReportEntry[];
}

export interface SimilarityWorkerResponse {
  requestId: number;
  alerts: SimilarityAlert[];
}

self.onmessage = (event: MessageEvent<SimilarityWorkerRequest>) => {
  const { requestId, reports, archiveEntries } = event.data;
  const alerts = analyzeInternalSimilarity(reports, { archiveEntries });
  const response: SimilarityWorkerResponse = { requestId, alerts };
  self.postMessage(response);
};
