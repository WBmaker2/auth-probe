import React from 'react';
import { Calculator } from 'lucide-react';
import { DEFAULT_SCORING_POLICY } from '../services/scoring/scoringCalculator';
import type { ScoringPolicy } from '../types/authProbe';

interface ScoringRubricPanelProps {
  policy?: ScoringPolicy;
  onChange: (next: ScoringPolicy) => void;
}

/**
 * 독립 배점(Q1/Q2/Q3 가중치) + 보고서 원점수 × 구두 이해도 비율 환산 모두 지원하는 배점 설정 패널
 */
export const ScoringRubricPanel: React.FC<ScoringRubricPanelProps> = ({ policy, onChange }) => {
  const current = policy ?? DEFAULT_SCORING_POLICY;
  const totalIndependent =
    current.qWeights.Q1 + current.qWeights.Q2 + current.qWeights.Q3;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Calculator className="h-4 w-4 text-indigo-600" />
          수행평가 배점 환산 방식 (CSV · 기록지 자동 계산)
        </h3>
        <div className="flex rounded-xl bg-slate-100 p-0.5 text-xs font-bold">
          <button
            type="button"
            onClick={() => onChange({ ...current, mode: 'independent' })}
            className={`rounded-lg px-3 py-1 transition ${
              current.mode === 'independent'
                ? 'bg-white text-indigo-700 shadow-2xs'
                : 'text-slate-600'
            }`}
          >
            독립 배점 ({totalIndependent}점 만점)
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...current, mode: 'multiplier' })}
            className={`rounded-lg px-3 py-1 transition ${
              current.mode === 'multiplier'
                ? 'bg-white text-indigo-700 shadow-2xs'
                : 'text-slate-600'
            }`}
          >
            보고서 원점수 × 이해도 비율
          </button>
        </div>
      </div>

      {current.mode === 'independent' ? (
        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-6">
          {(['Q1', 'Q2', 'Q3'] as const).map((qId) => (
            <label key={qId} className="space-y-1">
              <span className="font-semibold text-slate-600">{qId} 배점</span>
              <input
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={current.qWeights[qId]}
                onChange={(e) =>
                  onChange({
                    ...current,
                    qWeights: {
                      ...current.qWeights,
                      [qId]: Number(e.target.value) || 0,
                    },
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold tabular-nums"
              />
            </label>
          ))}
          {(['상', '중', '하'] as const).map((grade) => (
            <label key={grade} className="space-y-1">
              <span className="font-semibold text-slate-600">&lsquo;{grade}&rsquo; 비율(%)</span>
              <input
                type="number"
                min={0}
                max={100}
                step={5}
                value={Math.round(current.gradeRatios[grade] * 100)}
                onChange={(e) =>
                  onChange({
                    ...current,
                    gradeRatios: {
                      ...current.gradeRatios,
                      [grade]: Math.max(0, Math.min(1, (Number(e.target.value) || 0) / 100)),
                    },
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold tabular-nums"
              />
            </label>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <label className="space-y-1">
            <span className="font-semibold text-slate-600">보고서 만점</span>
            <input
              type="number"
              min={1}
              max={100}
              value={current.baseReportMaxScore}
              onChange={(e) =>
                onChange({
                  ...current,
                  baseReportMaxScore: Math.max(1, Number(e.target.value) || 20),
                })
              }
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold tabular-nums"
            />
          </label>
          {(['이해 확인', '부분 이해(보완)', '재확인 필요'] as const).map((verdict) => (
            <label key={verdict} className="space-y-1">
              <span className="font-semibold text-slate-600">{verdict} (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                step={5}
                value={Math.round(current.verdictMultipliers[verdict] * 100)}
                onChange={(e) =>
                  onChange({
                    ...current,
                    verdictMultipliers: {
                      ...current.verdictMultipliers,
                      [verdict]: Math.max(0, Math.min(1, (Number(e.target.value) || 0) / 100)),
                    },
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold tabular-nums"
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
};
