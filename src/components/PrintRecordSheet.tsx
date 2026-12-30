import React from 'react';
import { getStudentSimilaritySummary } from '../services/analyzer/internalSimilarity';
import type {
  AssignmentConfig,
  LocalStudentIdentity,
  OralGradingRecord,
  OralProbeCard,
  SimilarityAlert,
  StudentReportDoc,
} from '../types/authProbe';

interface PrintRecordSheetProps {
  config: AssignmentConfig;
  identities: Record<string, LocalStudentIdentity>;
  reports: StudentReportDoc[];
  similarityAlerts: SimilarityAlert[];
  probeCards: Record<string, OralProbeCard>;
  gradingRecords: Record<string, OralGradingRecord>;
  includeRealNames: boolean;
}

/**
 * A4 인쇄 전용 구두 확인 평가 기록지 (화면에서는 숨김, window.print() 시 표시)
 */
export const PrintRecordSheet: React.FC<PrintRecordSheetProps> = ({
  config,
  identities,
  reports,
  similarityAlerts,
  probeCards,
  gradingRecords,
  includeRealNames,
}) => {
  const completedCount = reports.filter((r) => gradingRecords[r.anonId]?.completed).length;

  const formatName = (anonId: string) => {
    if (!includeRealNames) return anonId;
    const id = identities[anonId];
    if (!id) return anonId;
    return `${id.studentNumber ? `${id.studentNumber} ` : ''}${id.studentName} (${anonId})`;
  };

  return (
    <div className="print-only hidden bg-white text-black">
      <div className="mb-4 border-b-2 border-black pb-3 text-center">
        <h1 className="text-xl font-bold">수행평가·탐구보고서 구두 확인 평가 기록지</h1>
        <p className="mt-1 text-xs text-slate-700">
          {config.schoolName} · {config.subject} ({config.grade}) · {config.assignmentTitle}
        </p>
      </div>

      <table className="mb-5 w-full border-collapse border border-slate-500 text-xs">
        <tbody>
          <tr>
            <th className="w-1/6 border border-slate-500 bg-slate-100 p-1.5 text-left">평가 일자</th>
            <td className="w-2/6 border border-slate-500 p-1.5">{config.evaluationDate}</td>
            <th className="w-1/6 border border-slate-500 bg-slate-100 p-1.5 text-left">담당 교사</th>
            <td className="w-2/6 border border-slate-500 p-1.5">{config.teacherName || '-'}</td>
          </tr>
          <tr>
            <th className="border border-slate-500 bg-slate-100 p-1.5 text-left">면담 현황</th>
            <td className="border border-slate-500 p-1.5">
              총 {reports.length}명 중 {completedCount}명 완료
            </td>
            <th className="border border-slate-500 bg-slate-100 p-1.5 text-left">내부 유사도</th>
            <td className="border border-slate-500 p-1.5">
              50% 이상 {similarityAlerts.filter((a) => a.similarityPercent >= 50).length}쌍
            </td>
          </tr>
        </tbody>
      </table>

      <table className="w-full border-collapse border border-slate-500 text-[11px]">
        <thead>
          <tr className="bg-slate-100">
            <th className="w-[16%] border border-slate-500 p-1.5">학생</th>
            <th className="w-[10%] border border-slate-500 p-1.5">유사도</th>
            <th className="w-[38%] border border-slate-500 p-1.5">구두 확인 질문 (Q1·Q2·Q3)</th>
            <th className="w-[16%] border border-slate-500 p-1.5">수준/판정</th>
            <th className="w-[20%] border border-slate-500 p-1.5">교사 관찰 소견</th>
          </tr>
        </thead>
        <tbody>
          {reports.map((rep) => {
            const sim = getStudentSimilaritySummary(rep.anonId, similarityAlerts);
            const card = probeCards[rep.anonId];
            const rec = gradingRecords[rep.anonId];
            return (
              <tr key={rep.anonId} className="print-break-inside-avoid">
                <td className="border border-slate-500 p-1.5 font-semibold">
                  {formatName(rep.anonId)}
                </td>
                <td className="border border-slate-500 p-1.5 text-center">
                  {sim.maxPercent > 0 ? `${sim.maxPercent}%` : '-'}
                </td>
                <td className="border border-slate-500 p-1.5 leading-snug">
                  {card
                    ? card.questions.map((q) => (
                        <div key={q.id} className="mb-0.5">
                          <strong>{q.id}:</strong> {q.questionText}
                        </div>
                      ))
                    : '질문 미생성'}
                </td>
                <td className="border border-slate-500 p-1.5 text-center">
                  <div>
                    Q1:{rec?.scores.Q1 ?? '-'} / Q2:{rec?.scores.Q2 ?? '-'} / Q3:
                    {rec?.scores.Q3 ?? '-'}
                  </div>
                  <div className="mt-0.5 font-bold">
                    {rec?.completed ? rec.finalVerdict ?? '완료' : '미실시'}
                  </div>
                </td>
                <td className="border border-slate-500 p-1.5">{rec?.teacherNote || '-'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="mt-8 text-right text-xs font-semibold">
        평가 일자: {config.evaluationDate} &nbsp;&nbsp;&nbsp;&nbsp; 담당 교사:{' '}
        {config.teacherName || '________________'} (인)
      </div>
    </div>
  );
};
