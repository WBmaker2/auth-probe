import type {
  AssignmentConfig,
  LocalStudentIdentity,
  OralGradingRecord,
  OralProbeCard,
  SimilarityAlert,
  StudentReportDoc,
} from '../../../types/authProbe';
import { getStudentSimilaritySummary } from '../../analyzer/internalSimilarity';
import { calculateStudentScore } from '../../scoring/scoringCalculator';
import { escapeXml } from './contentHpf';

export interface OralRecordBuildInput {
  config: AssignmentConfig;
  identities: Record<string, LocalStudentIdentity>;
  reports: StudentReportDoc[];
  similarityAlerts: SimilarityAlert[];
  probeCards: Record<string, OralProbeCard>;
  gradingRecords: Record<string, OralGradingRecord>;
  includeRealNames: boolean;
}

// A4 용지 폭 59528 - 좌우 여백 각 5669(20mm) = 본문 폭 48190 HWPUNIT
const CONTENT_WIDTH = 48190;

let nextParaId = 100;
function getParaId(): number {
  nextParaId += 1;
  return nextParaId;
}

function makeParagraph(text: string, paraPrIDRef = 0, charPrIDRef = 0): string {
  const lines = text.split('\n');
  return lines
    .map(
      (line) =>
        `  <hp:p id="${getParaId()}" paraPrIDRef="${paraPrIDRef}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="${charPrIDRef}"><hp:t>${escapeXml(line)}</hp:t></hp:run>
  </hp:p>`
    )
    .join('\n');
}

interface TableCellSpec {
  text: string;
  width: number;
  borderFillIDRef?: number;
  paraPrIDRef?: number;
  charPrIDRef?: number;
}

function makeTable(tableId: number, rows: TableCellSpec[][]): string {
  const rowCnt = rows.length;
  const colCnt = rows[0]?.length ?? 1;
  const totalWidth = rows[0]?.reduce((acc, c) => acc + c.width, 0) ?? CONTENT_WIDTH;

  const trXml = rows
    .map((cells, rowIdx) => {
      const tcXml = cells
        .map((cell, colIdx) => {
          const bFill = cell.borderFillIDRef ?? (rowIdx === 0 ? 3 : 2);
          const pPr = cell.paraPrIDRef ?? (rowIdx === 0 ? 1 : 3);
          const cPr = cell.charPrIDRef ?? (rowIdx === 0 ? 1 : 0);
          const cellParagraphs = cell.text
            .split('\n')
            .map(
              (line) =>
                `          <hp:p id="${getParaId()}" paraPrIDRef="${pPr}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
            <hp:run charPrIDRef="${cPr}"><hp:t>${escapeXml(line)}</hp:t></hp:run>
          </hp:p>`
            )
            .join('\n');

          return `      <hp:tc name="" header="${rowIdx === 0 ? 1 : 0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${bFill}">
        <hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">
${cellParagraphs}
        </hp:subList>
        <hp:cellAddr colAddr="${colIdx}" rowAddr="${rowIdx}"/>
        <hp:cellSpan colSpan="1" rowSpan="1"/>
        <hp:cellSz width="${cell.width}" height="1800"/>
        <hp:cellMargin left="220" right="220" top="150" bottom="150"/>
      </hp:tc>`;
        })
        .join('\n');

      return `    <hp:tr>\n${tcXml}\n    </hp:tr>`;
    })
    .join('\n');

  return `  <hp:p id="${getParaId()}" paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="0">
      <hp:tbl id="${tableId}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${rowCnt}" colCnt="${colCnt}" cellSpacing="0" borderFillIDRef="2" noAdjust="0">
        <hp:sz width="${totalWidth}" widthRelTo="ABSOLUTE" height="${rowCnt * 1800}" heightRelTo="ABSOLUTE" protect="0"/>
        <hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>
        <hp:outMargin left="0" right="0" top="150" bottom="250"/>
        <hp:inMargin left="200" right="200" top="120" bottom="120"/>
${trXml}
      </hp:tbl>
    </hp:run>
  </hp:p>`;
}

