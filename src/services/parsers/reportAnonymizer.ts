import type {
  LocalStudentIdentity,
  ReportFileType,
  TextStyleMetrics,
} from '../../types/authProbe';

export interface RedactionResult {
  redactedText: string;
  redactionCount: number;
  redactedItemsSummary: string[];
  detectedName?: string;
  detectedNumber?: string;
}

const STOP_NAME_TOKENS = new Set([
  '탐구보고서',
  '보고서',
  '수행평가',
  '독후감',
  '소논문',
  '과제',
  '최종본',
  '제출본',
  '최종',
  '수정본',
  '발표자료',
  '실험보고서',
  '탐구',
  '과학',
  '사회',
  '국어',
  '정보',
  '수학',
  '역사',
  '영어',
  '학년',
  '학생',
  '이름',
  '성명',
  '학번',
]);

/**
 * 학년 초과/전문 어휘 밀도 참고 지표용 학술·전문 접미 패턴
 * (AI 확률 낙인이 아닌 '구두 확인 시 학생이 자기 말로 설명할 수 있는지 점검할 어휘 밀도' 산출)
 */
const ADVANCED_ACADEMIC_PATTERNS = [
  /[가-힣]{0,4}(?:메커니즘|패러다임|알고리즘|인프라|생태계|상관관계|인과관계|최적화|효율성|지속가능성|가속화|불균형|양극화|탄소중립|신경망|헤게모니|담론|구조적|다층적|거시적|미시적|실증적|정량적|정성적|통계적|귀납적|연역적|비선형적|상호작용|매개변수|엔트로피|항상성|촉매작용|산화환원|유전자편집|초전도체|광촉매|생분해성|외부효과|기회비용|한계효용|탄력성)/g,
  /[A-Za-z]{2,}(?:[-/][A-Za-z0-9]+)+/g,
];

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function detectFileType(fileName: string): ReportFileType {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.hwpx')) return 'hwpx';
  if (lower.endsWith('.docx')) return 'docx';
  return 'txt';
}

export function formatAnonId(index: number): string {
  const num = String(index + 1).padStart(2, '0');
  return `학생 ${num}`;
}

/**
 * 파일명에서 학번·성명 등 실명 정보를 분리해 로컬 전용 맵(LocalStudentIdentity)에만 보관합니다.
 * 예: "20315_홍길동_탐구보고서.pdf", "1학년2반_07번_김철수.hwpx", "이영희-미세플라스틱.pdf"
 */
