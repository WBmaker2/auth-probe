import type { LocalStudentIdentity, RosterEntry } from '../../types/authProbe';

const HEADER_KEYWORDS = new Set(['학번', '번호', '성명', '이름', '학생명', '연번', '순번']);

/**
 * NEIS / 엑셀에서 복사해 붙여넣은 학급 명렬표 텍스트를 파싱합니다.
 * 지원 형식:
 * - "10201\t김도윤"
 * - "10201, 김도윤"
 * - "10201 김도윤"
 * - "1\t10201\t김도윤" (연번 포함)
 */
export function parseRosterText(rawText: string): RosterEntry[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const entries: RosterEntry[] = [];
  const seenKey = new Set<string>();

  for (const line of lines) {
    const tokens = line
      .split(/[\t,]+|\s{2,}|\s+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (tokens.length === 0) continue;
    if (tokens.every((t) => HEADER_KEYWORDS.has(t))) continue;

    let studentNumber = '';
    let studentName = '';

    for (const token of tokens) {
      if (!studentNumber && /^\d{4,8}$/.test(token)) {
        studentNumber = token;
      } else if (!studentName && /^[가-힣A-Za-z]{2,15}$/.test(token) && !HEADER_KEYWORDS.has(token)) {
        studentName = token;
      }
    }

    // 1~2자리 번호 + 이름 형태 (예: "1 김도윤")
    if (!studentNumber && studentName) {
      const shortNum = tokens.find((t) => /^\d{1,3}$/.test(t));
      if (shortNum) studentNumber = shortNum;
    }

    if (!studentName && !studentNumber) continue;
    const dedupe = `${studentNumber}|${studentName}`;
    if (seenKey.has(dedupe)) continue;
    seenKey.add(dedupe);

    entries.push({
      studentNumber,
      studentName: studentName || `학생(${studentNumber})`,
    });
  }

  return entries;
}

export interface RosterMatchReport {
  entries: RosterEntry[];
  matchedCount: number;
  missingStudents: RosterEntry[];
  unmatchedReportAnonIds: string[];
}

/**
 * 명렬표와 업로드된 보고서(LocalStudentIdentity)를 학번 우선 → 성명 순으로 자동 매칭하고,
 * 미제출 학생 명단과 명렬표 미매칭 보고서(파일명 누락 등)를 반환합니다.
 */
export function matchRosterToIdentities(
  roster: RosterEntry[],
  identities: Record<string, LocalStudentIdentity>
): RosterMatchReport {
  const identityList = Object.values(identities);
  const usedAnonIds = new Set<string>();

  const matchedEntries: RosterEntry[] = roster.map((entry) => {
    // 1) 학번 정확 일치 우선
    let found = entry.studentNumber
      ? identityList.find(
          (id) => !usedAnonIds.has(id.anonId) && id.studentNumber === entry.studentNumber
        )
      : undefined;

    // 2) 성명 정확 일치
    if (!found && entry.studentName) {
      found = identityList.find(
        (id) => !usedAnonIds.has(id.anonId) && id.studentName === entry.studentName
      );
    }

    // 3) 기존 수동 매핑 유지
    if (!found && entry.matchedAnonId && identities[entry.matchedAnonId] && !usedAnonIds.has(entry.matchedAnonId)) {
      found = identities[entry.matchedAnonId];
    }

    if (found) {
      usedAnonIds.add(found.anonId);
      return {
        ...entry,
        matchedAnonId: found.anonId,
      };
    }

    return {
      ...entry,
      matchedAnonId: undefined,
    };
  });

  const missingStudents = matchedEntries.filter((e) => !e.matchedAnonId);
  const unmatchedReportAnonIds = identityList
    .filter((id) => !usedAnonIds.has(id.anonId))
    .map((id) => id.anonId);

  return {
    entries: matchedEntries,
    matchedCount: matchedEntries.length - missingStudents.length,
    missingStudents,
    unmatchedReportAnonIds,
  };
}
