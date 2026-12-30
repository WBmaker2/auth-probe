import { describe, expect, it } from 'vitest';
import {
  computeLocalStyleMetrics,
  parseIdentityFromFileName,
  redactReportText,
} from '../services/parsers/reportAnonymizer';

describe('reportAnonymizer (Zero-PII 실명·학번 완전 제거 단언 테스트)', () => {
  it('파일명·표지·본문에 포함된 실명, 학번, 반/번호, 연락처, 이메일, 학교명을 100% 제거한다', () => {
    const fileName = '20315_홍길동_기후변화탐구보고서.pdf';
    const identity = parseIdentityFromFileName(fileName, 0);

    expect(identity.anonId).toBe('학생 01');
    expect(identity.studentNumber).toBe('20315');
    expect(identity.studentName).toBe('홍길동');

    const rawReport = `한빛고등학교 통합과학 탐구보고서
학번: 20315
성명: 홍길동
소속: 2학년 3반 15번 홍길동
연락처: 010-9876-5432 / 이메일: gildong.hong@school.kr

1. 탐구 동기
저 홍길동은 20315번 학생으로서 학교 주변 미세플라스틱 저감 방안을 실험했다.
본 탐구에서 한빛고등학교 급식실 시료를 채취해 분석한 결과, 유의미한 차이가 나타났다.`;

    const result = redactReportText(rawReport, identity);

    // Zero-PII 단언: API 전송용 redactedText에 어떠한 식별자도 남아있으면 안 됨
    expect(result.redactedText).not.toContain('홍길동');
    expect(result.redactedText).not.toContain('20315');
    expect(result.redactedText).not.toContain('010-9876-5432');
    expect(result.redactedText).not.toContain('gildong.hong@school.kr');
    expect(result.redactedText).not.toContain('한빛고등학교');
    expect(result.redactedText).not.toContain('2학년 3반 15번');

    expect(result.redactionCount).toBeGreaterThanOrEqual(6);
    expect(result.redactedText).toContain('[학생명]');
    expect(result.redactedText).toContain('[학번]');
    expect(result.redactedText).toContain('[연락처]');
    expect(result.redactedText).toContain('[이메일]');
    // 탐구 내용 자체는 보존되어야 함
    expect(result.redactedText).toContain('미세플라스틱 저감 방안');
  });

  it('파일명에 이름이 없어도 표지 헤더에서 실명·학번을 자동 탐지해 제거한다', () => {
    const identity = parseIdentityFromFileName('탐구보고서_최종본.hwpx', 4);
    expect(identity.anonId).toBe('학생 05');

    const raw = `작성자: 김영희
학번: 10422
본론: 김영희 학생이 직접 측정한 수온 데이터는 다음과 같다.`;

    const result = redactReportText(raw, identity);
    expect(result.detectedName).toBe('김영희');
    expect(result.detectedNumber).toBe('10422');
    expect(result.redactedText).not.toContain('김영희');
    expect(result.redactedText).not.toContain('10422');
  });

  it('문단별 서술 어미 급변 및 전문어 밀도를 AI 확률 낙인 없이 객관적 지표로 산출한다', () => {
    const mixedReport = `안녕하세요. 저는 과학 수업 듣다가 궁금해서 조사해 봤어요. 진짜 신기했어요.

이산화티타늄 반도체 광촉매 메커니즘은 비선형적 상호작용과 산화환원 촉매작용을 통해 탄소중립 패러다임의 구조적 전환과 지속가능성 최적화를 정량적·거시적 관점에서 가속화한다. 외부효과 내재화 매개변수 설계가 실증적 핵심 과제로 대두된다.

그래서 앞으로도 계속 관심 가져야겠다고 생각했어요.`;

    const metrics = computeLocalStyleMetrics(mixedReport);
    expect(metrics.styleShiftFlag).toBe(true);
    expect(metrics.styleShiftScore).toBeGreaterThanOrEqual(50);
    expect(metrics.advancedTermCount).toBeGreaterThanOrEqual(5);
    // 비낙인 원칙: "AI 확률" 같은 문구 절대 미포함
    expect(metrics.styleShiftNote).not.toMatch(/AI\s*확률|대필\s*확률/);
  });
});