export function parseIdentityFromFileName(
  originalFileName: string,
  index: number
): LocalStudentIdentity {
  const anonId = formatAnonId(index);
  const fileType = detectFileType(originalFileName);
  const baseName = originalFileName.replace(/\.[^/.]+$/, '').trim();

  // 학번 패턴: 4~8자리 숫자 또는 "2학년 3반 15번"
  let studentNumber = '';
  const digitNumMatch = baseName.match(/(?:^|[\s_\-([])(\d{4,8})(?:$|[\s_\-)\]])/);
  if (digitNumMatch) {
    studentNumber = digitNumMatch[1];
  } else {
    const classNumMatch = baseName.match(/(\d)\s*학년\s*(\d{1,2})\s*반\s*(\d{1,2})\s*번?/);
    if (classNumMatch) {
      studentNumber = `${classNumMatch[1]}${classNumMatch[2].padStart(2, '0')}${classNumMatch[3].padStart(2, '0')}`;
    }
  }

  // 한글 성명 패턴 추출 (2~4자 한글 토큰 중 과제 키워드 제외)
  let studentName = '';
  const tokens = baseName
    .split(/[\s_\-()[\],.+]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  for (const token of tokens) {
    if (/^[가-힣]{2,4}$/.test(token) && !STOP_NAME_TOKENS.has(token)) {
      studentName = token;
      break;
    }
  }

  // 학번과 이름이 붙어있는 경우 (예: 20315홍길동)
  if (!studentName) {
    const gluedMatch = baseName.match(/(\d{4,8})([가-힣]{2,4})/);
    if (gluedMatch && !STOP_NAME_TOKENS.has(gluedMatch[2])) {
      if (!studentNumber) studentNumber = gluedMatch[1];
      studentName = gluedMatch[2];
    }
  }

  if (!studentName) {
    studentName = `${anonId} (파일명 미기재)`;
  }

  return {
    anonId,
    studentNumber,
    studentName,
    originalFileName,
    fileType,
  };
}

/**
 * 보고서 본문·표지 상단에서 실명, 학번, 반/번호, 이메일, 전화번호, 교사 지정 추가 비식별어를 완전 제거(Zero-PII)합니다.
 */
export function redactReportText(
  rawText: string,
  identity: LocalStudentIdentity,
  customRedactTerms: string[] = []
): RedactionResult {
  let text = rawText;
  let redactionCount = 0;
  const summarySet = new Set<string>();
  let detectedName: string | undefined;
  let detectedNumber: string | undefined;

  const replaceWithTrack = (regex: RegExp, replacement: string, label: string) => {
    text = text.replace(regex, (match) => {
      if (match === replacement) return match;
      redactionCount += 1;
      summarySet.add(label);
      return replacement;
    });
  };

  // 1) 표지/상단 메타 라인에서 성명·학번 자동 감지 (앞 600자 집중 검사)
  const headSlice = text.slice(0, 650);
  const coverNameRegex =
    /(?:성\s*명|이\s*름|작\s*성\s*자|제\s*출\s*자|발\s*표\s*자|학\s*생\s*명)\s*[:：\-]?\s*([가-힣]{2,4})/g;
  for (const match of headSlice.matchAll(coverNameRegex)) {
    const candidate = match[1];
    if (candidate && !STOP_NAME_TOKENS.has(candidate)) {
      detectedName = candidate;
      break;
    }
  }

  const coverNumRegex =
    /(?:학\s*번|번호|학\s*생\s*번\s*호)\s*[:：\-]?\s*(\d{4,8}|\d{1,2}\s*[-/]\s*\d{1,2}\s*[-/]\s*\d{1,2})/g;
  for (const match of headSlice.matchAll(coverNumRegex)) {
    if (match[1]) {
      detectedNumber = match[1].replace(/\s+/g, '');
      break;
    }
  }

  // 2) 표지 라벨이 붙은 실명/학번/소속 행 마스킹
  replaceWithTrack(
    /((?:성\s*명|이\s*름|작\s*성\s*자|제\s*출\s*자|발\s*표\s*자|학\s*생\s*명)\s*[:：\-]?\s*)([가-힣]{2,4})/g,
    '$1[학생명]',
    '표지 성명'
  );

  replaceWithTrack(
    /((?:학\s*번|학\s*생\s*번\s*호)\s*[:：\-]?\s*)(\d{4,8}|\d{1,2}\s*[-/]\s*\d{1,2}\s*[-/]\s*\d{1,2})/g,
    '$1[학번]',
    '표지 학번'
  );

  // "2학년 3반 15번 홍길동" 형태
  replaceWithTrack(
    /\d\s*학년\s*\d{1,2}\s*반\s*\d{1,2}\s*번(?:\s+[가-힣]{2,4})?/g,
    '[학년반번호]',
    '학년/반/번호'
  );

  // 3) 파일명에서 추출한 실명·학번 및 표지에서 감지된 실명·학번을 문서 전체에서 마스킹
  const namesToMask = new Set<string>();
  if (
    identity.studentName &&
    /^[가-힣]{2,4}$/.test(identity.studentName) &&
    !STOP_NAME_TOKENS.has(identity.studentName)
  ) {
    namesToMask.add(identity.studentName);
  }
  if (detectedName && /^[가-힣]{2,4}$/.test(detectedName)) {
    namesToMask.add(detectedName);
  }

  for (const name of namesToMask) {
    replaceWithTrack(new RegExp(escapeRegex(name), 'g'), '[학생명]', '본문 실명');
  }

  const numbersToMask = new Set<string>();
  if (identity.studentNumber && identity.studentNumber.length >= 4) {
    numbersToMask.add(identity.studentNumber);
  }
  if (detectedNumber && detectedNumber.length >= 4) {
    numbersToMask.add(detectedNumber);
  }

  for (const num of numbersToMask) {
    replaceWithTrack(new RegExp(`(?<!\\d)${escapeRegex(num)}(?!\\d)`, 'g'), '[학번]', '본문 학번');
  }

  // 4) 연락처·이메일·주민번호 형태 일반 PII 제거
  replaceWithTrack(
    /\b01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}\b/g,
    '[연락처]',
    '전화번호'
  );
  replaceWithTrack(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
    '[이메일]',
    '이메일'
  );
  replaceWithTrack(/\b\d{6}-[1-4]\d{6}\b/g, '[고유식별번호]', '고유식별번호');

  // 5) 학교명 패턴 (OO고등학교 / OO중학교) — 표지 소속 노출 방지
  replaceWithTrack(/[가-힣]{2,8}(?:고등학교|중학교|고교)/g, '[소속학교]', '학교명');

  // 6) 교사 지정 추가 비식별어 (동아리명, 지도교사명, 지역명 등)
  const cleanedCustom = customRedactTerms
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .sort((a, b) => b.length - a.length);

  for (const term of cleanedCustom) {
    replaceWithTrack(new RegExp(escapeRegex(term), 'gi'), '[지정비식별]', '교사 지정 비식별어');
  }

  return {
    redactedText: text.trim(),
    redactionCount,
    redactedItemsSummary: Array.from(summarySet),
    detectedName,
    detectedNumber,
  };
}