/**
 * 구두 확인 평가 기록지 Contents/section0.xml 생성
 * 1) 수행평가 개요 및 내부 유사도 점검 요약 표
 * 2) 학생별 구두 확인 질문·응답 수준(상/중/하)·교사 관찰 소견 기록 표
 * 3) 면담 미실시/재확인 필요 학생 요약 및 평가 교사 서명란
 */
export function buildOralSectionXml(input: OralRecordBuildInput): string {
  nextParaId = 100;
  const { config, identities, reports, similarityAlerts, probeCards, gradingRecords, includeRealNames } =
    input;

  const completedCount = reports.filter((r) => gradingRecords[r.anonId]?.completed).length;
  const highSimAlerts = similarityAlerts.filter((a) => a.similarityPercent >= 50);
  const recheckStudents = reports.filter((r) => {
    const rec = gradingRecords[r.anonId];
    return !rec?.completed || rec.finalVerdict === '재확인 필요';
  });

  const getDisplayStudent = (anonId: string) => {
    if (!includeRealNames) return anonId;
    const id = identities[anonId];
    if (!id) return anonId;
    const parts = [id.studentNumber, id.studentName].filter(Boolean);
    return parts.length > 0 ? `${parts.join(' ')} (${anonId})` : anonId;
  };

  // 1) 개요 표 (4열)
  const overviewRows: TableCellSpec[][] = [
    [
      { text: '학교 / 교과', width: 9000, borderFillIDRef: 3, paraPrIDRef: 1, charPrIDRef: 1 },
      {
        text: `${config.schoolName || '미입력'} / ${config.subject} (${config.grade})`,
        width: 15095,
        borderFillIDRef: 2,
      },
      { text: '평가 일자', width: 9000, borderFillIDRef: 3, paraPrIDRef: 1, charPrIDRef: 1 },
      { text: config.evaluationDate, width: 15095, borderFillIDRef: 2 },
    ],
    [
      { text: '수행평가 과제명', width: 9000, borderFillIDRef: 4, paraPrIDRef: 1, charPrIDRef: 1 },
      { text: config.assignmentTitle, width: 15095, borderFillIDRef: 2 },
      { text: '담당 교사', width: 9000, borderFillIDRef: 4, paraPrIDRef: 1, charPrIDRef: 1 },
      { text: config.teacherName || '담당 교사', width: 15095, borderFillIDRef: 2 },
    ],
    [
      { text: '대상 / 완료 현황', width: 9000, borderFillIDRef: 4, paraPrIDRef: 1, charPrIDRef: 1 },
      {
        text: `총 ${reports.length}명 중 ${completedCount}명 면담 완료 (미실시 ${reports.length - completedCount}명)`,
        width: 15095,
        borderFillIDRef: 2,
      },
      { text: '내부 유사도 점검', width: 9000, borderFillIDRef: 4, paraPrIDRef: 1, charPrIDRef: 1 },
      {
        text: `유사도 50% 이상 ${highSimAlerts.length}쌍 / 전체 알림 ${similarityAlerts.length}쌍`,
        width: 15095,
        borderFillIDRef: 2,
        charPrIDRef: highSimAlerts.length > 0 ? 5 : 0,
      },
    ],
  ];

  // 2) 학생별 구두 확인 평가 기록 표 (5열: 학생, 유사도/신호, 구두 확인 질문 요약, Q1/Q2/Q3 및 최종 판정, 교사 관찰 소견)
  const recordRows: TableCellSpec[][] = [
    [
      { text: '학생 정보', width: 7800, borderFillIDRef: 3, paraPrIDRef: 1, charPrIDRef: 1 },
      { text: '로컬 참고 신호', width: 6600, borderFillIDRef: 3, paraPrIDRef: 1, charPrIDRef: 1 },
      { text: '맞춤 구두 확인 질문 (Q1·Q2·Q3)', width: 16590, borderFillIDRef: 3, paraPrIDRef: 1, charPrIDRef: 1 },
      { text: '응답 수준 및 판정', width: 7400, borderFillIDRef: 3, paraPrIDRef: 1, charPrIDRef: 1 },
      { text: '교사 관찰 소견', width: 9800, borderFillIDRef: 3, paraPrIDRef: 1, charPrIDRef: 1 },
    ],
  ];

  for (const report of reports) {
    const sim = getStudentSimilaritySummary(report.anonId, similarityAlerts);
    const card = probeCards[report.anonId];
    const rec = gradingRecords[report.anonId];

    const signalLines: string[] = [];
    signalLines.push(sim.maxPercent > 0 ? `내부 유사도 ${sim.maxPercent}%` : '내부 유사도 특이없음');
    if (report.styleMetrics.styleShiftFlag) {
      signalLines.push('문체/어휘 확인 권장');
    }

    const questionText = card
      ? card.questions
          .map((q) => `[${q.id} ${q.categoryLabel}] ${q.questionText}`)
          .join('\n')
      : '질문 미생성 (로컬 기본 면담 진행)';

    const q1 = rec?.scores.Q1 ?? '-';
    const q2 = rec?.scores.Q2 ?? '-';
    const q3 = rec?.scores.Q3 ?? '-';
    const verdict = rec?.completed ? rec.finalVerdict ?? '판정 완료' : '면담 미실시';
    const scoreCalc = calculateStudentScore(config.scoringPolicy, rec);
    const roundTag = (rec?.activeRound ?? 1) >= 2 ? ' [2차 보완]' : '';
    const scoreSummary = `Q1:${q1} / Q2:${q2} / Q3:${q3}\n최종: ${verdict}${roundTag}${
      scoreCalc.scored ? `\n환산: ${scoreCalc.displayText}` : ''
    }`;

    const roleSuffix = report.memberRole ? `\n[역할: ${report.memberRole}]` : '';
    const firstAttempt = rec?.attempts?.find((a) => a.round === 1);
    const noteWithHistory = [
      rec?.teacherNote?.trim() || '-',
      firstAttempt
        ? `(1차 이력: ${firstAttempt.finalVerdict ?? '-'} / ${firstAttempt.teacherNote || '메모 없음'})`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    recordRows.push([
      {
        text: `${getDisplayStudent(report.anonId)}${roleSuffix}`,
        width: 7800,
        borderFillIDRef: 2,
        paraPrIDRef: 3,
        charPrIDRef: 1,
      },
      {
        text: signalLines.join('\n'),
        width: 6600,
        borderFillIDRef: 2,
        paraPrIDRef: 3,
        charPrIDRef: sim.maxPercent >= 50 ? 5 : 0,
      },
      {
        text: questionText,
        width: 16590,
        borderFillIDRef: 2,
        paraPrIDRef: 3,
        charPrIDRef: 4,
      },
      {
        text: scoreSummary,
        width: 7400,
        borderFillIDRef: 2,
        paraPrIDRef: 1,
        charPrIDRef: verdict === '재확인 필요' ? 5 : 0,
      },
      {
        text: noteWithHistory,
        width: 9800,
        borderFillIDRef: 2,
        paraPrIDRef: 3,
        charPrIDRef: 0,
      },
    ]);
  }

  // 3) 미실시 / 재확인 필요 학생 요약 표
  const followupRows: TableCellSpec[][] = [
    [
      { text: '구분', width: 10000, borderFillIDRef: 3, paraPrIDRef: 1, charPrIDRef: 1 },
      { text: '대상 학생 목록 및 사유', width: 38190, borderFillIDRef: 3, paraPrIDRef: 1, charPrIDRef: 1 },
    ],
    [
      { text: '미실시 / 재확인 필요', width: 10000, borderFillIDRef: 4, paraPrIDRef: 1, charPrIDRef: 1 },
      {
        text:
          recheckStudents.length > 0
            ? recheckStudents
                .map((r) => {
                  const rec = gradingRecords[r.anonId];
                  const reason = !rec?.completed ? '면담 미실시' : '재확인 필요 판정';
                  return `• ${getDisplayStudent(r.anonId)} (${reason})`;
                })
                .join('\n')
            : '해당 없음 (전원 구두 확인 평가 완료)',
        width: 38190,
        borderFillIDRef: 2,
        paraPrIDRef: 3,
        charPrIDRef: 0,
      },
    ],
    [
      { text: '내부 유사도 50% 이상 쌍', width: 10000, borderFillIDRef: 4, paraPrIDRef: 1, charPrIDRef: 1 },
      {
        text:
          highSimAlerts.length > 0
            ? highSimAlerts
                .map(
                  (a) =>
                    `• ${getDisplayStudent(a.studentAAnonId)} ↔ ${getDisplayStudent(a.studentBAnonId)} (3-gram 유사도 ${a.similarityPercent}%, 겹침 문장 ${a.overlappingPairs.length}건)`
                )
                .join('\n')
            : '해당 없음 (내부 문단 중복 의심 쌍 미검출)',
        width: 38190,
        borderFillIDRef: 2,
        paraPrIDRef: 3,
        charPrIDRef: highSimAlerts.length > 0 ? 5 : 0,
      },
    ],
  ];

  // 첫 문단에 A4 공문 여백 secPr 포함 (위 20mm=5669, 아래 10mm=2835, 좌우 20mm=5669)
  const firstParagraph = `  <hp:p id="${getParaId()}" paraPrIDRef="1" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="3">
      <hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0">
        <hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/>
        <hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/>
        <hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/>
        <hp:pagePr landscape="WIDELY" width="59528" height="84188" gutterType="LEFT_ONLY">
          <hp:margin header="2835" footer="2835" gutter="0" left="5669" right="5669" top="5669" bottom="2835"/>
        </hp:pagePr>
        <hp:footNotePr>
          <hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/>
          <hp:noteLine length="-1" type="SOLID" width="0.12 mm" color="#000000"/>
          <hp:noteSpacing betweenNotes="283" belowLine="567" aboveLine="850"/>
          <hp:numbering type="CONTINUOUS" newNum="1"/>
          <hp:placement place="EACH_COLUMN" beneathText="0"/>
        </hp:footNotePr>
        <hp:endNotePr>
          <hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/>
          <hp:noteLine length="14692344" type="SOLID" width="0.12 mm" color="#000000"/>
          <hp:noteSpacing betweenNotes="0" belowLine="567" aboveLine="850"/>
          <hp:numbering type="CONTINUOUS" newNum="1"/>
          <hp:placement place="END_OF_DOCUMENT" beneathText="0"/>
        </hp:endNotePr>
        <hp:pageBorderFill type="BOTH" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER">
          <hp:offset left="1417" right="1417" top="1417" bottom="1417"/>
        </hp:pageBorderFill>
      </hp:secPr>
      <hp:t>수행평가·탐구보고서 구두 확인 평가 기록지</hp:t>
    </hp:run>
  </hp:p>`;

  const sections = [
    firstParagraph,
    makeParagraph(
      '※ 본 기록지는 불확실한 AI 확률 판정 대신, 학생 개별 보고서 기반 1분 구두 확인 질문 및 교사 직접 관찰을 통해 공정한 이해도 검증 근거를 남기기 위한 자료입니다.',
      1,
      4
    ),
    makeParagraph('1. 수행평가 개요 및 내부 유사도 점검 요약', 0, 2),
    makeTable(1001, overviewRows),
    makeParagraph('2. 학생별 구두 확인 질문·응답 수준 및 교사 관찰 소견', 0, 2),
    makeTable(1002, recordRows),
    makeParagraph('3. 미실시·재확인 필요 학생 및 내부 유사도 요약', 0, 2),
    makeTable(1003, followupRows),
    makeParagraph(
      `\n위와 같이 수행평가 구두 확인 평가를 실시하고 기록함을 확인합니다.\n\n평가 일자: ${config.evaluationDate}          담당 교사: ${config.teacherName || '________________'}  (인)`,
      2,
      1
    ),
  ];

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<hs:sec xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head">
${sections.join('\n')}
</hs:sec>`;
}
