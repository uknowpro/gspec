import { buildBackdrop } from '../runtime/cinematic.mjs';
import { drawTerrain, ground, tile } from '../runtime/terrain.mjs';
import { boardPositions, sceneFromGameEvent } from '../runtime/game-event.mjs';
import { beamObstaclesAt } from '../runtime/fields.mjs';
import { particleSurfacePose } from '../runtime/particle-world.mjs';
import { spatialOccluders, stagePoint } from '../runtime/spatial-stage.mjs';

export const skillStarters = {
  combat: { label: '2D 전투', visual: 'arc', placement: { target: 'impact' }, visualFields: { direction: '-18deg' } },
  side: { label: '횡스크롤', visual: 'trail', placement: { target: 'origin', offsetY: '-15px' }, visualFields: { direction: '0deg', trailLength: '68px' } },
  top: { label: '탑다운', visual: 'ring', placement: { target: 'origin' }, visualFields: { thickness: '2px' } },
};

export function skillStarter(kind) {
  if (!Object.hasOwn(skillStarters, kind)) throw new RangeError('Unknown skill starter.');
  const { visual, placement, visualFields } = skillStarters[kind];
  const name = kind + '_skill';
  const fields = (values) => Object.entries(values).map(([key, value]) => `      ${key} = ${value}`).join('\n');
  const source = `gspec 1

effect "${name}" {
  timeline {
    length = 650ms
  }
  marker "release" {
    at = 200ms
  }
  cue "release" {
    timing {
      at = 0ms
      sync = marker.release
      lifetime = 360ms
    }
    placement {
${fields(placement)}
    }
    visual "${visual}" {
${fields({ color: '#73ADEB', size: '28px', ...visualFields })}
    }
  }
}
`;
  return { name, source };
}

