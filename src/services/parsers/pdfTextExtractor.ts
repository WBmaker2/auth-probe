import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

let workerConfigured = false;

function ensurePdfWorker(): void {
  if (!workerConfigured && typeof window !== 'undefined') {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    workerConfigured = true;
  }
}

export interface PdfExtractResult {
  text: string;
  pageCount: number;
  warning?: string;
}

/**
 * pdfjs-dist를 이용해 브라우저 로컬에서만 PDF 본문 텍스트를 추출합니다.
 * 원본 PDF 파일이나 표지 개인정보는 외부 서버로 전송되지 않습니다.
 */
export async function extractTextFromPdfBuffer(buffer: ArrayBuffer): Promise<PdfExtractResult> {
  ensurePdfWorker();
  const data = new Uint8Array(buffer);
  const loadingTask = pdfjsLib.getDocument({ data });
  const pdf = await loadingTask.promise;

  const pageTexts: string[] = [];
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const str = item.str;
      const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;

      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) {
          lines.push(currentLine.trim());
        }
        currentLine = str;
      } else {
        currentLine = currentLine
          ? `${currentLine}${str.startsWith(' ') || currentLine.endsWith(' ') ? '' : ' '}${str}`
          : str;
      }
      lastY = y;
    }

    if (currentLine.trim()) {
      lines.push(currentLine.trim());
    }

    pageTexts.push(lines.join('\n'));
  }

  const fullText = pageTexts
    .join('\n\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const warning =
    fullText.length < 40
      ? '추출된 텍스트가 매우 적습니다. 이미지 스캔본 PDF일 가능성이 있으므로 텍스트 PDF 또는 HWPX 제출을 권장합니다.'
      : undefined;

  return {
    text: fullText,
    pageCount: pdf.numPages,
    warning,
  };
}
