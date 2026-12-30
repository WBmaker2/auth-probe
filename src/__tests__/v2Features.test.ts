import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { buildSampleDataset } from '../data/sampleReports';
import { SUBJECT_PRESET_LIST, getSubjectPreset } from '../data/subjectPresets';
import { analyzeInternalSimilarity } from '../services/analyzer/internalSimilarity';
import { buildIndividualNoticeHwpxBytes } from '../services/export/individualNoticeHwpxBuilder';
import { HWPX_MIMETYPE } from '../services/export/templates/containerXml';
import { buildLocalFallbackFeedbackDraft } from '../services/gemini/feedbackDraftGenerator';
import {
  parseIdentityFromFileName,
  redactReportText,
  scanResidualPiiRisks,
} from '../services/parsers/reportAnonymizer';
import {
  parseAnonymousArchiveJson,
  parseSessionTransferJson,
  serializeAnonymousArchive,
  serializeSessionTransfer,
} from '../services/storage/sessionTransfer';
import type { SessionCheckpoint } from '../types/authProbe';

describe('AuthProbe v2.0 확장 기능 통합 단위 테스트', () => {
  it('교사 지정 추가 비식별어(동아리명·지역명 등)가 Zero-PII 본문에서 완전히 제거된다', () => {
    const id = parseIdentityFromFileName('10215_정우진_탐구.pdf', 0);
    const raw =
      '학번: 10215 성명: 정우진\n분당구 소재 청솔과학동아리 활동 중 박선생님과 실험을 진행했다.';
    const res = redactReportText(raw, id, ['청솔과학동아리', '분당구', '박선생님']);

    expect(res.redactedText).not.toContain('정우진');
    expect(res.redactedText).not.toContain('청솔과학동아리');
    expect(res.redactedText).not.toContain('분당구');
    expect(res.redactedText).not.toContain('박선생님');
    expect(res.redactedText).toContain('[지정비식별]');
  });

  it('PC↔태블릿 이관 파일(.authprobe.json) 익명 내보내기 시 실명·학번이 100% 제거되고 복원된다', () => {
    const demo = buildSampleDataset();
    const session: SessionCheckpoint = {
      id: 'session-test-1',
      name: '1학년 2반 통합과학',
      updatedAt: Date.now(),
      config: demo.config,
      identities: demo.identities,
      reports: demo.reports.slice(0, 3),
      similarityAlerts: [],
      archiveEntries: [],
      stage1Signals: {},
      probeCards: demo.demoCards,
      gradingRecords: {},
      feedbackDrafts: {},
    };

    const anonJson = serializeSessionTransfer(session, false);
    expect(anonJson).not.toContain('김도윤');
    expect(anonJson).not.toContain('10201');

    const parsed = parseSessionTransferJson(anonJson);
    expect(parsed.includesRealNames).toBe(false);
    expect(parsed.session.reports).toHaveLength(3);
    expect(parsed.session.name).toBe('1학년 2반 통합과학');
  });

  it('타 반/과년도 익명 비교 아카이브(.authprobe-archive.json) 교차 유사도를 정확히 검출한다', () => {
    const demo = buildSampleDataset();
    const archiveSession: SessionCheckpoint = {
      id: 'prev-year',
      name: '2025 1학년 5반',
      updatedAt: Date.now(),
      config: demo.config,
      identities: demo.identities,
      reports: [demo.reports[2]], // 학생 03 PLA 보고서
      similarityAlerts: [],
      archiveEntries: [],
      stage1Signals: {},
      probeCards: {},
      gradingRecords: {},
      feedbackDrafts: {},
    };

    const archiveJson = serializeAnonymousArchive(archiveSession, '2025 1학년 5반');
    expect(archiveJson).not.toContain('박준호'); // 아카이브는 Zero-PII
    const parsedArchive = parseAnonymousArchiveJson(archiveJson);

    // 현재 반에는 학생 07만 올려도 과거 반(학생 03)과 교차 검출되어야 함
    const alerts = analyzeInternalSimilarity([demo.reports[6]], {
      archiveEntries: parsedArchive.entries,
    });
    expect(alerts.length).toBeGreaterThanOrEqual(1);
    expect(alerts[0].sourceType).toBe('archive');
    expect(alerts[0].archiveLabel).toBe('2025 1학년 5반');
    expect(alerts[0].similarityPercent).toBeGreaterThanOrEqual(60);
  });

  it('교과 5대 프리셋 및 비낙인 세특·성장 피드백 로컬 초안 생성이 정상 동작한다', () => {
    expect(SUBJECT_PRESET_LIST).toHaveLength(5);
    expect(getSubjectPreset('cs-coding').label).toContain('정보');

    const demo = buildSampleDataset();
    const draft = buildLocalFallbackFeedbackDraft(
      demo.config,
      demo.demoCards['학생 01'],
      {
        anonId: '학생 01',
        scores: { Q1: '상', Q2: '상', Q3: '중' },
        finalVerdict: '이해 확인',
        teacherNote: '바이오차 기공 원리를 쉽게 비유함',
        completed: true,
        updatedAt: Date.now(),
      }
    );

    expect(draft.studentFeedback.length).toBeGreaterThan(20);
    expect(draft.neisDraft).toContain('바이오차 기공 원리를 쉽게 비유함');
    expect(draft.neisDraft).not.toMatch(/AI\s*대필|표절|부정행위/);
  });

  it('개별 학생 구두 확인서 .hwpx가 mimetype STORE 최우선 규격과 유효한 OWPML XML을 만족한다', async () => {
    const demo = buildSampleDataset();
    const bytes = await buildIndividualNoticeHwpxBytes({
      config: demo.config,
      identity: demo.identities['학생 01'],
      report: demo.reports[0],
      probeCard: demo.demoCards['학생 01'],
      gradingRecord: {
        anonId: '학생 01',
        scores: { Q1: '상', Q2: '상', Q3: '상' },
        finalVerdict: '이해 확인',
        teacherNote: '흡광도 <64% & 열분해> 원리를 명쾌하게 답변함',
        completed: true,
        updatedAt: Date.now(),
      },
      includeRealNames: true,
    });

    // ZIP 첫 엔트리 mimetype STORE(0) 검증
    const compressionMethod = bytes[8] | (bytes[9] << 8);
    expect(compressionMethod).toBe(0);
    const fnLen = bytes[26] | (bytes[27] << 8);
    const extraLen = bytes[28] | (bytes[29] << 8);
    expect(new TextDecoder().decode(bytes.slice(30, 30 + fnLen))).toBe('mimetype');
    expect(
      new TextDecoder().decode(
        bytes.slice(30 + fnLen + extraLen, 30 + fnLen + extraLen + HWPX_MIMETYPE.length)
      )
    ).toBe(HWPX_MIMETYPE);

    const zip = await JSZip.loadAsync(bytes);
    const sectionXml = await zip.files['Contents/section0.xml'].async('string');
    const doc = new DOMParser().parseFromString(sectionXml, 'application/xml');
    expect(doc.getElementsByTagName('parsererror').length).toBe(0);
    expect(sectionXml).toContain('학생 확인 서명');
    expect(sectionXml).toContain('&lt;64% &amp; 열분해&gt;');
  });

  it('전송 전 Zero-PII 전수 검사기(scanResidualPiiRisks)가 안전한 본문은 0건, 잔존 실명·연락처는 즉시 탐지한다', () => {
    const demo = buildSampleDataset();
    // 정상 익명화된 샘플 10건은 잔존 PII 0건
    expect(scanResidualPiiRisks(demo.reports, demo.identities)).toHaveLength(0);

    // 실명/이메일이 강제로 주입된 경우 즉시 탐지
    const riskyFindings = scanResidualPiiRisks(
      [
        {
          anonId: '학생 01',
          redactedText: '김도윤 학생의 연락처는 010-1234-5678, test@school.kr 입니다.',
        },
      ],
      demo.identities
    );
    expect(riskyFindings.length).toBeGreaterThanOrEqual(3);
  });
});