export const examples = {
  tide_katana: { title: '물결 카타나 참격', description: '칼 길이와 베는 각도, 물결 잔류 시간을 바꿔 발도와 큰 파도를 비교합니다.',
    scene: 'range', origin: { x: 155, y: 115 }, poster: 565, clip: [275, 970], casterAnchors: ['hand'] },
  violet_piercer: { title: '보라색 관통파', description: '두 구체의 공전 반경과 합체·발사 간격을 조절하고 빔의 폭과 사거리를 비교합니다.',
    scene: 'range', origin: { x: 174, y: 100 }, poster: 765, clip: [135, 1120], casterAnchors: ['hand'] },
  combat_exchange: { title: '전투 교차 실험실', description: '같은 동작을 빗나감, 명중, 방어, 받아치기, 무적, 취소에서 비교합니다.',
    scene: 'range', origin: { x: 154, y: 103 }, poster: 555, clip: [100, 1040] },
  crossing_slash: { title: '교차 검기', description: '칼날이 쓸고 간 면에서 검기 두 갈래가 분리되고, 교점에서 만납니다.',
    scene: 'range', origin: { x: 105, y: 113 }, poster: 510, clip: [105, 990], casterAnchors: ['hand'] },
  scabbard_flash: { title: '칼집 섬광 발도', description: '칼집 입구에 갇힌 빛이 칼날을 따라 퍼진 뒤 베는 궤적을 남깁니다.',
    scene: 'range', origin: { x: 125, y: 113 }, poster: 450, clip: [65, 860], casterAnchors: ['hand'] },
  blink_cut: { title: '순간 이동 참격', description: '서로 다른 두 위치에 몸체 잔상을 남기고, 빠른 구간에서만 스미어를 더합니다.',
    scene: 'range', origin: { x: 90, y: 113 }, poster: 433, clip: [245, 790], casterAnchors: ['hand', 'foot'] },
  energy_arena: { title: '에너지 대치 경기장', description: '양손 충전, 움직이는 대치점, 연사, 거대 구체 착탄을 한 장면에서 비교합니다.',
    scene: 'range', origin: { x: 70, y: 105 }, poster: 1150, clip: [60, 3050], casterAnchors: ['hand', 'offhand'] },
  violet_enclosure: { title: '자색 봉쇄', description: '화면 전체와 전장, 좁은 구역에서 움직이는 경계와 안전지대, 연쇄 봉쇄를 비교합니다.',
    scene: 'range', origin: { x: 150, y: 108 }, poster: 950, clip: [100, 2320] },
  water_glacier: { title: '물결·빙결·눈보라', description: '말리는 물결과 포말, 가지가 뻗는 얼음, 돌풍에 실린 눈을 비교합니다.',
    scene: 'range', origin: { x: 149, y: 116 }, material: 'water', poster: 550, clip: [180, 3920] },
  elemental_proving_ground: { title: '원소 실험장', description: '불꽃 분기, 바람 칼날, 연쇄 전격, 독안개를 같은 장면에서 비교합니다.',
    scene: 'range', origin: { x: 66, y: 113 }, poster: 565, clip: [150, 6580] },
  particle_contact_course: { title: '파티클 접촉 시험장', description: '타일, 회전 벽, 이동 발판, 물웅덩이에서 파편과 접촉 반응을 비교합니다.',
    scene: 'particle-course', origin: { x: 49, y: 57 }, poster: 790, clip: [180, 2710] },
  halo_composition_lab: { title: '발광과 색보정', description: '리본 질감의 흐름과 카메라 확대에서 월드 광원·화면 광원을 비교합니다.',
    scene: 'range', origin: { x: 168, y: 114 }, poster: 915, clip: [140, 1720] },
  projected_depth_course: { title: '2.5D 깊이 시험장', description: '깊이와 높이, 그림자, 비행 경로를 탑다운·횡스크롤·공중 장면에서 비교합니다.',
    scene: 'depth-stage', origin: { x: 70, y: 122 }, poster: 890, clip: [260, 2520] },
  boss_camera_sequence: { title: '보스 카메라 시퀀스', description: '충전, 안전 프레임, 타격 정지와 충돌, 두 시점의 카메라 복귀를 비교합니다.',
    scene: 'camera-stage', origin: { x: 91, y: 116 }, poster: 1440, clip: [280, 2920] },
  genre_field_guide: { title: '장르별 이펙트 실전집', description: '슈팅·격투·RPG부터 리듬·퍼즐·탐험까지 실제 플레이 상황을 시연합니다.' },
  rig_contact_lab: { title: '캐릭터 접촉 시험장', description: '양손 충전, 달리기와 타격, 장비 교체와 다른 체형의 피격 앵커를 확인합니다.',
    scene: 'range', origin: { x: 80, y: 127 }, poster: 620, clip: [90, 2200] },
  sound_palette_lab: { title: '효과음 팔레트 시험장', description: '검격, 충전, 에너지포와 날씨를 비교하고 소형 스피커 대역과 반복 음색을 검사합니다.',
    scene: 'range', origin: { x: 90, y: 122 }, poster: 1730, clip: [180, 3250] },
  sound_sync_studio: { title: 'WAV 동기화 시험장', description: '접촉에 맞춘 WAV, 이동하는 음원과 문, 스킬 중단과 두 언어의 자막을 시험합니다.',
    scene: 'range', origin: { x: 78, y: 121 }, poster: 2210, clip: [170, 3850] },
  recipe_workbench: { title: '중첩 레시피 작업실', description: '공통 테마, 구성요소, 반복 목록으로 작성한 연출을 확장된 코드와 비교합니다.',
    scene: 'range', origin: { x: 100, y: 110 }, poster: 1590, clip: [510, 3230] },
  editor_rehearsal: { title: '공간 편집 연습장', description: '빔 소켓과 경계를 움직이고, 코드 변경을 되돌리거나 두 프리셋을 비교합니다.',
    scene: 'range', origin: { x: 77, y: 116 }, poster: 700, clip: [150, 1990] },
  ember_breath_kit: { title: '불꽃 브레스 애셋 팩', description: '브레스와 효과음, 아이콘, 시전 게이지, 절차적 텍스처를 묶고 색상을 함께 바꿉니다.', scene: 'range', poster: 490 },
  palette_foundry: { title: '공유 팔레트 공방', description: '팔레트를 다른 파일에서 가져오고, 스프라이트와 효과를 함께 바꿉니다.', scene: 'range', poster: 340 },
  prism_reef: { title: '프리즘 암초 텍스처', description: '움직이는 물빛과 회전하는 오브, 합성 텍스처의 개별 채널을 확인합니다.' },
  furnace_seal: { title: '용광로 인장과 마스크', description: '균열 무늬와 스텐실을 합성하고 발광·실루엣·노멀맵을 따로 내보냅니다.' },
  relay_tokens: { title: '중계기 토큰 아틀라스', description: 'PNG와 도형을 합성한 토큰을 부착점과 함께 아틀라스에 배치합니다.' },
  relay_console: { title: '중계소 게임 UI', description: '버튼 다섯 상태, 크기 조절 패널, 게이지, 미니맵 표식, 로딩 모션을 비교합니다.' },
  ion_materials: { title: '이온 코어 2D 재질', description: '색상 교체, 발광 균열, 노멀맵 조명과 배경 굴절을 같은 스프라이트에서 비교합니다.' },
  bastion_tiles: { title: '수문 지형 타일셋', description: '모서리를 자동으로 연결하고, 탑다운과 횡스크롤 배치에서 물·용암·전류·충돌을 시험합니다.' },
  aurora_switchyard: { title: '오로라 철도 기지', description: '시차 배경과 시간대별 하늘, 반복 소품, 조명·그림자 맵을 살펴봅니다.' },
  walkway_control: { title: '통로 감시 장치', description: '충돌 외곽선, 모션 셀의 공격·피격 판정, 프리팹 수명과 3D 메시를 확인합니다.' },
  particle_pressure: { title: '동시 파티클 부하', description: '겹치는 불티와 파편을 우선순위로 배분하고, 실제 미리보기에서 최고 입자 수와 프레임 시간을 잽니다.' },
  thunder_kit: { title: '광역 번개 팩', description: '경고·낙뢰·천둥을 각각 선택하거나 시퀀스로 재생합니다.', scene: 'range', poster: 360 },
  flame_breath_spell: { title: '파이어 브레스', description: '짧은 분사와 지속 분사, 좌우 훑기, 잔불을 비교합니다.', scene: 'range', poster: 1310 },
  refracted_breath: { title: '굴절 챔버의 브레스와 빔', description: '화염·얼음·독·증기 분사가 이동하는 분사구를 따라가고, 반사 빔이 금속과 유리에 반응합니다.', scene: 'range', poster: 860 },
  nested_surge: { title: '중첩 블록 실험실', description: '타이밍·시각·오디오와 입자 설정을 여러 층으로 나눠 작성합니다.', scene: 'range', poster: 603 },
  thunder_domain: { title: '천뢰 폭풍', description: '먹구름에 전하가 모이면 번개가 지형을 연달아 강타합니다.' },
  violet_rift: { title: '잔향의 균열', description: '칼날에 모인 힘을 발동해 바닥을 따라 빛의 균열을 냅니다.' },
  ground_impact: { title: '지형 충돌', description: '충돌점에서 양쪽으로 퍼지는 파동과 짧은 합성음을 조절합니다.' },
  arc_circuit: { title: '연쇄 전격', description: '범위 안의 대상을 순서대로 잇는 전격과 파편을 연출합니다.', scene: 'targets', poster: 727 },
  puzzle_chain: { title: '연쇄 점등', description: '퍼즐 조각이 차례로 점등되고 성공음이 같은 박자로 이어집니다.', scene: 'puzzle', poster: 775 },
  after_the_rain: { title: '비가 그친 뒤', description: '빗소리와 물결이 잦아들고 따뜻한 빛이 장면에 번집니다.', scene: 'weather', poster: 940 },
  projectile_lab: { title: '탄도 실험실', description: '총구에서 충돌과 장전까지. 재질과 변형을 바꿔 빛과 소리를 비교합니다.', scene: 'range', poster: 276, material: 'stone' },
  crowd_pulse: { title: '포위망 파동', description: '경고 신호, 광역 공격, 획득 효과를 파편과 동시 발음 한도 안에서 재생합니다.', scene: 'crowd', poster: 1044 },
  material_lab: { title: '충돌 재질 실험실', description: '나무, 유리, 물, 돌에서 같은 충돌이 어떻게 달라지는지 확인합니다.', scene: 'surface', poster: 322, material: 'glass' },
  surface_response: { title: '피격 윤곽과 표면 자국', description: '장갑판 윤곽, 서리·그을음·균열 자국, 방향 경고와 저섬광 프리셋을 확인합니다.', scene: 'surface', poster: 1320, material: 'metal' },
  counter_step: { title: '반격과 연속 타격', description: '대시, 연속 타격, 반사, 마무리 타격의 박자와 정점을 비교합니다.', scene: 'targets', poster: 793 },
  range_patterns: { title: '투사체 패턴', description: '단발, 연사, 관통, 범위 충돌을 변형으로 비교합니다.', scene: 'range', poster: 245 },
  guided_fireball: { title: '가변 궤적 파이어볼', description: '궤적과 사거리, 속도, 폭발 범위를 바꾸면 실제 착탄점과 시간이 함께 바뀝니다.', scene: 'range', poster: 890 },
  element_sound_lab: { title: '충격·불·얼음·번개 효과음', description: '네 가지 효과음에서 첫 타격, 중심 음색, 잔향을 차례로 비교합니다.', poster: 150 },
  harmonic_workbench: { title: '질감 합성음 공방', description: '충격, 화염, 서리, 번개의 어택·본체·잔향 파형과 질감 샘플을 따로 비교합니다.', poster: 140 },
  guided_fire_arrow: { title: '파이어 애로우', description: '단발·분열·관통·곡사를 프리셋에서 선택합니다.', scene: 'range', poster: 610 },
  frost_spell: { title: '블리자드 주문', description: '즉시 빙결, 이동하는 냉기 전선, 반복 타격을 비교합니다.', scene: 'range', poster: 780 },
  storm_patterns: { title: '낙뢰 패턴', description: '한 지점, 연쇄, 지형 전파, 여러 지점 낙뢰와 돌·물의 접촉 흔적을 비교합니다.', scene: 'mine', poster: 745, material: 'stone' },
  snowfall_environment: { title: '환경용 눈보라', description: '눈송이와 지면 눈안개를 잔눈, 돌풍, 화이트아웃으로 비교합니다.', scene: 'weather', poster: 2900 },
  stormglass_weather: { title: '지붕 아래 날씨 실험실', description: '눈보라, 빗물 파문, 낮은 안개와 거리만큼 늦게 도착하는 천둥을 비교합니다.', scene: 'weather', poster: 2830 },
  shooter_ricochet: { title: '탄환 반사와 관통', description: '표면 방향에 맞춘 도탄과 관통을 확인합니다.', scene: 'range', poster: 670 },
  drone_reload_loop: { title: '드론 발사와 장전', description: '발사·휴지·장전·복귀 프레임의 마커가 조명과 기구음을 제어합니다.', scene: 'range', poster: 612 },
  platform_contacts: { title: '플랫포머 접촉', description: '발 착지, 벽 접촉, 미끄러짐, 이중 점프의 시각 신호입니다.', scene: 'terrain', poster: 1060 },
  reward_reveal: { title: '보상 공개', description: '획득, 강화, 희귀 보상에 다른 시각 피드백을 씁니다.', scene: 'puzzle', poster: 1060 },
  mine_resonance: { title: '동굴 채굴과 공명', description: '재질별 채굴 효과와 벽을 우회해 아래층으로 이어지는 타일 파동을 비교합니다.', scene: 'mine', poster: 585, material: 'glass' },
  load_test: { title: '충돌과 구조물 하중', description: '튕김과 마찰, 하중 경고와 보강재의 파손을 비교합니다.', scene: 'bridge', poster: 1140, material: 'wood' },
  screen_alert: { title: '상태와 경보', description: '완료, 긴급 알림, 회의 전환을 화면 좌표에 배치합니다.', scene: 'puzzle', poster: 879 },
  board_feedback: { title: '보드게임 피드백', description: '착수, 금수, 승리선에 서로 다른 시각·사운드 신호를 보냅니다.', scene: 'board', poster: 1130 },
  window_hours: { title: '창가의 대화와 시간대', description: '화자 강조와 화면 전환에 맞춰 빗소리와 실내 환경음을 넘깁니다.', scene: 'dialogue', poster: 1300 },
  beacon_director: { title: '중계소 조명과 카메라 연출', description: '카메라 회전, 이동 조명, 자막, 사운드를 같은 마커에 연결하고 취소와 건너뛰기를 비교합니다.', scene: 'relay', poster: 1420 },
  signal_relay: { title: '신호 중계소', description: '정비 드론의 접촉 시점을 바꿔 모션·섬광·효과음·히트스톱을 함께 조정합니다.', scene: 'relay', poster: 1020 },
  motion_trace_lab: { title: '잔상·스미어 실험실', description: '같은 이동에서 포즈 기준, 거리 기준, 연속 리본, 스미어를 비교합니다.', scene: 'range', poster: 544 },
  motion_route_lab: { title: '루트 이동과 방향 전환', description: '독립 포즈와 루트 궤적을 편집하고, 방향 전환과 정지에 효과를 맞춥니다.', scene: 'range', poster: 765 },
  survey_walk: { title: '탐사 로봇 걸음 클립', description: '시트 프레임의 노출 시간과 발 접촉 지점을 편집하고, 루트 이동과 제자리 걸음을 비교합니다.', scene: 'relay', poster: 505 },
  courier_steps: { title: '숲 배달부의 발걸음', description: '숲길에서 카툰 캐릭터의 걸음과 접지 소리를 재생하고 시연 캐릭터를 바꿔 봅니다.', scene: 'woodland', poster: 660 },
  patrol_scene: { title: '숲길 순찰', description: '같은 캐릭터를 여러 배역에 배치하고 코드 장면 두 가지를 비교합니다.', scene: 'woodland', poster: 680 },
  survey_fixtures: { title: '탐사 모션 팩', description: '스프라이트 시트로 만든 걸음과 생성 스프라이트를 쓰는 밸브 점검 모션을 함께 엽니다.' },
  field_operator: { title: '탐사 로봇 상태와 장비', description: '플랫포머, 퍼즐, 슈팅 입력을 바꿔 이동과 피격을 비교하고 같은 손 접점에 장비를 연결합니다.', scene: 'relay', poster: 720 },
  parameter_lab: { title: '팔레트와 파라미터 실험실', description: '벡터·색상 세트·커브를 공유하고, 하나의 강도로 빛과 파편 크기를 바꿉니다.', scene: 'range', poster: 638 },
  component_lab: { title: '중첩 구성요소 실험실', description: '착탄·잔불·공명음을 연결하고, 파라미터와 프리셋을 따로 겹쳐 봅니다.', scene: 'range', poster: 960 },
  flight_response_lab: { title: '유도·도탄 실험실', description: '속도 곡선, 가속 구역, 재질별 반사와 분열탄의 개별 착탄을 비교합니다.', scene: 'range', poster: 646 },
  flight_corridor: { title: '협로 투사체 실험실', description: '좁은 벽과 모서리에서 관통·도탄·착탄을 비교하고, 엔진 충돌 기록을 타임라인에서 확인합니다.', scene: 'range', poster: 744 },
  fieldcraft_lab: { title: '광역·광선 실험실', description: '안전 구역, 광선 차단, 이동 전선, 재질별 타일 반응과 예고·잔류 시간을 비교합니다.', scene: 'mine', poster: 1020 },
  faultline_watch: { title: '지형 균열과 안전지대', description: '게임 신호로 광역을 시작·취소하고, 바닥 균열의 시각 범위와 타격 범위를 겹쳐 봅니다.', scene: 'mine', poster: 730 },
  particle_foundry: { title: '입자 주조 실험실', description: '방출 속도, 이동 소용돌이, 경사면의 반사와 마찰, 텍스처 가장자리 마스크를 비교합니다.', scene: 'range', poster: 772 },
  particle_emitter_study: { title: '입자 방출 도형', description: '점·선·원호·마스크 외곽을 나란히 놓고 원호의 중심과 가장자리 밀도를 조절합니다.', scene: 'terrain', poster: 490 },
  rail_contact_particles: { title: '움직이는 발판의 잔여 입자', description: '발판에 붙은 금빛 파편과 월드에 남은 청록색 입자의 이동을 비교합니다.', scene: 'surface', poster: 970 },
  surface_audio_lab: { title: '재질·이동 효과음 실험실', description: '발걸음, 표면 마찰, 파열, 통과음, 전기와 얼음의 레이어를 들어 봅니다.', scene: 'surface', poster: 1010 },
  contact_studio: { title: '발걸음과 장비 작업실', description: '신발과 바닥을 바꾸고, 낮은 접촉음·재질별 파손음·장치가 열리고 닫히는 소리를 비교합니다.', scene: 'surface', poster: 135 },
  shield_impact: { title: '방패 방어와 파손', description: '철·나무·수정 방패가 공격을 막고 부서지는 소리를 재질별로 비교합니다.', scene: 'surface', poster: 160 },
  mix_bridge_lab: { title: '믹싱·차폐 실험실', description: '벽 너머 소리와 버스 한도, 레이어별 재생 속도를 비교합니다.', scene: 'range', poster: 720 },
  valve_gallery: { title: '밸브실 공간음', description: '밸브 소리가 거리, 문 열림, 실내와 동굴의 잔향에 따라 달라지고 경보음은 환경음을 낮춥니다.', scene: 'surface', poster: 1240 },
  reservoir_loop: { title: '저수지 환경음', description: '화로, 펌프, 중계 장치의 반복 범위를 샘플 단위로 편집하고 활동량에 따라 바뀌는 믹스를 확인합니다.', scene: 'surface', poster: 780 },
  relay_score: { title: '중계소의 적응형 음악', description: '음악과 시각 효과가 같은 박자를 따르고, 상황에 따라 다음 박이나 마디에서 반주가 바뀝니다.', scene: 'relay', poster: 8540 },
  jingle_signals: { title: '성공·실패·보상 징글', description: '6/8박자에서 같은 음계와 반주를 쓰는 세 가지 징글을 비교합니다.' },
  prism_repeater: { title: '프리즘 연사', description: '빛의 연사, 유리 파편, 발사 뒤 잔광을 확인합니다.', scene: 'range', poster: 610 },
  drone_range: { title: '궤도 드론 사격장', description: '드론의 총구와 탄도, 방패의 피격 시점을 비교합니다.', scene: 'range', poster: 580 },
  twin_drone_range: { title: '쌍발 드론 훈련', description: '두 드론이 회전하는 편대에서 번갈아 발사하는 시각과 총구 위치를 따로 확인합니다.', scene: 'range', poster: 570 },
  aurora_bastion: { title: '오로라 결계', description: '안전한 출입구를 남기고 주문의 예고, 파동과 잔류를 비교합니다.', scene: 'range', poster: 1395 },
  dusk_rainline: { title: '황혼의 비 전선', description: '월드 좌표를 따라 구름, 빗줄기, 물결이 차례로 지나갑니다.', scene: 'weather', poster: 2050 },
  soft_ui_sound: { title: 'UI 효과음 모음', description: '탐색, 승인, 거절, 완료 효과음을 재질과 강도를 바꿔 비교합니다.', scene: 'puzzle', poster: 610 },
  relay_intercept: { title: '중계소 펄스 전환', description: '드론이 착지해 에너지 펄스를 반사하면 중계 장치 네 곳에 차례로 신호가 켜집니다.', scene: 'relay', poster: 1775, material: 'metal' },
  inspection_cycle: { title: '점검 드론', description: '이벤트와 속도 조건에 따라 대기·접근·스캔 모션을 전환합니다.', scene: 'relay', poster: 890 },
  recovery_drill: { title: '드론 복구 훈련', description: '방어, 반동, 전력 손실, 전송 성공에 서로 다른 모션·빛·소리를 연결합니다.', scene: 'relay', poster: 732 },
  air_recovery: { title: '공중 충격과 착지', description: '이동, 이륙, 공중 피격, 착지의 전이와 서로 다른 히트스톱을 확인합니다.', scene: 'relay', poster: 824 },
  mixed_patrol_scene: { title: '도보·공중 정찰', description: '지형에 접지한 정찰병과 별도 높이를 가진 드론의 루트 위치를 조절합니다.', scene: 'woodland', poster: 530 },
  ranger_split_rig: { title: '레인저 보행·조준', description: '하체가 이동하는 동안 상체의 조준각과 총구에 붙은 이펙트를 따로 조절합니다.', scene: 'range', poster: 550 },
  frost_field_kit: { title: '서리술사의 초상과 아이템', description: '초상 프레임, 장비 아이콘, 형태가 다른 위험 표시를 개별 에셋으로 내보냅니다.' },
  pressure_front: { title: '압력 전선', description: '부채꼴 경보가 넓은 압력 파동으로 바뀌고 카메라와 잔류 입자가 뒤따릅니다.', scene: 'relay', poster: 1205 },
  landing_profile: { title: '착지 실험실', description: '흙과 물에서 발자국·착지·급정지에 반응하는 파편과 소리를 비교합니다.', scene: 'terrain', poster: 1075, material: 'dirt' },
  fire_breath_collection: { title: '불꽃 브레스 네 가지', description: '짧은 분사, 지속 분사, 왕복 훑기, 바닥에 남는 잔불을 같은 시퀀스에서 비교합니다.', scene: 'range', poster: 975 },
  blizzard_front_kit: { title: '블리자드 전선과 서리 장판', description: '시야를 가리는 눈보라, 이동 빙결, 장판과 위험도 게이지를 함께 시험합니다.', scene: 'weather', poster: 2150 },
  ballistics_range_pack: { title: '슈팅 훈련장 팩', description: '유도 탄도와 도탄, 광선, 금속 충돌음과 발사체 아이콘을 묶었습니다.', scene: 'range', poster: 4150 },
  platform_contacts_pack: { title: '플랫포머 접점 팩', description: '지면 착지, 벽차기, 이중 점프, 도약 표식과 재질별 접촉음을 살펴봅니다.', scene: 'terrain', poster: 2270 },
  puzzle_board_pack: { title: '퍼즐 판과 결과 피드백', description: '연쇄, 잘못된 배치, 성공 보상과 판 UI 스킨을 함께 편집합니다.', scene: 'board', poster: 840 },
  shifting_weather_pack: { title: '날씨 전환과 환경음 팩', description: '비·눈·안개, 시차 배경과 긴 환경음 루프를 같은 장소에 배치합니다.', scene: 'weather', poster: 3120 },
  prop_interaction_pack: { title: '정비소 소품 팩', description: '상자, 미닫이문, 선로 스위치의 모션과 접촉 마커, 재질음, 작동 범위를 확인합니다.', scene: 'relay', poster: 1800 },
  frost_gate_workbench: { title: '빙결 관문', description: '경고 범위, 이동하는 냉기 전선, 얼음 파편의 접촉과 소멸, 빙결 문자를 확인합니다.', scene: 'range', poster: 1080 },
  expedition_wardrobe: { title: '장비 교체형 탐사 캐릭터', description: '색상과 장비 조합을 고르고 걷기, 공격 취소, 승하차 전환을 재생합니다.', scene: 'platform', poster: 910 },
  torchtrap_room: { title: '횃불과 함정이 있는 던전 방', description: '타일 위에서 탐사 캐릭터와 횃불을 재생하고 발밑 재질, 함정, 동전 획득을 시험합니다.' },
};

