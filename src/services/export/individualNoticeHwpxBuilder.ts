import type {
  AssignmentConfig,
  LocalStudentIdentity,
  OralGradingRecord,
  OralProbeCard,
  StudentFeedbackDraft,
  StudentReportDoc,
} from '../../types/authProbe';
import {
  HWPX_MIMETYPE,
  buildContainerXml,
  buildManifestXml,
  buildVersionXml,
} from './templates/containerXml';
import { buildContentHpf, escapeXml } from './templates/contentHpf';
import { buildHeaderXml } from './templates/headerXml';

export interface IndividualNoticeInput {
  config: AssignmentConfig;
  identity?: LocalStudentIdentity;
  report: StudentReportDoc;
  probeCard?: OralProbeCard;
  gradingRecord?: OralGradingRecord;
  feedbackDraft?: StudentFeedbackDraft;
  includeRealNames: boolean;
}

const CONTENT_WIDTH = 48190;

function buildIndividualSectionXml(input: IndividualNoticeInput): string {
  const { config, identity, report, probeCard, gradingRecord, feedbackDraft, includeRealNames } =
    input;
  let pid = 200;
  const nextId = () => {
    pid += 1;
    return pid;
  };

  const displayStudent =
    includeRealNames && identity
      ? `${identity.studentNumber ? `${identity.studentNumber} ` : ''}${identity.studentName} (${report.anonId})`
      : report.anonId;

  const p = (text: string, paraPr = 0, charPr = 0) =>
    text
      .split('\n')
      .map(
        (line) => `  <hp:p id="${nextId()}" paraPrIDRef="${paraPr}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="${charPr}"><hp:t>${escapeXml(line)}</hp:t></hp:run>
  </hp:p>`
      )
      .join('\n');

  const cell = (
    text: string,
    width: number,
    colIdx: number,
    rowIdx: number,
    isHeader: boolean,
    bFill: number,
    paraPr = 3,
    charPr = 0
  ) => `      <hp:tc name="" header="${isHeader ? 1 : 0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${bFill}">
        <hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">
${text
  .split('\n')
  .map(
    (line) => `          <hp:p id="${nextId()}" paraPrIDRef="${paraPr}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
            <hp:run charPrIDRef="${charPr}"><hp:t>${escapeXml(line)}</hp:t></hp:run>
          </hp:p>`
  )
  .join('\n')}
        </hp:subList>
        <hp:cellAddr colAddr="${colIdx}" rowAddr="${rowIdx}"/>
        <hp:cellSpan colSpan="1" rowSpan="1"/>
        <hp:cellSz width="${width}" height="1800"/>
        <hp:cellMargin left="240" right="240" top="160" bottom="160"/>
      </hp:tc>`;

  const makeTbl = (
    id: number,
    rows: Array<
      Array<{ text: string; width: number; bFill?: number; paraPr?: number; charPr?: number }>
    >
  ) => {
    const trs = rows
      .map(
        (r, rIdx) =>
          `    <hp:tr>\n${r
            .map((c, cIdx) =>
              cell(
                c.text,
                c.width,
                cIdx,
                rIdx,
                rIdx === 0,
                c.bFill ?? (rIdx === 0 ? 3 : 2),
                c.paraPr ?? (rIdx === 0 ? 1 : 3),
                c.charPr ?? (rIdx === 0 ? 1 : 0)
              )
            )
            .join('\n')}\n    </hp:tr>`
      )
      .join('\n');

    return `  <hp:p id="${nextId()}" paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="0">
      <hp:tbl id="${id}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${rows.length}" colCnt="${rows[0].length}" cellSpacing="0" borderFillIDRef="2" noAdjust="0">
        <hp:sz width="${CONTENT_WIDTH}" widthRelTo="ABSOLUTE" height="${rows.length * 1800}" heightRelTo="ABSOLUTE" protect="0"/>
        <hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>
        <hp:outMargin left="0" right="0" top="160" bottom="240"/>
        <hp:inMargin left="200" right="200" top="120" bottom="120"/>
${trs}
      </hp:tbl>
    </hp:run>
  </hp:p>`;
  };

  const infoRows = [
    [
      { text: '학생 정보', width: 9000, bFill: 3, paraPr: 1, charPr: 1 },
      { text: displayStudent, width: 15095, bFill: 2, charPr: 1 },
      { text: '평가 일자', width: 9000, bFill: 3, paraPr: 1, charPr: 1 },
      { text: config.evaluationDate, width: 15095, bFill: 2 },
    ],
    [
      { text: '교과 / 학년', width: 9000, bFill: 4, paraPr: 1, charPr: 1 },
      { text: `${config.subject} (${config.grade})`, width: 15095, bFill: 2 },
      { text: '최종 판정', width: 9000, bFill: 4, paraPr: 1, charPr: 1 },
      {
        text: gradingRecord?.completed
          ? gradingRecord.finalVerdict ?? '면담 완료'
          : '면담 미실시',
        width: 15095,
        bFill: 2,
        charPr: gradingRecord?.finalVerdict === '재확인 필요' ? 5 : 1,
      },
    ],
    [
      { text: '수행평가 과제명', width: 9000, bFill: 4, paraPr: 1, charPr: 1 },
      { text: config.assignmentTitle, width: 15095, bFill: 2 },
      { text: '담당 교사', width: 9000, bFill: 4, paraPr: 1, charPr: 1 },
      { text: config.teacherName || '담당 교사', width: 15095, bFill: 2 },
    ],
  ];

  const questionRows: Array<
    Array<{ text: string; width: number; bFill?: number; paraPr?: number; charPr?: number }>
  > = [
    [
      { text: '문항 영역', width: 9000, bFill: 3, paraPr: 1, charPr: 1 },
      { text: '구두 확인 질문 내용', width: 31190, bFill: 3, paraPr: 1, charPr: 1 },
      { text: '응답 수준', width: 8000, bFill: 3, paraPr: 1, charPr: 1 },
    ],
  ];

  if (probeCard) {
    for (const q of probeCard.questions) {
      questionRows.push([
        { text: `${q.id}\n${q.categoryLabel}`, width: 9000, bFill: 4, paraPr: 1, charPr: 1 },
        { text: q.questionText, width: 31190, bFill: 2, paraPr: 3, charPr: 0 },
        {
          text: gradingRecord?.scores[q.id] ?? '미채점',
          width: 8000,
          bFill: 2,
          paraPr: 1,
          charPr: gradingRecord?.scores[q.id] === '하' ? 5 : 1,
        },
      ]);
    }
  } else {
    questionRows.push([
      { text: '질문 미생성', width: 9000, bFill: 2, paraPr: 1 },
      { text: '개별 구두 확인 질문이 생성되지 않았습니다.', width: 31190, bFill: 2 },
      { text: '-', width: 8000, bFill: 2, paraPr: 1 },
    ]);
  }

  const noteRows = [
    [
      { text: '구분', width: 10000, bFill: 3, paraPr: 1, charPr: 1 },
      { text: '내용', width: 38190, bFill: 3, paraPr: 1, charPr: 1 },
    ],
    [
      { text: '교사 관찰 소견', width: 10000, bFill: 4, paraPr: 1, charPr: 1 },
      {
        text: gradingRecord?.teacherNote?.trim() || '특이 사항 없음',
        width: 38190,
        bFill: 2,
      },
    ],
    [
      { text: '학생 성장 피드백', width: 10000, bFill: 4, paraPr: 1, charPr: 1 },
      {
        text:
          feedbackDraft?.studentFeedback ||
          '보고서의 핵심 개념과 근거 자료를 바탕으로 후속 탐구 역량을 꾸준히 확장하길 권장합니다.',
        width: 38190,
        bFill: 2,
      },
    ],
  ];

  const firstParagraph = `  <hp:p id="${nextId()}" paraPrIDRef="1" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="3">
      <hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0">
        <hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/>
        <hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/>
        <hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/>
        <hp:pagePr landscape="WIDELY" width="59528" height="84188" gutterType="LEFT_ONLY">
          <hp:margin header="2835" footer="2835" gutter="0" left="5669" right="5669" top="5669" bottom="2835"/>
        </hp:pagePr>
        <hp:pageBorderFill type="BOTH" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER">
          <hp:offset left="1417" right="1417" top="1417" bottom="1417"/>
        </hp:pageBorderFill>
      </hp:secPr>
      <hp:t>수행평가 개별 구두 확인 평가 확인서</hp:t>
    </hp:run>
  </hp:p>`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<hs:sec xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head">
${firstParagraph}
${p('※ 본 확인서는 제출한 탐구보고서의 실제 이해도를 1분 구두 확인 면담으로 공정하게 검증한 결과 기록입니다.', 1, 4)}
${p('1. 평가 기본 정보', 0, 2)}
${makeTbl(2001, infoRows)}
${p('2. 개별 구두 확인 질문 및 응답 수준', 0, 2)}
${makeTbl(2002, questionRows)}
${p('3. 교사 관찰 소견 및 성장 피드백', 0, 2)}
${makeTbl(2003, noteRows)}
${p(
  `\n위와 같이 수행평가 구두 확인 평가를 실시하고 그 결과를 상호 확인합니다.\n\n평가 일자: ${config.evaluationDate}\n학생 확인 서명: ________________ (서명)          평가 교사: ${config.teacherName || '________________'} (인)`,
  2,
  1
)}
</hs:sec>`;
}

/**
 * 학생 1인 1매 개별 구두 확인 평가 확인서 .hwpx (mimetype 무압축 STORE 최우선)
 */
export async function buildIndividualNoticeHwpxBytes(
  input: IndividualNoticeInput
): Promise<Uint8Array> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const isoDate = new Date().toISOString();
  const docTitle = `${input.config.subject}_${input.report.anonId}_개별구두확인서`;

  zip.file('mimetype', HWPX_MIMETYPE, { compression: 'STORE' });
  zip.file('version.xml', buildVersionXml(), { compression: 'DEFLATE' });
  zip.file('META-INF/container.xml', buildContainerXml(), { compression: 'DEFLATE' });
  zip.file('META-INF/manifest.xml', buildManifestXml(), { compression: 'DEFLATE' });
  zip.file(
    'Contents/content.hpf',
    buildContentHpf(docTitle, input.config.teacherName || 'AuthProbe', isoDate),
    { compression: 'DEFLATE' }
  );
  zip.file('Contents/header.xml', buildHeaderXml(), { compression: 'DEFLATE' });
  zip.file('Contents/section0.xml', buildIndividualSectionXml(input), { compression: 'DEFLATE' });

  return zip.generateAsync({
    type: 'uint8array',
    mimeType: HWPX_MIMETYPE,
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

/**
 * 학급 전체 학생의 1인 1매 개별 구두 확인서(.hwpx)를 단일 .zip으로 일괄 다운로드합니다.
 */
export async function downloadIndividualNoticesZip(params: {
  config: AssignmentConfig;
  identities: Record<string, LocalStudentIdentity>;
  reports: StudentReportDoc[];
  probeCards: Record<string, OralProbeCard>;
  gradingRecords: Record<string, OralGradingRecord>;
  feedbackDrafts: Record<string, StudentFeedbackDraft>;
  includeRealNames: boolean;
}): Promise<string> {
  const { default: JSZip } = await import('jszip');
  const bundleZip = new JSZip();

  for (const report of params.reports) {
    const id = params.identities[report.anonId];
    const hwpxBytes = await buildIndividualNoticeHwpxBytes({
      config: params.config,
      identity: id,
      report,
      probeCard: params.probeCards[report.anonId],
      gradingRecord: params.gradingRecords[report.anonId],
      feedbackDraft: params.feedbackDrafts[report.anonId],
      includeRealNames: params.includeRealNames,
    });

    const studentPart =
      params.includeRealNames && id
        ? `${id.studentNumber ? `${id.studentNumber}_` : ''}${id.studentName}`
        : report.anonId;
    const safeFile = `${studentPart}_구두확인서.hwpx`.replace(/[^\w가-힣.-]+/g, '_');
    bundleZip.file(safeFile, hwpxBytes, { compression: 'DEFLATE' });
  }

  const zipBlob = await bundleZip.generateAsync({ type: 'blob' });
  const zipName = `${params.config.subject}_${params.config.assignmentTitle}_개별구두확인서모음`
    .replace(/[^\w가-힣-]+/g, '_')
    .slice(0, 55)
    .concat(`_${params.config.evaluationDate.replace(/-/g, '')}.zip`);

  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = zipName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return zipName;
}