/**
 * 100% 로컬에서 문장 길이·전문어 밀도·문단 간 문체 급변 참고 지표를 계산합니다.
 * AI 탐지 확률 낙인을 출력하지 않고, 교사의 구두 확인 우선순위 참고 지표로만 활용합니다.
 */
export function computeLocalStyleMetrics(text: string): TextStyleMetrics {
  const cleanText = text.replace(/\s+/g, ' ').trim();
  const charCount = cleanText.replace(/\s/g, '').length;

  const sentences = text
    .split(/(?<=[.!?다요])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8);

  const sentenceCount = Math.max(sentences.length, 1);
  const lengths = sentences.map((s) => s.replace(/\s/g, '').length);
  const avgSentenceLength =
    lengths.length > 0
      ? Number((lengths.reduce((a, b) => a + b, 0) / lengths.length).toFixed(1))
      : 0;

  const variance =
    lengths.length > 1
      ? lengths.reduce((sum, len) => sum + (len - avgSentenceLength) ** 2, 0) / lengths.length
      : 0;
  const sentenceLengthStdDev = Number(Math.sqrt(variance).toFixed(1));

  // 격식체(~다., ~이다., ~된다., ~한다.) vs 구어체/해요체(~요., ~해요., ~습니다.) 비율
  const formalCount = sentences.filter((s) =>
    /(?:이다|된다|한다|였다|있다|없다|보인다|나타난다)[.!?]?$/.test(s)
  ).length;
  const politeCount = sentences.filter((s) =>
    /(?:습니다|합니다|입니다|어요|아요|해요|예요|거예요)[.!?]?$/.test(s)
  ).length;
  const formalEndingsRatio = Number((formalCount / sentenceCount).toFixed(2));

  // 전문/학술 어휘 밀도
  const words = cleanText.split(/\s+/).filter(Boolean);
  const wordCount = Math.max(words.length, 1);
  const matchedTerms = new Set<string>();
  let totalTermOccurrences = 0;
  for (const pattern of ADVANCED_ACADEMIC_PATTERNS) {
    const matches = cleanText.match(pattern) ?? [];
    totalTermOccurrences += matches.length;
    for (const m of matches) matchedTerms.add(m);
  }
  const advancedTermCount = matchedTerms.size;
  const advancedTermDensity = Number(((totalTermOccurrences / wordCount) * 100).toFixed(1));

  // 문단 간 문체 급변(혼용/길이 급증) 계산
  const paragraphs = text
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 25);

  let styleShiftScore = 0;
  const notes: string[] = [];

  // 1) 서술 어미 혼용 (격식 평서체와 구어/해요체가 한 보고서에 25% 이상씩 공존)
  const mixedEnding = formalCount >= 2 && politeCount >= 2 && politeCount / sentenceCount >= 0.2 && formalCount / sentenceCount >= 0.2;
  if (mixedEnding) {
    styleShiftScore += 45;
    notes.push('문단별 서술 어미 혼용(~다/~요·~습니다)');
  }

  // 2) 문단 간 평균 문장 길이 급격한 변화
  if (paragraphs.length >= 2) {
    const paraAvgLens = paragraphs.map((p) => {
      const pSents = p
        .split(/(?<=[.!?다요])\s+|\n+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 6);
      if (pSents.length === 0) return p.length;
      return pSents.reduce((sum, s) => sum + s.replace(/\s/g, '').length, 0) / pSents.length;
    });
    const minAvg = Math.min(...paraAvgLens);
    const maxAvg = Math.max(...paraAvgLens);
    if (minAvg > 0 && maxAvg / minAvg >= 2.1 && maxAvg - minAvg >= 25) {
      styleShiftScore += 35;
      notes.push('문단 간 문장 길이 급변');
    }
  }

  // 3) 학술/전문 어휘 밀도가 높음 (학년 수준 확인 권장)
  if (advancedTermDensity >= 4.5 || advancedTermCount >= 6) {
    styleShiftScore += 25;
    notes.push(`전문·학술 어휘 밀도 높음(${advancedTermCount}종)`);
  }

  styleShiftScore = Math.min(100, styleShiftScore);
  const styleShiftFlag = styleShiftScore >= 50;

  return {
    charCount,
    sentenceCount,
    avgSentenceLength,
    sentenceLengthStdDev,
    formalEndingsRatio,
    advancedTermCount,
    advancedTermDensity,
    styleShiftScore,
    styleShiftFlag,
    styleShiftNote:
      notes.length > 0
        ? notes.join(' · ')
        : '문체·어휘 흐름이 전반적으로 일관적임 (기본 구두 확인 권장)',
  };
}