const mineTiles = Array.from({ length: 15 * 7 }, (_, index) => {
  const col = index % 15;
  const row = Math.floor(index / 15);
  const material = col > 10 && row > 3 ? 'water' : col < 5 ? 'dirt' : (col + row * 3) % 7 < 2 ? 'glass' : 'stone';
  const links = row === 4 && (col === 10 || col === 11) ? [`tile-${index + (col === 10 ? 1 : -1)}`] : undefined;
  return { id: `tile-${index}`, col, row, x: 26 + col * 22, y: 31 + row * 22, material, blocked: col === 7 && row !== 4,
    ...(material === 'water' && { level: -1 }), ...(links && { links }) };
});
const board = { origin: { x: 124, y: 49 }, cellSize: 17, cell: [2, 4], winningLine: [[2, 4], [3, 4], [4, 4], [5, 4], [6, 4]] };
const { boardCell, boardLine } = boardPositions(board);
const relayNodes = [
  { id: 'relay-a', x: 302, y: 109 },
  { id: 'relay-b', x: 211, y: 91 },
  { id: 'relay-c', x: 148, y: 92 },
  { id: 'relay-d', x: 63, y: 123 },
];
const fireballContacts = {
  ground: { at: 640, kind: 'impact', point: { x: 199, y: 147 }, normal: { x: 0, y: -1 }, material: 'stone' },
  wall: { at: 570, kind: 'impact', point: { x: 184, y: 111 }, normal: { x: -1, y: 0 }, material: 'metal' },
  target: { at: 710, kind: 'impact', point: { x: 221, y: 102 }, normal: { x: -1, y: 0 }, material: 'wood' },
};

export function combatSample(inputs, point) {
  const { preview_outcome: outcome = 'hit', preview_tempo: tempo = 'normal', preview_facing: facing = 'right' } = inputs;
  const rate = tempo === 'fast' ? 0.72 : tempo === 'slow' ? 1.25 : 1;
  const time = (value) => Math.round(100 + (value - 100) * rate);
  const direction = facing === 'left' ? 180 : 0;
  const before = { x: point.x + 12, y: point.y };
  const normal = facing === 'floor' ? { x: 0, y: -1 }
    : facing === 'wall' || facing === 'left' ? { x: 1, y: 0 } : { x: -1, y: 0 };
  const reaction = ['combo', 'team', 'cancel', 'defeat'].includes(outcome) ? 'hit' : outcome;
  const contact = { at: time(485), outcome: reaction, point, normal, target: 'receiver', speed: 148, before,
    ...(reaction === 'hit' && { after: { x: before.x + (direction ? -36 : 36), y: before.y - 9 }, displacementTime: 180 }) };
  const contacts = outcome === 'combo' ? [contact,
    { ...contact, at: time(550) },
    { ...contact, at: time(585), target: 'second', point: { x: point.x + 26, y: point.y - 9 } },
    { ...contact, at: time(610), target: 'third', point: { x: point.x + 46, y: point.y + 11 } },
  ] : outcome === 'cancel' ? [] : [contact];
  return { direction, attack: {
    start: 100, release: time(350), recovery: time(800), end: time(1120), contacts,
    fullCharge: 525, minTargetInterval: 100, maxConcurrent: 2, impactWindow: 240,
    ...(outcome === 'cancel' && { stop: time(295), stopReason: 'hit' }),
    ...(outcome === 'defeat' && { stop: time(570), stopReason: 'defeat' }),
  } };
}

export function energyArenaScene() {
  return {
    anchors: { 'focus-target': { x: 312, y: 102 }, 'mirror-focus': { x: 291, y: 107 } },
    anchorTracks: {
      'left-hand': [{ at: 0, x: 52, y: 96 }, { at: 165, x: 87, y: 77 }, { at: 395, x: 94, y: 103 }],
      'right-hand': [{ at: 0, x: 94, y: 138 }, { at: 165, x: 123, y: 126 }, { at: 395, x: 111, y: 110 }],
    },
    beamDuel: {
      start: 815, stop: 1470, fade: 190, left: { x: 47, y: 109 }, right: { x: 317, y: 104 },
      samples: [
        { at: 815, leftPower: 51, rightPower: 66 },
        { at: 960, leftPower: 80, rightPower: 36 },
        { at: 1135, leftPower: 48, rightPower: 87 },
        { at: 1330, leftPower: 90, rightPower: 39 },
        { at: 1470, leftPower: 99, rightPower: 18 },
      ],
    },
    beamHits: [
      { name: 'glass-pass', kind: 'pass', at: 457, point: { x: 145, y: 105 } },
      { name: 'angled-mirror', kind: 'reflect', at: 532, point: { x: 217, y: 103 }, normal: { x: -0.8, y: -0.6 } },
      { name: 'shield-stop', kind: 'stop', at: 621, point: { x: 307, y: 102 } },
    ],
    beamObstacles: [{
      x: 227, y: 91, width: 7, height: 68, material: 'metal',
      track: [{ at: 1260, x: 227, y: 95 }, { at: 1540, x: 190, y: 61 }],
    }],
  };
}

