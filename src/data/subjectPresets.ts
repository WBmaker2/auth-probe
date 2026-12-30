import type { SubjectPresetId } from '../types/authProbe';

export interface SubjectPreset {
  id: SubjectPresetId;
  label: string;
  shortDesc: string;
  defaultSubject: string;
  stage1Focus: string;
  q1Focus: string;
  q2Focus: string;
  q3Focus: string;
}

export const SUBJECT_PRESETS: Record<SubjectPresetId, SubjectPreset> = {
  'general-inquiry': {
    id: 'general-inquiry',
    label: '진로·창체·융합 탐구',
    shortDesc: '용어·근거·탐구 과정의 균형 잡힌 3축 검증',
    defaultSubject: '창의적 체험활동',
    stage1Focus: '핵심 탐구 주제, 주요 개념어, 인용 사례·통계, 결론 도출 논리',
    q1Focus: '보고서 핵심 개념·전문 용어를 일상적 비유와 자기 말로 풀어 설명하기',
    q2Focus: '제시한 통계·사례·참고 자료의 출처와 결론 연결 근거 확인하기',
    q3Focus: '탐구 주제 선정 배경, 작성 중 고민 및 반론에 대한 보완 생각 묻기',
  },
  'science-lab': {
    id: 'science-lab',
    label: '과학 실험·자연 탐구',
    shortDesc: '변인 통제·측정 오차·과학 원리 재현성 중심',
    defaultSubject: '통합과학',
    stage1Focus: '과학 개념·화학식/물리량, 조작·통제 변인, 측정 기기·수치, 실험 오차 요인',
    q1Focus: '보고서에 등장한 과학 원리·용어(예: 반응 메커니즘, 물리량 단위)를 쉽게 설명하기',
    q2Focus: '실험 측정 수치·기기 사용법·대조군 설정 및 변인 통제 과정 확인하기',
    q3Focus: '실험 중 발생한 오차·실패 경험이나 조건을 바꿨을 때의 예상 결과 추론하기',
  },
  'social-policy': {
    id: 'social-policy',
    label: '사회·경제·정책 조사',
    shortDesc: '통계 출처·이해관계자 반론·정책 실현 가능성 중심',
    defaultSubject: '통합사회',
    stage1Focus: '사회·경제 핵심 개념, 통계·설문 수치 및 기관 출처, 정책 대안과 이해관계자 쟁점',
    q1Focus: '보고서에 쓰인 사회·경제 개념(예: 외부효과, 양극화 지표)을 구체적 사례로 설명하기',
    q2Focus: '인용한 통계·법령·사례를 어디서 찾았고 왜 신뢰할 수 있다고 판단했는지 확인하기',
    q3Focus: '제안한 정책·해결책에 반대하는 이해관계자의 반론과 절충 방안에 대한 본인 생각 묻기',
  },
  'korean-essay': {
    id: 'korean-essay',
    label: '국어 독후감·비평·논술',
    shortDesc: '원문 구절 근거·관점 해석·자기 경험 연결 중심',
    defaultSubject: '국어',
    stage1Focus: '핵심 비평 관점, 작품 속 구체적 장면·인용 구절, 문체·논증 구조',
    q1Focus: '보고서에서 강조한 문학적 개념·비평 용어나 핵심 주제를 자기 말로 요약하기',
    q2Focus: '작품 속 특정 장면·인물 대사를 근거로 선택한 이유와 본인의 해석 확인하기',
    q3Focus: '작품/주제를 읽으며 처음 생각과 달라진 점이나 다른 관점의 해석에 대한 의견 묻기',
  },
  'cs-coding': {
    id: 'cs-coding',
    label: '정보·SW·AI 프로젝트',
    shortDesc: '알고리즘 동작 추적·엣지 케이스·코드 수정 의도 중심',
    defaultSubject: '정보',
    stage1Focus: '사용 알고리즘·자료구조·라이브러리, 성능/정확도 지표, 구현 구조 및 한계',
    q1Focus: '보고서에 언급한 알고리즘·자료구조·AI 모델 개념의 동작 원리를 단계별로 설명하기',
    q2Focus: '제시한 실행 결과·성능 수치나 핵심 코드/파라미터를 왜 그렇게 설계했는지 확인하기',
    q3Focus: '개발 중 겪은 디버깅 경험이나 예외 입력(엣지 케이스) 발생 시 수정 방안 묻기',
  },
};

export const SUBJECT_PRESET_LIST: SubjectPreset[] = Object.values(SUBJECT_PRESETS);

export function getSubjectPreset(presetId?: SubjectPresetId): SubjectPreset {
  if (presetId && SUBJECT_PRESETS[presetId]) {
    return SUBJECT_PRESETS[presetId];
  }
  return SUBJECT_PRESETS['general-inquiry'];
}
