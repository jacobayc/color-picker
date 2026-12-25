export const DMC_ROADS = [
  {
    id: 'seongam',
    name: '성암로',
    type: 'arterial',
    lanes: 6,
    width: 24,
    sidewalk: 4.5,
    cycleway: true,
    pts: [[-960, -550], [-555, -260], [-193, 22], [66, 44], [255, 118], [520, 325], [763, 515], [1010, 705]]
  },
  {
    id: 'worldcup_buk',
    name: '월드컵북로',
    type: 'arterial',
    lanes: 6,
    width: 28,
    sidewalk: 5.0,
    cycleway: true,
    pts: [[-980, -225], [-520, 45], [-45, 248], [105, 330], [395, 540], [700, 765]]
  },
  {
    id: 'susaek',
    name: '수색로',
    type: 'arterial',
    lanes: 6,
    width: 24,
    sidewalk: 4.0,
    cycleway: false,
    pts: [[-680, -705], [-120, -270], [280, 42], [540, 242], [860, 490]]
  },
  {
    id: 'dms',
    name: '매봉산로 · DMS 미디어스트리트',
    type: 'plaza_road',
    lanes: 4,
    width: 16,
    sidewalk: 6.0,
    cycleway: false,
    pts: [[315, 70], [236, 141], [169, 207], [117, 284], [35, 395]]
  },
  {
    id: 'wc54',
    name: '월드컵북로54길 (상암문화광장 축)',
    type: 'plaza_road',
    lanes: 4,
    width: 22,
    sidewalk: 5.5,
    cycleway: false,
    pts: [[125, -60], [66, -2], [-6, 204], [-80, 320]]
  },
  {
    id: 'wc56',
    name: '월드컵북로56길 (TRUTEC 축)',
    type: 'collector',
    lanes: 4,
    width: 18,
    sidewalk: 4.0,
    cycleway: false,
    pts: [[-130, -80], [-193, -15], [-285, 95], [-365, 190]]
  },
  {
    id: 'wc48',
    name: '월드컵북로48길 · 상암산로',
    type: 'collector',
    lanes: 2,
    width: 16,
    sidewalk: 3.5,
    cycleway: true,
    pts: [[-480, -360], [-555, -283], [-645, -170], [-755, -45]]
  },
  {
    id: 'dmc_transfer',
    name: 'DMC역 환승로 · 백련산로',
    type: 'collector',
    lanes: 4,
    width: 20,
    sidewalk: 4.0,
    cycleway: false,
    pts: [[835, 415], [763, 501], [670, 615], [580, 730]]
  }
];

export const DMC_RAIL = {
  id: 'gyeongui_arex',
  name: '경의중앙선 · 공항철도',
  width: 32,
  tracks: 4,
  pts: [[-740, -780], [-200, -350], [240, -10], [490, 185], [763, 485], [1010, 680]]
};

export const DMC_STREAM = {
  id: 'bulgwangcheon',
  name: '불광천',
  width: 26,
  pathWidth: 4.5,
  pts: [[1030, 400], [955, 535], [895, 645], [820, 745], [725, 830]]
};

export const DMC_INTERSECTIONS = [
  { x: 255, z: 118, radius: 14 }, // 성암로 × DMS
  { x: 66, z: 44, radius: 15 },   // 성암로 × 월드컵북로54길
  { x: -193, z: 22, radius: 14 }, // 성암로 × 월드컵북로56길
  { x: -555, z: -260, radius: 13 }, // 성암로 × 상암산로
  { x: 763, z: 515, radius: 16 }, // 성암로 × DMC역 환승로
  { x: 105, z: 330, radius: 15 }, // 월드컵북로 × DMS
  { x: -45, z: 248, radius: 15 }  // 월드컵북로 × 월드컵북로54길
];