export function violetEnclosureScene(inputs) {
  const scope = inputs.scope ?? 'bounded';
  const actor = scope === 'bounded';
  const screen = scope === 'screen';
  const space = screen ? 'screen' : actor ? 'actor' : 'world';
  const xy = (x, y) => ({ x: screen ? x / 360 : actor ? x - 153 : x, y: screen ? y / 200 : actor ? y - 101 : y });
  const polygon = (id, points) => ({ type: 'polygon', id, points: points.map(([x, y]) => xy(x, y)) });
  const circle = (id, x, y, radius) => ({ type: 'circle', id, ...xy(x, y), radius: screen ? radius / 200 : radius });
  const frame = (at, ...shapes) => ({ at, shapes });
  const worldRoom = (x, y, width, height, links = []) => ({ linked: true, links, frames: [
    frame(0, { id: 'room', x, y, width, height }),
  ] });
  const linked = { space, ...(actor && { anchor: 'enclosure-core' }) };
  const limited = [[104, 63], [198, 58], [235, 114], [181, 151], [109, 140], [78, 102]];
  const arena = [[38, 32], [298, 27], [327, 103], [296, 164], [49, 170], [22, 102]];
  const full = [[5, 5], [180, 4], [355, 5], [354, 195], [180, 197], [5, 194]];
  const boundary = screen ? full : actor ? limited : arena;
  const fold = (factor, offset = 0) => boundary.map(([x, y]) => [
    153 + (x - 153) * factor + offset, 100 + (y - 100) * factor,
  ]);
  return sceneFromGameEvent({
    anchorTracks: { 'enclosure-core': [{ at: 0, x: 153, y: 101 }, { at: 820, x: 153, y: 101 },
      { at: 1450, x: 172, y: 91 }, { at: 2130, x: 173, y: 99 }] },
    domains: {
      main: { ...linked, priority: 1, frames: [
        frame(0, polygon('edge', fold(0.15))),
        frame(490, polygon('edge', boundary)),
        frame(1050, polygon('edge', boundary)),
        frame(1340, polygon('edge', fold(0.69, -23)), circle('outer-cell', 204, 112, actor ? 27 : 42)),
        frame(1720, polygon('edge', boundary)),
        frame(2350, polygon('edge', fold(0.82))),
      ] },
      safe: { ...linked, frames: [frame(0, circle('hole', 148, 103, 12)), frame(720, circle('hole', 187, 99, 20))] },
      'safe-preview': { ...linked, frames: [frame(0, circle('hole', 187, 99, 20))] },
      'overlap-zone': { ...linked, priority: 4, blend: inputs.overlap ?? 'replace', frames: [
        frame(0, circle('overlap', 202, 124, 12)),
        frame(690, circle('overlap', 208, 121, actor ? 32 : 52)),
        frame(2040, circle('overlap', 193, 104, 17)),
      ] },
      west: worldRoom(21, 115, 64, 53, ['east']),
      east: worldRoom(250, 41, 66, 52),
      isolated: worldRoom(307, 131, 39, 52),
    },
    domainRoutes: [{ entry: 'west', at: 550, step: 300 }],
    domainPaths: [
      { name: 'shot', domain: 'main', points: [{ at: 590, x: -24, y: 112 }, { at: 980, x: 382, y: 112 }] },
      { name: 'listener', domain: 'main', subject: 'listener', points: [
        { at: 790, x: -16, y: 100 }, { at: 1220, x: 147, y: 100 }, { at: 1780, x: 380, y: 100 },
      ] },
    ],
  });
}

function elementalScene(chainStyle) {
  const runner = [{ at: 5060, x: 104, y: 112 }, { at: 5470, x: 172, y: 112 }, { at: 6020, x: 252, y: 104 },
    { at: 6550, x: 303, y: 95 }];
  const tiles = [
    ['floor', 193, 116, 0, 0, 'metal', 1],
    ['east', 215, 116, 1, 0, 'water', 0.9],
    ['far-east', 237, 116, 2, 0, 'stone', 0.68],
    ['insulator', 259, 116, 3, 0, 'stone', 0],
    ['unpowered', 281, 116, 4, 0, 'metal', 1],
    ['drain', 193, 140, 0, 1, 'water', 0.73],
    ['far-drain', 193, 161, 0, 2, 'water', 0.91],
    ['west', 171, 116, -1, 0, 'water', 0.85],
  ];
  return sceneFromGameEvent({
    impact: { x: 193, y: 116 },
    beamObstacles: [{ x: 138, y: 82, width: 13, height: 31, material: 'stone' }],
    anchors: { nozzle: { x: 66, y: 98 }, vent: { x: 112, y: 86 }, basin: { x: 172, y: 126 } },
    entities: [
      { id: 'near', x: 169, y: 77 }, { id: 'high', x: 231, y: 46 }, { id: 'far', x: 268, y: 89 },
      { id: 'left', x: 127, y: 109 }, { id: 'low', x: 249, y: 142 }, { id: 'out', x: 330, y: 30, active: false },
    ],
    chain: { rule: chainStyle, range: 91, branches: 2 },
    terrainGraph: tiles.map(([id, x, y, col, row, material, conductivity]) => ({ id, x, y, col, row, material, conductivity })),
    domains: { poison: { frames: [{ at: 0, shapes: [{ type: 'rect', x: 111, y: 83, width: 123, height: 54 }] }] } },
    domainPaths: [{ name: 'runner', domain: 'poison', points: runner }],
    anchorTracks: { runner },
    elementContacts: [{ at: 6280, reaction: 'evaporation', point: { x: 110, y: 119 } },
      { at: 6580, reaction: 'electrified_water', point: { x: 193, y: 116 } }],
  });
}

function particleCourse() {
  return sceneFromGameEvent({
    impact: { x: 65, y: 81 },
    anchors: {
      tile_spray: { x: 46, y: 62 }, wall_spray: { x: 110, y: 91 }, launch_pad: { x: 225, y: 50 },
      pool_drop: { x: 310, y: 69 }, rain_column: { x: 74, y: 92 }, dust_column: { x: 266, y: 89 }, ash_column: { x: 171, y: 87 },
    },
    anchorTracks: { wake: [
      { at: 1540, x: 38, y: 144 }, { at: 1680, x: 75, y: 126 }, { at: 1830, x: 117, y: 63 },
      { at: 1965, x: 162, y: 68 }, { at: 2090, x: 195, y: 130 }, { at: 2210, x: 249, y: 154 },
      { at: 2350, x: 328, y: 90 },
    ] },
    particleSurfaces: [
      { name: 'sloped-tile', x: 64, y: 119, length: 62, depth: 5, angle: -13, material: 'stone', friction: 0.21, bounce: 0.63 },
      { name: 'tile-base', x: 89, y: 159, length: 100, depth: 8, material: 'metal', friction: 0.06, bounce: 0.78 },
      { name: 'rotating-wall', x: 150, y: 106, length: 68, depth: 4, angle: 88, material: 'metal', friction: 0.12, bounce: 0.75,
        track: [{ at: 0, x: 150, y: 106, angle: 88 }, { at: 470, x: 150, y: 106, angle: 87 },
          { at: 910, x: 165, y: 108, angle: 46 }, { at: 1690, x: 156, y: 102, angle: 91 }] },
      { name: 'moving-platform', x: 222, y: 127, length: 47, depth: 6, material: 'wood', response: 'stick',
        track: [{ at: 0, x: 199, y: 128 }, { at: 530, x: 219, y: 124 }, { at: 1120, x: 246, y: 115 },
          { at: 1800, x: 217, y: 134 }, { at: 2400, x: 242, y: 118 }] },
      { name: 'shallow-pool', x: 310, y: 143, length: 59, depth: 5, material: 'water', friction: 0.94 },
    ],
    particleForces: [
      { kind: 'wind', x: 139, y: 30, width: 151, height: 96, fade: 24, force: { x: 117, y: -36 } },
      { kind: 'radial', x: 147, y: 62, radius: 81, strength: -440 },
      { kind: 'radial', x: 193, y: 108, radius: 77, strength: 365 },
    ],
  });
}

function projectedDepthScene(effect, inputs) {
  const value = (name) => inputs[name] ?? effect.inputs[name].default;
  const layout = value('layout');
  const heightUnit = value('track_unit');
  const pixelsPerUnit = 64;
  const units = heightUnit === 'unit' ? pixelsPerUnit : 1;
  const air = layout === 'air_lane';
  const side = layout === 'side_view';
  const launch = { x: 73, y: 112 };
  const impact = { x: 259, y: side ? 132 : 123 };
  const hull = [[0.2, 0.16], [0.31, 0.05], [0.66, 0.08], [0.81, 0.29], [0.98, 0.48], [0.85, 0.66],
    [0.77, 0.89], [0.57, 1], [0.41, 0.8], [0.23, 1], [0.07, 0.91], [0.14, 0.61], [0, 0.47], [0.13, 0.31]];
  const path = [
    [230, launch.x, launch.y + 3, 18, 3, -15], [480, 110, 110, 67, 40, 20], [725, 143, 109, 94, 52, 69],
    [940, 178, 111, 41, 70, 125], [1160, 211, 115, -18, 55, 211], [1390, 245, 120, 16, 31, 277],
    [1620, impact.x, impact.y, 14, 0, 344], [1760, 278, 115, 30, 13, 385],
  ];
  return sceneFromGameEvent({
    origin: launch, impact, target: { x: 282, y: 128 },
    projection: { mode: value('projection'), yaw: value('camera_yaw'), horizon: 91, focalLength: 226,
      heightScale: air ? 0.86 : 1, depthSlope: side ? 0.045 : 0.39, heightUnit, pixelsPerUnit },
    anchors: { launch, target: { x: 293, y: 126 } },
    spaceTracks: { lance: path.map(([at, x, y, depth, height, angle]) => ({ at, x, y,
      depth: depth / units, height: (height + (air && at < 1620 ? 12 : 0)) / units, angle })) },
    spatialContacts: [{ at: 1620, track: 'lance', kind: 'impact', point: impact, normal: { x: -0.51, y: 0.37, z: 0.77 } },
      { at: 1850, track: 'lance', kind: 'bounce', point: { x: 282, y: 132 }, normal: { x: 0, y: 0.1, z: 1 } }],
    depthActors: [
      { x: 124, y: 76, width: 31, height: 62, depth: 11, hull, outline: '#87AAAD' },
      { x: 146, y: 69, width: 35, height: 65, depth: 34, hull, outline: '#A89BAF' },
      { x: 202, y: 63, width: 29, height: 64, depth: 84, hull, silhouette: true, outline: '#AFC7DE' },
    ],
    effectAreas: { collapse_lane: [{ x: 220, y: 98, width: 74, height: 51 }] },
    surfaceNormal3D: { x: -0.51, y: 0.37, z: 0.77 },
  });
}

