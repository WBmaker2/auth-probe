import JSZip from 'jszip';

export interface HwpxExtractResult {
  text: string;
  sectionCount: number;
  warning?: string;
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)));
}

function extractParagraphsFromXml(xml: string): string[] {
  // DOMParser 사용 가능 시 정확한 OWPML 트리 순회
  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, 'application/xml');
    const parseError = doc.getElementsByTagName('parsererror');
    if (parseError.length === 0) {
      const paragraphs: string[] = [];
      const pNodes = Array.from(doc.getElementsByTagName('*')).filter(
        (el) => el.localName === 'p'
      );

      for (const p of pNodes) {
        const textChunks: string[] = [];
        const descendants = Array.from(p.getElementsByTagName('*'));
        for (const node of descendants) {
          if (node.localName === 't' && node.textContent) {
            textChunks.push(node.textContent);
          } else if (node.localName === 'tab') {
            textChunks.push(' ');
          } else if (node.localName === 'lineBreak') {
            textChunks.push('\n');
          }
        }
        const line = textChunks.join('').replace(/[ \t]+/g, ' ').trim();
        if (line) {
          paragraphs.push(line);
        }
      }

      if (paragraphs.length > 0) {
        return paragraphs;
      }
    }
  }

  // Fallback 정규식 파싱 (테스트/비브라우저 환경 호환)
  const paragraphs: string[] = [];
  const pMatches = xml.match(/<(?:[a-zA-Z0-9_-]+:)?p\b[\s\S]*?<\/(?:[a-zA-Z0-9_-]+:)?p>/g) ?? [];
  for (const pBlock of pMatches) {
    const tMatches = pBlock.match(/<(?:[a-zA-Z0-9_-]+:)?t\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?t>/g) ?? [];
    const joined = tMatches
      .map((tag) => tag.replace(/<[^>]+>/g, ''))
      .map(decodeXmlEntities)
      .join('')
      .replace(/[ \t]+/g, ' ')
      .trim();
    if (joined) {
      paragraphs.push(joined);
    }
  }
  return paragraphs;
}

/**
 * JSZip을 사용해 .hwpx(KS X 6101 OWPML) 내부 Contents/section*.xml의 본문과 표 텍스트를 추출합니다.
 */
export async function extractTextFromHwpxBuffer(buffer: ArrayBuffer): Promise<HwpxExtractResult> {
  const zip = await JSZip.loadAsync(buffer);
  const sectionPaths = Object.keys(zip.files)
    .filter((name) => /^Contents\/section\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = Number(a.match(/section(\d+)\.xml/i)?.[1] ?? 0);
      const numB = Number(b.match(/section(\d+)\.xml/i)?.[1] ?? 0);
      return numA - numB;
    });

  if (sectionPaths.length === 0) {
    return {
      text: '',
      sectionCount: 0,
      warning: 'HWPX 내부에서 본문 섹션(Contents/section*.xml)을 찾지 못했습니다.',
    };
  }

  const allParagraphs: string[] = [];
  for (const path of sectionPaths) {
    const xml = await zip.files[path].async('string');
    allParagraphs.push(...extractParagraphsFromXml(xml));
  }

  const text = allParagraphs.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const warning =
    text.length < 30 ? '추출된 본문이 매우 짧습니다. 문서 내용을 확인해 주세요.' : undefined;

  return {
    text,
    sectionCount: sectionPaths.length,
    warning,
  };
}

/**
 * .docx (Word) 파일 로컬 텍스트 추출 보조 함수
 */
export async function extractTextFromDocxBuffer(buffer: ArrayBuffer): Promise<HwpxExtractResult> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.files['word/document.xml'];
  if (!docFile) {
    return {
      text: '',
      sectionCount: 0,
      warning: 'DOCX 내부에서 word/document.xml을 찾지 못했습니다.',
    };
  }
  const xml = await docFile.async('string');
  const paragraphs = extractParagraphsFromXml(xml);
  const text = paragraphs.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return {
    text,
    sectionCount: 1,
    warning: text.length < 30 ? '추출된 본문이 매우 짧습니다.' : undefined,
  };
}
