import { z } from 'zod';
import type {
  ArchiveReportEntry,
  LocalStudentIdentity,
  SessionCheckpoint,
} from '../../types/authProbe';

const TRANSFER_FORMAT_VERSION = 2;

const TransferBundleSchema = z.object({
  format: z.literal('authprobe-session'),
  version: z.number().int().min(1),
  exportedAt: z.string(),
  includesRealNames: z.boolean(),
  session: z.object({
    id: z.string(),
    name: z.string(),
    updatedAt: z.number(),
    config: z.any(),
    identities: z.record(z.any()),
    reports: z.array(z.any()),
    similarityAlerts: z.array(z.any()),
    archiveEntries: z.array(z.any()).optional().default([]),
    stage1Signals: z.record(z.any()).optional().default({}),
    probeCards: z.record(z.any()).optional().default({}),
    gradingRecords: z.record(z.any()).optional().default({}),
    feedbackDrafts: z.record(z.any()).optional().default({}),
  }),
});

const ArchiveBundleSchema = z.object({
  format: z.literal('authprobe-archive'),
  version: z.number().int().min(1),
  archiveLabel: z.string().min(1),
  exportedAt: z.string(),
  entries: z.array(
    z.object({
      archiveId: z.string(),
      archiveLabel: z.string(),
      anonId: z.string(),
      redactedText: z.string(),
    })
  ),
});

/**
 * PC ↔ 태블릿 기기 간 이동용 .authprobe.json 직렬화
 * includeRealNames === false 시 실명·학번·원본 파일명을 제거한 익명 이관 파일로 내보냅니다.
 */
export function serializeSessionTransfer(
  session: SessionCheckpoint,
  includeRealNames: boolean
): string {
  const sanitizedIdentities: Record<string, LocalStudentIdentity> = {};
  for (const [anonId, id] of Object.entries(session.identities)) {
    sanitizedIdentities[anonId] = includeRealNames
      ? id
      : {
          anonId: id.anonId,
          studentNumber: '',
          studentName: `${id.anonId} (익명 이관)`,
          originalFileName: `${id.anonId}.${id.fileType}`,
          fileType: id.fileType,
        };
  }

  const sanitizedReports = includeRealNames
    ? session.reports
    : session.reports.map((r) => ({
        ...r,
        extractedRawText: r.redactedText,
      }));

  return JSON.stringify(
    {
      format: 'authprobe-session',
      version: TRANSFER_FORMAT_VERSION,
      exportedAt: new Date().toISOString(),
      includesRealNames: includeRealNames,
      session: {
        ...session,
        identities: sanitizedIdentities,
        reports: sanitizedReports,
      },
    },
    null,
    2
  );
}

export function parseSessionTransferJson(rawJson: string): {
  session: SessionCheckpoint;
  includesRealNames: boolean;
} {
  const parsed = TransferBundleSchema.parse(JSON.parse(rawJson));
  return {
    session: parsed.session as SessionCheckpoint,
    includesRealNames: parsed.includesRealNames,
  };
}

export function downloadSessionTransferFile(
  session: SessionCheckpoint,
  includeRealNames: boolean
): string {
  const json = serializeSessionTransfer(session, includeRealNames);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const safeName = `${session.name || session.config.assignmentTitle}_${
    includeRealNames ? '실명포함' : '익명전용'
  }`
    .replace(/[^\w가-힣-]+/g, '_')
    .slice(0, 50);
  const fileName = `${safeName}.authprobe.json`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}

/**
 * 타 반/과년도 비교용 100% Zero-PII 익명 보고서 아카이브(.authprobe-archive.json) 직렬화
 */
export function serializeAnonymousArchive(
  session: SessionCheckpoint,
  archiveLabel: string
): string {
  const archiveId = `arc-${Date.now()}`;
  const entries: ArchiveReportEntry[] = session.reports.map((r) => ({
    archiveId,
    archiveLabel,
    anonId: r.anonId,
    redactedText: r.redactedText,
  }));

  return JSON.stringify(
    {
      format: 'authprobe-archive',
      version: 1,
      archiveLabel,
      exportedAt: new Date().toISOString(),
      entries,
    },
    null,
    2
  );
}

export function parseAnonymousArchiveJson(rawJson: string): {
  archiveLabel: string;
  entries: ArchiveReportEntry[];
} {
  const parsed = ArchiveBundleSchema.parse(JSON.parse(rawJson));
  return {
    archiveLabel: parsed.archiveLabel,
    entries: parsed.entries,
  };
}

export function downloadAnonymousArchiveFile(
  session: SessionCheckpoint,
  archiveLabel: string
): string {
  const json = serializeAnonymousArchive(session, archiveLabel);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const safeName = archiveLabel.replace(/[^\w가-힣-]+/g, '_').slice(0, 50);
  const fileName = `${safeName}.authprobe-archive.json`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}