function bossCameraScene(effect, inputs) {
  const view = inputs.view_side ?? effect.inputs.view_side.default;
  const cancel = inputs.cancel_shot ?? effect.inputs.cancel_shot.default;
  return sceneFromGameEvent({
    origin: { x: 91, y: 116 }, target: { x: 255, y: 113 }, impact: { x: 255, y: 113 }, direction: -8,
    cameraView: view, cameraCancels: cancel ? [{ at: 1255, returnMs: 385, view: 'left' }] : [],
    anchors: { nozzle: { x: 127, y: 92 }, target: { x: 255, y: 113 } },
    anchorTracks: {
      origin: [{ at: 0, x: 91, y: 116 }, { at: 735, x: 109, y: 108 }, { at: 1420, x: 127, y: 114 }, { at: 2840, x: 93, y: 116 }],
      target: [{ at: 0, x: 255, y: 113 }, { at: 1420, x: 255, y: 113 }, { at: 1590, x: 268, y: 108 }, { at: 2840, x: 257, y: 113 }],
      nozzle: [{ at: 0, x: 113, y: 94 }, { at: 735, x: 129, y: 87 }, { at: 1420, x: 145, y: 93 }, { at: 2840, x: 113, y: 94 }],
    },
  });
}

export function sampleScene(effect, origin, inputs = {}) {
  const fromAbove = effect.name === 'shooter_ricochet' && (inputs.range_view ?? effect.inputs?.range_view?.default) === 'top';
  const scene = fromAbove ? 'range-top' : examples[effect.name]?.scene ?? 'terrain';
  const intercept = effect.name === 'relay_intercept';
  const fields = effect.name === 'fieldcraft_lab';
  const entities = intercept ? relayNodes : fields ? mineTiles.filter(({ row, col }) => row % 2 && col % 3 === 1)
    : effect.name === 'range_patterns' ? [127, 177, 222].map((x, i) => ({ id: `receiver-${i}`, x, y: 103 }))
    : scene === 'crowd' ? Array.from({ length: 34 }, (_, index) => ({
    id: `drone-${index}`, x: 25 + index * 73 % 308, y: 67 + index * 31 % 99,
  })) : [4, 9, 17, 23, 27].map((index) => ({
    id: `target-${index}`, x: index * tile + 6, y: ground[index] - 12,
  }));
  const impact = fromAbove ? { x: 268, y: 58 } : intercept ? { x: 205, y: 116 } : scene === 'relay' ? { x: 226, y: 92 } : scene === 'range' ? { x: 155 + origin * 6, y: 98 }
    : scene === 'mine' ? { x: origin * tile + 6, y: 119 } : { x: origin * tile + 6, y: 115 };
  const contactPreset = inputs.preview_contact ?? effect.inputs?.preview_contact?.default;
  const take = inputs.take ?? effect.inputs?.take?.default;
  const actorTest = inputs.scene_type ?? effect.inputs?.scene_type?.default;
  const contact = effect.name === 'guided_fireball' && Object.hasOwn(fireballContacts, contactPreset) ? fireballContacts[contactPreset] : undefined;
  const flightContacts = contact ? [contact] : effect.name === 'flight_corridor' && contactPreset === 'host' ? [
    { at: 370, kind: 'pierce', point: { x: 121, y: 98 }, normal: { x: -1, y: 0 }, material: 'glass' },
    { at: 560, kind: 'bounce', point: { x: 181, y: 118 }, normal: { x: 0, y: -1 }, material: 'metal' },
    { at: 805, kind: 'impact', point: { x: 239, y: 67 }, normal: { x: 0, y: 1 }, material: 'stone' },
  ] : fromAbove && contactPreset === 'bounce' ? [
    { at: 540, kind: 'bounce', point: { x: 213, y: 90 }, normal: { x: -1, y: 0 }, material: 'metal' },
  ] : fromAbove && contactPreset === 'pierce' ? [
    { at: 460, kind: 'pierce', point: { x: 168, y: 116 }, material: 'glass' },
  ] : contactPreset === 'bounce' ? [
    { at: 560, kind: 'bounce', point: { x: 128, y: 145 }, normal: { x: 0, y: -1 } },
    { at: 994, kind: 'impact', point: { x: impact.x, y: impact.y } },
  ] : contactPreset === 'pierce' ? [
    { at: 430, kind: 'pierce', point: { x: 128, y: 100 } },
    { at: 525, kind: 'pierce', point: { x: 177, y: 100 } },
    { at: 670, kind: 'impact', point: { x: impact.x, y: impact.y } },
  ] : undefined;
  return {
    scene, width: 360, height: 200, entities,
    impact,
    ...(effect.name === 'combat_exchange' && combatSample(inputs, impact)),
    ...(effect.name === 'energy_arena' && energyArenaScene()),
    ...(effect.name === 'sound_palette_lab' && {
      beamDuel: { start: 5050, stop: 5930, fade: 180, left: { x: 68, y: 106 }, right: { x: 286, y: 106 }, samples: [
        { at: 5050, leftPower: 60, rightPower: 60 }, { at: 5270, leftPower: 115, rightPower: 19 },
        { at: 5520, leftPower: 32, rightPower: 110 }, { at: 5790, leftPower: 105, rightPower: 32 },
        { at: 5930, leftPower: 80, rightPower: 40 },
      ] },
    }),
    ...(effect.name === 'sound_sync_studio' && {
      locale: inputs.voice_locale ?? effect.inputs.voice_locale.default,
      listener: { x: 92, y: 96 }, impact: { x: 258, y: 99 },
      anchors: { flyway: { x: 105, y: 93 } }, anchorTracks: { flyway: [
        { at: 1200, x: 105, y: 93 }, { at: 1510, x: 152, y: 94 }, { at: 1850, x: 218, y: 94 }, { at: 2200, x: 260, y: 97 },
      ] },
      audioObstacles: [{ x: 167, y: 72, width: 20, height: 51, openness: 1, transmission: .18, track: [
        { at: 1200, x: 167, y: 72, openness: 1 }, { at: 1490, x: 167, y: 72, openness: .85 },
        { at: 1750, x: 171, y: 72, openness: .05 }, { at: 2020, x: 181, y: 72, openness: .12 }, { at: 2200, x: 181, y: 72, openness: .86 },
      ] }],
      motionSignals: [{ at: 390, event: 'arm' }, { at: inputs.interruption === 'finish' ? 4100 : 2850, event: 'release' }],
    }),
    ...(effect.name === 'editor_rehearsal' && {
      origin: { x: 93, y: 114 }, impact: { x: 265, y: 96 },
      domains: { workshop: { frames: [{ at: 0, shapes: [{ id: 'outline', type: 'rect', x: 203, y: 60, width: 119, height: 75 }] }] } },
    }),
    ...(effect.name === 'violet_enclosure' && violetEnclosureScene(inputs)),
    ...(effect.name === 'elemental_proving_ground' && elementalScene(inputs.chain_style ?? effect.inputs.chain_style.default)),
    ...(effect.name === 'particle_contact_course' && particleCourse()),
    ...(effect.name === 'projected_depth_course' && projectedDepthScene(effect, inputs)),
    ...(effect.name === 'boss_camera_sequence' && bossCameraScene(effect, inputs)),
    ...(effect.name === 'water_glacier' && {
      waterLighting: inputs.light_view ?? effect.inputs.light_view.default,
      impact: { x: 214, y: 123 },
      surfaceNormal: { x: 0, y: -1 },
      weatherSurfaces: [
        { x: 192, y: 87, width: 47, height: 24, kind: 'roof' },
        { x: 48, y: 146, width: 288, height: 10, kind: 'ground' },
      ],
      effectAreas: {
        'ice-bank': [{ x: 205, y: 104, width: 105, height: 47 }],
        windbreak: [{ x: 196, y: 90, width: 40, height: 32 }],
      },
    }),
    ...(effect.name === 'scabbard_flash' && {
      effectAreas: { blade_mouth: [{ x: 97, y: 106, width: 25, height: 24 }] },
    }),
    ...(flightContacts && { flightContacts }),
    ...(effect.name === 'mix_bridge_lab' && {
      listener: { x: 82, y: 118 }, audioObstacles: [{ x: 151, y: 68, width: 24, height: 88 }],
    }),
    ...(effect.name === 'valve_gallery' && {
      anchors: { valve: { x: 286, y: 108 } },
      listener: { x: 286 - (inputs.listener_distance ?? effect.inputs.listener_distance.default), y: 108 },
      audioSpace: inputs.room ?? effect.inputs.room.default,
      audioObstacles: [{ x: 231, y: 75, width: 12, height: 72, transmission: 0.06,
        openness: (inputs.portal ?? effect.inputs.portal.default) / 100 }],
    }),
    ...(effect.name === 'reservoir_loop' && {
      anchors: { vent: { x: 242, y: 100 }, pump: { x: 195, y: 117 }, relay: { x: 110, y: 85 } },
      listener: { x: 225 - (inputs.listener_distance ?? effect.inputs.listener_distance.default), y: 105 },
      ambience: { activity: inputs.activity ?? effect.inputs.activity.default, rate: (inputs.rate ?? effect.inputs.rate.default) / 100 },
    }),
    ...(effect.name === 'relay_score' && {
      musicChanges: take === 'calm' ? [] : take === 'arc' ? [
        { at: 4370, state: 'alert', quantize: 'bar' }, { at: 8190, state: 'battle', quantize: 'beat' }, { at: 10300, state: 'idle', quantize: 'end' },
      ] : [{ at: 4370, state: 'battle', quantize: take === 'phrase' ? 'end' : take }],
    }),
    ...(effect.name === 'jingle_signals' && { musicChanges: [{ at: 0, state: inputs.outcome ?? effect.inputs.outcome.default }] }),
    ...(effect.name === 'field_operator' && {
      anchors: { actor: { x: 120, y: 121 } }, motionSpeed: actorTest === 'shooter' ? 172 : 93,
      direction: actorTest === 'shooter' ? 180 : 0,
      equipment: { tool: actorTest === 'puzzle' ? 'signal' : actorTest === 'shooter' ? 'coolant' : 'probe' },
      motionSignals: actorTest === 'puzzle' ? [{ at: 460, event: 'use' }, { at: 1070, event: 'settle' }]
        : actorTest === 'shooter' ? [{ at: 170, event: 'move', speed: 158 }, { at: 698, event: 'use' },
          { at: 867, event: 'cancel' }, { at: 1210, event: 'dodge' }, { at: 1810, event: 'settle' }]
          : [{ at: 146, event: 'move', speed: 96 }, { at: 652, event: 'jump' },
            { at: 1052, event: 'land' }, { at: 1354, event: 'settle' }, { at: 1660, event: 'use' }, { at: 2240, event: 'settle' }],
    }),
    ...(effect.name === 'expedition_wardrobe' && {
      anchors: { actor: { x: 98, y: 123 } }, outfit: 'survey', direction: 0, motionSpeed: 96,
      motionSignals: [{ at: 230, event: 'move', speed: 96 }, { at: 835, event: 'use' },
        { at: 1140, event: 'cancel' }, { at: 1480, event: 'mount', speed: 136 }, { at: 2200, event: 'dismount' }],
    }),
    ...(effect.name === 'rig_contact_lab' && {
      origin: { x: 80, y: 127 }, impact: { x: 261, y: 105 }, motionSpeed: 100, outfit: 'field', direction: 0,
      anchors: { orb: { x: 105, y: 100 } }, anchorTracks: { orb: [
        { at: 0, x: 104, y: 105 }, { at: 450, x: 108, y: 98 }, { at: 860, x: 106, y: 95 }, { at: 1010, x: 111, y: 99 },
      ] },
    }),
    ...(effect.name === 'refracted_breath' && {
      anchors: { prism: { x: 196, y: 95 } },
      beamObstacles: [{ x: 196, y: 65, width: 12, height: 57, material: 'metal' },
        { x: 145, y: 76, width: 8, height: 38, material: 'glass' },
        { x: 42, y: 32, width: 9, height: 60, material: 'stone' }],
    }),
    ...(effect.name === 'surface_response' && {
      impact: { x: 185, y: 128 },
      anchors: { plate: { x: 176, y: 102 } },
      surfaceNormal: { x: 0, y: -1 },
      occluders: [{ x: 146, y: 105, width: 69, height: 26, layer: 1 }],
    }),
    ...(effect.name === 'landing_profile' && {
      terrainGraph: Array.from({ length: 15 }, (_, col) => ({ id: `landing-${col}`, col, row: 0, x: col * 24 + 12, y: impact.y,
        material: col < 5 ? 'stone' : col < 10 ? 'dirt' : 'water' })),
      tileResponses: { stone: { color: '#C0CAE6', gain: 1.27 }, dirt: { color: '#AE8D66', life: 1.1 },
        water: { color: '#75C8E7', gain: 0.72, life: 0.5 } },
    }),
    ...(fields && {
      anchors: { focus: { x: 183, y: 101 }, center: { x: 189, y: 102 }, frontpoint: { x: 47, y: 111 } },
      beamObstacles: [{ x: 177, y: 113, width: 14, height: 12 }, { x: 175, y: 70, width: 17, height: 8 }],
      effectAreas: { arena: [{ x: 31, y: 35, width: 294, height: 136 }], safe: [{ x: 168, y: 83, width: 42, height: 40 }] },
      tileResponses: { dirt: { delay: 40, color: '#FFB383', gain: 0.78 }, stone: { color: '#A7C1F8' },
        glass: { delay: 17, color: '#A4F5F3', gain: 1.3 }, water: { delay: 68, color: '#719AF9', life: 1.2 } },
    }),
    ...(effect.name === 'aurora_bastion' && {
      anchors: { center: { x: 187, y: 101 }, frontpoint: { x: 45, y: 103 } },
      effectAreas: { stage: [{ x: 30, y: 31, width: 300, height: 144 }], entrance: [{ x: 149, y: 107, width: 63, height: 50 }] },
    }),
    ...(effect.name === 'faultline_watch' && {
      impact: { x: 68, y: 97 },
      anchors: { breach: { x: 52, y: 91 } },
      fieldSignals: [{ name: 'raise', at: 110 }, { name: 'clear', at: 1070 }, { name: 'raise', at: 1730 }],
      effectAreas: {
        glare: [{ type: 'polygon', points: [{ x: 35, y: 58 }, { x: 297, y: 31 }, { x: 329, y: 153 }, { x: 80, y: 158 }] }],
        hazard: [{ type: 'sector', x: 64, y: 84, radius: 213, innerRadius: 9, angle: 61, direction: 13 }],
        shelter: [{ type: 'circle', x: 161, y: 110, radius: 24 }],
      },
      tileResponses: { stone: { color: '#88A0DD' }, dirt: { color: '#C8AD9B', delay: 26 },
        water: { color: '#8ACFDC', delay: 83, life: 1.4 }, glass: { color: '#B986E9', delay: 18, life: 1.2 } },
    }),
    ...(effect.name === 'dusk_rainline' && { anchors: { frontpoint: { x: 27, y: 104 } } }),
    ...(effect.name === 'flight_response_lab' && {
      flightTargets: [{ at: 420, point: { x: 212, y: 67 } }, { at: 645, point: { x: 270, y: 109 } }],
      flightRegions: [{ x: 84, y: 42, width: 54, height: 125, force: { x: 8, y: -74 } }],
      flightObstacles: [{ x: 176, y: 98, width: 7, height: 70, kind: 'bounce', material: 'alloy' },
        { x: 258, y: 50, width: 10, height: 30, kind: 'impact' }],
      bounceMaterials: { alloy: { restitution: 0.64, deflection: 17 } },
    }),
    ...(effect.name === 'flight_corridor' && {
      target: { x: 272, y: 100 },
      flightTargets: [{ at: 415, point: { x: 204, y: 123 } }, { at: 625, point: { x: 240, y: 69 } }],
      flightObstacles: [{ x: 118, y: 64, width: 3, height: 78, kind: 'pierce', material: 'glass' },
        { x: 179, y: 118, width: 39, height: 5, kind: 'bounce', material: 'metal' },
        { x: 213, y: 62, width: 42, height: 5, kind: 'impact', material: 'stone' },
        { x: 249, y: 71, width: 8, height: 70, kind: 'impact', material: 'stone' }],
      bounceMaterials: { metal: { restitution: 0.76, deflection: 10 } },
    }),
    ...(scene === 'weather' && { worldBounds: { x: -180, y: 0, width: 720, height: 200 } }),
    ...(effect.name === 'frost_spell' && { worldBounds: { x: -52, y: 0, width: 464, height: 200 },
      weatherSurfaces: [{ x: 16, y: 163, width: 328, height: 6, kind: 'ground' }] }),
    ...(effect.name === 'stormglass_weather' && {
      anchors: { gust: { x: 51, y: 118 } },
      effectAreas: { shelter: [{ x: 112, y: 85, width: 71, height: 59 }], awning: [{ x: 149, y: 76, width: 70, height: 49 }] },
      weatherSurfaces: [{ x: 107, y: 78, width: 81, height: 7, kind: 'roof' },
        { x: 45, y: 157, width: 146, height: 5, kind: 'ground' },
        { x: 198, y: 145, width: 119, height: 5, kind: 'water' },
        { x: 289, y: 132, width: 52, height: 8, kind: 'ledge' }],
    }),
    ...(effect.name === 'beacon_director' && {
      anchors: { console: { x: 65, y: 129 } },
      directorSignals: ({ cancel: [{ name: 'abort', at: 1510 }], skip: [{ name: 'skip', at: 2020 }] })[inputs.take ?? effect.inputs?.take?.default] ?? [],
    }),
    ...(intercept && { relayNodes: true, anchors: { pad: { x: 184, y: 143 }, bank: { x: 175, y: 96 } } }),
    ...(effect.name === 'pressure_front' && { anchors: { bank: { x: 195, y: 96 } } }),
    ...(effect.name === 'inspection_cycle' && { motionSignals: [
      { event: 'approach', at: 300, speed: 75 }, { event: 'scan', at: 570 }, { event: 'reset', at: 1530 },
    ] }),
    ...(effect.name === 'air_recovery' && { motionSignals: [
      { event: 'run', at: 140, speed: 95 }, { event: 'jump', at: 530 }, { event: 'contact', at: 783 }, { event: 'land', at: 1110 },
    ] }),
    ...(effect.name === 'recovery_drill' && { motionSignals: [
      { event: 'brace', at: 370 }, { event: 'deflect', at: 650 }, { event: 'reset', at: 1080 },
      { event: 'overload', at: 1370 }, { event: 'reset', at: 1880 },
      { event: 'brace', at: 2160 }, { event: 'transfer', at: 2400 }, { event: 'reset', at: 2920 },
    ] }),
    ...(scene === 'mine' && { terrainGraph: mineTiles }),
    ...(scene === 'bridge' && { surfaceNormal: { x: 0, y: -1 }, impactSpeed: 240, stressRatio: 0.98, anchors: { joint: impact },
      occluders: [{ x: impact.x - 36, y: impact.y, width: 72, height: 7, layer: 1 }] }),
    ...(scene === 'board' && { boardLine, anchors: { cell: boardCell } }),
    ...(effect.name === 'platform_contacts' && { anchors: { actor: { x: impact.x, y: impact.y - 35 } } }),
    ...(scene === 'dialogue' && { sceneId: 'window_room', anchors: { left: { x: 87, y: 101 }, right: { x: 273, y: 101 } } }),
    origin: examples[effect.name]?.origin ?? (fromAbove ? { x: 76, y: 169 } : intercept ? { x: 266, y: 55 } : scene === 'relay' ? { x: 66, y: 111 } : scene === 'range' ? { x: 60, y: 103 }
      : scene === 'crowd' ? { x: origin * tile + 6, y: 112 }
      : scene === 'puzzle' ? { x: 180 + (origin - 15) * tile, y: 102 }
      : scene === 'woodland' ? { x: 70, y: 118 }
      : { x: origin * tile + 6, y: ground[origin] - 2 }),
    terrain: ground.map((y, index) => ({ x: index * tile + 6, y })),
  };
}

