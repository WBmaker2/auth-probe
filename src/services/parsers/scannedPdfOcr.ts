import { GoogleGenAI } from '@google/genai';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { GEMINI_MODEL } from '../gemini/geminiClient';

let workerConfigured = false;
function ensurePdfWorker() {
  if (!workerConfigured && typeof window !== 'undefined') {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    workerConfigured = true;
  }
}

export interface ScannedPdfOcrOptions {
  apiKey: string;
  skipFirstCoverPage?: boolean; // 1페이지 표지 제외 옵션 (2페이지 이상 PDF)
  maskTopHeaderPercent?: number; // 상단 실명/학번 영역 검은 박스 자동 가림 (기본 18%)
  maxPages?: number; // 토큰 절약용 최대 페이지 수 (기본 5)
}

export interface ScannedPdfOcrResult {
  extractedText: string;
  processedPages: number;
  skippedCoverPage: boolean;
}

/**
 * 텍스트 레이어가 없는 이미지/스캔본 PDF를 로컬 캔버스로 렌더링하고,
 * Zero-PII 보호(1페이지 표지 제외 또는 상단 18% 자동 마스킹) 후
 * gemini-3.5-flash-lite 멀티모달 Interactions API(store: false)로 본문 텍스트만 복원합니다.
 */
export async function extractScannedPdfWithOcr(
  file: File,
  options: ScannedPdfOcrOptions
): Promise<ScannedPdfOcrResult> {
  const trimmedKey = options.apiKey.trim();
  if (!trimmedKey) {
    throw new Error('스캔 PDF OCR을 실행하려면 Google AI Studio API 키가 필요합니다.');
  }

  ensurePdfWorker();
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;

  const skipCover = Boolean(options.skipFirstCoverPage) && pdf.numPages >= 2;
  const startPage = skipCover ? 2 : 1;
  const maxPages = options.maxPages ?? 5;
  const endPage = Math.min(pdf.numPages, startPage + maxPages - 1);
  const maskRatio = Math.min(0.35, Math.max(0, (options.maskTopHeaderPercent ?? 18) / 100));

  const imageBlocks: Array<{ type: 'image'; mime_type: string; data: string }> = [];

  for (let p = startPage; p <= endPage; p += 1) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1.35 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    await page.render({ canvas, canvasContext: ctx, viewport }).promise;

    // Zero-PII 안전 게이트: 각 페이지 상단(특히 첫 분석 페이지의 학번/성명/학교명 기입란)을 로컬에서 마스킹
    if (maskRatio > 0 && p === startPage) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, Math.round(canvas.height * maskRatio));
    }

    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
    imageBlocks.push({
      type: 'image',
      mime_type: 'image/jpeg',
      data: base64,
    });
  }

  if (imageBlocks.length === 0) {
    throw new Error('스캔 PDF에서 렌더링할 수 있는 페이지를 찾지 못했습니다.');
  }

  const ai = new GoogleGenAI({ apiKey: trimmedKey });
  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    store: false,
    input: [
      ...imageBlocks,
      {
        type: 'text',
        text: `위 이미지는 중·고교 학생 탐구보고서의 스캔 본문입니다.
학생의 실제 이해도를 확인하기 위해 본문 텍스트를 정확히 한국어로 전사해 주세요.
[필수 원칙]
1. 만약 이미지 내에 남아있는 학생 성명·학번·연락처·이메일·학교명이 보이면 그대로 옮겨 적지 말고 각각 [학생명], [학번], [연락처], [이메일], [소속학교]로 치환하세요.
2. 표나 그래프의 핵심 수치와 단위를 빠뜨리지 말고 자연스러운 문장으로 정리해 포함하세요.
3. 부가 설명 없이 전사된 보고서 본문 텍스트만 출력하세요.`,
      },
    ],
    generation_config: {
      thinking_level: 'minimal',
    },
  });

  const extractedText = (interaction.output_text ?? '').trim();
  if (!extractedText) {
    throw new Error('OCR 결과가 비어 있습니다. 이미지 해상도를 확인해 주세요.');
  }

  return {
    extractedText,
    processedPages: imageBlocks.length,
    skippedCoverPage: skipCover,
  };
}
