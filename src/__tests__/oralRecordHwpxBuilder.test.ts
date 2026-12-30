import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { buildSampleDataset } from '../data/sampleReports';
import { OralProbeCardPayloadSchema } from '../schemas/authProbeSchemas';
import { analyzeInternalSimilarity } from '../services/analyzer/internalSimilarity';
import { buildOralGradingCsv } from '../services/export/oralCsvExporter';
import { buildOralRecordHwpxBytes } from '../services/export/oralRecordHwpxBuilder';
import { HWPX_MIMETYPE } from '../services/export/templates/containerXml';
import { extractTextFromHwpxBuffer } from '../services/parsers/hwpxTextExtractor';

describe('oralRecordHwpxBuilder (.hwpx ZIP 규격 및 XML 유효성 테스트)', () => {
  it('mimetype을 무압축(STORE) 최우선 엔트리로 배치하고 모든 OWPML XML이 유효하며 라운드트립 추출이 된다', async () => {
    const demo = buildSampleDataset();
    const alerts = analyzeInternalSimilarity(demo.reports);

    // XML 특수문자(<, >, &, ", ')가 포함된 교사 메모로 이스케이프 검증
    const gradingRecords = {
      '학생 03': {
        anonId: '학생 03',
        scores: { Q1: '상' as const, Q2: '중' as const, Q3: '상' as const },
        finalVerdict: '이해 확인' as const,
        teacherNote: '온도 <58℃ & 습도 >60%> 조건을 "정확히" 설명함 (\'우수\')',
        completed: true,
        updatedAt: Date.now(),
      },
    };

    const bytes = await buildOralRecordHwpxBytes({
      config: demo.config,
      identities: demo.identities,
      reports: demo.reports.slice(0, 4),
      similarityAlerts: alerts,
      probeCards: demo.demoCards,
      gradingRecords,
      includeRealNames: true,
    });

    // 1) ZIP 바이너리 로컬 파일 헤더 최우선 엔트리 검사:
    // PK\x03\x04 (offset 0..3), compression method (offset 8..9 == 0x0000 STORE), filename == "mimetype"
    expect(bytes[0]).toBe(0x50); // P
    expect(bytes[1]).toBe(0x4b); // K
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);

    const compressionMethod = bytes[8] | (bytes[9] << 8);
    expect(compressionMethod).toBe(0); // 0 = STORE (무압축)

    const fileNameLen = bytes[26] | (bytes[27] << 8);
    const extraLen = bytes[28] | (bytes[29] << 8);
    const firstFileName = new TextDecoder().decode(bytes.slice(30, 30 + fileNameLen));
    expect(firstFileName).toBe('mimetype');

    const mimetypeStart = 30 + fileNameLen + extraLen;
    const mimetypeBytes = bytes.slice(mimetypeStart, mimetypeStart + HWPX_MIMETYPE.length);
    expect(new TextDecoder().decode(mimetypeBytes)).toBe(HWPX_MIMETYPE);

    // 2) JSZip 내부 필수 엔트리 및 XML DOMParser 파싱 무결성 검증
    const zip = await JSZip.loadAsync(bytes);
    const requiredPaths = [
      'mimetype',
      'version.xml',
      'META-INF/container.xml',
      'META-INF/manifest.xml',
      'Contents/content.hpf',
      'Contents/header.xml',
      'Contents/section0.xml',
    ];
    for (const path of requiredPaths) {
      expect(zip.files[path]).toBeDefined();
    }

    const parser = new DOMParser();
    for (const xmlPath of requiredPaths.filter((p) => p.endsWith('.xml') || p.endsWith('.hpf'))) {
      const xmlStr = await zip.files[xmlPath].async('string');
      const doc = parser.parseFromString(xmlStr, 'application/xml');
      expect(doc.getElementsByTagName('parsererror').length).toBe(0);
    }

    // 3) section0.xml 내 표(<hp:tbl>) 및 XML 이스케이프된 메모 확인
    const sectionXml = await zip.files['Contents/section0.xml'].async('string');
    expect(sectionXml).toContain('<hp:tbl');
    expect(sectionXml).toContain('&lt;58℃ &amp; 습도 &gt;60%&gt;');
    expect(sectionXml).toContain('박준호'); // 로컬 출력 시 실명 재결합 확인

    // 4) 라운드트립: hwpxTextExtractor로 생성된 .hwpx를 다시 읽었을 때 본문 정상 복원
    const extracted = await extractTextFromHwpxBuffer(bytes.buffer as ArrayBuffer);
    expect(extracted.sectionCount).toBe(1);
    expect(extracted.text).toContain('수행평가·탐구보고서 구두 확인 평가 기록지');
    expect(extracted.text).toContain('온도 <58℃ & 습도 >60%> 조건을 "정확히" 설명함');
  });

  it('CSV 출력기가 UTF-8 BOM 및 로컬 실명 재결합 열을 정확히 생성한다', () => {
    const demo = buildSampleDataset();
    const alerts = analyzeInternalSimilarity(demo.reports);
    const csv = buildOralGradingCsv({
      config: demo.config,
      identities: demo.identities,
      reports: demo.reports.slice(0, 3),
      similarityAlerts: alerts,
      gradingRecords: {
        '학생 03': {
          anonId: '학생 03',
          scores: { Q1: '상', Q2: '상', Q3: '중' },
          finalVerdict: '이해 확인',
          teacherNote: '자기 말로 명확히 답변함',
          completed: true,
          updatedAt: Date.now(),
        },
      },
      includeRealNames: true,
    });

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('익명코드,학번,성명,모둠/역할,내부 유사도(%)');
    expect(csv).toContain('학생 03,10203,박준호');
    expect(csv).toContain('이해 확인');
  });

  it('질문 3유형(Q1·Q2·Q3) Zod 스키마가 모든 샘플 카드 구조를 통과시킨다', () => {
    const demo = buildSampleDataset();
    for (const card of Object.values(demo.demoCards)) {
      const parsed = OralProbeCardPayloadSchema.parse(card);
      expect(parsed.questions.map((q) => q.id)).toEqual(['Q1', 'Q2', 'Q3']);
      expect(parsed.questions.map((q) => q.category)).toEqual(['concept', 'evidence', 'process']);
    }
  });
});