function rectangle(context, color, x, y, w, h) {
  context.fillStyle = color;
  context.fillRect(x, y, w, h);
}

function puzzleBoard(canvas, preview) {
  const context = canvas.getContext('2d');
  context.setTransform(canvas.width / 360, 0, 0, canvas.height / 200, 0, 0);
  const background = context.createLinearGradient(0, 0, 360, 200);
  background.addColorStop(0, '#111622');
  background.addColorStop(1, '#25203e');
  rectangle(context, background, 0, 0, 360, 200);
  for (let index = 0; index < 55; index++) {
    rectangle(context, index % 5 ? '#2d3041' : '#50496b', index * 37 % 360, index * 53 % 200, 1, 1);
  }
  rectangle(context, '#1f263c', 23, 62, 314, 80);
  rectangle(context, '#353c57', 23, 62, 314, 1);
  const colors = ['#619ece', '#8268b2', '#a279b6', '#67a1a1', '#747dcc'];
  colors.forEach((color, index) => {
    const x = preview.origin.x + (index - 2) * 52;
    context.beginPath();
    context.roundRect(x - 21, 79, 42, 46, 7);
    context.fillStyle = '#151d31';
    context.fill();
    context.strokeStyle = color;
    context.lineWidth = 1;
    context.stroke();
    context.beginPath();
    context.moveTo(x, 89);
    context.lineTo(x + 10, 102);
    context.lineTo(x, 115);
    context.lineTo(x - 10, 102);
    context.closePath();
    context.stroke();
    rectangle(context, color, x - 2, 100, 4, 4);
  });
}

let weatherBackdrop;