export interface ResidualPiiFinding {
  anonId: string;
  reason: string;
  matchedSample: string;
}

/**
 * Gemini API 전송 직전, 익명화된 모든 보고서 본문에 실명·학번·연락처·이메일이
 * 한 건이라도 남아있는지 최종 전수 검사합니다.
 */
export function scanResidualPiiRisks(
  reports: Array<{ anonId: string; redactedText: string }>,
  identities: Record<string, LocalStudentIdentity>
): ResidualPiiFinding[] {
  const findings: ResidualPiiFinding[] = [];
  const allRealNames = Object.values(identities)
    .map((id) => id.studentName)
    .filter((name) => /^[가-힣]{2,4}$/.test(name) && !STOP_NAME_TOKENS.has(name));
  const allStudentNumbers = Object.values(identities)
    .map((id) => id.studentNumber)
    .filter((num) => num.length >= 4);

  for (const rep of reports) {
    const text = rep.redactedText;

    for (const name of allRealNames) {
      if (text.includes(name)) {
        findings.push({
          anonId: rep.anonId,
          reason: '학생 실명 잔존 가능',
          matchedSample: `${name[0]}**`,
        });
        break;
      }
    }

    for (const num of allStudentNumbers) {
      if (new RegExp(`(?<!\\d)${escapeRegex(num)}(?!\\d)`).test(text)) {
        findings.push({
          anonId: rep.anonId,
          reason: '학번 숫자 잔존 가능',
          matchedSample: `${num.slice(0, 2)}***`,
        });
        break;
      }
    }

    if (/\b01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}\b/.test(text)) {
      findings.push({
        anonId: rep.anonId,
        reason: '전화번호 패턴 감지',
        matchedSample: '010-****-****',
      });
    }

    if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(text)) {
      findings.push({
        anonId: rep.anonId,
        reason: '이메일 패턴 감지',
        matchedSample: '***@***',
      });
    }
  }

  return findings;
}
