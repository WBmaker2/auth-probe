import { describe, expect, it } from 'vitest';
import { buildSampleDataset } from '../data/sampleReports';
import {
  analyzeInternalSimilarity,
  sortReportsForPriorityQueue,
} from '../services/analyzer/internalSimilarity';
import { computeLocalStyleMetrics } from '../services/parsers/reportAnonymizer';
import type { StudentReportDoc } from '../types/authProbe';

function makeDoc(anonId: string, text: string): StudentReportDoc {
  return {
    id: `id-${anonId}`,
    anonId,
    extractedRawText: text,
    redactedText: text,
    redactionCount: 0,
    redactedItemsSummary: [],
    styleMetrics: computeLocalStyleMetrics(text),
    wordCount: text.split(/\s+/).length,
    uploadedAt: Date.now(),
  };
}

describe('internalSimilarity (3-gram 내부 복붙 탐지 및 우선 큐 정렬)', () => {
  it('30건 보고서 중 2문단(약 70%)을 복붙한 학생 쌍을 검출해 우선 확인 큐 최상단에 배치한다', () => {
    const sharedPara1 =
      '전 세계적으로 연간 약 4억 톤 이상의 플라스틱이 생산되며 이 중 재활용되는 비율은 9퍼센트 수준에 불과하다. 특히 일회용 포장재에 널리 쓰이는 폴리에틸렌은 자연 환경에서 분해되는 데 수백 년이 소요되어 토양과 해양에 미세플라스틱을 축적시킨다.';
    const sharedPara2 =
      '옥수수 전분에서 추출한 폴리젖산은 산업용 퇴비화 조건인 58도 이상의 온도와 60퍼센트 이상의 습도에서 약 90일 이내에 물과 이산화탄소로 분해된다. 그러나 일반 가정의 상온 토양이나 해수 환경에서는 미생물 활성도가 낮아 분해 속도가 현저히 떨어진다.';

    const reports: StudentReportDoc[] = [];

    // 28명의 서로 다른 고유 탐구 보고서 생성 (각기 다른 주제·방법·결론 서술)
    const uniqueBodies = [
      '태양광 패널의 설치 경사각을 15도에서 60도까지 바꾸며 정오 시간대 전압과 전류를 비교했다. 위도 37도 지역에서는 35도 부근에서 최대 출력이 기록되었다.',
      '겨울철 교실 창문을 닫고 50분 수업을 진행할 때 이산화탄소 농도가 1800ppm까지 치솟았다. 쉬는 시간 5분 맞통풍 환기만으로 700ppm 이하로 회복되었다.',
      '옥상 빗물 저장 탱크에 모은 우수의 산성도와 탁도를 검사해 화단 관수 적합성을 평가했다. 초기 강우를 10분 흘려보내면 부유물이 크게 줄어든다.',
      '급식실 폐식용유에 메탄올과 수산화나트륨을 반응시켜 소량 바이오디젤을 합성했다. 점도 측정 결과 기존 식용유보다 흐름성이 개선되어 연료 활용 가능성을 확인했다.',
      '여름철 아스팔트 도로와 가로수 아래 보도블록의 표면 온도를 적외선 온도계로 비교했다. 수목 그늘 구역은 직사광선 구역보다 평균 11도 낮았다.',
      '지하철 전동차가 정차할 때 모터가 발전기로 전환되는 회생제동 원리를 소형 DC 모터 키트로 재현했다. 감속 구간에서 LED가 점등되며 에너지 회수를 확인했다.',
      '베이킹소다와 구연산 기반 천연 세정제의 기름때 제거력을 합성 계면활성제와 비교했다. 온수 조건에서는 천연 세정제도 충분한 세정 효율을 보였다.',
      '모형 건축물 지붕에 세덤 식물을 식재한 녹화 모델과 일반 콘크리트 지붕의 실내 온도 차이를 기록했다. 일사량이 강한 오후 2시에 4.2도 냉방 저감 효과가 나타났다.',
      '전기자동차에 쓰이는 리튬인산철 배터리와 삼원계 배터리의 열폭주 온도 및 에너지 밀도를 문헌 조사했다. 통학 버스에는 안전성이 높은 인산철 방식이 적합하다.',
      '실내 수경재배 상추에 적색과 청색 LED 파장 비율을 달리 비추어 2주간 엽록소 함량을 관찰했다. 적색 7대 청색 3 비율에서 잎 면적이 가장 넓어졌다.',
      '식초로 산성화한 인공 해수에 바지락 껍데기를 10일간 담가 탄산칼슘 용해 속도를 측정했다. pH가 낮을수록 표면 기포 발생과 질량 손실이 빨라졌다.',
      '소형 풍력 발전기의 블레이드 개수를 2개, 3개, 4개로 변경하며 선풍기 풍속별 발전 전압을 비교했다. 3엽 구조가 시동 토크와 고속 회전 균형이 가장 좋았다.',
      '종이 빨대와 대나무 빨대를 탄산음료에 1시간 담가 굽힘 강도 저하 정도를 시험했다. 대나무 재질은 물러짐이 거의 없으나 세척 위생 관리가 핵심 과제였다.',
      '학교 복도 형광등 구역에 인체 감지 센서를 가정해 수업 시간대 불필요한 점등 시간을 집계했다. 공강 시간 소등만으로도 월간 조명 전력 22퍼센트를 아낄 수 있다.',
      '폐현수막 원단을 재단해 장바구니로 제작하고 최대 하중 시험을 실시했다. 폴리에스터 직조 특성상 12킬로그램 무게를 버티어 내구성이 뛰어났다.',
      '커피 찌꺼기를 흙과 1대 9로 혼합한 화분에서 방울토마토 발아율을 관찰했다. 과다 투입 시 산도 변화로 성장이 둔화되므로 적정 비율 유지가 필수적이다.',
      '아이스팩 내부 고흡수성수지 젤을 탈취제로 재활용할 때 아로마 오일 휘발 지속 기간을 비교했다. 유리병 개봉 조건에서 약 3주간 향기가 유지되었다.',
      '자전거 페달링으로 스마트폰 보조배터리를 충전하는 간이 발전기를 제작해 효율을 산출했다. 시속 15킬로미터 주행 시 1시간에 약 450밀리암페어시가 충전되었다.',
      '스마트폰 다크모드 활성화 여부가 OLED 화면 소비 전력에 미치는 영향을 밝기 단계별로 측정했다. 최대 밝기 기준 다크모드에서 배터리 소모가 28퍼센트 줄었다.',
      '우유팩 멸균지와 일반 종이의 해리 시간 차이를 물에 불려 비교하며 분리배출 필요성을 조사했다. 알루미늄 호일 층 분리 공정이 별도로 필요함을 알았다.',
      '도심 공원 연못의 부영양화 원인을 파악하기 위해 질산염과 인산염 간이 수질 키트로 검사했다. 강우 직후 비료 유입 구역에서 인산염 수치가 급상승했다.',
      '전통 한옥의 처마 깊이가 계절별 태양 남중고도에 따라 실내 채광을 조절하는 원리를 모형으로 증명했다. 하지에는 직사광을 막고 동지에는 깊숙이 빛을 들인다.',
      '미세먼지 나쁨 날 공기청정기 풍량 단계별 초미세먼지 저감 속도와 소음 데시벨을 함께 기록했다. 초기 15분 강풍 운전 후 약풍 전환이 가장 효율적이었다.',
      '폐데님 청바지 원단을 겹쳐 방음 패널을 만들고 블루투스 스피커 소음 감쇄량을 측정했다. 4겹 적층 시 고주파 대역 소음이 약 14데시벨 감소했다.',
      '버려지는 양파 껍질에서 퀘르세틴 천연 염료를 추출해 면 손수건 염색 견뢰도를 실험했다. 백반 매염제를 처리한 시료가 세탁 후에도 색상이 선명했다.',
      '학교 매점 음료수 냉장고 문 열림 횟수와 내부 온도 상승 폭을 쉬는 시간마다 기록했다. 투명 에어커튼 시트를 부착하면 냉기 손실을 크게 줄일 수 있다.',
      '지렁이 분변토를 활용한 음식물 퇴비화 상자에서 습도와 통기성이 분해 속도에 미치는 영향을 관찰했다. 채소 껍질은 7일 만에 형태가 사라졌으나 감귤류는 기피했다.',
      '수소 연료전지 키트에 증류수를 전기분해해 저장한 뒤 모형 자동차 주행 거리를 측정했다. 물만 배출되는 청정 동력원이나 수소 저장 안전성이 관건이었다.',
    ];

    let uniqueCursor = 0;
    for (let i = 1; i <= 30; i += 1) {
      const anonId = `학생 ${String(i).padStart(2, '0')}`;
      if (i === 12) {
        reports.push(
          makeDoc(
            anonId,
            `${sharedPara1}\n\n${sharedPara2}\n\n결론적으로 보온병 온수 실험에서 질량이 4.8퍼센트 감소하여 전용 수거함이 필요하다고 판단했다.`
          )
        );
      } else if (i === 25) {
        reports.push(
          makeDoc(
            anonId,
            `${sharedPara1}\n\n${sharedPara2}\n\n따라서 학교 매점에서도 친환경 컵 전용 분리수거함을 설치해 퇴비화 시설로 보내야 한다.`
          )
        );
      } else {
        reports.push(makeDoc(anonId, uniqueBodies[uniqueCursor]));
        uniqueCursor += 1;
      }
    }

    const alerts = analyzeInternalSimilarity(reports);
    expect(alerts.length).toBeGreaterThanOrEqual(1);

    const topAlert = alerts[0];
    expect([topAlert.studentAAnonId, topAlert.studentBAnonId].sort()).toEqual([
      '학생 12',
      '학생 25',
    ]);
    expect(topAlert.similarityPercent).toBeGreaterThanOrEqual(65);
    expect(topAlert.severity).toBe('high');
    expect(topAlert.overlappingPairs.length).toBeGreaterThanOrEqual(3);

    // 우선 확인 큐 최상단 2명이 정확히 복붙 쌍(학생 12, 학생 25)인지 검증
    const sorted = sortReportsForPriorityQueue(reports, alerts);
    const topTwo = [sorted[0].anonId, sorted[1].anonId].sort();
    expect(topTwo).toEqual(['학생 12', '학생 25']);
  });

  it('내장 체험용 샘플 10건에서 복붙 1쌍(학생 03 ↔ 학생 07)을 정확히 검출한다', () => {
    const demo = buildSampleDataset();
    const alerts = analyzeInternalSimilarity(demo.reports);

    expect(alerts.length).toBeGreaterThanOrEqual(1);
    expect([alerts[0].studentAAnonId, alerts[0].studentBAnonId].sort()).toEqual([
      '학생 03',
      '학생 07',
    ]);
    expect(alerts[0].similarityPercent).toBeGreaterThanOrEqual(60);
  });
});