function testChamber(canvas, preview) {
  const context = canvas.getContext('2d');
  context.setTransform(canvas.width / 360, 0, 0, canvas.height / 200, 0, 0);
  const background = context.createLinearGradient(0, 0, 360, 200);
  background.addColorStop(0, '#0d1421');
  background.addColorStop(1, '#242b37');
  rectangle(context, background, 0, 0, 360, 200);
  for (let x = 0; x < 360; x += 24) rectangle(context, '#252d3b', x, 34, 1, 119);
  for (let y = 34; y < 144; y += 24) rectangle(context, '#252d3b', 0, y, 360, 1);
  rectangle(context, '#2a3443', 0, 142, 360, 2);
  rectangle(context, '#151c28', 0, 144, 360, 56);
  rectangle(context, '#30394a', 0, 165, 360, 1);
  for (let x = 9; x < 360; x += 12) rectangle(context, '#394355', x, 164, 1, x % 5 ? 4 : 10);
  const { x, y } = preview.impact;
  const chips = { metal: '#587485', stone: '#7b655d', glass: '#5392a9', wood: '#866033', water: '#3f679b' };
  const surface = chips[preview.material] ?? '#626875';
  if (preview.scene === 'range') {
    rectangle(context, '#596479', 23, 100, 35, 9);
    rectangle(context, '#384356', 18, 107, 28, 20);
    rectangle(context, '#9ba8bd', 40, 101, 19, 4);
    rectangle(context, '#2e394a', 29, 126, 6, 17);
    for (const entity of preview.entities.filter(({ id }) => id.startsWith('receiver-'))) {
      rectangle(context, '#4d5e72', entity.x - 3, entity.y - 11, 6, 22);
      rectangle(context, '#89a2b3', entity.x - 2, entity.y - 8, 1, 16);
      rectangle(context, '#3c4858', entity.x, entity.y + 11, 2, 28);
    }
    rectangle(context, '#343e4d', x + 2, y - 34, 25, 72);
    rectangle(context, surface, x, y - 29, 15, 60);
    rectangle(context, '#abb1bb', x, y - 27, 2, 55);
    for (let i = 0; i < 6; i++) rectangle(context, '#252d38', x + 7, y - 22 + 9 * i, 8, 1);
    rectangle(context, '#525c6b', x + 8, y + 38, 9, 7);
    for (const obstacle of preview.beamObstacles ?? []) {
      if (!obstacle.material) continue;
      const fill = obstacle.material === 'glass' ? '#2A4B62' : obstacle.material === 'metal' ? '#3D4E64' : '#403A49';
      const edge = chips[obstacle.material] ?? '#99AEC2';
      rectangle(context, fill, obstacle.x, obstacle.y, obstacle.width, obstacle.height);
      rectangle(context, edge, obstacle.x, obstacle.y, 1.5, obstacle.height);
      rectangle(context, edge, obstacle.x, obstacle.y, obstacle.width, 1.5);
      for (let y = obstacle.y + 5; y < obstacle.y + obstacle.height - 3; y += 10) {
        rectangle(context, '#9EABC2', obstacle.x + 3, y, 2, 1);
      }
    }
  } else {
    rectangle(context, '#2e3746', x - 43, y + 9, 86, 18);
    rectangle(context, surface, x - 36, y, 72, 12);
    rectangle(context, '#8398a8', x - 35, y, 70, 1);
    for (let i = 0; i < 12; i++) rectangle(context, '#222d3e', x - 31 + 5 * i, y + 4 + i * 7 % 6, 2, 1);
  }
}

function overheadRange(canvas, preview) {
  const context = canvas.getContext('2d');
  context.setTransform(canvas.width / 360, 0, 0, canvas.height / 200, 0, 0);
  rectangle(context, '#111C25', 0, 0, 360, 200);
  rectangle(context, '#21313A', 14, 11, 332, 178);
  for (let x = 26; x < 345; x += 24) rectangle(context, '#2B3E45', x, 13, 1, 174);
  for (let y = 20; y < 188; y += 24) rectangle(context, '#2B3E45', 16, y, 328, 1);
  for (const point of [preview.origin, preview.impact]) {
    context.strokeStyle = '#6B8E91';
    context.lineWidth = 1;
    context.beginPath();
    context.arc(point.x, point.y, 12, 0, Math.PI * 2);
    context.stroke();
    rectangle(context, '#B0C4BC', point.x - 2, point.y - 2, 4, 4);
  }
  const bounce = preview.flightContacts?.find(({ kind }) => kind === 'bounce');
  if (bounce) {
    const { x, y } = bounce.point;
    rectangle(context, '#677985', x, y - 23, 7, 46);
    rectangle(context, '#A6B4BC', x, y - 23, 1, 46);
  }
}

function mineScene(canvas, preview) {
  const context = canvas.getContext('2d');
  context.setTransform(canvas.width / 360, 0, 0, canvas.height / 200, 0, 0);
  rectangle(context, '#0d1222', 0, 0, 360, 200);
  const palette = { stone: '#293140', dirt: '#3b2c39', glass: '#3d3965', water: '#1d495b' };
  for (const { x, y, material, blocked, row } of preview.terrainGraph) {
    rectangle(context, blocked ? '#51525a' : palette[material], x - 10, y - 10, 21, 21);
    rectangle(context, '#687185', x - 10, y - 10, blocked ? 20 : 3 + (row * 3) % 12, 1);
    if (material === 'water') rectangle(context, '#517784', x - 6, y + 3, 10, 1);
    if (material === 'glass') rectangle(context, '#9879BD', x, y - 5, 2, 10);
  }
  rectangle(context, '#aab0c2', preview.impact.x - 3, preview.impact.y - 1, 7, 2);
}

function bridgeScene(canvas, preview) {
  const context = canvas.getContext('2d');
  context.setTransform(canvas.width / 360, 0, 0, canvas.height / 200, 0, 0);
  const sky = context.createLinearGradient(0, 0, 0, 200);
  sky.addColorStop(0, '#171929');
  sky.addColorStop(1, '#444343');
  rectangle(context, sky, 0, 0, 360, 200);
  rectangle(context, '#29373c', 0, 148, 360, 52);
  const { x, y } = preview.impact;
  rectangle(context, '#7D6858', 0, y, 360, 7);
  context.strokeStyle = '#8D746B';
  context.lineWidth = 2;
  context.beginPath();
  for (const start of [10, 56, 102, 148, 194, 240, 286, 332]) {
    context.moveTo(start, y + 4);
    context.lineTo(start + 20, y + 31);
    context.lineTo(start + 44, y + 4);
  }
  context.stroke();
  rectangle(context, '#B9A591', x - 6, y - 5, 12, 7);
  rectangle(context, '#3C303A', x - 3, y - 3, 6, 3);
}

function boardScene(canvas, preview, time) {
  const context = canvas.getContext('2d');
  context.setTransform(canvas.width / 360, 0, 0, canvas.height / 200, 0, 0);
  rectangle(context, '#182229', 0, 0, 360, 200);
  rectangle(context, '#806653', 108, 33, 153, 153);
  for (let i = 0; i < 8; i++) {
    rectangle(context, '#c09260', board.origin.x, board.origin.y + board.cellSize * i, board.cellSize * 7, 1);
    rectangle(context, '#c09260', board.origin.x + board.cellSize * i, board.origin.y, 1, board.cellSize * 7);
  }
  for (const [i, { x, y }] of preview.boardLine.entries()) {
    context.beginPath();
    const revealed = preview.scene === 'genre-puzzle' && time >= 0.3 + i * 0.13;
    context.fillStyle = revealed ? '#BBDCC1' : i % 2 ? '#34434a' : '#dfc6a5';
    context.arc(x, y, 5.5, 0, Math.PI * 2);
    context.fill();
  }
}

function dialogueScene(canvas, preview, time) {
  const context = canvas.getContext('2d');
  context.setTransform(canvas.width / 360, 0, 0, canvas.height / 200, 0, 0);
  rectangle(context, '#34364c', 0, 0, 360, 200);
  const pane = context.createLinearGradient(0, 40, 0, 130);
  pane.addColorStop(0, '#466b87');
  pane.addColorStop(1, '#a1969e');
  rectangle(context, '#24283c', 131, 32, 98, 97);
  rectangle(context, pane, 136, 37, 88, 87);
  rectangle(context, '#68717a', 178, 37, 3, 87);
  for (let i = 0; i < 29; i++) rectangle(context, '#6c8ba0', 138 + i * 11 % 84, 40 + (i * 17 + time * 34) % 75, 1, 5);
  for (const [name, color] of [['left', '#77778b'], ['right', '#658291']]) {
    const anchor = preview.anchors?.[name];
    if (!anchor) continue;
    context.fillStyle = color;
    context.beginPath();
    context.ellipse(anchor.x, anchor.y - 11, 11, 14, 0, 0, Math.PI * 2);
    context.fill();
    rectangle(context, color, anchor.x - 15, anchor.y + 3, 30, 44);
  }
  rectangle(context, '#171b2b', 23, 150, 314, 35);
  rectangle(context, '#545b72', 23, 150, 314, 1);
  rectangle(context, '#818b9c', 38, 161, 68, 2);
  rectangle(context, '#414858', 38, 170, 192, 2);
}

function relayScene(canvas, preview, time) {
  const context = canvas.getContext('2d');
  context.setTransform(canvas.width / 360, 0, 0, canvas.height / 200, 0, 0);
  const backdrop = context.createLinearGradient(0, 0, 0, 200);
  backdrop.addColorStop(0, '#142232');
  backdrop.addColorStop(1, '#091820');
  rectangle(context, backdrop, 0, 0, 360, 200);
  for (let x = 4; x < 360; x += 28) rectangle(context, '#243a48', x, 26, 1, 119);
  for (let y = 26; y <= 145; y += 17) rectangle(context, '#243a48', 0, y, 360, 1);
  rectangle(context, '#2f5363', 0, 142, 360, 5);
  rectangle(context, '#1f3542', 0, 147, 360, 16);
  rectangle(context, '#0b2029', 0, 163, 360, 37);
  for (let x = 20; x < 360; x += 57) {
    rectangle(context, '#33515a', x, 158, 32, 2);
    rectangle(context, '#52828b', x + 2, 152, 6, 2);
  }
  const { x, y } = preview.relayNodes ? preview.origin : preview.impact;
  context.strokeStyle = '#6ba2a6';
  context.lineWidth = 1.5;
  context.beginPath();
  context.moveTo(x, y + 27);
  context.lineTo(x, 142);
  context.lineTo(x + 36, 142);
  context.stroke();
  rectangle(context, '#1f4a58', x - 10, y - 30, 34, 56);
  rectangle(context, '#2d6372', x - 7, y - 27, 28, 50);
  rectangle(context, '#0e2736', x - 2, y - 17, 18, 34);
  for (let i = 0; i < 3; i++) rectangle(context, Math.floor(time * 4) % 3 === i ? '#f4cd87' : '#799e91', x + 2, y - 10 + i * 8, 10, 2);
  if (preview.relayNodes) {
    for (const { x, y } of preview.entities) {
      rectangle(context, '#264450', x - 1, y + 7, 2, 135 - y);
      rectangle(context, '#305664', x - 9, y - 7, 18, 14);
      rectangle(context, '#091e2c', x - 6, y - 4, 12, 8);
      rectangle(context, '#8baaa5', x - 4, y - 1, 8, 2);
    }
    const { x: padX, y: padY } = preview.anchors?.pad ?? { x: 184, y: 143 };
    const deck = { metal: '#697b90', glass: '#5093a3', water: '#3a738c' }[preview.material] ?? '#697b90';
    rectangle(context, '#172735', padX - 28, padY - 2, 56, 8);
    rectangle(context, deck, padX - 24, padY - 2, 48, 3);
    for (let offset = -25; offset < 26; offset += 10) rectangle(context, '#b5a372', padX + offset, padY + 4, 5, 2);
  }
}

