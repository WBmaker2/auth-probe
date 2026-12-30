import { extractTextFromPdfBuffer } from './pdfTextExtractor';
import { extractTextFromDocxBuffer, extractTextFromHwpxBuffer } from './hwpxTextExtractor';
import {
  computeLocalStyleMetrics,
  detectFileType,
  parseIdentityFromFileName,
  redactReportText,
} from './reportAnonymizer';
import type { LocalStudentIdentity, StudentReportDoc } from '../../types/authProbe';

export interface ParsedUploadedReport {
  identity: LocalStudentIdentity;
  report: StudentReportDoc;
}

/**
 * 업로드된 File(PDF/HWPX/DOCX/TXT)을 브라우저 로컬에서 파싱하고
 * 실명 분리(LocalStudentIdentity) + Zero-PII 마스킹 + 로컬 문체 지표를 생성합니다.
 */
export async function parseAndAnonymizeFile(
  file: File,
  index: number
): Promise<ParsedUploadedReport> {
  const fileType = detectFileType(file.name);
  let rawText = '';
  let parseWarning: string | undefined;

  if (fileType === 'pdf') {
    const buffer = await file.arrayBuffer();
    const res = await extractTextFromPdfBuffer(buffer);
    rawText = res.text;
    parseWarning = res.warning;
  } else if (fileType === 'hwpx') {
    const buffer = await file.arrayBuffer();
    const res = await extractTextFromHwpxBuffer(buffer);
    rawText = res.text;
    parseWarning = res.warning;
  } else if (fileType === 'docx') {
    const buffer = await file.arrayBuffer();
    const res = await extractTextFromDocxBuffer(buffer);
    rawText = res.text;
    parseWarning = res.warning;
  } else {
    rawText = (await file.text()).trim();
    if (rawText.length < 30) {
      parseWarning = '텍스트 분량이 30자 미만으로 매우 짧습니다.';
    }
  }

  const identity = parseIdentityFromFileName(file.name, index);
  const redaction = redactReportText(rawText, identity);

  // 표지에서 실명/학번이 더 정확히 발견된 경우 로컬 맵만 보강 (API 전송 안 함)
  if (redaction.detectedName && identity.studentName.includes('미기재')) {
    identity.studentName = redaction.detectedName;
  }
  if (redaction.detectedNumber && !identity.studentNumber) {
    identity.studentNumber = redaction.detectedNumber;
  }

  const styleMetrics = computeLocalStyleMetrics(redaction.redactedText);
  const wordCount = redaction.redactedText.split(/\s+/).filter(Boolean).length;

  const report: StudentReportDoc = {
    id: `rep-${Date.now()}-${index}`,
    anonId: identity.anonId,
    extractedRawText: rawText,
    redactedText: redaction.redactedText,
    redactionCount: redaction.redactionCount,
    redactedItemsSummary: redaction.redactedItemsSummary,
    styleMetrics,
    wordCount,
    uploadedAt: Date.now(),
    parseWarning,
  };

  return { identity, report };
}