function woodlandScene(canvas, time) {
  const context = canvas.getContext('2d');
  context.setTransform(canvas.width / 360, 0, 0, canvas.height / 200, 0, 0);
  const sky = context.createLinearGradient(0, 0, 0, 142);
  sky.addColorStop(0, '#152e38');
  sky.addColorStop(.68, '#55736a');
  sky.addColorStop(1, '#b4946c');
  rectangle(context, sky, 0, 0, 360, 200);
  const light = context.createRadialGradient(231, 57, 4, 231, 57, 108);
  light.addColorStop(0, '#f5ce8cbe');
  light.addColorStop(1, '#f5ce8c00');
  rectangle(context, light, 0, 0, 360, 137);
  for (const [band, ink, base] of [[0, '#55706a', 130], [1, '#325259', 134], [2, '#21423f', 137]]) {
    context.fillStyle = ink;
    for (let index = -1; index < 15; index++) {
      const x = index * 29 + (index * index * 17 + band * 11) % 21;
      const height = 37 + (index * index * 13 + band * 19) % 39 + band * 11;
      const spread = 8 + band * 3 + (index * index) % 7;
      const crown = base - height;
      context.beginPath();
      context.moveTo(x, crown);
      for (let level = 1; level < 4; level++) {
        context.lineTo(x - spread * level / 3, crown + height * (.15 + level * .21));
        context.lineTo(x - spread * level / 5, crown + height * (.15 + level * .21));
      }
      context.lineTo(x - 1.6, base + 4);
      context.lineTo(x + 1.6, base + 4);
      for (let level = 3; level > 0; level--) {
        context.lineTo(x + spread * level / 5, crown + height * (.15 + level * .21));
        context.lineTo(x + spread * level / 3, crown + height * (.15 + level * .21));
      }
      context.fill();
    }
  }
  const trail = context.createLinearGradient(0, 132, 0, 200);
  trail.addColorStop(0, '#706953');
  trail.addColorStop(.26, '#393f37');
  trail.addColorStop(1, '#142a2a');
  rectangle(context, trail, 0, 132, 360, 68);
  rectangle(context, '#9b8b65', 0, 132, 360, 1);
  for (let index = 0; index < 37; index++) {
    const x = index * 53 % 360;
    const y = 137 + index * index * 3 % 42;
    rectangle(context, index % 4 ? '#464a3a' : '#9f8e60', x, y, 2 + index % 5, 1);
  }
  context.fillStyle = '#e8ce8e9c';
  for (let index = 0; index < 13; index++) {
    const x = (index * 65 + time * (4 + index % 3)) % 370 - 5;
    const y = 35 + index * index * 11 % 87 + Math.sin(index + time * 1.8) * 3;
    context.fillRect(x, y, index % 3 ? .8 : 1.4, .8);
  }
}

export function drawSampleScene(canvas, preview, origin, time) {
  if (preview.scene === 'camera-stage') {
    const context = canvas.getContext('2d');
    context.setTransform(canvas.width / 360, 0, 0, canvas.height / 200, 0, 0);
    const sky = context.createLinearGradient(0, 0, 0, 200);
    sky.addColorStop(0, '#273450');
    sky.addColorStop(1, '#162035');
    rectangle(context, sky, 0, 0, 360, 200);
    for (let x = 18; x < 360; x += 43) {
      rectangle(context, '#3C4A68', x, 26, 13, 117);
      rectangle(context, '#5E6E8C', x + 2, 30, 1, 107);
      for (let y = 45; y < 131; y += 13) rectangle(context, '#506481', x - 2, y, 17, 1);
    }
    rectangle(context, '#465673', 0, 139, 360, 3);
    rectangle(context, '#292D46', 0, 142, 360, 58);
    for (let x = 3; x < 360; x += 19) rectangle(context, '#3B4863', x, 147, 8, 1);
    return;
  }
  if (preview.scene === 'depth-stage') {
    const context = canvas.getContext('2d');
    context.setTransform(canvas.width / 360, 0, 0, canvas.height / 200, 0, 0);
    const background = context.createLinearGradient(0, 0, 0, 200);
    background.addColorStop(0, '#1A233A');
    background.addColorStop(1, '#343D58');
    rectangle(context, background, 0, 0, 360, 200);
    const surface = (x, y, depth) => stagePoint({ x, y, depth }, preview.projection, 360, 200);
    context.strokeStyle = '#637A981F';
    context.lineWidth = 1;
    for (let depth = -15; depth <= 146; depth += 20) {
      const from = surface(14, 119, depth), to = surface(346, 119, depth);
      context.beginPath(); context.moveTo(from.x, from.y); context.lineTo(to.x, to.y); context.stroke();
    }
    for (let x = 22; x < 350; x += 26) {
      const near = surface(x, 119, -15), far = surface(x, 119, 146);
      context.beginPath(); context.moveTo(near.x, near.y); context.lineTo(far.x, far.y); context.stroke();
    }
    const stage = { width: 360, height: 200, spatial: { projection: preview.projection, occluders: preview.depthActors } };
    for (const actor of spatialOccluders(stage).sort((a, b) => b.depth - a.depth)) {
      if (actor.silhouette) continue;
      context.beginPath();
      actor.hull.forEach(([x, y], index) => index ? context.lineTo(actor.x + x * actor.width, actor.y + y * actor.height)
        : context.moveTo(actor.x + x * actor.width, actor.y + y * actor.height));
      context.closePath();
      context.fillStyle = actor.outline + '65';
      context.fill();
      context.strokeStyle = actor.outline + 'C0';
      context.stroke();
    }
    return;
  }
  if (preview.scene === 'particle-course') {
    const context = canvas.getContext('2d');
    context.setTransform(canvas.width / 360, 0, 0, canvas.height / 200, 0, 0);
    rectangle(context, '#151A2E', 0, 0, 360, 200);
    for (let x = 16; x < 360; x += 16) rectangle(context, '#1B263B', x, 24, 1, 146);
    for (let y = 32; y < 169; y += 16) rectangle(context, '#1C283F', 16, y, 328, 1);
    const material = { stone: '#68566A', wood: '#565457', metal: '#536781', water: '#31536F' };
    for (const surface of preview.particleSurfaces ?? []) {
      const pose = particleSurfacePose(surface, time * 1000);
      context.save();
      context.translate(pose.x, pose.y);
      context.rotate(pose.angle);
      rectangle(context, material[surface.material] ?? '#536781', -surface.length / 2, -surface.depth / 2, surface.length, surface.depth);
      rectangle(context, '#8493AB', -surface.length / 2, -surface.depth / 2, surface.length, 0.75);
      context.restore();
    }
    return;
  }
  if (preview.waterLighting) {
    const context = canvas.getContext('2d');
    context.setTransform(canvas.width / 360, 0, 0, canvas.height / 200, 0, 0);
    const palettes = {
      day: ['#537B9D', '#324C70', '#203D51'],
      dungeon: ['#202C3D', '#151D33', '#182A3C'],
      snowfield: ['#94AFBD', '#718FAD', '#566F88'],
    };
    const [sky, ground, stone] = palettes[preview.waterLighting] ?? palettes.day;
    const backdrop = context.createLinearGradient(0, 0, 0, 200);
    backdrop.addColorStop(0, sky);
    backdrop.addColorStop(1, ground);
    rectangle(context, backdrop, 0, 0, 360, 200);
    for (const surface of preview.weatherSurfaces ?? []) {
      rectangle(context, stone, surface.x, surface.y, surface.width, surface.height);
      rectangle(context, sky, surface.x, surface.y, surface.width, 1);
    }
    return;
  }
  if (preview.scene === 'range-top') {
    overheadRange(canvas, preview);
    return;
  }
  if (preview.scene === 'woodland') {
    woodlandScene(canvas, time);
    return;
  }
  if (preview.scene === 'relay') {
    relayScene(canvas, preview, time);
    return;
  }
  if (preview.scene === 'dialogue') {
    dialogueScene(canvas, preview, time);
    return;
  }
  if (preview.scene === 'board' || preview.scene === 'genre-puzzle') {
    boardScene(canvas, preview, time);
    return;
  }
  if (preview.scene === 'bridge') {
    bridgeScene(canvas, preview);
    return;
  }
  if (preview.scene === 'mine') {
    mineScene(canvas, preview);
    return;
  }
  if (preview.scene === 'range' || preview.scene === 'surface') {
    testChamber(canvas, { ...preview, beamObstacles: beamObstaclesAt(preview.beamObstacles, time * 1000) });
    return;
  }
  if (preview.scene === 'puzzle') {
    puzzleBoard(canvas, preview);
    return;
  }
  const context = canvas.getContext('2d');
  if (preview.scene === 'weather') {
    if (!weatherBackdrop || canvas.width !== weatherBackdrop.width || canvas.height !== weatherBackdrop.height) {
      weatherBackdrop = buildBackdrop(canvas.width, canvas.height);
    }
    context.setTransform(canvas.width / 360, 0, 0, canvas.height / 200, 0, 0);
    context.drawImage(weatherBackdrop, 0, 0, 360, 200);
    const dusk = context.createLinearGradient(0, 0, 0, 200);
    dusk.addColorStop(0, '#122d48');
    dusk.addColorStop(1, '#3f4863');
    context.globalAlpha = 0.4 * Math.max(0.15, 1 - time / 4.4);
    rectangle(context, dusk, 0, 0, 360, 200);
    context.globalAlpha = 1;
    context.strokeStyle = '#7099af';
    context.lineWidth = 0.6;
    for (const [x, y, radius] of [[57, 140, 13], [154, 134, 18], [257, 121, 15], [306, 147, 12]]) {
      context.beginPath();
      context.ellipse(x, y, radius, 2, 0, 0, Math.PI * 2);
      context.stroke();
    }
    for (const surface of preview.weatherSurfaces ?? []) {
      const { x, y, width, height, kind } = surface;
      if (kind === 'roof') {
        rectangle(context, '#293447', x, y + height, 4, 60);
        rectangle(context, '#273342', x + width - 4, y + height, 4, 60);
      }
      rectangle(context, kind === 'water' ? '#263E52' : '#3B4357', x, y, width, height);
      rectangle(context, kind === 'water' ? '#5C8199' : '#858899', x, y, width, 1);
    }
    return;
  }
  drawTerrain(canvas, undefined, 0, origin);
  if (preview.scene !== 'targets' && preview.scene !== 'crowd') return;
  for (const entity of preview.entities) {
    rectangle(context, '#1b2241', entity.x - 5, entity.y - 6, 11, 18);
    rectangle(context, '#9987cc', entity.x - 4, entity.y - 5, 9, 9);
    rectangle(context, '#d6d3ec', entity.x - 2, entity.y - 2, 5, 2);
    rectangle(context, '#434572', entity.x - 5, entity.y + 7, 3, 5);
    rectangle(context, '#434572', entity.x + 2, entity.y + 7, 3, 5);
  }
}
