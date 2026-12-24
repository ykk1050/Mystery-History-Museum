/* =========================================================
   미스터리 역사 박물관 - 게임 본체 (three.js)
   제0~16 전시실을 지나면 출구. 전시실마다 주제(ROOMS)가 무작위로 나온다
   (같은 주제는 최대 3번 연속). 4개 전시실마다 중간 저장.
   ========================================================= */
(function () {
  const $ = id => document.getElementById(id);
  const ROOMS1 = window.ROOMS, ROOMS2 = window.ROOMS2, ROOMS3 = window.ROOMS3;   // 1층 9개, 2층 8개, 3층 8개 (S.roomIdx 는 셋을 이은 번호)
  const ROOMS = ROOMS1.concat(ROOMS2, ROOMS3);
  const ALL_ANOMALIES = window.ANOMALIES.concat(window.ANOMALIES2, window.ANOMALIES3);

  /* ---------- 기본 치수 ---------- */
  const L = 48;          // 전시실 길이
  const HW = 3.5;        // 전시실 폭의 절반
  const H = 4.2;         // 천장 높이
  const EYE = 1.6;       // 눈 높이
  // 모드: 최고 난이도 미스터리 전시실(모든 시대 무작위, 제0~16) / 시대별 전시실(그 시대만, 제0~8)
  //   checks: 중간 저장되는 전시실 번호
  const MODES = [{ id: 'mystery', name: '최고 난이도 미스터리 전시실', goal: 17, checks: [4, 8, 12, 14] }]
    .concat(ROOMS1.map((r, i) => ({ id: 'era' + i, name: r.name, goal: 9, checks: [4, 6], room: i })))
    .concat(ROOMS2.map((r, i) => ({ id: 'f2era' + i, name: r.name, goal: 9, checks: [4, 6], room: 9 + i, floor: 2, idx: i })))   // 2층 재현 거리 전시관
    .concat([{ id: 'f2mystery', name: '끝나지 않는 거리', goal: 17, checks: [4, 8, 12, 14], floor: 2, idx: 'mystery', last: true }])   // 2층 마지막 방
    .concat(ROOMS3.map((r, i) => ({ id: 'f3era' + i, name: r.name, goal: 9, checks: [4, 6], room: 17 + i, floor: 3, idx: i })));   // 3층 (프로토타입)
  // 시대별 전시실을 탈출하면 얻는 유물 모양 열쇠 조각 (9개를 모두 끼우면 미스터리 전시실이 열린다)
  const KEY_ART = ['handaxe', 'comb', 'mirror', 'dagger', 'crown', 'horsepot', 'censer', 'lantern', 'celadon'];
  const KEY_NAMES = ['주먹도끼', '빗살무늬 토기', '청동 거울', '비파형 동검', '금동관', '말 탄 무사 모양 토기', '발해 삼채 향로', '연등회 등불', '고려청자'];
  const LX = 300, LX2 = 600, LX3 = 900;   // 로비는 전시실과 멀리 떨어진 곳에 짓는다 (1층, 2층, 3층)
  const lobbyX = () => S.floor === 3 ? LX3 : S.floor === 2 ? LX2 : LX;
  const modeOf = id => MODES.find(m => m.id === id) || null;
  const curMode = () => modeOf(S.gameMode) || MODES[0];
  const goal = () => curMode().goal;              // 이 수만큼 연속으로 지나면 출구
  const modeRooms = () => curMode().room != null ? [curMode().room] : curMode().floor === 2 ? ROOMS2.map(r => r.no) : ROOMS1.map((r, i) => i);
  const isLast2 = () => curMode().id === 'f2mystery';
  const MAX_SAME = 3;    // 같은 주제가 연속으로 나올 수 있는 최대 횟수
  const MIN_VIEWS = 3;   // 전시물을 이만큼 자세히 봐야 문이 열린다
  const LAMP_AFTER = 2;  // 같은 주제에서 연속으로 이만큼 틀리면 힌트 등불
  const WHISPER_AFTER = 3; // 같은 주제에서 연속으로 이만큼 틀리면 해설사의 귀띔
  const REVIEW_AFTER = 2;  // 같은 주제에서 연속으로 이만큼 틀리면 '정상 전시 다시 보기'
  const ANOMALY_RATE = 0.55;
  const INSPECT_RANGE = 6.5;
  const CX = -1.95, CZ = -27;  // 가운데 모형 자리

  /* ---------- 저장 (실패해도 게임은 동작) ---------- */
  const PREVIEW = /[?&]ending=[12]/.test(location.search);   // 엔딩 시험 주소: 이 기기의 기록을 건드리지 않는다
  const store = {
    get(k, d) { try { const v = localStorage.getItem('mhm_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { if (PREVIEW) return; try { localStorage.setItem('mhm_' + k, JSON.stringify(v)); } catch (e) {} }
  };
  // 지금 게임에 있는 이상 현상만 센다 (내용을 바꾸어 없어진 이상 현상의 기록은 버림)
  const found = new Set(store.get('found_v2', []).filter(id => ALL_ANOMALIES.some(a => a.id === id)));
  const foundIn = list => list.filter(a => found.has(a.id)).length;
  store.set('found_v2', [...found]);
  let cleared = store.get('cleared_v2', false);
  const clearedModes = new Set(store.get('clearedModes', []));   // 탈출에 성공한 전시실(모드) id
  const keysIn = new Set(store.get('keysIn', []));               // 미스터리 전시실 입구에 끼운 열쇠 조각 (시대 번호)
  const hasKey = i => clearedModes.has('era' + i);
  // 2층: 재현 거리 전시관을 탈출하면 기록 한 쪽 → 기록관 책상의 책에 끼운다 (8쪽을 모두 끼우면 끝나지 않는 거리가 열린다)
  const pagesIn = new Set(store.get('pagesIn', []));
  const hasPage = i => clearedModes.has('f2era' + i);
  // 1층 미스터리 전시실을 탈출한 학생(=돌아온 학생): 2층 인트로를 보고 2층에서 시작하고, 2층 마지막 방이 열린다
  const isBack = () => clearedModes.has('mystery');
  const bookFull = () => pagesIn.size >= ROOMS2.length;
  const lastOpen = () => bookFull() && isBack();
  const PAGE_ART = ['gatehouse', 'samgang', 'sundial', 'fourmap', 'coin', 'clock', 'talnori', 'cathedral'];
  const PAGE_NAMES = ['한양의 기록', '유교 질서의 기록', '세종의 기록', '주변 나라의 기록', '장시의 기록', '실학의 기록', '서민 문화의 기록', '개항의 기록'];
  const settings = Object.assign({ sound: true, voice: true, low: false, invertX: false, invertY: false, scares: true, theme: null, gender: null, mild: null }, store.get('settings', {}));

  /* ---------- 분위기: 밝은 박물관 / 으스스한 박물관 ----------
     전시물은 그대로 두고 조명·안개·벽·바닥·해설사·소리·화면 효과만 바꾼다 */
  const THEMES = {
    dark: {
      bg: 0x030202, fog: 0x040302, fogDensity: 0.052, ambient: [0x6b5c4c, 0.42], lantern: [0xffd9a0, 1.15],
      ceil: 0x15130f, end: 0x23251f, tunnel: 0x15140f, tunnelBack: 0x000000,
      pool: 0.5, wash: 0.55, docentOpacity: 0.88, flicker: true, fade: '#000'
    },
    bright: {
      bg: 0xf3ede0, fog: 0xf2eadb, fogDensity: 0.012, ambient: [0xfff6e8, 1.05], lantern: [0xfff3dc, 0.45],
      ceil: 0xf4f0e8, end: 0xe8e0cf, tunnel: 0xd9cfbc, tunnelBack: 0xbfb39c,
      pool: 0.12, wash: 0.18, docentOpacity: 1, flicker: false, fade: '#f4ecdc'
    }
  };
  const theme = () => THEMES[settings.theme] || THEMES.dark;
  const isBright = () => settings.theme === 'bright';

  const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;

  /* ---------- 렌더러 ---------- */
  const canvasEl = $('c');
  const renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: !coarse, powerPreference: 'default' });
  function applyPixelRatio() {
    const cap = settings.low ? 0.8 : (coarse ? 1.25 : 1.5);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
  }
  applyPixelRatio();
  renderer.setSize(window.innerWidth, window.innerHeight);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x030202);
  scene.fog = new THREE.FogExp2(0x040302, 0.052);

  const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 80);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  // 조명 개수가 바뀌면 셰이더를 다시 만들어 끊기므로, 조명은 늘 그대로 두고 밝기만 바꾼다
  const ambient = new THREE.AmbientLight(0x6b5c4c, 0.42);
  scene.add(ambient);
  const lantern = new THREE.PointLight(0xffd9a0, 1.15, 15, 1.6);
  const docentGlow = new THREE.PointLight(0xffb070, 0.9, 5, 2);
  const fireLight = new THREE.PointLight(0xff8a3a, 0, 9, 1.6);
  const exitLight = new THREE.PointLight(0xfff0d0, 0, 12, 1.2);
  fireLight.position.set(CX, 1.0, CZ);
  exitLight.position.set(0, 2, -L - 2);
  scene.add(lantern, docentGlow, fireLight, exitLight);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  function tex(cnv, repeatX, repeatY) {
    const t = new THREE.CanvasTexture(cnv);
    t.anisotropy = Math.min(8, maxAniso);
    if (repeatX) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeatX, repeatY || 1); }
    return t;
  }

  /* ---------- 전시실 뼈대 ---------- */
  const pickables = [];
  const slots = {};          // L0~L4, R0~R4, M, C → { group, mesh, texture, draw, key }
  const lamps = [];
  let signTex, rulesTex, farSignMesh, exitGroup, farTunnel, wallMat, centerModel = null, fireFx = null;
  let floorMat, ceilMat, endMat, tunnelMat, tunnelBackMat, texSet;
  const lampGlow = {};
  let storeDoor = null;
  let lobby = null, lobby1 = null, lobby2 = null, lobby3 = null;   // 지금 층의 로비, 1층(js/lobby.js), 2층(js/lobby2.js)
  let streets = null;        // 2층 재현 거리 (js/street.js)
  const museumParts = [];    // 재현 거리에서는 숨기는 진열장·문
  let doorLeaves = [], doorLeafMat = null;
  let guide = null, guideHit = null, guideTex = null;
  // 안내원이 나타날 수 있는 자리 (전시물·모형을 가리지 않는 벽 쪽). 전시실마다 무작위
  const GUIDE_SPOTS = [
    { x: 2.55, z: -5.8 },    // 입구 옆 '관계자 외 출입금지' 문 근처
    { x: 2.6, z: -13.5 },    // 오른쪽 벽, 첫 설명판들 사이
    { x: 2.6, z: -22.5 },    // 수장고 문 앞
    { x: 2.6, z: -31.5 },    // 오른쪽 벽 가운데
    { x: 2.6, z: -38.5 },    // 출구 쪽 오른쪽 벽
    { x: -2.6, z: -12 },     // 왼쪽 진열장 사이
    { x: -2.6, z: -36 },     // 왼쪽 진열장 사이 (안쪽)
    { x: 1.8, z: -46 }       // 출구 바로 앞
  ];
  const GUIDE = { x: 2.55, z: -5.8 };

  function addPlane(w, h, mat, x, y, z, ry, parent) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z); m.rotation.y = ry || 0;
    (parent || scene).add(m);
    return m;
  }
  function addBox(w, h, d, mat, x, y, z, parent) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); (parent || scene).add(m);
    return m;
  }

  const wood = new THREE.MeshLambertMaterial({ color: 0x2a1c12 });
  const darkMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  let glowFloor, washMat;

  function buildMuseum() {
    glowFloor = tex(ART.glowTex('rgba(255,215,160,0.55)'));
    washMat = new THREE.MeshBasicMaterial({ map: tex(ART.glowTex('rgba(255,210,150,0.45)')), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55 });

    // 바닥, 천장, 벽
    texSet = {
      dark: { floor: tex(ART.floorTex(), 2, (L + 8) / 4), wall: tex(ART.wallTex(), L / 4, 1), docent: tex(ART.drawDocent()) },
      bright: { floor: tex(ART.floorTexBright(), 2, (L + 8) / 4), wall: tex(ART.wallTexBright(), L / 4, 1), docent: tex(ART.drawDocentBright()), docentMale: tex(ART.drawDocentBright(true)) }
    };
    floorMat = new THREE.MeshLambertMaterial({ map: texSet.dark.floor });
    const floor = addPlane(HW * 2, L + 8, floorMat, 0, 0, -L / 2);
    floor.rotation.x = -Math.PI / 2;
    ceilMat = new THREE.MeshLambertMaterial({ color: 0x15130f });
    const ceil = addPlane(HW * 2, L + 8, ceilMat, 0, H, -L / 2);
    ceil.rotation.x = Math.PI / 2;
    wallMat = new THREE.MeshLambertMaterial({ map: texSet.dark.wall });
    addPlane(L, H, wallMat, -HW, H / 2, -L / 2, Math.PI / 2);
    addPlane(L, H, wallMat, HW, H / 2, -L / 2, -Math.PI / 2);

    // 양 끝 벽 (가운데 문 구멍)
    endMat = new THREE.MeshLambertMaterial({ color: 0x23251f });
    tunnelMat = new THREE.MeshLambertMaterial({ color: 0x15140f });
    tunnelBackMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
    const dw = 2.2, dh = 2.9;
    [0, -L].forEach(z => {
      const ry = z === 0 ? Math.PI : 0;
      const sideW = HW - dw / 2;
      addPlane(sideW, H, endMat, -(dw / 2 + sideW / 2), H / 2, z, ry);
      addPlane(sideW, H, endMat, (dw / 2 + sideW / 2), H / 2, z, ry);
      addPlane(dw, H - dh, endMat, 0, dh + (H - dh) / 2, z, ry);
      addBox(0.12, dh, 0.25, wood, -dw / 2, dh / 2, z);
      addBox(0.12, dh, 0.25, wood, dw / 2, dh / 2, z);
      addBox(dw + 0.24, 0.12, 0.25, wood, 0, dh, z);
    });
    // 문 너머 어두운 통로
    function tunnel(z0, dir) {
      const g = new THREE.Group();
      const m = tunnelMat;
      const len = 5, zc = z0 + dir * len / 2;
      addPlane(len, dh, m, -dw / 2, dh / 2, zc, Math.PI / 2, g);
      addPlane(len, dh, m, dw / 2, dh / 2, zc, -Math.PI / 2, g);
      addPlane(dw, len, m, 0, dh, zc, 0, g).rotation.x = Math.PI / 2;
      addPlane(dw, len, m, 0, 0.001, zc, 0, g).rotation.x = -Math.PI / 2;
      addPlane(dw, dh, tunnelBackMat, 0, dh / 2, z0 + dir * len, dir > 0 ? Math.PI : 0, g);
      scene.add(g);
      return g;
    }
    tunnel(0, 1);
    farTunnel = tunnel(-L, -1);

    // 출구 계단 (마지막 전시실을 지난 뒤에만 보임)
    exitGroup = new THREE.Group();
    addPlane(dw, dh, new THREE.MeshBasicMaterial({ color: 0xfff6e0, fog: false }), 0, dh / 2 + 1.2, -L - 4.9, 0, exitGroup);
    const stepMat = new THREE.MeshLambertMaterial({ color: 0x8c877a });
    for (let i = 0; i < 8; i++) addBox(dw - 0.1, 0.18, 0.5, stepMat, 0, 0.09 + i * 0.18, -L - 0.6 - i * 0.5, exitGroup);
    exitGroup.visible = false;
    scene.add(exitGroup);

    // 문 위 작은 표지판
    farSignMesh = addPlane(1.6, 0.42, new THREE.MeshBasicMaterial({ map: tex(ART.drawSmallSign('다음 전시실 →', 'NEXT')) }), 0, 3.3, -L + 0.02, 0);
    addPlane(1.6, 0.42, new THREE.MeshBasicMaterial({ map: tex(ART.drawSmallSign('← 되돌아가기', 'BACK', '#c9b48a')) }), 0, 3.3, -0.02, Math.PI);

    // 천장 조명
    for (let z = -3; z > -L; z -= 6) {
      const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe7bf });
      addPlane(1.6, 0.32, lampMat, 0, H - 0.02, z).rotation.x = Math.PI / 2;
      const pool = addPlane(4.2, 4.2, new THREE.MeshBasicMaterial({ map: glowFloor, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5 }), 0, 0.012, z);
      pool.rotation.x = -Math.PI / 2;
      lamps.push({ lampMat, pool, z, flick: 0 });
    }

    // 왼쪽 벽 진열장 자리
    [['L0', -9], ['L1', -15], ['L2', -21], ['L3', -33], ['L4', -39]].forEach(([name, z]) => {
      const g = new THREE.Group();
      addBox(0.6, 0.45, 1.7, wood, -HW + 0.3, 0.225, z, g);
      addBox(0.06, 2.4, 0.06, wood, -HW + 0.55, 1.62, z - 0.83, g);
      addBox(0.06, 2.4, 0.06, wood, -HW + 0.55, 1.62, z + 0.83, g);
      addBox(0.6, 0.08, 1.72, wood, -HW + 0.3, 2.84, z, g);
      addBox(0.02, 2.36, 1.62, new THREE.MeshBasicMaterial({ color: 0x9fb5c0, transparent: true, opacity: 0.06, depthWrite: false }), -HW + 0.58, 1.64, z, g).renderOrder = 2;
      addPlane(2.6, 2.6, washMat, -HW + 0.03, 2.6, z, Math.PI / 2, g).renderOrder = 1;
      makeSlot(name, g, 1.5, 2.25, -HW + 0.02, 1.6, z, Math.PI / 2, ART.drawCase);
    });
    // 왼쪽 끝 큰 그림 자리
    {
      const g = new THREE.Group();
      addBox(0.08, 2.35, 3.2, wood, -HW + 0.02, 1.8, -45, g);
      addPlane(4, 3.4, washMat, -HW + 0.04, 2.3, -45, Math.PI / 2, g);
      makeSlot('M', g, 3.0, 2.15, -HW + 0.08, 1.8, -45, Math.PI / 2, ART.drawMural);
    }
    // 오른쪽 벽 패널 자리
    [['R0', -10], ['R1', -17], ['R2', -28], ['R3', -35], ['R4', -42]].forEach(([name, z]) => {
      const g = new THREE.Group();
      addBox(0.06, 2.0, 2.76, wood, HW - 0.02, 1.85, z, g);
      addPlane(3.6, 3.2, washMat, HW - 0.04, 2.5, z, -Math.PI / 2, g);
      makeSlot(name, g, 2.6, 1.86, HW - 0.06, 1.85, z, -Math.PI / 2, ART.drawPanel);
    });
    // 가운데 모형 설명판 자리
    {
      const g = new THREE.Group();
      addBox(0.06, 0.75, 0.06, wood, CX + 0.15, 0.38, CZ + 1.97, g);
      const pool = addPlane(4.5, 4.5, new THREE.MeshBasicMaterial({ map: glowFloor, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7 }), CX, 0.02, CZ, 0, g);
      pool.rotation.x = -Math.PI / 2;
      const label = makeSlot('C', g, 1.05, 0.58, CX + 0.15, 0.9, CZ + 1.9, 0.35, ART.drawLabel);
      label.rotation.x = -0.5;
    }

    ['L0', 'L1', 'L2', 'L3', 'L4', 'M', 'R0', 'R1', 'R2', 'R3', 'R4'].forEach(k => slots[k].group.children.forEach(o => { if (!o.userData.slot) museumParts.push(o); }));

    // 문 (분위기용)
    const doorMat = new THREE.MeshLambertMaterial({ color: 0x3a3631 });
    [[-22.5, '수장고'], [-4, '관계자 외 출입금지']].forEach(([z, label]) => {
      const door = addBox(0.08, 2.4, 1.2, doorMat, HW - 0.04, 1.2, z);
      if (label === '수장고') storeDoor = door;
      museumParts.push(door,
        addPlane(0.9, 0.28, new THREE.MeshBasicMaterial({ map: tex(ART.drawDoorPlate(label)) }), HW - 0.09, 2.0, z, -Math.PI / 2),
        addBox(0.1, 0.06, 0.18, new THREE.MeshLambertMaterial({ color: 0x8a8070 }), HW - 0.12, 1.1, z + 0.4));
    });

    // 입구: 관람 안내판 + 전시실 번호 표지판
    rulesTex = tex(ART.drawRules(''));
    const rules = addPlane(1.2, 1.64, new THREE.MeshBasicMaterial({ map: rulesTex, color: 0xd8d0c0 }), -HW + 0.04, 1.75, -4.2, Math.PI / 2);
    rules.userData.key = 'rules'; pickables.push(rules);
    addPlane(2.4, 2.6, washMat, -HW + 0.05, 2.3, -4.2, Math.PI / 2);

    signTex = tex(ART.drawSign(0, ROOMS[0].name));
    const lampGlowMat = () => new THREE.MeshBasicMaterial({ color: 0xffc850, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    lampGlow.left = addPlane(40, 3.2, lampGlowMat(), -HW + 0.66, 1.7, -27, Math.PI / 2);
    lampGlow.right = addPlane(40, 3.2, lampGlowMat(), HW - 0.12, 1.8, -27, -Math.PI / 2);
    lampGlow.center = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 3.6, 24, 1, true), lampGlowMat());
    lampGlow.center.position.set(CX, 1.8, CZ); scene.add(lampGlow.center);
    lampGlow.docent = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(ART.glowTex('rgba(255,200,80,0.9)')), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    lampGlow.docent.scale.set(2.2, 3, 1); scene.add(lampGlow.docent);
    Object.values(lampGlow).forEach(m => { m.visible = false; m.renderOrder = 3; });

    // 입구와 출구의 문짝: 전시물을 3개 이상 봐야 덜컹 하고 열린다 (경첩을 축으로 통로 쪽으로 젖혀짐)
    const leafMat = new THREE.MeshLambertMaterial({ map: tex(doorLeafCanvas()) });
    doorLeaves = [[0, 1], [-L, -1]].map(([z, dir]) => [-1, 1].map(side => {
      const pivot = new THREE.Group();
      pivot.position.set(side * dw / 2, 0, z);
      addBox(dw / 2 - 0.02, dh - 0.02, 0.07, leafMat, -side * (dw / 4), dh / 2, 0, pivot);
      scene.add(pivot);
      return { pivot, ang: side * dir * Math.PI / 2 * 0.96 };
    })).flat();
    doorLeafMat = leafMat;

    const sign = addPlane(2.4, 0.7, new THREE.MeshBasicMaterial({ map: signTex }), 0, 3.35, -6.5, 0);
    sign.userData.key = 'sign'; pickables.push(sign);
    addPlane(2.4, 0.7, new THREE.MeshBasicMaterial({ map: tex(ART.drawSmallSign('← 지나온 전시실', 'BACK', '#c9b48a')) }), 0, 3.35, -6.52, Math.PI);
    addBox(0.03, 0.5, 0.03, darkMat, -0.9, 3.95, -6.51);
    addBox(0.03, 0.5, 0.03, darkMat, 0.9, 3.95, -6.51);
  }

  // 나무 문짝 그림 (한 짝): 테두리 판, 쇠 장식, 손잡이
  function doorLeafCanvas() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 640;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 256, 0); g.addColorStop(0, '#5a3c24'); g.addColorStop(0.5, '#6e4a2c'); g.addColorStop(1, '#4e3420');
    x.fillStyle = g; x.fillRect(0, 0, 256, 640);
    for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '20,12,6' : '140,100,60'},0.12)`; x.fillRect(Math.random() * 256, Math.random() * 640, 2, 20 + Math.random() * 60); }
    x.strokeStyle = '#2e1e12'; x.lineWidth = 10; x.strokeRect(5, 5, 246, 630);
    x.lineWidth = 6; x.strokeRect(36, 40, 184, 250); x.strokeRect(36, 340, 184, 260);
    x.fillStyle = '#2b2b2b'; [70, 570].forEach(y => x.fillRect(0, y, 256, 18));
    x.fillStyle = '#b08a4a'; x.beginPath(); x.arc(220, 320, 13, 0, 7); x.fill();
    return c;
  }
  // 로비로 데려다주는 귀신 안내원 (으스스한 박물관: 창백하고 눈이 텅 빈 모습 / 밝은 박물관: 순한 유령)
  function guideCanvas(bright) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 512;
    const x = c.getContext('2d');
    const body = x.createLinearGradient(0, 80, 0, 512);
    body.addColorStop(0, bright ? 'rgba(235,245,255,0.95)' : 'rgba(200,215,225,0.85)'); body.addColorStop(1, 'rgba(200,215,225,0)');
    // 몸 (아래로 갈수록 흐려지는 제복)
    x.fillStyle = body;
    x.beginPath(); x.moveTo(78, 170); x.quadraticCurveTo(128, 150, 178, 170); x.lineTo(206, 500); x.quadraticCurveTo(128, 470, 50, 500); x.closePath(); x.fill();
    x.fillStyle = bright ? 'rgba(70,90,140,0.5)' : 'rgba(40,50,60,0.55)';
    x.fillRect(118, 175, 20, 220);                                      // 제복 가운데 단
    [205, 245, 285].forEach(y => { x.fillStyle = bright ? '#e8c060' : 'rgba(190,170,110,0.8)'; x.beginPath(); x.arc(128, y, 5, 0, 7); x.fill(); });
    // 머리
    x.fillStyle = bright ? 'rgba(245,250,255,0.98)' : 'rgba(215,225,232,0.9)';
    x.beginPath(); x.ellipse(128, 112, 44, 52, 0, 0, Math.PI * 2); x.fill();
    // 모자
    x.fillStyle = bright ? '#4a5a8a' : 'rgba(30,34,40,0.92)';
    x.fillRect(78, 58, 100, 22); x.beginPath(); x.ellipse(128, 60, 46, 18, 0, Math.PI, 0); x.fill();
    x.fillStyle = bright ? '#e8c060' : 'rgba(170,150,90,0.8)'; x.fillRect(118, 62, 20, 12);
    if (bright) {   // 순한 눈과 미소
      x.fillStyle = '#2d2a3a'; x.beginPath(); x.arc(110, 112, 6, 0, 7); x.arc(146, 112, 6, 0, 7); x.fill();
      x.strokeStyle = '#2d2a3a'; x.lineWidth = 3; x.beginPath(); x.arc(128, 128, 14, 0.2, Math.PI - 0.2); x.stroke();
      x.fillStyle = 'rgba(255,150,150,0.4)'; x.beginPath(); x.arc(96, 130, 8, 0, 7); x.arc(160, 130, 8, 0, 7); x.fill();
    } else {        // 텅 빈 검은 눈과 벌어진 입
      x.fillStyle = 'rgba(5,5,10,0.95)';
      x.beginPath(); x.ellipse(110, 110, 11, 15, 0.1, 0, 7); x.ellipse(146, 110, 11, 15, -0.1, 0, 7); x.fill();
      x.beginPath(); x.ellipse(128, 145, 9, 13, 0, 0, 7); x.fill();
      x.fillStyle = 'rgba(255,90,60,0.9)'; x.beginPath(); x.arc(110, 112, 2.5, 0, 7); x.arc(146, 112, 2.5, 0, 7); x.fill();
    }
    // 손에 든 등불
    const lg = x.createRadialGradient(196, 300, 4, 196, 300, 60);
    lg.addColorStop(0, bright ? 'rgba(255,240,190,0.95)' : 'rgba(150,220,255,0.9)'); lg.addColorStop(1, 'rgba(150,220,255,0)');
    x.fillStyle = lg; x.fillRect(136, 240, 120, 120);
    x.strokeStyle = bright ? '#7a6040' : 'rgba(60,60,60,0.9)'; x.lineWidth = 3; x.strokeRect(184, 284, 24, 32);
    x.beginPath(); x.moveTo(196, 284); x.lineTo(196, 262); x.lineTo(172, 236); x.stroke();
    return c;
  }

  function makeSlot(name, group, w, h, x, y, z, ry, drawFn) {
    const cnv = drawFn({ title: '', tag: '', lines: [], steps: [], art: 'handaxe' });
    const t = tex(cnv);
    const mesh = addPlane(w, h, new THREE.MeshBasicMaterial({ map: t, color: 0xd6cdbd }), x, y, z, ry, group);
    mesh.userData.slot = name;
    pickables.push(mesh);
    scene.add(group);
    slots[name] = { group, mesh, texture: t, draw: drawFn, canvas: cnv, key: null };
    return mesh;
  }

  /* ---------- 가운데 3D 모형 ---------- */
  const stoneMatCache = {};
  function stoneMat(color) {
    if (!stoneMatCache[color]) stoneMatCache[color] = new THREE.MeshLambertMaterial({ map: tex(ART.stoneTex()), color });
    return stoneMatCache[color];
  }
  const MODELS = {
    // 2층: 경복궁 근정전 (가운데 어도가 양옆 길보다 조금 높다)
    hall(g, ex) {
      const stone = stoneMat(0xc8c2b4), wood2 = new THREE.MeshLambertMaterial({ color: 0x8c3a2a }), tile = new THREE.MeshLambertMaterial({ color: 0x34393f });
      addBox(2.7, 0.25, 2.1, stone, 0, 0.125, -0.5, g);
      addBox(2.1, 1.0, 1.4, wood2, 0, 0.75, -0.5, g);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.95, 0.75, 4), tile);
      roof.rotation.y = Math.PI / 4; roof.scale.z = 0.72; roof.position.set(0, 1.62, -0.5); g.add(roof);
      const low = ex.visual && ex.visual.lowRoad;
      addBox(0.42, low ? 0.03 : 0.16, 1.3, stone, 0, low ? 0.015 : 0.08, 1.0, g);
      [-0.55, 0.55].forEach(x => addBox(0.55, 0.08, 1.3, new THREE.MeshLambertMaterial({ color: 0x8d8675 }), x, 0.04, 1.0, g));
    },
    raingauge(g) {
      addBox(0.9, 0.5, 0.9, stoneMat(0xb8b2a4), 0, 0.25, 0, g);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.95, 18), new THREE.MeshLambertMaterial({ color: 0x4f6a70 }));
      m.position.y = 0.98; g.add(m);
      [0.7, 1.0, 1.3].forEach(y => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.015, 6, 20), new THREE.MeshLambertMaterial({ color: 0x8aa0a4 })); r.rotation.x = Math.PI / 2; r.position.y = y; g.add(r); });
    },
    turtleship(g) {
      const wood2 = new THREE.MeshLambertMaterial({ color: 0x5a3a22 }), shell = new THREE.MeshLambertMaterial({ color: 0x3a4a44 });
      addBox(1.3, 0.45, 3.0, wood2, 0, 0.45, 0, g);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), shell);
      dome.scale.set(0.62, 0.6, 1.45); dome.position.y = 0.67; g.add(dome);
      for (let i = 0; i < 16; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.14, 5), new THREE.MeshLambertMaterial({ color: 0xc8c8c0 })); const a = i * 2.4, r = 0.2 + (i % 4) * 0.12; c.position.set(Math.cos(a) * r, 1.28 - r * r * 0.5, Math.sin(a) * r * 2.1); g.add(c); }
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), new THREE.MeshLambertMaterial({ color: 0x8a2a20 })); head.position.set(0, 0.85, 1.62); g.add(head);
      [-1, 1].forEach(s => [-0.8, 0, 0.8].forEach(z => { const o = addBox(0.5, 0.04, 0.07, wood2, s * 0.88, 0.32, z, g); o.rotation.z = s * 0.4; }));
    },
    stall(g) {
      const wood2 = new THREE.MeshLambertMaterial({ color: 0x5a4128 }), cloth = new THREE.MeshLambertMaterial({ color: 0xb9a57c, side: THREE.DoubleSide });
      [[-1, -0.9], [1, -0.9], [-1, 0.9], [1, 0.9]].forEach(([x, z]) => addBox(0.08, 2.1, 0.08, wood2, x, 1.05, z, g));
      const top = addBox(2.5, 0.05, 2.3, cloth, 0, 2.15, 0, g); top.rotation.x = 0.08;
      addBox(1.9, 0.08, 1.2, wood2, 0, 0.8, 0, g);
      [[0xc0473a, -0.6], [0xd8b04a, -0.2], [0x5a8a54, 0.2], [0x8a6a40, 0.6]].forEach(([col, x]) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshLambertMaterial({ color: col })); m.scale.y = 0.7; m.position.set(x, 0.96, 0); g.add(m); });
    },
    tram(g, ex) {
      const carried = ex.visual && ex.visual.carried, y = carried ? 1.75 : 0.32;
      [-0.42, 0.42].forEach(x => addBox(0.06, 0.04, 3.4, new THREE.MeshLambertMaterial({ color: 0x333333 }), x, 0.03, 0, g));
      const body = addBox(1.25, 1.1, 3.0, new THREE.MeshLambertMaterial({ color: 0x8a5a30 }), 0, y + 0.55, 0, g);
      addBox(1.3, 0.38, 2.7, new THREE.MeshBasicMaterial({ color: 0x28323a }), 0, y + 0.72, 0, g);
      addBox(1.4, 0.08, 3.2, new THREE.MeshLambertMaterial({ color: 0x3a2a1a }), 0, y + 1.14, 0, g);
      body.userData.tram = true;
      if (carried) {
        const c = document.createElement('canvas'); c.width = 128; c.height = 256; PEOPLE.draw(c.getContext('2d'), 64, 250, 240, 'farmer', 'open');
        const mat = new THREE.SpriteMaterial({ map: tex(c), transparent: true, depthWrite: false });
        [[-0.7, -1], [0.7, -1], [-0.7, 1], [0.7, 1]].forEach(([x, z]) => { const s = new THREE.Sprite(mat); s.scale.set(0.85, 1.7, 1); s.position.set(x, 0.85, z); g.add(s); });
      }
    },
    dolmen(g) {
      const stone = stoneMat(0xffffff);
      addBox(2.5, 0.2, 2.2, new THREE.MeshLambertMaterial({ color: 0x1d1a16 }), 0, 0.1, 0, g);
      addBox(0.25, 1.15, 1.4, stone, -0.7, 0.78, 0, g);
      addBox(0.25, 1.15, 1.4, stone, 0.7, 0.78, 0, g);
      const cap = addBox(2.2, 0.32, 1.9, stone, 0, 1.5, 0, g);
      cap.rotation.z = 0.04; cap.rotation.y = 0.05;
    },
    firepit(g) {
      const stone = stoneMat(0x9a958a);
      for (let i = 0; i < 9; i++) {
        const a = i / 9 * Math.PI * 2;
        const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.17), stone);
        m.position.set(Math.cos(a) * 0.55, 0.12, Math.sin(a) * 0.55); m.rotation.set(a, a * 2, 0); g.add(m);
      }
      const logMat = new THREE.MeshLambertMaterial({ color: 0x2a1a0e });
      [0.4, -0.5, 1.4].forEach(r => {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.8, 6), logMat);
        log.rotation.z = Math.PI / 2 - 0.3; log.rotation.y = r; log.position.y = 0.18; g.add(log);
      });
      const flameTex = tex(ART.glowTex('rgba(255,170,70,0.95)'));
      const flames = [0, 1, 2].map(i => {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
        sp.position.set((i - 1) * 0.12, 0.45, 0); sp.scale.set(0.6, 0.9, 1); g.add(sp);
        return sp;
      });
      fireFx = { flames, t: 0 };
    },
    pithouse(g) {
      const pitMat = new THREE.MeshLambertMaterial({ color: 0x241a12 });
      const pit = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.08, 18), pitMat);
      pit.position.y = 0.04; g.add(pit);
      const roofTex = document.createElement('canvas'); roofTex.width = 256; roofTex.height = 256;
      const c = roofTex.getContext('2d');
      c.fillStyle = '#6b5232'; c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 500; i++) { c.strokeStyle = `rgba(${Math.random() < 0.5 ? '40,28,14' : '150,120,70'},0.5)`; c.beginPath(); const x = Math.random() * 256; c.moveTo(x, Math.random() * 256); c.lineTo(x + (Math.random() - 0.5) * 6, Math.random() * 256); c.stroke(); }
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.4, 2.3, 14, 1, true), new THREE.MeshLambertMaterial({ map: tex(roofTex, 3, 1), side: THREE.DoubleSide }));
      roof.position.y = 1.2; g.add(roof);
      const door = addPlane(0.55, 0.85, new THREE.MeshBasicMaterial({ color: 0x050302 }), 0.32, 0.45, 0.98, 0.35, g);
      door.rotation.x = -0.45;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.12, 0.4, 6), new THREE.MeshLambertMaterial({ color: 0x3a2a18 }));
      top.position.y = 2.45; g.add(top);
    },
    stele(g) {
      const cnv = document.createElement('canvas'); cnv.width = 256; cnv.height = 1024;
      const c = cnv.getContext('2d');
      c.fillStyle = '#7d7a70'; c.fillRect(0, 0, 256, 1024);
      for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(${Math.random() < 0.5 ? '30,30,26' : '200,198,185'},${0.12 * Math.random()})`; c.beginPath(); c.arc(Math.random() * 256, Math.random() * 1024, Math.random() * 10, 0, 7); c.fill(); }
      c.fillStyle = 'rgba(30,28,24,0.6)'; c.font = '600 26px "Noto Serif KR", serif'; c.textAlign = 'center';
      const han = '天地人王國民山川高句麗太王廣開土境好太王百濟新羅城東西南北中年月日';
      for (let x = 230; x > 20; x -= 32) for (let y = 40; y < 1000; y += 30) if (Math.random() > 0.15) c.fillText(han[Math.floor(Math.random() * han.length)], x, y);
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.85, 3.3, 0.75), new THREE.MeshLambertMaterial({ map: tex(cnv) }));
      m.position.y = 1.85; m.rotation.y = 0.12; m.rotation.z = 0.015; g.add(m);
      addBox(1.5, 0.2, 1.3, new THREE.MeshLambertMaterial({ color: 0x1d1a16 }), 0, 0.1, 0, g);
    },
    pagoda(g, ex) {
      const tiers = (ex.visual && ex.visual.tiers) || ex.tiers || 3;
      const octa = ex.shape === 'octa';
      const stone = stoneMat(0xc8c2b4);
      const seg = octa ? 8 : 4;
      const prism = (rTop, rBot, h, y) => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), stone);
        m.position.y = y; m.rotation.y = octa ? 0 : Math.PI / 4; g.add(m);
        return m;
      };
      // 기단 2단
      prism(0.95, 1.0, 0.35, 0.175);
      prism(0.75, 0.8, 0.3, 0.5);
      // 층수가 달라도 전체 높이는 비슷하게 → 층의 수로만 구별된다
      const total = 2.7, th = total / tiers;
      let y = 0.65;
      for (let i = 0; i < tiers; i++) {
        const k = 1 - i / (tiers + 2) * 0.6;
        const bodyH = th * 0.55;
        prism(0.42 * k, 0.45 * k, bodyH, y + bodyH / 2);
        y += bodyH;
        const roofH = th * 0.22;
        prism(0.62 * k, 0.75 * k, roofH, y + roofH / 2);
        y += roofH + th * 0.06;
      }
      const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.55, 6), new THREE.MeshLambertMaterial({ color: 0x5a5444 }));
      fin.position.y = y + 0.27; g.add(fin);
    }
  };

  function buildCenter(ex) {
    if (centerModel) {
      scene.remove(centerModel);
      centerModel.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
      centerModel = null;
    }
    for (let i = pickables.length - 1; i >= 0; i--) if (pickables[i].userData.centerPart) pickables.splice(i, 1);
    fireFx = null;
    fireLight.intensity = 0;
    if (!ex || !MODELS[ex.model]) return;
    const g = new THREE.Group();
    MODELS[ex.model](g, ex);
    g.position.set(CX, 0, CZ);
    g.traverse(o => { if (o.isMesh) { o.userData.slot = 'C'; o.userData.centerPart = true; pickables.push(o); } });
    scene.add(g);
    centerModel = g;
  }

  /* ---------- 떠도는 해설사 ---------- */
  let docent, docentHit;
  function buildDocent() {
    docent = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(ART.drawDocent()), transparent: true, opacity: 0.88, depthWrite: false }));
    docent.scale.set(0.88, 1.92, 1);
    docent.userData.key = 'docent';
    scene.add(docent);
    // 스프라이트는 작아서 손가락으로 누르기 어렵다 → 보이지 않는 큰 상자로 누름 판정
    docentHit = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.1, 1.1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
    docentHit.userData.key = 'docent';
    scene.add(docentHit);
    pickables.push(docentHit);
  }

  /* ---------- 귀신 안내원: 가까이 가면 "로비로 돌아가서, 잠깐 쉬고 싶나." / 누르면 로비로 ---------- */
  function buildGuide() {
    guideTex = { dark: tex(guideCanvas(false)), bright: tex(guideCanvas(true)) };
    guide = new THREE.Sprite(new THREE.SpriteMaterial({ map: guideTex.dark, transparent: true, depthWrite: false }));
    guide.scale.set(0.95, 1.9, 1);
    guide.position.set(GUIDE.x, 1.05, GUIDE.z);
    scene.add(guide);
    guideHit = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.0, 1.0), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
    guideHit.position.set(GUIDE.x, 1.0, GUIDE.z);
    guideHit.userData.key = 'guide';
    scene.add(guideHit); pickables.push(guideHit);
  }
  const GUIDE_LINE = '로비로 돌아가서, 잠깐 쉬고 싶나.';
  const VOICE_V = 2;   // 음성 파일을 다시 만들면 올린다 (예전 파일이 브라우저에 남지 않게)
  // 전시실마다 다른 자리에 (바로 전과 같은 자리는 피함)
  function placeGuide() {
    if (!guide) return;
    let spot;
    do { spot = GUIDE_SPOTS[Math.floor(Math.random() * GUIDE_SPOTS.length)]; } while (spot.x === GUIDE.x && spot.z === GUIDE.z);
    GUIDE.x = spot.x; GUIDE.z = spot.z;
    guide.position.set(GUIDE.x, 1.05, GUIDE.z);
    guideHit.position.set(GUIDE.x, 1.0, GUIDE.z);
  }
  function updateGuide(dt, now) {
    const on = S.place === 'gallery' && !S.exitRoom && !S.chase;
    guide.visible = guideHit.visible = on;
    if (!on) return;
    const bright = isBright();
    guide.material.map = bright ? guideTex.bright : guideTex.dark;
    guide.position.y = 1.05 + Math.sin(now / 800) * 0.07;
    guide.material.opacity = bright ? 0.92 : 0.7 + Math.sin(now / 130) * 0.05 + (Math.random() < 0.02 ? -0.4 : 0);
    // 가까이 가면 전시실마다 한 번 말한다 (해설사가 말하는 중이면 말하기 줄에서 기다림)
    const near = Math.hypot(camera.position.x - GUIDE.x, camera.position.z - GUIDE.z) < 5;
    if (near && !S.guideSpoke && S.mode === 'play') {
      S.guideSpoke = true;
      showSubtitle(GUIDE_LINE, '— 안내원 —', (bright ? 'voice_bright/' : 'voice/') + 'guide.mp3?v=' + VOICE_V);
    }
  }
  // 안내원을 누르면: 로비로 돌아갈지 묻는 창
  function askGuide() {
    S.mode = 'note'; keys.fwd = keys.back = keys.run = false;
    const card = $('noteCard');
    card.innerHTML = `<h2>${isBright() ? '👻 안내원' : '…안내원'}</h2>
      <p style="font-size:19px">로비로 돌아가시겠습니까?</p>
      <p style="font-size:14px;color:#6d5a3a">지금까지의 진행(제 ${S.streak} 전시실)은 저장되어, 로비에서 이 통로로 다시 들어가면 이어서 할 수 있어요.</p>
      <button class="btn" id="gYes">네</button>
      <button class="btn ghost" id="gNo" style="width:100%;margin-top:10px">아니요</button>`;
    $('note').classList.add('on');
    $('gYes').onclick = () => { $('note').classList.remove('on'); backToLobby(); };
    $('gNo').onclick = () => { $('note').classList.remove('on'); S.mode = 'play'; };
  }
  // 전시실에서 로비로 (진행 저장)
  function backToLobby() {
    stopTalk(); saveProgress(); S.started = false;
    showScreen(null); S.mode = 'trans'; SFX.whoosh();
    fadeTo(1, 500).then(() => goLobby(S.gameMode));
  }


  /* ---------- 도망 전시실 ----------
     일반 전시실과 똑같이 생겼지만, 한쪽 끝에서 위험이 다가온다 → 반대쪽 문으로 도망쳐야 한다.
     성공: 다음 전시실로 (번호는 그대로) / 실패: 중간 저장된 전시실로.
     밝은 박물관·순한 맛·깜짝 효과 끔: 불꽃·홍수 같은 재해만 / 으스스한 박물관: 어둠·유령·검은 그림자도.
     속도: 처음엔 빠르게 몰려오다가(8m/s) 가까워지면 걷기(2.5)보다 조금 빠르고 뛰기(4.2)보다 느리게 쫓아온다. */
  const CHASE_RATE = 0.2;
  const CHASE_SPEED = 3.0, CHASE_SPEED_SOFT = 2.8, CHASE_RUSH = 8, CHASE_NEAR = 11;
  const CHASE_NAMES = { fire: '불길이', flood: '물이', dark: '어둠이', ghost: '유령이', person: '검은 그림자가' };
  const scaryChase = () => !isBright() && !settings.mild && settings.scares;
  let chaseFx = null;
  function chaseCanvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
  /* 전시실(시대)마다 다른 유령·검은 그림자: 모습 / 등장 / 이동
     등장 rush(끝에서 돌진) · rise(바닥에서 솟음) · blinkIn(깜빡이며 다가옴) · drop(천장에서 떨어짐) · wallOut(벽에서 나옴)
     이동 steady(꾸준히) · zigzag(갈지자) · lunge(멈칫했다 덮침) · teleport(순간이동) · statue(안 볼 때만 빠름) · crawl(낮게 기어 옴)
     이동 방식이 달라도 평균 빠르기는 비슷하게(약 3m/s) 맞춤 → 뛰면 늘 빠져나가고, 걸어도 바로 움직이면 대부분 빠져나간다 */
  const CHASE_STYLE = {
    paleo:    { enter: 'rush',    move: 'lunge',    aura: 'rgba(200,150,90,0.5)',
                ghost: { robe: '120,105,85', face: 'hollow', hair: 'wild', acc: 'bones' },          person: { head: 'wild', prop: 'club' } },
    neo:      { enter: 'rise',    move: 'zigzag',   aura: 'rgba(90,170,200,0.55)',
                ghost: { robe: '90,130,140', face: 'hollow', hair: 'wet', acc: 'drips' },           person: { head: 'hood', prop: 'spear' } },
    bronze:   { enter: 'blinkIn', move: 'teleport', aura: 'rgba(110,200,150,0.5)',
                ghost: { robe: '95,130,110', face: 'mask', hair: 'none', acc: 'bells' },            person: { head: 'hood', prop: 'mirror' } },
    gojoseon: { enter: 'drop',    move: 'crawl',    aura: 'rgba(200,200,220,0.5)',
                ghost: { robe: '170,170,175', face: 'hollow', hair: 'white', acc: 'beard' },        person: { head: 'bear', prop: 'none' } },
    samguk:   { enter: 'rush',    move: 'steady',   aura: 'rgba(220,90,60,0.5)',
                ghost: { robe: '110,100,105', face: 'hollow', hair: 'none', acc: 'helmet' },       person: { head: 'helmet', prop: 'spear' } },
    samlife:  { enter: 'wallOut', move: 'zigzag',   aura: 'rgba(230,140,120,0.5)',
                ghost: { robe: '200,185,150', face: 'mural', hair: 'none', acc: 'none' },          person: { head: 'hat', prop: 'none' } },
    unified:  { enter: 'blinkIn', move: 'statue',   aura: 'rgba(170,170,160,0.45)',
                ghost: { robe: '140,140,130', face: 'stone', hair: 'none', acc: 'none' },          person: { head: 'stone', prop: 'sword' } },
    goryeo1:  { enter: 'rise',    move: 'lunge',    aura: 'rgba(255,90,60,0.55)',
                ghost: { robe: '150,140,150', face: 'hollow', hair: 'long', acc: 'lantern' },      person: { head: 'hood', prop: 'lantern' } },
    goryeo2:  { enter: 'wallOut', move: 'teleport', aura: 'rgba(230,210,140,0.5)',
                ghost: { robe: '185,175,150', face: 'talisman', hair: 'long', acc: 'none' },       person: { head: 'scholar', prop: 'brush' } },
    street2:  { enter: 'blinkIn', move: 'statue',   aura: 'rgba(170,190,180,0.5)',                 // 2층 재현 거리: 인형처럼 멈칫거리며 다가온다
                ghost: { robe: '190,186,170', face: 'hollow', hair: 'long', acc: 'none' },          person: { head: 'scholar', prop: 'none' } }
  };
  const chaseTexCache = {};
  function dollChaseTex(kind) {
    const k = 'doll:' + kind;
    if (chaseTexCache[k]) return chaseTexCache[k];
    const c = document.createElement('canvas'); c.width = 256; c.height = 512;
    PEOPLE.draw(c.getContext('2d'), 128, 500, 480, kind, 'stare');
    return (chaseTexCache[k] = tex(c));
  }
  function chaseTex(kind, eraId) {
    const k = kind + ':' + eraId;
    if (chaseTexCache[k]) return chaseTexCache[k];
    const st = CHASE_STYLE[eraId] || CHASE_STYLE.street2;
    if (!CHASE_STYLE[eraId]) {   // 2층 재현 거리: 눈을 뜬 인형이 쫓아온다
      const c = document.createElement('canvas'); c.width = 256; c.height = 512;
      PEOPLE.draw(c.getContext('2d'), 128, 500, 480, STREET.STREETS[(ROOMS.find(r => r.id === eraId) || {}).street || 'hanyang'].dolls[0], 'stare');
      return (chaseTexCache[k] = tex(c));
    }
    return (chaseTexCache[k] = tex(kind === 'ghost' ? ghostCanvas(st.ghost) : personCanvas(st.person)));
  }
  // 유령: 찢어진 옷자락, 앞으로 뻗은 앙상한 팔, 핼쑥한 얼굴 (피·상처 표현 없음)
  function ghostCanvas(o) {
    return chaseCanvas(512, 1024, (x) => {
      let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      const robe = x.createLinearGradient(0, 260, 0, 1024);
      robe.addColorStop(0, `rgba(${o.robe},0.95)`); robe.addColorStop(0.55, `rgba(${o.robe},0.65)`); robe.addColorStop(1, `rgba(${o.robe},0)`);
      x.fillStyle = robe; x.beginPath(); x.moveTo(170, 300); x.quadraticCurveTo(256, 270, 342, 300); x.lineTo(392, 860);
      for (let px = 392; px > 120; px -= 22) x.lineTo(px - 11, 900 + rnd() * 110), x.lineTo(px - 22, 850 + rnd() * 40);
      x.lineTo(120, 860); x.closePath(); x.fill();
      // 팔과 갈고리 같은 손가락
      x.lineCap = 'round';
      const armCol = o.face === 'stone' ? '120,120,112' : '105,120,118';
      [[-1, 175], [1, 337]].forEach(([sd, sx]) => {
        x.strokeStyle = `rgba(${armCol},0.95)`; x.lineWidth = 18;
        x.beginPath(); x.moveTo(sx, 330); x.quadraticCurveTo(sx + sd * 95, 430, sx + sd * 125, 310); x.stroke();
        const hx = sx + sd * 125, hy = 310;
        x.strokeStyle = 'rgba(85,98,98,0.95)'; x.lineWidth = 5;
        for (let f = 0; f < 5; f++) {
          const a = -Math.PI / 2 + sd * (-0.35 + f * 0.24), len = 70 + (f === 2 ? 18 : 0);
          x.beginPath(); x.moveTo(hx, hy); x.quadraticCurveTo(hx + Math.cos(a) * len * 0.7 + sd * 4, hy + Math.sin(a) * len * 0.7, hx + Math.cos(a) * len - sd * 14, hy + Math.sin(a) * len + 12); x.stroke();
        }
      });
      // 얼굴
      const faceCol = o.face === 'stone' ? ['175,172,160', '140,138,128', '105,103,95'] : o.face === 'mural' ? ['240,225,190', '220,200,165', '190,170,135'] : ['215,225,228', '170,185,190', '120,135,140'];
      const fg = x.createRadialGradient(256, 190, 10, 256, 200, 120);
      fg.addColorStop(0, `rgb(${faceCol[0]})`); fg.addColorStop(0.7, `rgb(${faceCol[1]})`); fg.addColorStop(1, `rgb(${faceCol[2]})`);
      x.fillStyle = fg; x.beginPath(); x.ellipse(256, 200, 82, 120, 0, 0, Math.PI * 2); x.fill();
      const glowEye = (ex, ey, col, r) => { const g = x.createRadialGradient(ex, ey, 0, ex, ey, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(ex - r, ey - r, r * 2, r * 2); };
      if (o.face === 'mask') {            // 청동 가면: 푸른 녹, 소용돌이 무늬, 가는 눈구멍
        x.fillStyle = 'rgb(70,120,95)'; x.beginPath(); x.ellipse(256, 205, 86, 118, 0, 0, 7); x.fill();
        x.strokeStyle = 'rgba(30,60,45,0.9)'; x.lineWidth = 4;
        for (let r = 20; r < 80; r += 14) { x.beginPath(); x.arc(256, 205, r, 0, 7); x.stroke(); }
        x.fillStyle = '#000'; x.fillRect(196, 172, 46, 10); x.fillRect(270, 172, 46, 10); x.fillRect(236, 262, 40, 8);
        glowEye(219, 177, 'rgba(160,255,200,1)', 14); glowEye(293, 177, 'rgba(160,255,200,1)', 14);
      } else if (o.face === 'mural') {    // 벽화 속 인물: 붉은 볼, 그린 눈썹, 가는 눈
        x.fillStyle = 'rgba(220,60,50,0.7)'; x.beginPath(); x.arc(205, 240, 18, 0, 7); x.arc(307, 240, 18, 0, 7); x.fill();
        x.strokeStyle = '#111'; x.lineWidth = 6;
        x.beginPath(); x.moveTo(195, 160); x.lineTo(240, 152); x.moveTo(272, 152); x.lineTo(317, 160); x.stroke();
        x.fillStyle = '#000'; x.beginPath(); x.ellipse(220, 185, 22, 7, 0, 0, 7); x.ellipse(292, 185, 22, 7, 0, 0, 7); x.fill();
        glowEye(220, 185, 'rgba(255,60,40,1)', 8); glowEye(292, 185, 'rgba(255,60,40,1)', 8);
      } else {                            // 텅 빈 눈 + 벌어진 입 (돌·부적 얼굴 포함)
        x.fillStyle = 'rgba(70,80,88,0.45)'; x.beginPath(); x.ellipse(200, 250, 22, 40, 0.2, 0, 7); x.ellipse(312, 250, 22, 40, -0.2, 0, 7); x.fill();
        x.fillStyle = '#000'; x.beginPath(); x.ellipse(220, 180, 26, 36, 0.15, 0, 7); x.ellipse(292, 180, 26, 36, -0.15, 0, 7); x.fill();
        const ec = o.face === 'stone' ? 'rgba(255,190,120,1)' : 'rgba(255,255,240,1)';
        glowEye(222, 186, ec, 9); glowEye(290, 186, ec, 9);
        if (o.face === 'stone') {          // 돌 갈라진 금
          x.strokeStyle = 'rgba(60,58,52,0.9)'; x.lineWidth = 3;
          x.beginPath(); x.moveTo(250, 90); x.lineTo(238, 140); x.lineTo(262, 170); x.moveTo(320, 220); x.lineTo(300, 260); x.lineTo(316, 300); x.stroke();
        }
      }
      // 머리카락
      const hairCol = o.hair === 'white' ? 'rgba(225,225,230,0.92)' : o.hair === 'wet' ? 'rgba(10,25,30,0.92)' : 'rgba(8,8,10,0.9)';
      if (o.hair !== 'none') {
        x.strokeStyle = hairCol; x.lineWidth = o.hair === 'wet' ? 7 : 5;
        for (let k = 0; k < 90; k++) {
          const sx = 160 + rnd() * 192, len = (o.hair === 'wild' ? 120 : 220) + rnd() * (o.hair === 'wild' ? 160 : 330);
          if (sx > 196 && sx < 316 && rnd() < 0.75) continue;   // 가운데 가르마
          x.beginPath(); x.moveTo(sx, 70 + rnd() * 20);
          if (o.hair === 'wild') { const a = (sx - 256) / 100; x.quadraticCurveTo(sx + a * 80, 60, sx + a * 160 + (rnd() - 0.5) * 60, 40 + len * 0.6); }
          else { const mid = sx < 256 ? sx - 20 - rnd() * 40 : sx + 20 + rnd() * 40; x.quadraticCurveTo(mid, 200, mid + (rnd() - 0.5) * 30, 70 + len); }
          x.stroke();
        }
        x.fillStyle = hairCol; x.beginPath(); x.ellipse(256, 95, 92, 40, 0, Math.PI, 0); x.fill();
      }
      // 장신구
      if (o.acc === 'bones') { x.fillStyle = 'rgba(235,230,210,0.95)'; for (let k = 0; k < 9; k++) { const a = Math.PI * (0.15 + k * 0.0875); x.beginPath(); x.ellipse(256 + Math.cos(a) * 90, 300 + Math.sin(a) * 50, 9, 16, a, 0, 7); x.fill(); } }
      if (o.acc === 'drips') { x.fillStyle = 'rgba(120,200,230,0.8)'; for (let k = 0; k < 18; k++) { const dx = 170 + rnd() * 170, dy = 330 + rnd() * 400; x.beginPath(); x.ellipse(dx, dy, 4, 11, 0, 0, 7); x.fill(); } }
      if (o.acc === 'bells') { for (let k = 0; k < 5; k++) { const bx = 190 + k * 33, by = 470; x.fillStyle = 'rgb(140,110,50)'; x.beginPath(); x.arc(bx, by, 14, Math.PI, 0); x.lineTo(bx + 16, by + 14); x.lineTo(bx - 16, by + 14); x.fill(); } }
      if (o.acc === 'beard') { x.fillStyle = 'rgba(230,230,235,0.92)'; x.beginPath(); x.moveTo(205, 300); x.quadraticCurveTo(256, 330, 307, 300); x.lineTo(275, 520); x.lineTo(256, 560); x.lineTo(237, 520); x.closePath(); x.fill(); }
      if (o.acc === 'helmet') {
        x.fillStyle = 'rgb(55,55,62)'; x.beginPath(); x.ellipse(256, 110, 100, 72, 0, Math.PI, 0); x.fill(); x.fillRect(150, 105, 212, 22);
        x.fillStyle = 'rgb(150,40,30)'; x.beginPath(); x.moveTo(256, 40); x.quadraticCurveTo(300, -10, 330, 10); x.quadraticCurveTo(290, 20, 262, 60); x.fill();
        x.fillStyle = 'rgb(45,45,52)'; x.fillRect(140, 120, 34, 120); x.fillRect(338, 120, 34, 120);
      }
      if (o.acc === 'lantern') {
        const lx = 400, ly = 360, g = x.createRadialGradient(lx, ly, 4, lx, ly, 80); g.addColorStop(0, 'rgba(255,120,80,0.95)'); g.addColorStop(1, 'rgba(255,40,20,0)');
        x.fillStyle = g; x.fillRect(lx - 80, ly - 80, 160, 160);
        x.fillStyle = 'rgb(200,50,40)'; x.beginPath(); x.ellipse(lx, ly, 26, 34, 0, 0, 7); x.fill();
        x.strokeStyle = 'rgb(60,40,30)'; x.lineWidth = 3; x.beginPath(); x.moveTo(lx, ly - 34); x.lineTo(lx, ly - 70); x.stroke();
      }
      if (o.face === 'talisman') {        // 얼굴을 덮은 노란 부적
        x.fillStyle = 'rgb(232,205,90)'; x.fillRect(222, 120, 68, 210);
        x.strokeStyle = 'rgb(190,30,30)'; x.lineWidth = 5;
        x.beginPath(); x.moveTo(236, 140); x.lineTo(276, 140); x.moveTo(256, 140); x.lineTo(256, 310); x.moveTo(236, 180); x.lineTo(276, 210); x.moveTo(276, 180); x.lineTo(236, 210);
        x.moveTo(240, 250); x.quadraticCurveTo(256, 230, 272, 250); x.quadraticCurveTo(256, 270, 240, 290); x.stroke();
        glowEye(206, 186, 'rgba(255,255,240,1)', 8); glowEye(306, 186, 'rgba(255,255,240,1)', 8);   // 부적 옆으로 빛나는 눈
      }
    });
  }
  // 검은 그림자: 머리 모양과 손에 든 것이 시대마다 다르다
  function personCanvas(o) {
    return chaseCanvas(256, 512, (x) => {
      const col = o.stone ? 'rgba(118,116,108,0.98)' : 'rgba(8,6,8,0.97)';
      x.fillStyle = col;
      const body = () => { x.beginPath(); x.moveTo(70, 150); x.lineTo(40, 500); x.lineTo(216, 500); x.lineTo(186, 150); x.closePath(); x.fill(); };
      const head = (cx, cy, rx, ry) => { x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill(); };
      if (o.head === 'hood') { x.beginPath(); x.moveTo(128, 30); x.quadraticCurveTo(200, 40, 196, 150); x.lineTo(226, 500); x.lineTo(30, 500); x.lineTo(60, 150); x.quadraticCurveTo(56, 40, 128, 30); x.fill(); }
      else if (o.head === 'wild') {   // 덩치 큰 몸, 헝클어진 머리
        x.beginPath(); x.moveTo(30, 170); x.quadraticCurveTo(128, 120, 226, 170); x.lineTo(236, 500); x.lineTo(20, 500); x.closePath(); x.fill();
        head(128, 110, 46, 50);
        x.strokeStyle = col; x.lineWidth = 7; for (let k = 0; k < 14; k++) { const a = Math.PI * (1.05 + k * 0.065); x.beginPath(); x.moveTo(128 + Math.cos(a) * 40, 110 + Math.sin(a) * 44); x.lineTo(128 + Math.cos(a) * 78, 110 + Math.sin(a) * 80); x.stroke(); }
      } else if (o.head === 'bear') { // 곰 머리 그림자
        body(); head(128, 100, 52, 48); head(88, 58, 18, 18); head(168, 58, 18, 18); head(128, 128, 24, 18);
      } else if (o.head === 'helmet') {   // 투구와 깃털, 넓은 어깨
        x.beginPath(); x.moveTo(20, 170); x.lineTo(236, 170); x.lineTo(206, 500); x.lineTo(50, 500); x.closePath(); x.fill();
        head(128, 115, 44, 46); x.beginPath(); x.ellipse(128, 95, 54, 40, 0, Math.PI, 0); x.fill();
        x.fillStyle = 'rgba(150,30,25,0.95)'; x.beginPath(); x.moveTo(128, 55); x.quadraticCurveTo(170, 0, 205, 15); x.quadraticCurveTo(165, 30, 136, 70); x.fill(); x.fillStyle = col;
      } else if (o.head === 'hat') {  // 챙 넓은 모자
        body(); head(128, 120, 40, 44); x.fillRect(48, 82, 160, 12); x.beginPath(); x.ellipse(128, 80, 36, 30, 0, Math.PI, 0); x.fill();
      } else if (o.head === 'scholar') { // 고려 관리의 복두 (양옆으로 뻗은 날개)
        body(); head(128, 120, 40, 44); x.fillRect(92, 66, 72, 40); x.fillRect(20, 84, 216, 8);
      } else if (o.head === 'stone') {   // 돌 무인상: 큰 머리, 턱수염, 가슴 앞 칼
        x.beginPath(); x.moveTo(50, 170); x.lineTo(206, 170); x.lineTo(216, 500); x.lineTo(40, 500); x.closePath(); x.fill();
        head(128, 110, 54, 60);
        x.strokeStyle = 'rgba(70,68,62,0.95)'; x.lineWidth = 3;
        x.beginPath(); x.moveTo(90, 150); x.quadraticCurveTo(128, 200, 166, 150); x.moveTo(60, 260); x.lineTo(196, 260); x.moveTo(60, 360); x.lineTo(196, 360); x.stroke();
        x.beginPath(); x.moveTo(92, 92); x.lineTo(118, 98); x.moveTo(138, 98); x.lineTo(164, 92); x.stroke();
      }
      // 손에 든 것
      x.lineCap = 'round';
      if (o.prop === 'club') { x.strokeStyle = col; x.lineWidth = 16; x.beginPath(); x.moveTo(216, 330); x.lineTo(246, 150); x.stroke(); x.lineWidth = 28; x.beginPath(); x.moveTo(242, 180); x.lineTo(250, 140); x.stroke(); }
      if (o.prop === 'spear') { x.strokeStyle = col; x.lineWidth = 6; x.beginPath(); x.moveTo(220, 500); x.lineTo(232, 20); x.stroke(); x.fillStyle = 'rgba(160,160,170,0.95)'; x.beginPath(); x.moveTo(232, 0); x.lineTo(242, 40); x.lineTo(222, 40); x.fill(); }
      if (o.prop === 'mirror') { const g = x.createRadialGradient(210, 300, 2, 210, 300, 40); g.addColorStop(0, 'rgba(180,255,210,1)'); g.addColorStop(1, 'rgba(60,160,110,0)'); x.fillStyle = g; x.fillRect(170, 260, 80, 80); x.fillStyle = 'rgb(70,120,95)'; x.beginPath(); x.arc(210, 300, 18, 0, 7); x.fill(); }
      if (o.prop === 'lantern') { const g = x.createRadialGradient(214, 320, 2, 214, 320, 46); g.addColorStop(0, 'rgba(255,120,80,1)'); g.addColorStop(1, 'rgba(255,40,20,0)'); x.fillStyle = g; x.fillRect(168, 274, 92, 92); x.fillStyle = 'rgb(200,50,40)'; x.beginPath(); x.ellipse(214, 320, 14, 18, 0, 0, 7); x.fill(); }
      if (o.prop === 'brush') { x.strokeStyle = col; x.lineWidth = 6; x.beginPath(); x.moveTo(206, 330); x.lineTo(240, 200); x.stroke(); x.fillStyle = col; x.beginPath(); x.ellipse(242, 190, 7, 16, 0.25, 0, 7); x.fill(); }
      if (o.prop === 'sword') { x.strokeStyle = 'rgba(80,78,70,0.95)'; x.lineWidth = 10; x.beginPath(); x.moveTo(128, 200); x.lineTo(128, 470); x.stroke(); x.lineWidth = 6; x.beginPath(); x.moveTo(100, 210); x.lineTo(156, 210); x.stroke(); }
      // 빛나는 눈
      const eyeY = o.head === 'bear' ? 96 : o.head === 'stone' ? 108 : o.head === 'wild' ? 108 : o.head === 'hood' ? 120 : 116;
      const ec = o.stone ? 'rgba(255,170,90,1)' : 'rgba(255,80,60,1)';
      [-24, 24].forEach(dx => { const g = x.createRadialGradient(128 + dx, eyeY, 1, 128 + dx, eyeY, 16); g.addColorStop(0, ec); g.addColorStop(1, 'rgba(255,0,0,0)'); x.fillStyle = g; x.fillRect(128 + dx - 16, eyeY - 16, 32, 32); });
    });
  }
  function buildChaseFx() {
    const root = new THREE.Group(); root.visible = false; scene.add(root);
    const part = {};
    const sp = (map, sx, sy, add) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending })); s.scale.set(sx, sy, 1); return s; };
    // 불꽃: 복도 폭 가득 일렁이는 불길 (뒤쪽으로 여러 겹)
    const flame = tex(chaseCanvas(128, 256, (x, w, h) => {
      const g = x.createRadialGradient(64, 190, 6, 64, 150, 120);
      g.addColorStop(0, 'rgba(255,250,200,1)'); g.addColorStop(0.25, 'rgba(255,200,60,0.95)'); g.addColorStop(0.6, 'rgba(255,90,20,0.7)'); g.addColorStop(1, 'rgba(160,20,0,0)');
      x.fillStyle = g; x.beginPath(); x.moveTo(64, 10); x.bezierCurveTo(120, 120, 124, 200, 64, 250); x.bezierCurveTo(4, 200, 8, 120, 64, 10); x.fill();
    }));
    part.fire = new THREE.Group(); part.fire.flames = [];
    for (let row = 0; row < 4; row++) for (let i = 0; i < 9; i++) {
      const s = sp(flame, 1.3, 2.4, true);
      s.position.set(-3.1 + i * 0.78 + (row % 2) * 0.35, 1.0 + Math.random() * 0.6, row * 1.4);
      s.userData = { base: 1.6 + Math.random() * 1.2, ph: Math.random() * 6 };
      part.fire.add(s); part.fire.flames.push(s);
    }
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2, 8), new THREE.MeshBasicMaterial({ map: tex(ART.glowTex('rgba(255,120,30,0.9)')), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    glow.rotation.x = -Math.PI / 2; glow.position.set(0, 0.02, 1); part.fire.add(glow);
    // 홍수: 흙탕물이 밀려오는 물벽과 하얀 물보라
    part.flood = new THREE.Group();
    const water = new THREE.Mesh(new THREE.BoxGeometry(HW * 2, 1, 60), new THREE.MeshBasicMaterial({ color: 0x3f6f86, transparent: true, opacity: 0.78, fog: false }));
    water.position.set(0, 0.5, 30); part.flood.add(water); part.flood.water = water;
    const foam = tex(chaseCanvas(128, 128, (x) => { const g = x.createRadialGradient(64, 64, 4, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(1, 'rgba(200,230,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }));
    part.flood.foam = [];
    for (let i = 0; i < 12; i++) { const s = sp(foam, 1.2, 0.9, false); s.position.set(-3.2 + i * 0.58, 1.1, -0.2); s.userData = { ph: Math.random() * 6 }; part.flood.add(s); part.flood.foam.push(s); }
    // 어둠: 모든 것을 삼키는 검은 벽 (앞쪽은 흐릿하게)
    part.dark = new THREE.Group();
    const black = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 + 0.2, H + 0.2, 60), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }));
    black.position.set(0, H / 2, 30.6); part.dark.add(black);
    const edge = tex(chaseCanvas(64, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)'); x.fillStyle = g; x.fillRect(0, 0, w, h); }));
    const edgeMat = new THREE.MeshBasicMaterial({ map: edge, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const edgePlane = new THREE.Mesh(new THREE.PlaneGeometry(H, HW * 2), edgeMat);
    edgePlane.rotation.set(-Math.PI / 2, 0, Math.PI / 2); edgePlane.position.set(0, H / 2, 0.3); part.dark.add(edgePlane);
    const eyes = sp(tex(chaseCanvas(128, 64, (x) => { [40, 88].forEach(cx => { const g = x.createRadialGradient(cx, 32, 1, cx, 32, 14); g.addColorStop(0, 'rgba(255,60,40,1)'); g.addColorStop(1, 'rgba(255,0,0,0)'); x.fillStyle = g; x.fillRect(cx - 14, 18, 28, 28); }); })), 0.8, 0.4, true);
    eyes.position.set(0.6, 2.0, 0.6); part.dark.add(eyes); part.dark.eyes = eyes;
    // 유령: 창백한 얼굴이 길게 늘어지며 날아온다
    part.ghost = new THREE.Group();
    const gtex = chaseTex('ghost', 'paleo');
    part.ghost.main = sp(gtex, 1.7, 3.4, false); part.ghost.main.position.set(0, 1.6, 0); part.ghost.add(part.ghost.main);
    part.ghost.trail = [0.8, 1.6].map((d, k) => { const s = sp(gtex, 1.7, 3.4, false); s.material.opacity = 0.25 - k * 0.1; s.position.set(0, 1.6, d); part.ghost.add(s); return s; });
    part.ghost.aura = sp(tex(ART.glowTex('rgba(255,255,255,0.55)')), 3.6, 4.4, true); part.ghost.aura.position.set(0, 1.6, 0.3); part.ghost.add(part.ghost.aura);
    part.person = new THREE.Group();
    part.person.aura = sp(tex(ART.glowTex('rgba(255,255,255,0.75)')), 3.2, 3.8, true); part.person.aura.position.set(0, 1.4, 0.2); part.person.add(part.person.aura);   // 어둠 속에서도 보이게
    part.person.main = sp(chaseTex('person', 'paleo'), 1.4, 2.8, false); part.person.main.position.set(0, 1.4, 0); part.person.add(part.person.main);
    part.person.horde = [[-2.3, 0.7], [-1.15, 1.6], [1.15, 1.6], [2.3, 0.7], [-1.7, 2.6], [1.7, 2.6]].map(([x, z]) => {
      const s = sp(chaseTex('person', 'paleo'), 1.0, 2.0, false); s.position.set(x, 1.0, z); s.userData = { x, ph: Math.random() * 6 }; part.person.add(s); return s;
    });
    Object.values(part).forEach(g => { g.visible = false; root.add(g); });
    chaseFx = { root, part };
  }
  const CHASE_KINDS = ['fire', 'flood', 'dark', 'ghost', 'person'];
  /* 2층 재현 거리의 도망 전시실: 인형 3종류 (kind 는 'person', c.doll 로 구분)
     one   눈을 뜬 인형 하나 ─ 멈칫했다가 덮친다
     horde 인형 떼 ─ 줄지어 몰려온다
     watch "나만 바라봐!!!" ─ 바라보는 동안은 멈추고, 눈을 떼거나 불이 깜빡이는 순간 다가온다 → 인형을 보며 뒷걸음질로 */
  const DOLLS = ['one', 'horde', 'watch'];
  const DOLL_STYLE = { one: { enter: 'rise', move: 'lunge' }, horde: { enter: 'rush', move: 'horde' }, watch: { enter: 'rise', move: 'watch' } };
  const DOLL_MSG = { one: '인형으로부터 도망쳐라!', horde: '인형 떼로부터 도망쳐라!', watch: '나만 바라봐!!!' };
  const chaseTest = (() => { const v = new URLSearchParams(location.search).get('chase'); return v === 'all' || CHASE_KINDS.includes(v) || DOLLS.includes(v) ? v : null; })();
  let chaseTestN = 0, chaseTestEra = 0;
  function chaseEligible(restore) {
    if (chaseTest && !restore && S.place === 'gallery' && !S.review) { S.noChase = false; return true; }   // 시험 주소: 매번 도망 전시실
    const ok = !restore && S.place === 'gallery' && !S.exitRoom && !S.firstGallery && !S.review && !S.forced && !S.noChase
      && !(curMode().room != null && ROOMS[curMode().room].noChase) && curMode().floor !== 3
      && S.streak >= 1 && S.streak > S.checkpoint && Math.random() < CHASE_RATE;
    S.noChase = false;
    return ok;
  }
  function setupChase(force) {
    if (!chaseFx) buildChaseFx();
    const f2 = curMode().floor === 2;
    const kinds = !scaryChase() ? ['fire', 'flood'] : f2 ? ['fire', 'flood', 'person', 'person', 'person'] : ['fire', 'flood', 'dark', 'ghost', 'person'];
    let kind = kinds[Math.floor(Math.random() * kinds.length)];
    let doll = f2 ? DOLLS[Math.floor(Math.random() * DOLLS.length)] : null;
    if (chaseTest) kind = chaseTest === 'all' ? CHASE_KINDS[chaseTestN++ % CHASE_KINDS.length] : DOLLS.includes(chaseTest) ? 'person' : chaseTest;
    if (DOLLS.includes(chaseTest)) doll = chaseTest;   // 시험 주소는 분위기와 상관없이 고른 위험
    if (force) { kind = 'person'; doll = force; }
    let from = Math.random() < 0.5 ? 'front' : 'back';
    if (doll === 'watch' && kind === 'person' && f2) from = 'front';   // "나만 바라봐" 인형은 처음 바라보는 쪽(앞)에 나타난다
    S.chase = { kind, from, phase: 'wait', t: 0, z: from === 'front' ? -L + 0.8 : -0.8, done: false, stepT: 0, doll: kind === 'person' && f2 ? doll : null };
    if (S.chase.doll === 'watch') S.chase.z = -L / 2 - 9;   // 복도 안, 내 앞 9m에 나타난다
    const rooms = modeRooms().filter(i => !ROOMS[i].noChase);
    S.roomIdx = rooms[Math.floor(Math.random() * rooms.length)];
    if (chaseTest) S.roomIdx = (curMode().floor ? 9 + chaseTestEra++ % ROOMS2.length : chaseTestEra++ % ROOMS1.length);   // 시험 주소: 9개 시대가 차례로 (시대마다 모습·등장·이동이 다름)
    S.anomaly = null;
    setupRoom();
    signTex.image = ART.drawSign(S.streak, S.finalGate ? '마지막 거리' : room().name, false); signTex.needsUpdate = true;
    exitGroup.visible = false; exitLight.intensity = 0; farTunnel.visible = true; farSignMesh.visible = true;
    S.z = -L / 2; S.yaw = 0; S.pitch = 0; S.turning = 0;
    applyTheme();
    resetDocent();
    S.scareAt = null; S.blackout = 0;
    planCreeps(); S.follow = S.knockReady = S.farReady = false; S.eyesT = Infinity;
    S.review = false;
    resetHelp();
    setDoors(false, false); applyDoors();
    updateHelpHud();
    docent.visible = false; docentHit.visible = false; docentGlow.intensity = 0;
    hideSubtitle();
    S.firstGallery = false;
    Object.entries(chaseFx.part).forEach(([k, g]) => { g.visible = k === kind; });
    applyChaseLook();
    chaseFx.root.visible = false;
    chaseFx.root.scale.z = from === 'back' ? 1 : -1;     // +z 쪽(입구 쪽)에서 오면 그대로, 출구 쪽에서 오면 뒤집기
    chaseFx.root.position.set(0, 0, S.chase.z);
  }
  // 유령·검은 그림자은 지금 전시실(시대)의 모습으로
  function applyChaseLook() {
    const eraId = room().id, st = CHASE_STYLE[eraId] || CHASE_STYLE.street2, P = chaseFx.part;
    const gm = chaseTex('ghost', eraId), pm = chaseTex('person', eraId);
    [P.ghost.main].concat(P.ghost.trail).forEach(s => { s.material.map = gm; s.material.needsUpdate = true; });
    P.person.main.material.map = pm; P.person.main.material.needsUpdate = true;
    const doll = S.chase && S.chase.doll, kinds = room().street ? STREET.STREETS[room().street].dolls : [];
    P.person.horde.forEach((s, i) => {
      s.visible = doll === 'horde';
      if (s.visible) { s.material.map = dollChaseTex(kinds[(i + 1) % kinds.length]); s.material.needsUpdate = true; }
    });
    P.ghost.aura.material.color.set(new THREE.Color().setStyle(st.aura.replace(/rgba\(([^)]+),[^,]+\)/, 'rgb($1)')));
    P.person.aura.material.color.set(st.ghost && st.person.stone ? 0x8a8070 : 0xc81408);
    P.ghost.position.set(0, 0, 0); P.person.position.set(0, 0, 0);
  }
  function chaseMsg(on) {
    $('chaseMsg').classList.toggle('on', on);
  }
  function endChase() {
    if (chaseFx) chaseFx.root.visible = false;
    if (S.chase && S.chase.kind === 'fire') { fireLight.intensity = 0; fireLight.position.set(CX, 1.0, CZ); }
    SFX.chaseStop(); chaseMsg(false);
    S.chase = null;
  }
  function updateChase(dt, now) {
    const c = S.chase;
    if (!c || c.done || S.mode !== 'play') return;
    c.t += dt;
    if (c.phase === 'wait') {
      if (c.t < 1.2) return;
      // 쾅! 양쪽 문이 열리고 한쪽 끝에서 위험이 나타난다
      c.phase = 'run';
      setDoors(true, true); SFX.clunk(); S.shake = 0.35;
      chaseFx.root.visible = true;
      $('chaseMsg').textContent = { fire: '불길로부터 도망쳐라!', flood: '홍수로부터 도망쳐라!', dark: '어둠으로부터 도망쳐라!', ghost: '유령으로부터 도망쳐라!', person: '검은 그림자로부터 도망쳐라!' }[c.kind];
      if (c.doll) $('chaseMsg').textContent = DOLL_MSG[c.doll];
      $('chaseMsg').classList.toggle('watch', c.doll === 'watch');
      if (c.doll === 'watch') setTimeout(() => { if (S.chase === c && !c.done) showHint(`인형에게서 눈을 떼지 말고, 뒷걸음질(${isTouch ? '▼' : 'S 키'})로 반대쪽 문까지!`, 4200); }, 600);
      chaseMsg(true);
      SFX.chaseStart(c.kind);
    }
    let gap = Math.abs(S.z - c.z);
    const dir = Math.sign(S.z - c.z) || 1;
    const styled = c.kind === 'ghost' || c.kind === 'person';
    const st = styled ? (c.doll ? DOLL_STYLE[c.doll] : CHASE_STYLE[room().id] || CHASE_STYLE.street2) : null;
    const grp = chaseFx.part[c.kind];
    if (styled && !c.entered) {
      // 등장: 처음 한 번
      if (!c.enter) {
        c.enter = { kind: st.enter, t: 0 };
        const side = c.from === 'back' ? 1 : -1;   // 위험이 있는 쪽 (+z: 입구 쪽)
        if (st.enter === 'drop' || st.enter === 'rise' || st.enter === 'wallOut') c.z = S.z + side * (c.doll === 'watch' ? 9 : 12);
        if (st.enter === 'drop') SFX.scare('boom');
      }
      const e = c.enter; e.t += dt;
      let done = false, yo = 0, xo = 0;
      if (e.kind === 'rush') { const sp = gap > CHASE_NEAR ? CHASE_RUSH : 0; c.z += dir * sp * dt; done = gap <= CHASE_NEAR; }
      if (e.kind === 'blinkIn') { const near = c.doll === 'watch' ? 6 : CHASE_NEAR; e.b = (e.b || 0) - dt; if (e.b <= 0) { e.b = 0.24; c.z += dir * Math.min(3, Math.max(0, gap - near)); } grp.visible = e.b > 0.08; done = gap <= near + 0.01 || (!!c.doll && e.t > 2.4); }   // 인형은 2.4초 뒤면 그 자리에서 쫓기 시작
      if (e.kind === 'drop') { const k = Math.min(1, e.t / 0.5); yo = (1 - k * k) * 5; done = k >= 1; if (done) S.shake = 0.3; }
      if (e.kind === 'rise') { const k = Math.min(1, e.t / 0.9); yo = -3.2 * (1 - k); done = k >= 1; }
      if (e.kind === 'wallOut') { const k = Math.min(1, e.t / 0.8); xo = (c.wallSide || (c.wallSide = Math.random() < 0.5 ? -1 : 1)) * 3.4 * (1 - k); done = k >= 1; }
      grp.position.set(xo, yo, 0);
      if (done) { c.entered = true; grp.visible = true; c.mt = 0; }
      chaseFx.root.position.z = c.z;
      gap = Math.abs(S.z - c.z);
    } else {
      let speed = gap > CHASE_NEAR ? CHASE_RUSH : (scaryChase() ? CHASE_SPEED : CHASE_SPEED_SOFT);
      if (styled) {
        c.mt += dt;
        let xo = 0, yo = 0;
        if (st.move === 'steady') speed = 3.1;
        if (st.move === 'zigzag') { speed = 3.0; xo = Math.sin(c.mt * 2.4) * 1.6; }
        if (st.move === 'lunge') { speed = (c.mt % 1.6) < 0.6 ? 0.4 : 4.4; }
        if (st.move === 'crawl') { speed = 3.0 + Math.sin(c.mt * 3) * 0.9; yo = -0.75; xo = Math.sin(c.mt * 9) * 0.12; }
        if (st.move === 'teleport') {
          speed = 0; c.tp = (c.tp == null ? 0.85 : c.tp) - dt;
          if (c.tp <= 0) { c.tp = 0.85; c.z += dir * Math.min(2.6, gap); grp.visible = false; setTimeout(() => { if (chaseFx && S.chase === c) grp.visible = true; }, 90); }
        }
        if (st.move === 'horde') { speed = 3.0; grp.horde.forEach(s => { s.position.x = s.userData.x + Math.sin(c.mt * 5 + s.userData.ph) * 0.12; s.position.y = 1.0 + Math.abs(Math.sin(c.mt * 6 + s.userData.ph)) * 0.08; }); }
        if (st.move === 'watch') {
          // 바라보는 동안은 멈춘다. 눈을 떼거나, 조명이 잠깐 꺼지는 순간에만 다가온다
          // 내 앞에 나타나 처음 1초는 가만히 있다. 조명은 가끔 깜빡이지만 바라보는 동안은 움직이지 않는다
          c.flick = (c.flick == null ? 2.2 : c.flick) - dt;
          if (c.flick <= 0) { c.flick = 2.4 + Math.random() * 1.6; S.blackout = 0.18; S.blackoutDelay = 0; SFX.buzz(); }
          const dz = c.z - camera.position.z, fwdZ = -Math.cos(S.yaw);
          const seen = Math.sign(dz) === Math.sign(fwdZ) && Math.abs(fwdZ) > 0.35;
          speed = c.mt < 1 || seen ? 0 : 6.5;   // 바라보는 동안은 0, 등을 보이면 뛰는 것보다 빠르다
        }
        if (st.move === 'statue') {   // 바라보면 거의 멈추고, 등을 보이면 빨라진다
          const dz = c.z - camera.position.z, fwdZ = -Math.cos(S.yaw);
          const seen = Math.sign(dz) === Math.sign(fwdZ) && Math.abs(fwdZ) > 0.5;
          speed = seen ? 1.0 : 3.2;
        }
        grp.position.set(xo, yo, 0);
      }
      c.z += dir * speed * dt;
      chaseFx.root.position.z = c.z;
      gap = Math.abs(S.z - c.z);
    }
    SFX.chaseLevel(Math.max(0.15, 1 - gap / 26));
    // 모습 움직임
    const p = chaseFx.part[c.kind], ts = now / 1000;
    if (c.kind === 'fire') {
      p.flames.forEach(f => { const k = 0.8 + Math.sin(ts * 9 + f.userData.ph) * 0.15 + Math.random() * 0.1; f.scale.set(1.2 * k, f.userData.base * k, 1); });
      fireLight.position.set(0, 1.4, c.z - dir * 0.5); fireLight.intensity = 2.4 + Math.random() * 0.6;
    }
    if (c.kind === 'flood') {
      const h = 1.1 + Math.sin(ts * 3) * 0.12;
      p.water.scale.y = h; p.water.position.y = h / 2;
      p.foam.forEach(f => { f.position.y = h + 0.1 + Math.sin(ts * 6 + f.userData.ph) * 0.15; });
    }
    if (c.kind === 'dark') p.eyes.material.opacity = (Math.sin(ts * 1.7) > 0.6) ? 0 : 0.9;
    if (c.kind === 'ghost') {
      // 경련하듯 고개를 꺾고, 순간 사라졌다 나타나고, 가끔 길게 늘어난다
      c.jit = (c.jit || 0) - dt;
      if (c.jit <= 0) { c.jit = 0.08 + Math.random() * 0.25; c.jx = (Math.random() - 0.5) * 0.35; c.jr = (Math.random() - 0.5) * 0.5; c.blink = Math.random() < 0.18; c.stretch = Math.random() < 0.15 ? 1.25 : 1; }
      p.main.position.set(c.jx, 1.6 + Math.sin(ts * 7) * 0.05, 0);
      p.main.material.rotation = c.jr;
      p.main.scale.set(1.7 / Math.sqrt(c.stretch), 3.4 * c.stretch, 1);
      p.main.material.opacity = c.blink ? 0.08 : 0.85 + Math.random() * 0.15;
      p.trail.forEach((t, k) => { t.position.x = -c.jx * (k + 1) * 0.6; t.material.rotation = -c.jr * 0.5; });
    }
    if (c.kind === 'person') {
      const still = c.doll === 'watch' && c.lastZ === c.z;   // 바라보는 동안의 인형은 꼼짝하지 않는다
      p.main.position.x = still ? 0 : Math.sin(ts * 4) * 0.08;
      c.stepT -= dt; if (c.stepT <= 0 && !still) { c.stepT = c.doll === 'horde' ? 0.22 : 0.42; SFX.step(Math.min(0.9, 0.25 + (1 - gap / 20) * 0.6), 0.45); }
      c.lastZ = c.z;
    }
    if (gap < 0.9 && (!styled || c.entered)) chaseFail();
  }
  // 위험이 오는 쪽 반대 문으로 나가면 성공
  function chaseExit(dir) {
    const c = S.chase;
    if (!c || c.done) return;
    const safe = c.from === 'front' ? 'back' : 'forward';
    if (c.phase !== 'run' || dir !== safe) return chaseFail();
    c.done = true;
    S.mode = 'trans'; keys.fwd = keys.back = keys.run = false;
    SFX.chaseStop(); chaseMsg(false); SFX.chime();
    fadeTo(1, 600).then(() => {
      if (S.chase !== c) return;   // 그사이 다른 화면으로 넘어갔으면 아무것도 안 함
      endChase();
      S.noChase = true;
      if (S.finalGate) { S.finalGate = false; S.finalDone = true; }   // 마지막 관문 통과 → 출구
      newGallery();
      S.mode = 'play'; fadeTo(0, 900);
      setTimeout(() => showHint(isBright() ? '휴, 무사히 빠져나왔어요!' : '휴… 무사히 빠져나왔다.', 2600), 500);
    });
  }
  function chaseFail() {
    const c = S.chase;
    if (!c || c.done) return;
    c.done = true;
    S.mode = 'trans'; keys.fwd = keys.back = keys.run = false;
    SFX.chaseStop(); chaseMsg(false); SFX.wrong(); S.shake = 0.6;
    const color = { fire: 'rgba(255,90,20,0.85)', flood: 'rgba(40,110,160,0.85)', dark: '#000', ghost: 'rgba(220,230,240,0.9)', person: 'rgba(120,0,0,0.85)' }[c.kind];
    const f = $('scareFlash'); f.style.background = color; f.style.transition = 'none'; f.style.opacity = 1;
    setTimeout(() => { f.style.transition = 'opacity 0.9s'; f.style.opacity = 0; }, 250);
    S.mistakes++;
    const to = S.checkpoint;
    fadeTo(1, 800).then(() => {
      if (S.chase !== c) return;
      endChase();
      S.mode = 'note';
      const soft = !scaryChase();
      const line = {
        fire: soft ? '앗, 불길에 길이 막혔어요!' : '불길에 휩싸이고 말았다…',
        flood: soft ? '앗, 물에 휩쓸렸어요!' : '물살에 휩쓸리고 말았다…',
        dark: '어둠에 삼켜지고 말았다…', ghost: '유령에게 붙잡히고 말았다…', person: c.doll === 'horde' ? '인형 떼에 둘러싸이고 말았다…' : c.doll ? '인형에게 붙잡히고 말았다…' : '검은 그림자에게 붙잡히고 말았다…'
      }[c.kind];
      const tip = c.doll === 'watch' ? `다음에는 인형에게서 눈을 떼지 말고, 뒷걸음질(${isTouch ? '▼' : 'S 키'})로 반대쪽 문까지 가세요! 바라보는 동안 인형은 움직이지 않아요.` : null;
      $('noteCard').innerHTML = `<h2 class="bad">${line}</h2>
        <p>${to ? `제 ${to} 전시실(중간 저장)부터 다시.` : '처음부터 다시.'}</p>
        <p style="margin-top:10px;font-size:15px;color:#6d5a3a">${tip || `다음에는 ${c.doll ? '인형이' : CHASE_NAMES[c.kind]} 보이면 바로 반대쪽 문으로 달려가세요! (${isTouch ? '» 뛰어서 이동하기' : 'Shift 키를 누른 채 걷기'}로 더 빨리)`}</p>
        <button class="btn" id="noteOk">계속</button>`;
      $('noteCard').scrollTop = 0;
      $('note').classList.add('on');
      $('noteOk').onclick = () => {
        $('note').classList.remove('on');
        S.streak = to; S.noChase = true; S.finalGate = false;
        newGallery(); S.mode = 'play'; fadeTo(0, 900);
      };
    });
  }

  /* ---------- 전시실 문: 관람 3개 전에는 닫혀 있다가 덜컹 열린다 ---------- */
  const doorsShouldOpen = () => S.exitRoom || S.review || S.viewed.size >= MIN_VIEWS;
  function setDoors(open, animate) {
    S.doorTarget = open ? 1 : 0;
    if (!animate) S.doorK = S.doorTarget;
  }
  function updateDoors(dt) {
    const k0 = S.doorK || 0, tgt = S.doorTarget || 0;
    if (k0 === tgt) return;
    // 처음 0.15초는 덜컹 걸리듯 살짝 움직였다가 확 열린다
    S.doorT = (S.doorT || 0) + dt;
    let k = tgt > k0 ? Math.min(1, k0 + dt / 0.9) : Math.max(0, k0 - dt / 0.6);
    S.doorK = k;
    const ease = 1 - Math.pow(1 - k, 3);
    const jolt = S.doorT < 0.18 ? Math.sin(S.doorT * 80) * 0.03 : 0;
    doorLeaves.forEach(d => { d.pivot.rotation.y = d.ang * ease + jolt; });
    if (S.doorK === tgt) S.doorT = 0;
  }
  function applyDoors() { doorLeaves.forEach(d => { d.pivot.rotation.y = d.ang * (S.doorK || 0); }); }

  /* ---------- 게임 상태 ---------- */
  const S = {
    mode: 'title',          // title | play | inspect | note | menu | trans | ending | door | record
    place: 'lobby',         // lobby(로비) | gallery(전시실)
    floor: 1,               // 지금 있는 층
    lx: 0, lz: 10.6,        // 로비 안 위치
    streak: 0,              // = 지금 전시실 번호
    roomIdx: 0,             // 지금 전시실의 주제 (ROOMS 번호)
    history: [],            // 지금까지 나온 주제 (연속 제한용)
    checkpoint: 0,          // 중간 저장된 전시실 번호
    forcedRoom: null,
    elapsed: 0,
    viewed: new Set(),      // 이번 전시실에서 자세히 본 전시물
    wrongStreak: {},        // 주제별 연속 오답 수
    lampReady: false, lampTarget: null, helped: false, helpCount: 0,
    review: false,          // 정상 전시 다시 보기 중
    anomaly: null,
    lastAnomalyId: null,
    firstGallery: true,
    exitRoom: false,
    startRoom: 0,
    forced: null,
    z: -2, yaw: 0, pitch: 0,
    turning: 0, turnFrom: 0, turnTo: 0,
    bob: 0, lastStepSign: 0,
    docZ: -L + 2, docStep: 0, spoke: false, docSpeech: '',
    startTime: 0, mistakes: 0, foundThisRun: 0
  };

  function room() { return ROOMS[S.roomIdx]; }

  // 다음 주제: 무작위, 단 같은 주제가 3번 연속이면 다른 주제
  function pickRoom() {
    if (S.forcedRoom != null) { const r = S.forcedRoom; S.forcedRoom = null; return r; }
    if (curMode().room != null) return curMode().room;   // 시대별 모드: 그 시대만
    const h = S.history, n = h.length;
    let pool = modeRooms();
    if (n >= MAX_SAME && h.slice(n - MAX_SAME).every(x => x === h[n - 1])) pool = pool.filter(i => i !== h[n - 1]);
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function current(key) {
    const base = room().exhibits[key];
    const a = S.anomaly;
    return applyPatch(base, !a ? null : a.target === key ? a.patch : (a.patch.also && a.patch.also[key]) || null);
  }

  // 전시실마다 벽 색을 조금씩 다르게 (밝은 박물관은 파스텔 톤)
  function wallTint(hex) {
    const c = new THREE.Color(hex);
    if (isBright()) c.lerp(new THREE.Color(0xffffff), 0.72);
    return c;
  }

  // 지금 시대의 으스스한 분위기 설정 (밝은 박물관이거나 출구면 없음)
  const era = () => (!isBright() && !S.exitRoom && S.place !== 'lobby' && window.ERAS) ? ERAS.CONF[room().id] : null;
  // 로비는 조금 더 넓게 보이도록 안개·조명을 따로 둔다
  const LOBBY_THEME = {
    dark: { bg: 0x070504, fog: 0x070504, fogDensity: 0.03, ambient: [0x8a7a66, 0.5], lantern: [0xffd9a0, 0.9] },
    bright: { bg: 0xf2eadb, fog: 0xf2eadb, fogDensity: 0.006, ambient: [0xfff6e8, 0.95], lantern: [0xfff3dc, 0.35] }
  };
  function applyTheme() {
    const bright = isBright();
    const lob = S.place === 'lobby';
    const t = lob ? Object.assign({}, theme(), LOBBY_THEME[bright ? 'bright' : 'dark'], S.floor >= 2 ? { ambient: bright ? [0xffffff, 1.15] : [0xa8b4a8, 1.05], fogDensity: bright ? 0.004 : 0.016 } : null) : theme();
    if (!texSet) return;
    const e = era();
    scene.background.setHex(e ? e.fog : t.bg);
    scene.fog.color.setHex(e ? e.fog : t.fog); scene.fog.density = e ? e.density : t.fogDensity;
    ambient.color.setHex(e ? e.ambient[0] : t.ambient[0]); ambient.intensity = e ? e.ambient[1] : t.ambient[1];
    S.ambientBase = ambient.intensity;
    lantern.color.setHex(e ? e.lantern[0] : t.lantern[0]);
    S.lanternBase = e ? e.lantern[1] : t.lantern[1];
    S.lampColor = new THREE.Color(e ? e.lamp : 0xffe7bf);
    S.flicker = lob ? 'none' : e ? e.flicker : (t.flicker ? 'normal' : 'none');
    if (lobby1) { lobby1.setTheme(bright); lobby2.setTheme(bright); lobby3.setTheme(bright); }
    const set = bright ? texSet.bright : texSet.dark;
    floorMat.map = !lob && S.streetId ? streets.ground(S.streetId, bright) : set.floor; floorMat.needsUpdate = true;
    if (!lob) applyStreet();
    wallMat.map = set.wall; wallMat.needsUpdate = true;
    if (!S.exitRoom) wallMat.color.copy(wallTint(room().wall || 0xffffff));
    ceilMat.color.setHex(t.ceil); endMat.color.setHex(t.end);
    tunnelMat.color.setHex(t.tunnel); tunnelBackMat.color.setHex(t.tunnelBack);
    lamps.forEach(l => { l.flick = 0; l.lampMat.color.copy(S.lampColor); l.pool.material.opacity = t.pool; });
    washMat.opacity = t.wash;
    docent.material.map = e ? eraDocentTex(e.docent.look) : (bright && maleRoom() ? set.docentMale : set.docent); docent.material.needsUpdate = true;
    S.docOpacity = t.docentOpacity;
    applyEraDecor(e);
    fadeEl.style.background = t.fade;
    document.body.classList.toggle('bright', bright);
    SFX.setScene(lob ? 'lobby' : 'gallery');
    SFX.setTheme(bright ? 'bright' : 'dark');
    SFX.setAmbience(e ? e.sound : null);
    if (S.docSpeech) setDocVoice();
  }

  /* ---------- 시대별 장식·떠다니는 것·해설사 ---------- */
  const eraTexCache = {}, eraDecorCache = {}, eraPartCache = {};
  let eraDecor = null, eraParts = null;
  function eraDocentTex(look) { return eraTexCache[look] || (eraTexCache[look] = tex(ERAS.docentCanvas(look))); }
  // 남자 목소리 시대인지 (밝은 박물관에서도 같은 시대 구분으로 해설사 모습을 고른다)
  function maleRoom() { const c = window.ERAS && !S.exitRoom ? ERAS.CONF[room().id] : null; return !!(c && c.voice === 'male'); }
  function eraDocentCanvas() {
    const e = era();
    if (e) return ERAS.docentCanvas(e.docent.look);
    return isBright() && maleRoom() ? ART.drawDocentBright(true) : null;
  }
  function applyEraDecor(e) {
    const env = { THREE, tex, HW, L, H };
    if (eraDecor) eraDecor.group.visible = false;
    if (eraParts) eraParts.points.visible = false;
    eraDecor = eraParts = null;
    if (!e) return;
    if (e.decor) {
      eraDecor = eraDecorCache[e.decor] || (eraDecorCache[e.decor] = ERAS.buildDecor(e.decor, env));
      if (!eraDecor.group.parent) scene.add(eraDecor.group);
      eraDecor.group.visible = true;
    }
    if (e.particles) {
      eraParts = eraPartCache[e.particles] || (eraPartCache[e.particles] = ERAS.buildParticles(e.particles, env));
      if (!eraParts.points.parent) scene.add(eraParts.points);
      eraParts.points.visible = true;
    }
  }
  /* ---------- 깜짝 효과 (으스스한 박물관, 전시실마다 최대 한 번, 약 50%) ---------- */
  const SCARE_CHANCE = 0.5;
  let ghost = null;
  function planScare() {
    const e = era();
    S.scareAt = null; S.blackout = 0; S.boost = 0;
    if (ghost) ghost.visible = false;
    if (!e || !e.scare || !settings.scares || S.review || S.firstGallery || Math.random() > SCARE_CHANCE) return;
    S.scareAt = -12 - Math.random() * 18;     // 복도 가운데쯤 어딘가에서
  }
  function placeAround(where, dist, side) {
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
    const p = camera.position.clone();
    if (where === 'front') p.addScaledVector(fwd, dist);
    if (where === 'behind') p.addScaledVector(fwd, -dist);
    if (where === 'side') p.add(new THREE.Vector3(-fwd.z, 0, fwd.x).multiplyScalar(dist));
    if (side != null) p.x = side;
    p.x = Math.max(-HW + 0.5, Math.min(HW - 0.4, p.x));
    p.z = Math.max(-L + 0.6, Math.min(-0.4, p.z));
    return p;
  }
  function runScare() {
    const e = era(); if (!e || !e.scare) return;
    const sc = e.scare;
    SFX.scare(sc.sound);
    S.shake = sc.street ? 0.2 : 0.55;
    if (sc.blackout) S.blackout = sc.blackout + (sc.blackoutDelay || 0), S.blackoutDelay = sc.blackoutDelay || 0;
    if (sc.boost) S.boost = sc.boost;
    if (sc.flash) { const f = $('scareFlash'); f.style.background = sc.flash; f.style.transition = 'none'; f.style.opacity = 1; setTimeout(() => { f.style.transition = 'opacity 0.9s'; f.style.opacity = 0; }, 80); }
    if (sc.footRing) for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; S.docX = Math.cos(a) * 0.9; const z = S.docZ; S.docZ = S.z + Math.sin(a) * 0.9; dropFootprint(); S.docZ = z; S.docX = docMove() === 'wallSlide' ? 2.95 : 1.35; }
    if (sc.docentBehind) { S.docZ = Math.min(-0.6, S.z + sc.docentBehind); S.docX = 0.6; }
    if (sc.street) streets.fire(sc.street, S.z);   // 2층 재현 거리 전용 연출
    if (sc.ghost) {
      if (!ghost) {
        ghost = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false }));
        ghost.scale.set(0.95, 2.1, 1); scene.add(ghost);
      }
      ghost.material.map = eraDocentTex(e.docent.look); ghost.material.needsUpdate = true;
      const p = placeAround(sc.ghost.where, sc.ghost.dist, sc.ghost.side);
      ghost.position.set(p.x, 1.02, p.z);
      ghost.userData = { t: sc.ghost.sec, total: sc.ghost.sec, dash: sc.ghost.dash, dir: Math.random() < 0.5 ? 1 : -1 };
      ghost.material.opacity = 0.95; ghost.visible = true;
    }
    const hint = sc.street && settings.mild && sc.street !== 'sign' ? '창호지 너머로 그림자가 지나갔다.' : sc.hint;
    if (hint) setTimeout(() => showHint(hint, 2600), 350);
  }
  function updateScare(dt) {
    if (S.scareAt != null && S.mode === 'play' && S.z < S.scareAt) { S.scareAt = null; runScare(); }
    if (S.boost > 0) S.boost -= dt;
    if (S.blackout > 0) { S.blackout -= dt; if (S.blackoutDelay > 0) S.blackoutDelay -= dt; }
    if (ghost && ghost.visible) {
      const u = ghost.userData; u.t -= dt;
      if (u.dash) ghost.position.z += u.dir * dt * 9;
      ghost.material.opacity = Math.max(0, Math.min(0.95, u.t / Math.min(0.4, u.total) ));
      if (u.t <= 0) ghost.visible = false;
    }
  }
  const blackoutOn = () => S.blackout > 0 && !(S.blackoutDelay > 0);

  /* ---------- 은근한 공포 요소 (으스스한 박물관, 깜짝 효과 설정을 따름) ----------
     따라오는 발소리 / 수장고 문 두드림 / 먼 끝의 창백한 형체 / 어둠 속 빛나는 눈 / 해설사가 가까우면 심장 소리 */
  let farGhost = null, darkEyes = null;
  function creepSprite(draw, sx, sy) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; draw(c.getContext('2d'));
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(c), transparent: true, depthWrite: false, fog: false }));
    sp.scale.set(sx, sy, 1); sp.visible = false; scene.add(sp);
    return sp;
  }
  function planCreeps() {
    // 재현 거리는 1층과 다른 공포를 쓴다 (js/street.js)
    if (streets) streets.plan(!!era() && !era().calm && settings.scares && !S.review && !!S.streetId && !S.chase, !!settings.mild);
    const on = !!era() && !S.streetId && settings.scares && !S.review;
    S.follow = on && Math.random() < 0.35;
    S.knockReady = on && Math.random() < 0.45;
    S.farReady = on && Math.random() < 0.35;
    S.eyesT = on ? 12 + Math.random() * 20 : Infinity;
    S.farT = 0; S.eyesShow = 0; S.doorShake = 0; S.heartT = 0;
    if (!farGhost) {
      farGhost = creepSprite(x => {   // 창백하고 흐릿한 사람 형체
        const g = x.createLinearGradient(0, 30, 0, 256); g.addColorStop(0, 'rgba(210,215,225,0.75)'); g.addColorStop(1, 'rgba(210,215,225,0)');
        x.fillStyle = g; x.beginPath(); x.ellipse(64, 50, 22, 28, 0, 0, Math.PI * 2); x.fill();
        x.beginPath(); x.moveTo(40, 84); x.lineTo(88, 84); x.lineTo(104, 256); x.lineTo(24, 256); x.fill();
        x.fillStyle = 'rgba(20,20,30,0.85)'; x.beginPath(); x.ellipse(56, 50, 5, 4, 0, 0, Math.PI * 2); x.ellipse(72, 50, 5, 4, 0, 0, Math.PI * 2); x.fill();
      }, 0.9, 1.9);
      darkEyes = creepSprite(x => {   // 어둠 속 두 눈
        [44, 84].forEach(cx => {
          const g = x.createRadialGradient(cx, 128, 1, cx, 128, 22); g.addColorStop(0, 'rgba(255,240,200,1)'); g.addColorStop(0.3, 'rgba(255,200,120,0.7)'); g.addColorStop(1, 'rgba(255,160,80,0)');
          x.fillStyle = g; x.fillRect(cx - 22, 106, 44, 44);
        });
      }, 0.5, 1.0);
    }
    farGhost.visible = false; darkEyes.visible = false;
    if (storeDoor) storeDoor.position.x = HW - 0.04;
  }
  function updateCreeps(dt, now) {
    if (!farGhost) return;
    const on = !!era() && settings.scares && S.mode === 'play';
    // 먼 끝 문간의 형체: 멀리서 앞을 볼 때 나타났다가, 다가가거나 시간이 지나면 사라짐
    if (on && S.farReady && S.z > -30 && -Math.cos(S.yaw) < -0.85) {
      S.farReady = false; S.farT = 4;
      farGhost.position.set((Math.random() - 0.5) * 1.2, 1.0, -L - 0.9); farGhost.visible = true;
    }
    if (farGhost.visible) {
      S.farT -= dt;
      farGhost.material.opacity = Math.min(0.85, S.farT * 0.6);
      if (S.farT <= 0 || S.z < -L + 26) farGhost.visible = false;
    }
    // 천장 구석 어둠 속에서 빛나는 두 눈 (깜빡이다 사라짐)
    if (on) S.eyesT -= dt;
    if (on && S.eyesT <= 0) {
      S.eyesT = 25 + Math.random() * 20; S.eyesShow = 2.4;
      const dir = -Math.cos(S.yaw) < 0 ? -1 : 1;
      const z = Math.max(-L + 2, Math.min(-2, S.z + dir * (7 + Math.random() * 5)));
      darkEyes.position.set((Math.random() < 0.5 ? -1 : 1) * (HW - 0.35), 3.7, z); darkEyes.visible = true;
    }
    if (darkEyes.visible) {
      S.eyesShow -= dt;
      const blink = (S.eyesShow > 1.1 && S.eyesShow < 1.25);
      darkEyes.material.opacity = blink ? 0 : Math.min(0.95, S.eyesShow * 1.5);
      if (S.eyesShow <= 0) darkEyes.visible = false;
    }
    // 수장고 문 앞을 지나면 안에서 두드리고 덜컹거림
    if (on && S.knockReady && Math.abs(S.z - (-22.5)) < 1.8) { S.knockReady = false; S.doorShake = 0.9; SFX.knock(); }
    if (storeDoor) {
      if (S.doorShake > 0) { S.doorShake -= dt; storeDoor.position.x = HW - 0.04 - Math.abs(Math.sin(now / 40)) * 0.025; }
      else storeDoor.position.x = HW - 0.04;
    }
    // 해설사가 아주 가까우면 심장 소리와 어두워지는 화면 가장자리
    const near = on && docent.visible && docent.material.opacity > 0.4 && Math.abs(S.docZ - S.z) < 3.5 && Math.abs(S.docX - camera.position.x) < 3;
    document.body.classList.toggle('tense', near);
    if (near) { S.heartT -= dt; if (S.heartT <= 0) { S.heartT = 0.85; SFX.heart(); } }
    if (S.shake > 0) S.shake -= dt;
  }

  // 해설사가 나타나는 방식 (밝은 박물관은 늘 보통 걸음)
  const docMove = () => { const e = era(); return e ? e.docent.move : 'walk'; };
  const footprints = [];
  function resetDocent() {
    const m = docMove();
    S.docDir = m === 'fromBehind' ? -1 : 1;
    S.docZ = m === 'fromBehind' ? -0.6 : -L + 1.5;
    S.docX = m === 'wallSlide' ? 2.95 : 1.35;
    S.docT = 0; S.docBlinkT = 0; S.docAlpha = 1; S.docTravel = 0; S.footIdx = 0;
    S.spoke = false;
    footprints.forEach(f => { f.visible = false; });
  }
  function dropFootprint() {
    if (!footprints.length) {
      const mat = new THREE.MeshBasicMaterial({ map: tex(ERAS.footprintCanvas()), transparent: true, depthWrite: false });
      for (let i = 0; i < 14; i++) {
        const f = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), mat);
        f.rotation.x = -Math.PI / 2; f.visible = false; scene.add(f); footprints.push(f);
      }
    }
    const f = footprints[S.footIdx++ % footprints.length];
    f.position.set(S.docX + (S.footIdx % 2 ? 0.14 : -0.14), 0.015, S.docZ);
    f.rotation.z = S.docDir > 0 ? Math.PI : 0;
    f.visible = true;
  }
  function docentSeen() { return seenAt(S.docX, S.docZ); }   // 해설사가 지금 내 화면 안에 보이는지
  function seenAt(x, z) {
    const dx = x - camera.position.x, dz = z - camera.position.z;
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
    const ang = Math.acos(Math.max(-1, Math.min(1, (fwd.x * dx + fwd.z * dz) / (Math.hypot(dx, dz) * Math.hypot(fwd.x, fwd.z) || 1))));
    const half = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect);
    return ang < half + 0.1;
  }
  function updateDocent(dt, now, active) {
    const m = docMove();
    const end = S.docDir > 0 ? -2.4 : -L + 3;
    const canMove = S.docDir > 0 ? S.docZ < end : S.docZ > end;
    let speed = 0.72, moving = canMove, y = 0.96, steps = true;
    if (m === 'float') { speed = 0.55; steps = false; y = 1.08 + Math.sin(now / 700) * 0.12; }
    if (m === 'stopgo') { S.docT += dt; speed = 1.0; moving = canMove && (S.docT % 3.4) < 1.6; }
    if (m === 'statue') { speed = 1.4; moving = canMove && !docentSeen(); }
    if (m === 'blink') {
      moving = false; steps = false; S.docBlinkT += dt;
      if (canMove && S.docBlinkT > 2.8) {
        S.docBlinkT = 0; S.docAlpha = 0;
        S.docZ = S.docDir > 0 ? Math.min(end, S.docZ + 3.5 + Math.random() * 2.5) : Math.max(end, S.docZ - 3.5 - Math.random() * 2.5);
        SFX.chime();
      }
    }
    if (moving) {
      const d = S.docDir * speed * dt;
      S.docZ += d; S.docTravel += Math.abs(d);
      S.docStep += dt;
      if (steps && S.docStep > 0.72) { S.docStep = 0; SFX.step(Math.max(0, 0.45 - Math.abs(S.docZ - S.z) * 0.025), m === 'statue' ? 0.45 : 0.75); }
      if (m === 'footprints' && S.docTravel > 0.75) { S.docTravel = 0; dropFootprint(); }
    }
    const dist = Math.abs(S.docZ - S.z);
    // 얼마나 보이는지: 다가올수록 서서히 / 발자국만 먼저 / 순간이동 뒤 서서히
    let alpha = 1;
    if (m === 'fadeIn') alpha = Math.max(0, Math.min(1, (16 - dist) / 8));
    if (m === 'footprints') alpha = Math.max(0, Math.min(1, (8 - dist) / 3));
    if (m === 'blink') { S.docAlpha = Math.min(1, S.docAlpha + dt * 2.5); alpha = S.docAlpha; }
    if (m === 'wallSlide') alpha = 0.92;
    docent.material.opacity = (S.docOpacity || 0.88) * alpha;
    // 가까이 오면 가끔 고개를 까딱 비튼다 (으스스한 박물관)
    if (era() && dist < 7) {
      if (S.twitch > 0) { S.twitch -= dt; docent.material.rotation = S.twitchAng; }
      else { docent.material.rotation *= 0.8; if (Math.random() < dt * 0.35) { S.twitch = 0.12 + Math.random() * 0.15; S.twitchAng = (Math.random() - 0.5) * 0.18; } }
    } else docent.material.rotation = 0;
    docentHit.visible = docent.visible && alpha > 0.3;
    const sway = (m === 'statue' || m === 'wallSlide') ? 0 : Math.sin(now / 900) * 0.02;
    if (era()) { docent.scale.set(0.92, 2.08, 1); y += 0.06; } else docent.scale.set(0.88, 1.92, 1);
    docent.position.set(S.docX + sway, y, S.docZ);
    docentHit.position.set(S.docX, 1.05, S.docZ);
    docentGlow.position.set(S.docX + 0.2, 1.1, S.docZ + 0.3);
    lampGlow.docent.position.set(S.docX, 1.0, S.docZ);
    if (!S.spoke && dist < 5 && active && alpha > 0.5) { S.spoke = true; showSubtitle(S.docSpeech); }
  }
  function setDocVoice() {
    const id = S.anomaly && S.anomaly.target === 'docent' ? S.anomaly.id : room().id;
    S.docVoice = (isBright() ? 'voice_bright/' : 'voice/') + id + '.mp3?v=' + VOICE_V;
    SFX.preloadVoice(S.docVoice);
  }

  function setupRoom() {
    const r = room();
    Object.values(slots).forEach(s => { s.group.visible = false; s.key = null; });
    buildCenter(null);
    S.docSpeech = '';
    applyStreet();
    if (S.exitRoom) return;
    wallMat.color.copy(wallTint(r.wall || 0xffffff));
    Object.keys(r.exhibits).forEach(key => {
      const ex = current(key);
      if (ex.kind === 'docent') {
        S.docSpeech = ex.speech;
        // 녹음 파일: 정상 대사는 voice/전시실ID.mp3, 바뀐 대사는 voice/이상현상ID.mp3 (밝은 박물관은 voice_bright/)
        setDocVoice();
        return;
      }
      const slot = slots[ex.slot];
      const cnv = slot.draw(ex);
      slot.canvas = cnv;
      slot.texture.image = cnv;
      slot.texture.needsUpdate = true;
      slot.group.visible = true;
      slot.key = key;
      if (ex.kind === 'center') buildCenter(ex);
    });
  }

  // 2층 재현 거리: 진열장 대신 거리를 세운다
  function applyStreet() {
    if (!streets) return;
    const id = !S.exitRoom && room().street ? room().street : null;
    S.streetId = id;
    museumParts.forEach(m => { m.visible = !id; });
    streets.show(id, scene, isBright(), id && isLast2() ? S.mixWith : null);
    // 끝나지 않는 거리: 지나온 전시실 수만큼 인형이 따라와 서 있고, 마지막 관문에서는 양옆으로 비켜선다
    if (id && isLast2() && !S.review) {
      const last = S.finalGate || S.finalCalm;
      streets.setCrowd(last ? 16 : Math.min(16, S.streak), isBright() ? 'soft' : scaryChase() && !last ? 'stare' : 'closed', last, isBright());
    }
  }

  function rulesInfo() {
    const scope = modeRooms();
    const remain = ALL_ANOMALIES.filter(a => scope.includes(a.room) && !found.has(a.id)).length;
    if (!cleared) return '';
    if (remain === 0) return '모든 이상 현상을 발견했습니다. 관람해 주셔서 감사합니다.';
    return `아직 발견하지 못한 이상 현상: ${remain}개`;
  }

  function pickAnomaly() {
    if (S.forced) { const f = S.forced; S.forced = null; return f; }
    if (S.firstGallery || S.exitRoom) return null;
    if (Math.random() > ANOMALY_RATE) return null;
    const all = room().anomalies;
    let pool = all.filter(a => !found.has(a.id));
    if (pool.length === 0) pool = all.slice();
    if (pool.length > 1) pool = pool.filter(a => a.id !== S.lastAnomalyId);
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // 끝나지 않는 거리의 마지막 관문: 으스스한 박물관이면 "나만 바라봐" 인형, 아니면 인형들이 비켜선 조용한 거리
  function setupFinal() {
    S.finalGate = true; S.mixWith = null;
    if (scaryChase()) {
      setupChase('watch');
      setTimeout(() => showHint('마지막 거리… 인형들이 길을 비켜섰다.', 3000), 900);
      return;
    }
    S.finalCalm = true; S.exitRoom = false;
    const rooms = modeRooms();
    S.roomIdx = rooms[Math.floor(Math.random() * rooms.length)];
    S.anomaly = null;
    setupRoom();
    signTex.image = ART.drawSign(S.streak, '마지막 거리', false); signTex.needsUpdate = true;
    exitGroup.visible = false; exitLight.intensity = 0; farTunnel.visible = true; farSignMesh.visible = true;
    S.z = -2; S.yaw = 0; S.pitch = 0; S.turning = 0;
    applyTheme(); resetDocent();
    S.scareAt = null; S.review = false;
    resetHelp(); setDoors(true, false); applyDoors(); updateHelpHud();
    docent.visible = false; docentHit.visible = false; docentGlow.intensity = 0;
    hideSubtitle();
    setTimeout(() => showHint('마지막 거리… 인형들이 길을 비켜섰다. 출구로 걸어가세요.', 4000), 900);
    saveProgress();
  }

  function newGallery(restore) {
    S.exitRoom = S.streak >= goal();
    if (S.chase) endChase();
    S.finalCalm = false;
    if (S.exitRoom && isLast2() && !S.finalDone) return setupFinal();
    // 끝나지 않는 거리의 뒷부분(제9 전시실부터)은 다른 거리의 건물이 끼어든다
    S.mixWith = isLast2() && S.streak >= 9 && Math.random() < 0.7 ? ROOMS2[Math.floor(Math.random() * ROOMS2.length)].street : null;
    if (chaseEligible(restore)) return setupChase();
    if (!restore) {
      if (S.forced) S.forcedRoom = S.forced.room;
      S.roomIdx = pickRoom();
      S.history.push(S.roomIdx);
      if (S.history.length > 10) S.history.shift();
      S.anomaly = pickAnomaly();
      if (S.anomaly) S.lastAnomalyId = S.anomaly.id;
      // 정해진 전시실에 도착하면 중간 저장
      if (!S.exitRoom && S.streak > S.checkpoint && curMode().checks.includes(S.streak)) {
        S.checkpoint = S.streak;
        setTimeout(() => showHint(`중간 저장 ─ 이제 틀려도 제 ${S.checkpoint} 전시실부터 다시 시작합니다`, 4500), 1200);
      }
    }
    setupRoom();
    signTex.image = ART.drawSign(S.streak, S.exitRoom ? '' : room().name, S.exitRoom); signTex.needsUpdate = true;
    rulesTex.image = ART.drawRules(rulesInfo(), goal() - 1); rulesTex.needsUpdate = true;
    exitGroup.visible = S.exitRoom;
    exitLight.intensity = S.exitRoom ? 2.2 : 0;
    farTunnel.visible = !S.exitRoom;
    farSignMesh.visible = !S.exitRoom;
    S.z = -2; S.yaw = 0; S.pitch = 0; S.turning = 0;
    applyTheme();
    resetDocent();
    planScare();
    planCreeps();
    S.review = false;
    resetHelp();
    setDoors(doorsShouldOpen(), false); applyDoors();
    S.guideSpoke = false;
    placeGuide();
    const wrongs = S.exitRoom ? 0 : (S.wrongStreak[S.roomIdx] || 0);
    S.lampReady = wrongs >= LAMP_AFTER;
    if (wrongs >= WHISPER_AFTER) setTimeout(() => { if (S.mode === 'play') whisper(); }, 2600);
    updateHelpHud();
    docent.visible = !S.exitRoom;
    docentHit.visible = !S.exitRoom;
    docentGlow.intensity = S.exitRoom ? 0 : 0.9;
    hideSubtitle();
    S.firstGallery = false;
    saveProgress();
  }

  /* ---------- 진행 저장 (창을 닫거나 뒤로 가도 이어서 하기) ---------- */
  function playTime() { return S.elapsed + (S.mode === 'title' ? 0 : performance.now() - S.startTime); }
  function saveProgress() {
    if (!S.started) return;
    store.set('progress_' + S.gameMode, {
      streak: S.streak, checkpoint: S.checkpoint, roomIdx: S.roomIdx, history: S.history,
      anomaly: S.anomaly ? S.anomaly.id : null, lastAnomalyId: S.lastAnomalyId,
      mistakes: S.mistakes, foundThisRun: S.foundThisRun, elapsed: playTime()
    });
  }
  function loadProgress(mode) {
    const p = store.get('progress_' + mode, null);
    if (!p || typeof p.streak !== 'number' || !ROOMS[p.roomIdx]) return null;
    return p;
  }
  function clearProgress(mode) { if (PREVIEW) return; try { localStorage.removeItem('mhm_progress_' + (mode || S.gameMode)); } catch (e) {} }
  window.addEventListener('pagehide', () => { if (S.started && S.mode !== 'ending') saveProgress(); });

  /* ---------- 화면 전환 ---------- */
  const fadeEl = $('fade');
  function fadeTo(op, ms) {
    fadeEl.style.transition = `opacity ${ms || 700}ms`;
    fadeEl.style.opacity = op;
    return new Promise(r => setTimeout(r, ms || 700));
  }

  function exitGallery(dir) {
    if (S.mode !== 'play') return;
    if (S.chase) return chaseExit(dir);
    keys.fwd = keys.back = keys.run = false;
    // 정상 전시 다시 보기를 마치면 원래 가려던 다음 전시실로
    if (S.review) {
      S.mode = 'trans'; SFX.whoosh(); stopTalk();
      fadeTo(1, 700).then(() => { newGallery(); setTimeout(() => { S.mode = 'play'; fadeTo(0, 900); }, 350); });
      return;
    }
    if (S.finalCalm) {   // 마지막 거리(조용한 쪽): 앞으로 나가면 출구, 뒤로는 돌아갈 수 없다
      if (dir === 'back') { S.z = -1.4; showHint('돌아갈 수 없다. 앞으로…', 2000); return; }
      S.mode = 'trans'; SFX.whoosh(); stopTalk();
      S.finalCalm = false; S.finalGate = false; S.finalDone = true;
      fadeTo(1, 700).then(() => { newGallery(); setTimeout(() => { S.mode = 'play'; fadeTo(0, 900); }, 350); });
      return;
    }
    if (S.exitRoom && dir === 'forward') {
      S.mode = 'trans'; SFX.whoosh(); stopTalk();
      // 최고 난이도 미스터리 전시실(1층)과 끝나지 않는 거리(2층)는 결과 화면 전에 탈출 영상
      fadeTo(1, 900).then(() => (curMode().last ? outro2() : curMode().room == null && !curMode().floor) ? playOutro(showEnding) : showEnding());
      return;
    }
    if (dir === 'back' && !S.exitRoom) {
      // 되돌아갈 때는 어느 전시물이 이상했는지 근거를 고르게 한다
      S.mode = 'pick'; stopTalk();
      showPick(key => judge('back', key), () => { S.z = -1.4; S.mode = 'play'; });
      return;
    }
    judge(dir, null);
  }

  function judge(dir, picked) {
    S.mode = 'trans';
    SFX.whoosh(); stopTalk();
    const had = S.anomaly;
    const roomName = S.exitRoom ? '' : `제 ${S.streak} 전시실 · ${room().name}`;
    const roomIdx = S.roomIdx;
    // 앞으로: 이상 현상이 없어야 정답 / 되돌아가기: 이상 현상이 있고, 고른 전시물까지 맞아야 정답
    const hit = !!had && (picked === had.target || !!(had.patch.also && had.patch.also[picked]));
    const correct = dir === 'forward' ? !had : hit;
    const helped = S.helped;
    let note = null;
    if (correct) {
      S.streak++;
      S.wrongStreak[roomIdx] = 0;
      if (had) {
        const isNew = !found.has(had.id);
        found.add(had.id); store.set('found_v2', Array.from(found)); S.foundThisRun++;
        note = { good: true, a: had, isNew, roomName, helped };
      }
    } else {
      S.streak = S.checkpoint;
      S.mistakes++;
      S.wrongStreak[roomIdx] = (S.wrongStreak[roomIdx] || 0) + 1;
      const pickedWrong = dir === 'back' && !!had && !hit;
      note = { good: false, a: had, roomName, to: S.streak, roomIdx, helped, pickedWrong, picked: picked ? exhibitName(room().exhibits[picked], picked) : '' };
    }

    fadeTo(1, 700).then(() => {
      if (note) {
        if (note.good) SFX.chime(); else { SFX.wrong(); if (!isBright()) flashRed(); }
        showNote(note, () => { newGallery(); S.mode = 'play'; fadeTo(0, 900); });
      } else {
        newGallery();
        setTimeout(() => { S.mode = 'play'; fadeTo(0, 900); }, 350);
      }
    });
  }

  function flashRed() {
    const r = $('redflash');
    r.style.opacity = 1; setTimeout(() => { r.style.opacity = 0; }, 500);
  }

  function showNote(n, done) {
    S.mode = 'note';
    const factK = '교과서 속 사실';
    const card = $('noteCard');
    const back = !n.to ? '처음부터 다시.' : `제 ${n.to} 전시실${n.to === S.checkpoint ? '(중간 저장)' : ''}부터 다시.`;
    let html = n.roomName ? `<div class="k" style="margin-top:0">${n.roomName}</div>` : '';
    if (n.helped) html += `<div class="k" style="margin-top:4px">🏮 힌트 등불 도움 받음</div>`;
    if (n.good) {
      html += `<h2 class="good">${isBright() ? '이상 현상을 찾았어요!' : '이상 현상을 발견했다'}${n.isNew ? '' : ' (이미 기록됨)'}</h2>
        <div class="k">이상했던 점</div><p class="wrongtxt">${n.a.wrong}</p>
        <div class="k">${factK}</div><p class="right">${n.a.right}</p>`;
    } else if (n.pickedWrong) {
      html += `<h2 class="bad">${isBright() ? '되돌아간 건 맞았지만, 고른 전시물이 달라요!' : '…되돌아간 것은 맞았다. 하지만 고른 전시물이 틀렸다.'} ${back}</h2>
        <div class="k">내가 고른 전시물</div><p>${n.picked}</p>
        <div class="k">이 전시실의 진짜 이상 현상</div><p class="wrongtxt">${n.a.wrong}</p>
        <div class="k">${factK}</div><p class="right">${n.a.right}</p>`;
    } else if (n.a) {
      html += `<h2 class="bad">${isBright() ? '앗, 놓쳤어요!' : '…놓쳤다.'} ${back}</h2>
        <div class="k">이 전시실의 이상 현상</div><p class="wrongtxt">${n.a.wrong}</p>
        <div class="k">${factK}</div><p class="right">${n.a.right}</p>`;
    } else {
      html += `<h2 class="bad">${isBright() ? '이 전시실은 정상이었어요.' : '…되돌아갈 필요가 없었다.'}</h2>
        <p>이 전시실에는 이상한 전시가 하나도 없었다.<br>교과서 내용과 꼼꼼히 비교해 보면, 다음엔 헷갈리지 않을 것이다.</p>
        ${n.roomIdx != null && ROOMS[n.roomIdx].street ? '<p>이상 현상은 전시물, 안내판, 해설사의 말에만 있다. 거리의 인형이 움직이는 것은 이상 현상이 아니다.</p>' : ''}
        <p style="margin-top:10px;color:#7a6a4e">${back}</p>`;
    }
    if (!n.good && n.roomIdx != null && (S.wrongStreak[n.roomIdx] || 0) >= REVIEW_AFTER) html += `<button class="btn ghost" id="noteReview" style="margin-top:16px;width:100%">🔍 이 주제의 정상 전시 다시 보기</button>`;
    html += `<button class="btn" id="noteOk">계속</button>`;
    card.innerHTML = html;
    card.scrollTop = 0;
    $('note').classList.add('on');
    const close = () => { $('note').classList.remove('on'); window.removeEventListener('keydown', onKey); };
    const ok = () => { close(); done(); };
    const onKey = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ok(); } };
    $('noteOk').onclick = ok;
    if ($('noteReview')) $('noteReview').onclick = () => { close(); startReview(n.roomIdx); };
    setTimeout(() => window.addEventListener('keydown', onKey), 300);
  }

  const canRegister = m => !PREVIEW && m.floor !== 3 && BOARD.supports(m.id);   // 3층 명단은 아직 없다
  function showEnding() {
    S.mode = 'ending';
    SFX.exitBell();
    SFX.setScene('ending');   // 결과 화면 배경음악
    const firstClear = !cleared;
    cleared = true; store.set('cleared_v2', true);
    const m = curMode(), newKey = m.room != null && !clearedModes.has(m.id);
    clearedModes.add(m.id); store.set('clearedModes', [...clearedModes]);
    // 시대별 전시실: 그 시대의 유물 모양 열쇠 조각
    const list2F = m.floor >= 2, floorList = m.floor === 3 ? window.ANOMALIES3 : list2F ? window.ANOMALIES2 : window.ANOMALIES;
    $('endKey').innerHTML = m.last ? '「끝나지 않는 거리」를 빠져나왔다! 책의 기록이 모두 돌아왔다… 마지막 한 장만 빼고.'
      : m.floor === 3 ? `「${m.name}」 전시관을 빠져나왔다.`
      : list2F ? `「${m.name}」 재현 거리를 빠져나왔다.<br><small style="font-size:14px">「${PAGE_NAMES[m.idx]}」 한 쪽을 되찾았다 · 가진 기록 ${ROOMS2.filter((r, i) => hasPage(i)).length} / 8</small>` : m.room != null
      ? `<img src="${keyURL(m.room, 'gold')}" alt="">🗝 「${KEY_NAMES[m.room]}」 조각${newKey ? '을 얻었다! 가방에 넣어 두었다.' : '은 이미 가방에 있다.'}`
        + `<br><small style="font-size:14px">가진 조각 ${ROOMS1.filter((r, i) => hasKey(i)).length} / 9 · 9개를 모두 모으면 로비 어딘가의 문이 열린다…</small>`
      : '최고 난이도 미스터리 전시실을 탈출했다!';
    const sec = Math.round(playTime() / 1000);
    S.started = false;
    clearProgress();
    const remain = floorList.length - foundIn(floorList);
    $('endStat').innerHTML = `
      당신은 「${curMode().name}」에서 빠져나왔다.<br>
      걸린 시간: ${Math.floor(sec / 60)}분 ${sec % 60}초 · 놓친 횟수: ${S.mistakes}번<br>
      이번에 발견한 이상 현상: ${S.foundThisRun}개${S.helpCount ? ` · 힌트 등불 도움: ${S.helpCount}번` : ''}<br>
      전체 기록: ${foundIn(floorList)} / ${floorList.length}개<br>
      ${remain ? `<b>아직 ${remain}개의 이상 현상이 박물관 어딘가에 남아 있다…</b>` : '<b>모든 이상 현상을 발견했다!</b>'}
      ${firstClear ? '<br><span style="font-size:15px">다시 들어가면 안내판의 내용이 달라져 있을지도…</span>' : ''}`;
    showScreen('ending');
    $('hud').classList.remove('on');
    closeBag();
    // 아직 탈출하지 못한 전시실이 남아 있으면 마지막으로 한 번 더 놀라게 한다
    const scare = !isBright() && !settings.mild && !list2F && MODES.some(x => x.floor !== 3 && !clearedModes.has(x.id));   // 2층에서는 나오지 않는다
    if (scare) setTimeout(() => { if (S.mode === 'ending') playMeetAgain(); }, 2600);
    // 정복자 명단에 이름 올리기 (탈출할 때마다 한 번)
    S.clearKey = m.id + ':' + Date.now();
    const canReg = canRegister(m);
    $('nickBtn').style.display = canReg ? '' : 'none';
    $('nickBtn').textContent = m.room == null ? '탈출자 명단에 올리기' : '정복자 명단에 올리기';
    if (canReg) setTimeout(() => { if (S.mode === 'ending') BOARD.openRegister(m.id, S.clearKey); }, scare ? 8200 : 1500);
  }

  // 갑자기 화면이 검어지고 빨간 글씨 "넌, 또 만나게 될 거야." + 쿵 소리와 낮은 목소리
  const meetVoice = new Audio('intro/meet_again.mp3?v=6');
  let meetPlaying = false;
  function playMeetAgain() {
    if (meetPlaying) return; meetPlaying = true;
    SFX.setScene('');   // 으스스한 장면 동안 배경음악은 잠시 끔
    const el = $('meetAgain');
    el.classList.remove('out'); el.classList.add('on');
    let ended = false;
    const end = () => {
      if (ended) return; ended = true;
      el.classList.add('out');
      setTimeout(() => { el.classList.remove('on', 'out'); meetPlaying = false; if (S.mode === 'ending') SFX.setScene('ending'); }, 1250);
    };
    if (settings.sound) {
      meetVoice.currentTime = 0;
      meetVoice.onended = () => setTimeout(end, 1500);
      meetVoice.play().catch(() => setTimeout(end, 3800));
    } else setTimeout(end, 3800);
    setTimeout(end, 7000);   // 혹시 소리가 끝나지 않아도 돌아오도록
  }

  /* ---------- 화면(스크린) ---------- */
  function showScreen(id) {
    ['menu', 'record', 'ending'].forEach(s => $(s).classList.toggle('on', s === id));
  }
  // 이상 현상 기록장: 로비의 게시판을 누르면 떠 있는 창으로 자세히 본다
  function openRecord() {
    S.mode = 'record'; keys.fwd = keys.back = false;
    const list = $('recordList');
    list.innerHTML = '';
    const floorRooms = [ROOMS1, ROOMS2, ROOMS3][S.floor - 1], floorList = [window.ANOMALIES, window.ANOMALIES2, window.ANOMALIES3][S.floor - 1];
    floorRooms.forEach((r, no) => {
      const got = r.anomalies.filter(a => found.has(a.id)).length;
      const h = document.createElement('div');
      h.className = 'roomhead';
      h.textContent = `전시관 ${no + 1} · ${r.name}  (${got} / ${r.anomalies.length})`;
      list.appendChild(h);
      r.anomalies.forEach(a => {
        const d = document.createElement('div');
        const ex = r.exhibits[a.target];
        const name = a.target === 'docent' ? '해설사' : ex.title;
        if (found.has(a.id)) {
          d.className = 'item';
          d.innerHTML = `<div class="t">✔ [${name}] ${a.wrong}</div><div class="r">→ ${a.right}</div>`;
        } else {
          d.className = 'item unknown';
          d.innerHTML = `<div class="t">??? — ${name} 주변에서 무언가가…</div>`;
        }
        list.appendChild(d);
      });
    });
    $('recordCount').textContent = `발견한 이상 현상 ${foundIn(floorList)} / ${floorList.length}`;
    showScreen('record');
  }

  /* ---------- 입력 ---------- */
  // left/right: 화살표(돌아보기) · a/d: A·D 키 (전시실에서는 돌아보기, 로비에서는 옆걸음) · sl/sr: 로비의 ◀ ▶ 단추
  const keys = { fwd: false, back: false, left: false, right: false, a: false, d: false, sl: false, sr: false, run: false };
  window.addEventListener('keydown', e => {
    if (blocked || document.querySelector('.flow.on, .pop.on')) return;
    if (S.mode === 'inspect' && (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); closeInspect(); return; }
    if (S.mode === 'play' && e.key === 'Escape') { openMenu(); return; }
    if (S.mode === 'menu' && e.key === 'Escape') { closeMenu(); return; }
    if (S.mode !== 'play') return;
    const k = e.key.toLowerCase();
    if (k === 'w' || k === 'arrowup') keys.fwd = true;
    if (k === 's' || k === 'arrowdown') keys.back = true;
    if (k === 'arrowleft') keys.left = true;
    if (k === 'arrowright') keys.right = true;
    if (k === 'a') keys.a = true;
    if (k === 'd') keys.d = true;
    if (k === 'shift') keys.run = true;
    if (k === ' ' || k === 'q') { e.preventDefault(); turnAround(); }
    if (k === 'e' || k === 'enter') { pickAt(0, 0, true); }
  });
  window.addEventListener('keyup', e => {
    const k = e.key.toLowerCase();
    if (k === 'w' || k === 'arrowup') keys.fwd = false;
    if (k === 's' || k === 'arrowdown') keys.back = false;
    if (k === 'arrowleft') keys.left = false;
    if (k === 'arrowright') keys.right = false;
    if (k === 'a') keys.a = false;
    if (k === 'd') keys.d = false;
    if (k === 'shift') keys.run = false;
  });
  window.addEventListener('blur', () => { Object.keys(keys).forEach(k => { keys[k] = false; }); });

  // 끌어서 둘러보기 / 눌러서 자세히 보기
  let look = null;
  canvasEl.addEventListener('pointerdown', e => {
    if (S.mode !== 'play' || look) return;
    look = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, touch: e.pointerType !== 'mouse' };
    try { canvasEl.setPointerCapture(e.pointerId); } catch (er) {}
  });
  canvasEl.addEventListener('pointermove', e => {
    if (look && e.pointerId === look.id) {
      const dx = e.clientX - look.x, dy = e.clientY - look.y;
      look.x = e.clientX; look.y = e.clientY;
      look.moved += Math.abs(dx) + Math.abs(dy);
      const sens = e.pointerType === 'mouse' ? 0.0045 : 0.006;
      // 기본: 오른쪽으로 끌면 오른쪽, 위로 끌면 위를 본다. 메뉴에서 좌우·상하를 따로 반대로 바꿀 수 있다.
      S.yaw -= dx * sens * (settings.invertX ? -1 : 1);
      S.pitch = Math.max(-0.55, Math.min(0.55, S.pitch + dy * sens * 0.8 * (settings.invertY ? -1 : 1)));
    } else if (e.pointerType === 'mouse' && S.mode === 'play') {
      hoverAt(e.clientX, e.clientY);
    }
  });
  function endLook(e) {
    if (!look || e.pointerId !== look.id) return;
    const wasTap = look.moved < (look.touch ? 24 : 10);   // 손가락은 누를 때 조금 흔들린다
    look = null;
    if (wasTap && S.mode === 'play') pickAt(e.clientX, e.clientY, false);
  }
  canvasEl.addEventListener('pointerup', endLook);
  canvasEl.addEventListener('pointercancel', e => { if (look && e.pointerId === look.id) look = null; });

  // 화면 버튼
  function holdBtn(el, onDown, onUp) {
    el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); el.classList.add('active'); onDown(); try { el.setPointerCapture(e.pointerId); } catch (er) {} });
    const up = () => { el.classList.remove('active'); onUp && onUp(); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
  }
  holdBtn($('tFwd'), () => { keys.fwd = true; }, () => { keys.fwd = false; });
  holdBtn($('tBack'), () => { keys.back = true; }, () => { keys.back = false; });
  holdBtn($('tLeft'), () => { keys.sl = true; }, () => { keys.sl = false; });
  holdBtn($('tRight'), () => { keys.sr = true; }, () => { keys.sr = false; });
  holdBtn($('tRun'), () => { keys.run = true; }, () => { keys.run = false; });
  holdBtn($('tTurn'), () => { if (S.mode === 'play') turnAround(); });
  ['tFwd', 'tBack', 'tLeft', 'tRight', 'tRun', 'tTurn'].forEach(id => $(id).addEventListener('contextmenu', e => e.preventDefault()));

  function turnAround() {
    const target = (S.turning > 0 ? S.turnTo : S.yaw) - Math.PI / 2;
    S.turnFrom = S.yaw; S.turnTo = target; S.turning = 0.0001;
  }

  /* ---------- 자세히 보기 ---------- */
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function shown(o) { for (; o; o = o.parent) if (!o.visible) return false; return true; }
  function rayAt(cx, cy, center) {
    if (center) ndc.set(0, 0);
    else ndc.set((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(pickables.filter(shown), false);
    return hits[0] || null;
  }
  let hoverT = 0;
  function hoverAt(x, y) {
    const now = performance.now();
    if (now - hoverT < 80) return;
    hoverT = now;
    const h = rayAt(x, y);
    canvasEl.style.cursor = (h && h.distance < INSPECT_RANGE) ? 'zoom-in' : 'grab';
  }
  function pickAt(x, y, center) {
    const h = rayAt(x, y, center);
    if (!h) return;
    if (h.object.userData.lobby) {
      if (h.distance > 12) { showHint('더 가까이 다가가세요…', 1600); return; }
      return lobbyPick(h.object.userData);
    }
    if (h.distance > (h.object.userData.key === 'docent' ? 9 : INSPECT_RANGE)) { showHint('더 가까이 다가가세요…', 1600); return; }
    const u = h.object.userData;
    if (u.key === 'docent') { markViewed('docent'); stopTalk(); SFX.voice(S.docVoice, S.docSpeech); return openInspect(ART.drawDocentCard(S.docSpeech, isBright(), eraDocentCanvas())); }
    if (u.key === 'guide') return askGuide();
    if (u.key === 'rules') return openInspect(rulesTex.image);
    if (u.key === 'sign') return openInspect(signTex.image);
    if (u.slot && slots[u.slot]) { markViewed(slots[u.slot].key); openInspect(slots[u.slot].canvas); }
  }
  function openInspect(src) {
    if (!src) return;
    const c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
    const box = $('inspectBox'); box.innerHTML = ''; box.appendChild(c);
    $('inspect').classList.add('on');
    keys.fwd = keys.back = false;
    S.mode = 'inspect';
  }
  function closeInspect() { $('inspect').classList.remove('on'); S.mode = 'play'; }
  $('inspectClose').onclick = closeInspect;
  $('inspect').addEventListener('pointerdown', e => { if (e.target.id === 'inspect') closeInspect(); });

  /* ---------- 자막 / 힌트 ---------- */
  let subTimer = 0;
  // 말하기 줄: 해설사·안내원·귀띔이 겹치면 앞의 말이 끝난 뒤에 다음 말이 (자막도 함께)
  const talkQ = [];
  let talkCur = null;
  function showSubtitle(text, who, voiceUrl) {
    if (!text) return;
    if ((talkCur && talkCur.text === text) || talkQ.some(q => q.text === text)) return;
    talkQ.push({ text, who, url: voiceUrl, doc: !who ? S.docVoice : null });
    if (!talkCur) nextTalk();
  }
  function nextTalk() {
    const t = talkQ.shift();
    talkCur = t || null;
    clearTimeout(subTimer);
    if (!t) { subTimer = setTimeout(hideSubtitle, 1500); return; }
    $('subWho').textContent = t.who || '— 해설사 —';
    $('subText').textContent = t.text;
    $('subtitle').classList.add('on');
    let fin = false;
    const done = () => { if (fin || talkCur !== t) return; fin = true; setTimeout(() => { if (talkCur === t) nextTalk(); }, 400); };
    if (t.url) SFX.voice(t.url, t.text, done); else if (t.who) SFX.speak(t.text, done); else SFX.voice(t.doc, t.text, done);
    setTimeout(done, 15000);   // 혹시 끝 알림이 오지 않아도 다음으로
  }
  function stopTalk() { talkQ.length = 0; talkCur = null; clearTimeout(subTimer); hideSubtitle(); SFX.stopSpeak(); }

  /* ---------- 도움: 관람 수, 힌트 등불, 해설사의 귀띔, 정상 전시 다시 보기 ---------- */
  function exhibitName(ex, key) { return key === 'docent' ? '해설사의 말' : ex.title; }
  function markViewed(key) {
    if (!key || S.review) return;
    const wasOpen = doorsShouldOpen();
    S.viewed.add(key);
    updateHelpHud();
    // 3개째를 보는 순간 덜컹! 하고 입구와 출구가 열린다
    if (!wasOpen && doorsShouldOpen()) {
      SFX.clunk(); setDoors(true, true); S.shake = 0.25;
      setTimeout(() => showHint('덜컹… 입구와 출구의 문이 열렸다', 3000), 400);
    }
  }
  function resetHelp() {
    S.viewed = new Set();
    S.helped = false; S.lampTarget = null;
    Object.values(lampGlow).forEach(m => { m.visible = false; });
  }
  function updateHelpHud() {
    const playing = S.place === 'gallery' && !S.exitRoom && !S.review && !S.chase;
    const vc = $('viewCount');
    vc.style.display = playing ? '' : 'none';
    vc.textContent = S.viewed.size >= MIN_VIEWS ? `🔍 관람 ${S.viewed.size} · 문이 열렸습니다` : `🔍 관람 ${S.viewed.size}/${MIN_VIEWS}`;
    vc.classList.toggle('done', S.viewed.size >= MIN_VIEWS);
    $('lampBtn').style.display = playing && S.lampReady && !S.helped ? '' : 'none';
  }
  // 이상 현상이 있는 쪽(왼쪽 벽/오른쪽 벽/가운데/해설사)을 은은하게 비춘다
  function useLamp() {
    if (!S.lampReady || S.helped || S.mode !== 'play') return;
    S.helped = true; S.helpCount++;
    updateHelpHud();
    const a = S.anomaly;
    if (!a) { showHint('🏮 등불이 아무 곳도 비추지 않는다… 이 전시실에는 이상한 곳이 없는 것 같다.', 5000); return; }
    const slot = a.target === 'docent' ? 'docent' : room().exhibits[a.target].slot;
    const side = slot === 'docent' ? 'docent' : slot === 'C' ? 'center' : slot[0] === 'R' ? 'right' : 'left';
    S.lampTarget = side;
    lampGlow[side].visible = true;
    showHint({ left: '🏮 왼쪽 벽이 은은하게 빛난다…', right: '🏮 오른쪽 벽이 은은하게 빛난다…', center: '🏮 가운데 전시물이 은은하게 빛난다…', docent: '🏮 해설사 주변이 은은하게 빛난다…' }[side], 5000);
  }
  $('lampBtn').addEventListener('click', e => { e.stopPropagation(); useLamp(); });
  // 해설사의 귀띔: 어디인지는 알려 주지 않고 무엇을 살펴볼지만
  function whisper() {
    const p = S.anomaly ? S.anomaly.patch : null;
    const tips = {
      tag: '이름표에 적힌 시대나 나라를… 잘 확인해 보렴…',
      visual: '유물의 생김새를… 설명과 잘 비교해 보렴…',
      lines: '설명 문장을… 한 줄 한 줄 꼼꼼히 읽어 보렴…',
      title: '전시물의 이름을… 잘 살펴보렴…',
      sub: '설명판의 작은 제목까지… 잘 읽어 보렴…',
      speech: '내가 하는 말도… 잘 들어 보렴…'
    };
    let key = p && Object.keys(tips).find(k => p[k] !== undefined);
    if (!key) key = Object.keys(tips)[Math.floor(Math.random() * 5)];   // 정상 전시실이어도 귀띔은 한다
    showSubtitle(tips[key], '— 해설사의 귀띔 —', (isBright() ? 'voice_bright/' : 'voice/') + 'whisper_' + key + '.mp3?v=' + VOICE_V);
  }
  // 틀린 주제의 정상 전시(이상 현상 없음)를 시간 제한 없이 둘러보고 돌아온다
  function startReview(roomIdx) {
    S.review = true;
    S.roomIdx = roomIdx;
    S.anomaly = null;
    resetHelp();
    setDoors(true, false); applyDoors();
    setupRoom();
    signTex.image = ART.drawSign(S.streak, room().name + ' · 정상 전시', false); signTex.needsUpdate = true;
    S.z = -2; S.yaw = 0; S.pitch = 0; S.turning = 0;
    applyTheme();
    resetDocent();
    planScare();
    planCreeps();
    updateHelpHud();
    S.mode = 'play';
    fadeTo(0, 900);
    setTimeout(() => showHint('이상한 곳이 없는 원래 모습입니다. 다 둘러봤으면 아무 문으로나 나가세요.', 6000), 900);
  }
  // 어느 전시물이 이상했는지 고르기
  const SLOT_ORDER = ['L0', 'L1', 'L2', 'C', 'L3', 'L4', 'M', 'R0', 'R1', 'R2', 'R3', 'R4'];
  function showPick(onPick, onCancel) {
    const ex = room().exhibits;
    const keysInRoom = Object.keys(ex).filter(k => k !== 'docent')
      .sort((a, b) => SLOT_ORDER.indexOf(ex[a].slot) - SLOT_ORDER.indexOf(ex[b].slot)).concat(['docent']);
    const card = $('noteCard');
    card.innerHTML = `<h2>${isBright() ? '어느 전시물이 이상했나요?' : '…무엇이 이상했지?'}</h2>
      <p style="font-size:15px;color:#6d5a3a">이상하다고 생각한 전시물을 하나 고르세요. 틀리게 고르면 정답으로 인정되지 않습니다.</p>
      <div class="pick-list">${keysInRoom.map(k => `<button class="pick" data-k="${k}">${S.viewed.has(k) ? '🔍 ' : ''}${exhibitName(ex[k], k)}</button>`).join('')}</div>
      <button class="btn ghost" id="pickCancel" style="margin-top:14px;width:100%">← 전시실로 돌아가 다시 둘러보기</button>`;
    card.scrollTop = 0;
    $('note').classList.add('on');
    card.querySelectorAll('.pick').forEach(b => {
      b.onclick = () => { $('note').classList.remove('on'); onPick(b.dataset.k); };
    });
    $('pickCancel').onclick = () => { $('note').classList.remove('on'); onCancel(); };
  }
  function hideSubtitle() { $('subtitle').classList.remove('on'); }
  let hintTimer = 0;
  function showHint(text, ms) {
    const h = $('hint'); h.textContent = text; h.classList.add('on');
    clearTimeout(hintTimer); hintTimer = setTimeout(() => h.classList.remove('on'), ms || 3000);
  }

  /* ---------- 메뉴 ---------- */
  function openMenu() {
    if (S.mode !== 'play') return;
    S.mode = 'menu'; keys.fwd = keys.back = false;
    $('quitBtn').style.display = S.place === 'gallery' ? '' : 'none';
    showScreen('menu');
  }
  function closeMenu() { showScreen(null); S.mode = 'play'; }
  $('menuBtn').onclick = openMenu;
  $('resumeBtn').onclick = closeMenu;
  // 전시실에서 로비로 나가기 (지금까지 진행은 저장되어 통로로 다시 들어가면 이어서 할 수 있다)
  $('quitBtn').onclick = backToLobby;
  $('recordClose').onclick = () => { showScreen(null); S.mode = 'play'; };
  $('recordReset').onclick = () => {
    const f = S.floor, list = [window.ANOMALIES, window.ANOMALIES2, window.ANOMALIES3][f - 1];
    if (!confirm(`${f}층에서 발견한 이상 현상 기록과 탈출 기록${f === 1 ? ', 열쇠 조각을' : f === 2 ? ', 되찾은 기록을' : '을'} 모두 지울까요?\n다른 층의 기록은 지워지지 않아요.`)) return;
    list.forEach(a => found.delete(a.id)); store.set('found_v2', [...found]);
    MODES.filter(m => (m.floor || 1) === f).forEach(m => clearedModes.delete(m.id)); store.set('clearedModes', [...clearedModes]);
    cleared = clearedModes.size > 0; store.set('cleared_v2', cleared);
    if (f === 1) { keysIn.clear(); store.set('keysIn', []); }
    if (f === 2) { pagesIn.clear(); store.set('pagesIn', []); }
    lobbyRefresh();
    openRecord();
  };
  const opts = { optSound: 'sound', optVoice: 'voice', optLow: 'low', optInvX: 'invertX', optInvY: 'invertY', optScare: 'scares' };
  Object.keys(opts).forEach(id => { $(id).checked = settings[opts[id]]; });
  SFX.setEnabled(settings.sound); SFX.setVoice(settings.voice);
  $('optSound').onchange = e => { settings.sound = e.target.checked; SFX.setEnabled(settings.sound); store.set('settings', settings); };
  $('optVoice').onchange = e => { settings.voice = e.target.checked; SFX.setVoice(settings.voice); store.set('settings', settings); };
  $('optLow').onchange = e => { settings.low = e.target.checked; applyPixelRatio(); applyLow(); store.set('settings', settings); };
  $('optScare').onchange = e => { settings.scares = e.target.checked; store.set('settings', settings); if (!settings.scares) { S.scareAt = null; S.blackout = 0; } };
  $('optInvX').onchange = e => { settings.invertX = e.target.checked; store.set('settings', settings); };
  $('optInvY').onchange = e => { settings.invertY = e.target.checked; store.set('settings', settings); };
  function applyLow() { $('grain').style.display = settings.low ? 'none' : 'block'; }
  applyLow();

  /* ---------- 시작 ---------- */
  function startGame(resume) {
    if (S.chase) endChase();
    S.gameMode = settings.mode;
    S.place = 'gallery'; S.entering = false;
    document.body.classList.remove('in-lobby'); keys.sl = keys.sr = false;
    closeBag();
    SFX.init();
    if (window.speechSynthesis) try { speechSynthesis.getVoices(); } catch (e) {}
    S.startTime = performance.now();
    S.started = true;
    if (resume) {
      Object.assign(S, { streak: resume.streak, checkpoint: resume.checkpoint || 0, roomIdx: resume.roomIdx,
        history: resume.history || [], lastAnomalyId: resume.lastAnomalyId, mistakes: resume.mistakes || 0,
        foundThisRun: resume.foundThisRun || 0, elapsed: resume.elapsed || 0, firstGallery: false, finalDone: false, finalGate: false, finalCalm: false });
      S.anomaly = ALL_ANOMALIES.find(a => a.id === resume.anomaly && a.room === resume.roomIdx) || null;
      newGallery(true);
    } else {
      Object.assign(S, { streak: 0, checkpoint: 0, history: [], firstGallery: true, mistakes: 0, foundThisRun: 0, elapsed: 0, finalDone: false, finalGate: false, finalCalm: false });
      newGallery();
    }
    showScreen(null);
    $('hud').classList.add('on');
    $('touch').classList.add('on');
    $('lookHint').style.display = isTouch ? '' : 'none';
    $('crosshair').style.display = isTouch ? 'none' : 'block';
    S.mode = 'play';
    fadeTo(0, 1600);
    setTimeout(() => showHint(isTouch ? '전시물을 눌러 자세히 볼 수 있습니다' : '전시물을 클릭하면 자세히 볼 수 있습니다', 4500), 1800);
  }
  function setTheme(t) {
    settings.theme = t; store.set('settings', settings);
    applyTheme();
    $('themeBtn').textContent = isBright() ? '🌙 으스스한 박물관으로 바꾸기' : '☀️ 밝은 박물관으로 바꾸기';
    document.querySelectorAll('.theme-card').forEach(b => b.classList.toggle('sel', b.dataset.theme === settings.theme));
    renderBag();
  }
  $('themeBtn').onclick = () => {
    if (!isBright()) return setTheme('bright');
    askScary(() => { setTheme('dark'); closeMenu(); setTimeout(scaryTip, 400); });
  };
  // 명단에 이름을 올리지 않고 앞으로 나아가려 하면 한 번 확인 (설명 확인 체크를 해야 버튼이 동작)
  function askSkipRegister(onSkip) {
    S.mode = 'board';
    $('skipRegChk').checked = false; $('skipRegMsg').textContent = '';
    $('skipRegPop').classList.add('on');
    const close = () => { $('skipRegPop').classList.remove('on'); S.mode = 'ending'; };
    const needCheck = () => {
      if ($('skipRegChk').checked) return true;
      const m = $('skipRegMsg'); m.textContent = '설명을 읽고 체크하세요.';
      m.classList.remove('shake'); void m.offsetWidth; m.classList.add('shake');
      return false;
    };
    $('skipRegChk').onchange = () => { if ($('skipRegChk').checked) $('skipRegMsg').textContent = ''; };
    $('skipRegYes').onclick = () => { if (!needCheck()) return; close(); onSkip(); };
    $('skipRegNo').onclick = () => { if (!needCheck()) return; close(); BOARD.openRegister(S.gameMode, S.clearKey); };
  }
  $('lobbyBtn').onclick = () => {
    if (canRegister(curMode()) && !BOARD.registered(S.clearKey) && !S.skipRegOk) return askSkipRegister(() => { S.skipRegOk = true; $('lobbyBtn').onclick(); });
    S.skipRegOk = false;
    fadeEl.style.opacity = 1;
    if (curMode().last) {   // 끝나지 않는 거리 탈출: 2층 로비의 숨은 문 앞으로, 문 너머에서 3층의 빛이 새어 나온다
      goLobby(S.gameMode);
      S.lz += 3.6; S.lx = 2.6; S.yaw = Math.atan2(S.lx, S.lz + 14);   // 책상 옆에서 숨은 문을 바라본다
      setTimeout(() => showHint('책 뒤의 숨은 문 너머에서… 빛이 새어 나온다.', 5000), 900);
      return;
    }
    if (curMode().room != null) {
      // 시대별 전시실 탈출: 앞으로 나아갔는데… 다시 로비
      goLobby(S.gameMode);
      setTimeout(() => showHint('어쩐지 탈출하지 못하고 로비로 다시 되돌아왔다…', 5000), 900);
      return;
    }
    // 최고 난이도 미스터리 전시실 탈출: 타이틀 화면 → 2층 인트로("돌아와") → 2층 로비
    goLobby(S.gameMode);
    $('hud').classList.remove('on'); closeBag();
    S.mode = 'title';
    afterSplash = () => {
      SFX.suspend();
      playIntro(true, 'two', () => { SFX.resume(); flowOn(null); useFloor(2); goLobby(null); arrive2(); });
    };
    showSplash();
  };
  $('nickBtn').onclick = () => BOARD.openRegister(S.gameMode, S.clearKey);
  // 정복자 명단 창이 떠 있는 동안은 움직이지 않는다
  let boardPrev = 'play';
  function setBoards(b) { if (lobby1) { lobby1.setBoard(b, BOARD.enabled()); lobby2.setBoard(b, BOARD.supports('f2mystery')); } }
  BOARD.init({
    modes: MODES.filter(m => m.floor !== 3).map(m => ({ id: m.id, name: m.name })),
    onOpen: () => { if (S.mode !== 'board') boardPrev = S.mode; S.mode = 'board'; keys.fwd = keys.back = keys.run = false; },
    onClose: () => { S.mode = boardPrev; },
    onBoard: b => setBoards(b)
  });

  $('controlsInfo').innerHTML = isTouch
    ? '▲ 걷기 · ▼ 뒷걸음 · (로비) ◀ ▶ 옆으로 걷기 · » 뛰어서 이동하기(누른 채로 걷기) · ⟳ 90° 돌기<br>화면을 끌어서 둘러보기 · 전시물과 해설사를 눌러 자세히 보기 · 🎒 가방 · ⚙ 설정'
    : 'W/↑ 걷기 · S/↓ 뒷걸음 · A/D/←/→ 둘러보기 · 마우스로 끌어서 둘러보기 (로비에서는 A/D 옆으로 걷기)<br>Space 90° 돌기 · Shift 뛰기 · 클릭 자세히 보기 · 🎒 가방 · ⚙ 설정(Esc)';

  /* ---------- 로비 ---------- */
  const keyURLCache = {};
  function keyURL(i, kind) {
    const k = i + kind;
    return keyURLCache[k] || (keyURLCache[k] = ART.drawKeyPiece(KEY_ART[i], 160, kind).toDataURL());
  }
  function lobbyState() {
    return {
      cleared: ROOMS1.map((r, i) => hasKey(i)),
      saved: ROOMS1.map((r, i) => { const p = loadProgress('era' + i); return p ? p.streak : 0; }),
      keys: keysIn, open: keysIn.size >= KEY_ART.length,
      rooms: ROOMS1.map(r => [foundIn(r.anomalies), r.anomalies.length]),
      total: [foundIn(window.ANOMALIES), window.ANOMALIES.length]
    };
  }
  const up3Open = () => isBack() && clearedModes.has('f2mystery');   // 1층과 2층을 모두 탈출하면 숨은 문에서 3층의 빛이 난다
  function lobby2State() {
    return {
      done: ROOMS2.map((r, i) => clearedModes.has('f2era' + i)),
      pages: pagesIn, full: bookFull(), open: lastOpen(), upOpen: up3Open(),
      saved: ROOMS2.map((r, i) => { const p = loadProgress('f2era' + i); return p ? p.streak : 0; }),
      rooms: ROOMS2.map(r => [foundIn(r.anomalies), r.anomalies.length]),
      total: [foundIn(window.ANOMALIES2), window.ANOMALIES2.length]
    };
  }
  function lobby3State() {
    return {
      done: ROOMS3.map((r, i) => clearedModes.has('f3era' + i)),
      saved: ROOMS3.map((r, i) => { const p = loadProgress('f3era' + i); return p ? p.streak : 0; }),
      rooms: ROOMS3.map(r => [foundIn(r.anomalies), r.anomalies.length]),
      total: [foundIn(window.ANOMALIES3), window.ANOMALIES3.length]
    };
  }
  function lobbyRefresh() { if (lobby1) { lobby1.refresh(lobbyState()); lobby2.refresh(lobby2State()); lobby3.refresh(lobby3State()); } renderBag(); }
  function useFloor(f) { S.floor = f; lobby = [lobby1, lobby2, lobby3][f - 1]; }
  const spawnKey = m => m ? (m.floor ? m.idx : m.room != null ? m.room : 'mystery') : null;
  // 로비로: 처음이면 정문 앞, 전시실에서 돌아오면 그 통로 앞에 선다
  function goLobby(fromMode) {
    if (S.chase) endChase();
    const m = modeOf(fromMode);
    if (m) useFloor(m.floor || 1);
    const sp = lobby.spawn(spawnKey(m));
    S.place = 'lobby'; S.started = false; S.entering = false; S.review = false;
    document.body.classList.add('in-lobby');
    S.lx = sp.x; S.lz = sp.z; S.ly = 0; S.yaw = sp.yaw; S.pitch = 0; S.turning = 0;
    Object.keys(keys).forEach(k => { keys[k] = false; });
    S.scareAt = null; S.blackout = 0; S.boost = 0; S.shake = 0;
    if (ghost) ghost.visible = false;
    if (farGhost) { farGhost.visible = false; darkEyes.visible = false; }
    docent.visible = false; docentHit.visible = false; docentGlow.intensity = 0;
    document.body.classList.remove('tense');
    hideSubtitle(); stopTalk();
    lobbyRefresh(); applyTheme(); updateHelpHud();
    BOARD.refresh().then(setBoards);
    showScreen(null);
    $('hud').classList.add('on'); $('touch').classList.add('on');
    $('lookHint').style.display = isTouch ? '' : 'none';
    $('crosshair').style.display = isTouch ? 'none' : 'block';
    S.mode = 'play';
    fadeTo(0, 1000);
    if (S.cut) { S.cut = null; lobby1.setPlanks(stairNews); }
    if (stairNews && S.floor === 1) setTimeout(playStairNews, fromMode ? 1800 : 6600);   // 판자 연출을 아직 못 봤으면 (처음 들어올 땐 안내 글이 끝난 뒤)
  }
  // 층 옮기기: 위로 가면 그 층의 내려가는 계단 앞, 아래로 가면 그 층의 올라가는 계단 앞에 선다
  function changeFloor(to) {
    const up = to > S.floor;
    S.mode = 'trans'; Object.keys(keys).forEach(k => { keys[k] = false; });
    closeBag(); drag = null; $('dragGhost').style.display = 'none';
    $('hint').classList.remove('on');
    SFX.whoosh();
    const land = () => {
      if (to === 1 && stairNews) { stairNews = false; store.set('stairNews', true); lobby1.setPlanks(false); }   // 2층에서 내려왔으면 판자는 이미 쓰러져 있다
      useFloor(to); goLobby(null);
      const sp = lobby.spawn(up ? 'down' : 'up');
      S.lx = sp.x; S.lz = sp.z; S.yaw = sp.yaw;
      if (up && to === 2) arrive2();
    };
    fadeTo(1, 600).then(() => {
      if (!up || to !== 2 || arriveSeen) return land();
      // 2층에 처음 오를 때: 옛 거리에 도착하는 짧은 영상
      $('hud').classList.remove('on'); SFX.suspend();
      playIntro(true, 'arrive', () => { SFX.resume(); flowOn(null); land(); });
    });
  }
  // 2층 로비에 막 올라왔을 때: 처음이면 안내 창, 그다음부터는 짧은 알림
  function arrive2() {
    if (!guideSeen) {
      guideSeen = true; store.set('f2Guide', true);
      S.mode = 'note';
      $('noteCard').innerHTML = `<h2>2층 · 재현 거리 전시관</h2>
        <p>로비의 <b>8개 통로</b>로 들어가면 조선의 건국부터 개항까지의 거리가 나와요.<br>이상한 전시를 찾는 규칙은 1층과 같아요.</p>
        <p>거리를 탈출해 되찾은 <b>기록</b>은 로비 북쪽 책상의 책에 끼우세요.</p>
        ${isBack() ? '' : '<p style="font-size:15px;color:#6d5a3a">2층의 마지막 방은 1층 미스터리 전시실을 탈출해야 열려요.<br>언제든지 계단으로 1층에 내려갈 수 있어요.</p>'}
        <button class="btn" id="f2Ok">확인</button>`;
      $('note').classList.add('on');
      $('f2Ok').onclick = () => { $('note').classList.remove('on'); S.mode = 'play'; };
      return;
    }
    setTimeout(() => { if (S.floor === 2 && S.place === 'lobby' && S.mode === 'play') showHint(lastOpen() && !clearedModes.has('f2mystery') ? '책 뒤의 벽에 문이 열려 있다…' : '2층 로비입니다', 2600); }, 900);
  }
  // 통로·문으로 들어가기: 저장된 진행이 있으면 이어서 할지 묻는다
  function enterMode(id) {
    const m = modeOf(id); if (!m) return;
    if (m.last && !lastOpen()) { S.entering = false; return openDoor(); }   // 1층을 탈출하지 않았으면 2층 마지막 방은 잠겨 있다
    settings.mode = id; store.set('settings', settings);
    keys.fwd = keys.back = keys.run = false;
    const go = resume => { S.mode = 'trans'; SFX.whoosh(); fadeTo(1, 700).then(() => startGame(resume)); };
    const p = loadProgress(id);
    if (!p || !p.streak) return go(null);
    S.mode = 'note';
    const card = $('noteCard');
    card.innerHTML = `<h2>${m.name}</h2>
      <p>제 ${p.streak} 전시실까지 진행한 기록이 있어요.</p>
      <button class="btn" id="rsCont">이어서 하기 (제 ${p.streak} 전시실)</button>
      <button class="btn ghost" id="rsNew" style="width:100%;margin-top:10px">처음부터 하기</button>
      <button class="btn ghost" id="rsStay" style="width:100%;margin-top:8px">← 로비에 남기</button>`;
    $('note').classList.add('on');
    const close = () => $('note').classList.remove('on');
    $('rsCont').onclick = () => { close(); go(p); };
    $('rsNew').onclick = () => { close(); clearProgress(id); lobbyRefresh(); go(null); };
    $('rsStay').onclick = () => {
      close();
      const sp = lobby.spawn(spawnKey(m));
      S.lx = sp.x; S.lz = sp.z; S.yaw = sp.yaw; S.entering = false; S.mode = 'play';
    };
  }
  function lobbyPick(u) {
    if (u.lobby === 'board') return openRecord();
    if (u.lobby === 'plaque') return BOARD.openList(u.mode);
    if (u.lobby === 'map') return openInspect(lobby.mapCanvas());
    if (u.lobby === 'sign') return openInspect(lobby.signCanvas(u.idx));
    if (u.lobby === 'door') { if (S.floor !== 2 && keysIn.size < KEY_ART.length) SFX.chain(); return openDoor(); }
    if (u.lobby === 'stair') return showHint('계단으로 걸어 올라가면 2층이에요. 정문 쪽 끝에서 올라가세요', 2800);
    if (u.lobby === 'down') return showHint(`계단으로 걸어 들어가면 ${S.floor - 1}층으로 내려갑니다`, 2600);
    if (u.lobby === 'entrance') return SFX.chain(), showHint(isBright() ? '정문은 지금 닫혀 있어요. 통로로 들어가 전시실을 둘러보세요!' : isBack() ? '분명히 나갔던 문인데… 다시 잠겨 있다.' : '문이 굳게 잠겨 있다… 돌아갈 수 없다.', 3000);
  }
  // 로비에서 걷기: 바라보는 쪽으로 자유롭게 (벽·기둥·계단에 막힌다)
  function lobbyMove(dt, active) {
    let moving = 0;
    if (!active || S.turning !== 0) return 0;
    const fwd = (keys.fwd ? 1 : 0) - (keys.back ? 1 : 0);
    const side = ((keys.d || keys.sr) ? 1 : 0) - ((keys.a || keys.sl) ? 1 : 0);   // 오른쪽 +
    const input = fwd || side;
    let x = S.lx, z = S.lz;
    if (input) {
      const speed = keys.run ? 4.6 : 2.8, k = fwd && side ? Math.SQRT1_2 : 1;   // 대각선도 같은 빠르기
      const sn = Math.sin(S.yaw), cs = Math.cos(S.yaw);
      x += (-sn * fwd + cs * side) * k * speed * dt;
      z += (-cs * fwd - sn * side) * k * speed * dt;
      moving = keys.run ? 1.6 : 1;
    }
    const r = lobby.collide(x, z);
    S.lx = r.x; S.lz = r.z; S.ly = r.y || 0;
    // 아직 2층에 가 보지 않은 학생: 계단 앞에서 위층의 소리가 들린다 (접속할 때마다 한 번)
    if (S.floor === 1 && !arriveSeen && !S.stairHeard && Math.hypot(r.x - 1.2, r.z - 12.6) < 1.8) {
      S.stairHeard = true; SFX.pages();
      showHint('위층에서 책장 넘기는 소리가 들린다…', 3600);
      fetch(INTRO_ARRIVE[gkey()]).catch(() => {});   // 도착 영상을 미리 받아 둔다
    }
    S.touchCool = Math.max(0, (S.touchCool || 0) - dt);
    S.chainCool = Math.max(0, (S.chainCool || 0) - dt);
    if (r.touch === 'planks') { r.touch = null; playStairNews(); }   // 서 있는 판자에 부딪히면 그때 쓰러진다
    if (r.touch && r.touch !== 'stair' && r.touch !== 'secret' && input && !S.chainCool) { S.chainCool = 1.5; SFX.chain(); }
    if (r.touch && input && !S.touchCool) {
      S.touchCool = 3;
      showHint(r.touch === 'secret' ? (bookFull() ? '“돌아온 사람에게만 열린다.” 1층 미스터리 전시실을 먼저 탈출하세요' : `벽에 문 모양의 자국이 있다… 기록 ${pagesIn.size} / 8 (책상의 책을 눌러 보세요)`)
        : r.touch === 'stair' ? '2층 계단의 옆면이에요. 정문 쪽 끝에서 올라가세요'
        : r.touch === 'entrance' ? (isBright() ? '정문은 쇠사슬로 잠겨 있어요. 통로로 들어가 전시실을 둘러보세요!' : isBack() ? '분명히 나갔던 문인데… 다시 잠겨 있다.' : '쇠사슬이 철컹거린다… 돌아갈 수 없다.')
        : `🗝 쇠사슬로 잠긴 문… 열쇠 조각 ${keysIn.size} / 9 (문을 눌러 보세요)`, 2600);
    }
    if (r.enter != null && !S.entering) {
      S.entering = true;
      if (r.enter === 'down' || r.enter === 'up') changeFloor(S.floor + (r.enter === 'up' ? 1 : -1));
      else enterMode(r.enter === 'mystery' ? (S.floor === 2 ? 'f2mystery' : 'mystery') : ['era', 'f2era', 'f3era'][S.floor - 1] + r.enter);
    }
    return moving;
  }

  /* ---------- 가방과 열쇠 조각 (1층) / 기록 (2층) ---------- */
  const pageURLCache = {};
  // 기록 한 쪽 그리기 (가방, 책상의 책, 책 창이 모두 같은 그림을 쓴다)
  function drawPage(x, i, px, py, w, h) {
    x.save(); x.translate(px + w / 2, py + h / 2); x.rotate(-0.04); x.scale(w / 112, h / 140); x.translate(-80, -80);
    x.fillStyle = '#ead9b0'; x.fillRect(24, 10, 112, 140);
    x.strokeStyle = '#8a6a3a'; x.lineWidth = 3; x.strokeRect(24, 10, 112, 140);
    window.ARTIFACTS[PAGE_ART[i]](x, 80, 74, 104, {}, {});
    x.fillStyle = '#5a4428'; for (let l = 0; l < 3; l++) x.fillRect(38, 122 + l * 8, 84 - l * 18, 3);
    x.restore();
  }
  // 기록 한 쪽: gold(되찾은 쪽) / locked(아직 못 찾은 쪽)
  function pageURL(i, kind) {
    const k = i + kind;
    if (pageURLCache[k]) return pageURLCache[k];
    const c = document.createElement('canvas'); c.width = c.height = 160;
    const x = c.getContext('2d');
    if (kind === 'locked') x.filter = 'grayscale(1) opacity(0.4)';
    drawPage(x, i, 24, 10, 112, 140);
    return (pageURLCache[k] = c.toDataURL());
  }
  // 지금 층에서 모으는 것
  function P() {
    if (S.floor === 3) return { n: 0, has: () => false, used: new Set(), key: 'none', url: keyURL, name: () => '', short: () => '', word: '', mode: null };
    return S.floor === 2
      ? { n: ROOMS2.length, has: hasPage, used: pagesIn, key: 'pagesIn', url: pageURL, name: i => PAGE_NAMES[i], short: i => ROOMS2[i].name, word: '기록', mode: 'f2mystery' }
      : { n: KEY_ART.length, has: hasKey, used: keysIn, key: 'keysIn', url: keyURL, name: i => KEY_NAMES[i], short: i => LOBBY.SHORT[i], word: '열쇠 조각', mode: 'mystery' };
  }
  let bagOpen = false;
  function renderBag() {
    if (!$('bagGrid')) return;
    const p = P(), f2 = S.floor === 2;
    const have = Array.from({ length: p.n }, (v, i) => i).filter(p.has).length;
    $('bagCount').textContent = f2 ? `기록 ${have} / ${p.n} · 책에 끼운 기록 ${p.used.size} / ${p.n}` : `열쇠 조각 ${have} / 9 · 입구에 끼운 조각 ${keysIn.size} / 9`;
    $('bagGrid').innerHTML = Array.from({ length: p.n }, (v, i) => {
      const got = p.has(i), used = p.used.has(i);
      const cls = got && !used ? 'kcell piece' : used ? 'kcell used' : 'kcell';
      return `<div class="${cls}" data-i="${i}"><img src="${p.url(i, got ? 'gold' : 'locked')}" alt="">
        <b>${got ? p.name(i) : '???'}</b><small>${used ? (f2 ? '책에 끼움' : '입구에 끼움') : (f2 ? ROOMS2[i].name : ROOMS1[i].name)}</small></div>`;
    }).join('');
    $('bagTip').textContent = S.floor === 3 ? '3층에서 모으는 것은 아직 준비 중이에요.' : f2
      ? (S.place === 'lobby' ? (have > p.used.size ? '기록을 끌어서 기록관 책상의 책에 끼워 보세요.' : '재현 거리 전시관을 탈출하면 그 거리의 기록 한 쪽을 되찾아요.') : '기록은 2층 로비의 기록관 책상에 있는 책에 끼울 수 있어요.')
      : S.place === 'lobby'
      ? (have > keysIn.size ? '조각을 끌어서 로비 구석의 미스터리 전시실 입구에 끼워 보세요.' : '시대별 전시실을 탈출하면 그 시대의 유물 모양 열쇠 조각을 얻어요.')
      : '열쇠 조각은 로비에 있는 미스터리 전시실 입구에 끼울 수 있어요.';
    bindPieces($('bagGrid'));
  }
  function openBag() { bagOpen = true; renderBag(); $('bag').classList.add('on'); document.body.classList.add('bag-open'); keys.fwd = keys.back = false; }
  function closeBag() { bagOpen = false; $('bag').classList.remove('on'); document.body.classList.remove('bag-open'); }
  $('bagBtn').onclick = () => { if (S.mode !== 'play') return; bagOpen ? closeBag() : openBag(); };
  $('bagClose').onclick = closeBag;

  // 조각 끌기: 열쇠판의 홈이나, 로비 화면 속 입구(2층은 책상의 책) 위에 놓으면 끼워진다
  let drag = null;
  function bindPieces(root) {
    root.querySelectorAll('.piece').forEach(el => {
      el.onpointerdown = e => {
        e.preventDefault(); e.stopPropagation();
        const i = +el.dataset.i;
        drag = { i, x0: e.clientX, y0: e.clientY, moved: 0 };
        const g = $('dragGhost'); g.src = P().url(i, 'gold'); g.style.display = 'block';
        moveGhost(e.clientX, e.clientY);
      };
    });
  }
  function moveGhost(x, y) { $('dragGhost').style.left = x + 'px'; $('dragGhost').style.top = y + 'px'; }
  window.addEventListener('pointermove', e => {
    if (!drag) return;
    drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0));
    moveGhost(e.clientX, e.clientY);
    document.querySelectorAll('.hole.hot').forEach(h => h.classList.remove('hot'));
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const hole = el && el.closest && el.closest('.hole:not(.filled)');
    if (hole) hole.classList.add('hot');
  });
  window.addEventListener('pointerup', e => {
    if (!drag) return;
    const d = drag; drag = null;
    $('dragGhost').style.display = 'none';
    document.querySelectorAll('.hole.hot').forEach(h => h.classList.remove('hot'));
    if (d.moved < 8) {
      showHint(S.floor === 2 ? `「${PAGE_NAMES[d.i]}」 · ${ROOMS2[d.i].name} 전시관을 탈출해 되찾았다` : `「${KEY_NAMES[d.i]}」 열쇠 조각 · ${ROOMS[d.i].name} 전시실을 탈출해 얻었다`, 2600);
      return;
    }
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const hole = el && el.closest && el.closest('.hole');
    if (hole) return tryInsert(d.i, +hole.dataset.i, hole);
    if (el === canvasEl) return dropOnWorld(d.i, e.clientX, e.clientY);
  });
  window.addEventListener('pointercancel', () => { if (drag) { drag = null; $('dragGhost').style.display = 'none'; } });
  function dropOnWorld(i, x, y) {
    const f2 = S.floor === 2;
    if (S.place !== 'lobby') return showHint(f2 ? '기록은 2층 로비의 기록관 책상에 있는 책에 끼울 수 있어요' : '열쇠 조각은 로비에 있는 미스터리 전시실 입구에 끼울 수 있어요', 2600);
    const h = rayAt(x, y);
    if (!h || h.object.userData.lobby !== 'door') return showHint(f2 ? '여기에는 끼울 수 없어요. 로비 북쪽의 기록관 책상을 찾아보세요' : '여기에는 끼울 수 없어요. 로비 구석 어딘가의 수상한 문을 찾아보세요…', 2800);
    if (h.distance > 10) return showHint(f2 ? '책상에 더 가까이 다가가서 끼우세요' : '문에 더 가까이 다가가서 끼우세요', 2000);
    if (f2) return tryInsert(i, i);   // 기록은 자기 쪽에 저절로 들어간다
    // 문 그림에서 놓은 자리에 가장 가까운 홈 (문 그림: 512×720)
    if (!h.uv || h.object.geometry.parameters.height < 3) return showHint('문에 파인 홈 위에 놓아 보세요', 2000);
    const px = h.uv.x * 512, py = (1 - h.uv.y) * 720;
    for (let k = 0; k < KEY_ART.length; k++) {
      const [hx, hy] = lobby1.holePos(k);
      if (Math.abs(px - hx) < 75 && Math.abs(py - hy) < 72) return tryInsert(i, k);
    }
    showHint('조각과 같은 모양의 홈 위에 놓아 보세요', 2200);
  }
  function tryInsert(i, holeIdx, holeEl) {
    const p = P(), f2 = S.floor === 2;
    if (p.used.has(holeIdx)) return;
    if (i !== holeIdx) {
      SFX.wrong();
      if (holeEl) { holeEl.classList.remove('bad'); void holeEl.offsetWidth; holeEl.classList.add('bad'); }
      return showHint(f2 ? '이 쪽의 자리가 아니에요! 같은 그림의 빈 쪽을 찾아보세요' : '모양이 맞지 않아요! 조각과 같은 모양의 홈을 찾아보세요', 2400);
    }
    p.used.add(i); store.set(p.key, [...p.used]);
    SFX.chime();
    lobbyRefresh();
    if ($('doorPop').classList.contains('on')) renderDoor();
    if (p.used.size >= p.n) {
      SFX.clunk(); setTimeout(() => SFX.exitBell(), 900);
      showHint(f2 ? (isBack() ? '📖 여덟 쪽이 모두 채워졌다… 책 뒤의 벽에 문이 열렸다!' : '📖 여덟 쪽이 모두 채워졌다… 그런데 벽의 문은 열리지 않는다.') : '🗝 아홉 개의 조각이 모두 맞춰졌다… 미스터리 전시실의 문이 열렸다!', 4500);
    } else showHint(f2 ? `「${PAGE_NAMES[i]}」을 책에 끼웠다 (${p.used.size} / ${p.n})` : `「${KEY_NAMES[i]}」 조각을 끼웠다 (${keysIn.size} / 9)`, 2600);
  }
  // 입구 열쇠판 (2층은 기록관 책상의 책): 가까이에서 빈 자리와 가방 속 조각을 본다
  function renderDoor() {
    const p = P(), f2 = S.floor === 2, full = p.used.size >= p.n, open = f2 ? lastOpen() : full;
    if (f2) {
      $('doorTitle').textContent = open ? '📖 끝나지 않는 거리' : '📖 기록관의 책';
      $('doorMsg').innerHTML = open && up3Open()
        ? '숨은 문 너머에서 빛이 새어 나온다. <b>3층</b>으로 이어지는 길이지만, 아직 열리지 않았다…<br>「끝나지 않는 거리」는 다시 걸을 수 있다.'
        : open ? '책의 마지막 장에 길이 그려졌다. 2층의 모든 거리가 무작위로 나오는 <b>제16 전시실</b>까지 이어진다…'
        : full ? '여덟 쪽이 모두 채워지자 빈 종이에 글씨가 떠올랐다.<br><b>“이 문은 박물관을 나갔다가 돌아온 사람에게만 열린다.”</b><br>1층 미스터리 전시실을 먼저 탈출하세요. 끼운 기록은 그대로 남아 있어요.'
        : (isBack() ? '책상 위 쪽지: “돌아왔구나. 네가 들고 나간 책 때문에 기록이 지워지고 있어.”'
                : '책상 위 쪽지: “네가 가진 책에서 기록이 지워지고 있어. 여덟 거리에서 되찾아 줘.”')
          + '<br>재현 거리 전시관을 탈출해 되찾은 기록을 책의 빈 쪽에 끌어다 끼우세요.';
    } else {
      $('doorTitle').textContent = open ? '🗝 최고 난이도 미스터리 전시실' : '??? 굳게 닫힌 문';
      $('doorMsg').innerHTML = open
        ? '문이 열렸다. 모든 시대가 무작위로 나오는 <b>제16 전시실</b>까지 이어진다…'
        : '“아홉 시대의 유물을 모두 바쳐라.”<br>시대별 전시실을 탈출해 얻은 열쇠 조각을 같은 모양의 홈에 끌어다 끼우세요.';
    }
    document.querySelector('#doorPop .door-card').classList.toggle('book', f2);
    $('doorTrayHead').innerHTML = f2 ? '🎒 가방 속 기록 <small>(책의 빈 쪽에 끌어다 끼우세요)</small>' : '🎒 가방 속 열쇠 조각 <small>(홈에 맞게 끌어다 끼우세요)</small>';
    if (f2) {   // 책상 위의 책과 똑같은 그림을 펼치고, 그 위에 끼울 자리만 얹는다
      const B = LOBBY2.BOOK;
      $('doorBoard').innerHTML = `<img class="book-img" src="${lobby2.bookCanvas().toDataURL()}" alt="기록관의 책">` + Array.from({ length: p.n }, (v, i) => {
        const q = B.slot(i), r = (a, b) => (a / b * 100).toFixed(3) + '%';
        return `<div class="hole${p.used.has(i) ? ' filled' : ''}" data-i="${i}" style="left:${r(q.x, B.W)};top:${r(q.y, B.H)};width:${r(q.w, B.W)};height:${r(q.h, B.H)}"></div>`;
      }).join('');
    } else $('doorBoard').innerHTML = Array.from({ length: p.n }, (v, i) => {
      const f = p.used.has(i);
      return `<div class="hole${f ? ' filled' : ''}" data-i="${i}"><img src="${p.url(i, f ? 'gold' : 'hole')}" alt=""><span>${f ? (f2 ? PAGE_NAMES[i] : LOBBY.SHORT[i]) : ''}</span></div>`;
    }).join('');
    const tray = Array.from({ length: p.n }, (v, i) => i).filter(i => p.has(i) && !p.used.has(i));
    $('doorTray').innerHTML = tray.length
      ? tray.map(i => `<div class="kcell piece" data-i="${i}"><img src="${p.url(i, 'gold')}" alt=""><small>${p.name(i)}</small></div>`).join('')
      : `<div class="empty">${full ? (f2 ? '모든 기록을 끼웠어요.' : '모든 조각을 끼웠어요.') : f2 ? `끼울 기록이 없어요. 재현 거리 전시관을 탈출하면 기록을 되찾아요. (${p.used.size} / ${p.n})` : `끼울 조각이 없어요. 시대별 전시실을 탈출하면 열쇠 조각을 얻어요. (${keysIn.size} / 9)`}</div>`;
    bindPieces($('doorTray'));
    $('doorEnter').style.display = open ? '' : 'none';
  }
  function openDoor() {
    S.mode = 'door'; keys.fwd = keys.back = false;
    closeBag(); renderDoor();
    $('doorPop').classList.add('on');
  }
  function closeDoor() { $('doorPop').classList.remove('on'); S.mode = 'play'; }
  $('doorClose').onclick = closeDoor;
  $('doorEnter').onclick = () => { $('doorPop').classList.remove('on'); enterMode(P().mode); };

  /* ---------- 처음 들어올 때: 규칙 안내 창 → 분위기 고르기 → 로비 ---------- */
  function showRules() {
    S.mode = 'title';
    fadeTo(0, 1200);
    if (S.floor === 2) {   // 2층에서 시작하는 학생: 통로 수와 단원이 다르다
      guideSeen = true; store.set('f2Guide', true);
      $('rulesText').innerHTML = `${isBack() ? '낡은 책이 당신을 <b>다시 박물관으로</b> 불러들였습니다.<br>이번에는 <b>2층 재현 거리</b>입니다.' : '당신은 박물관 2층 <b>재현 거리</b>에 들어왔습니다.'}<br>
        이상한 전시를 발견하면 <b>즉시 되돌아가세요.</b><br>
        이상한 전시가 없다면 <b>앞으로 나아가세요.</b><br>
        <b>제8 전시실</b>을 지나면 지워진 <b>기록</b> 한 쪽을 되찾습니다.<br>
        <span class="sub">로비의 8개 통로로 들어갈 수 있습니다. 제4·6 전시실에서 중간 저장됩니다.<br>
        1층 전시실은 로비의 내려가는 계단으로 갈 수 있습니다.</span>`;
      $('rulesUnit').innerHTML = '초등학교 5학년 사회 2학기 2단원<br>「달라지는 시대, 변화하는 생활 모습」 복습 게임 · 소리를 켜고 플레이하세요';
    }
    $('rulesPop').classList.add('on');
  }
  $('rulesOk').onclick = () => {
    $('rulesPop').classList.remove('on');
    document.querySelectorAll('.theme-card').forEach(b => b.classList.toggle('sel', b.dataset.theme === settings.theme));
    $('themePop').classList.add('on');
  };
  // 으스스한 박물관을 고르면 "정말 들어갈까요?" — '다시 띄우지 않기'를 체크하고 '네'를 누른 경우만 다음부터 묻지 않는다
  function askScary(yes, no) {
    if (store.get('scaryOk', false)) return yes();
    $('scaryNoAsk').checked = false;
    $('scaryPop').classList.add('on');
    $('scaryYes').onclick = () => { if ($('scaryNoAsk').checked) store.set('scaryOk', true); $('scaryPop').classList.remove('on'); yes(); };
    $('scaryNo').onclick = () => { $('scaryPop').classList.remove('on'); if (no) no(); };
  }
  // 으스스한 박물관에 처음 들어가면: 설정에서 밝은 박물관으로 바꿀 수 있다는 안내 (확인 체크 후 닫기)
  function scaryTip() {
    if (isBright() || store.get('scaryTipSeen', false) || S.place !== 'lobby' && S.place !== 'gallery') return;
    const prev = S.mode; S.mode = 'tip'; keys.fwd = keys.back = keys.run = false;
    $('scaryTipChk').checked = false; $('scaryTipMsg').textContent = '';
    $('scaryTip').classList.add('on');
    $('scaryTipChk').onchange = () => { if ($('scaryTipChk').checked) $('scaryTipMsg').textContent = ''; };
    $('scaryTipOk').onclick = () => {
      // 체크하지 않고 누르면 왜 안 넘어가는지 알려 준다
      if (!$('scaryTipChk').checked) {
        const m = $('scaryTipMsg'); m.textContent = '설명을 읽고 체크하세요.';
        m.classList.remove('shake'); void m.offsetWidth; m.classList.add('shake');
        return;
      }
      store.set('scaryTipSeen', true); $('scaryTip').classList.remove('on'); S.mode = prev === 'tip' ? 'play' : prev;
    };
  }
  document.querySelectorAll('#themePop .theme-card').forEach(b => {
    b.onclick = () => {
      if (b.dataset.theme === 'dark' && !b.dataset.ok) return askScary(() => { b.dataset.ok = '1'; b.onclick(); delete b.dataset.ok; });
      setTheme(b.dataset.theme);
      $('themePop').classList.remove('on');
      SFX.init();
      fadeTo(1, 500).then(() => {
        goLobby(null);
        setTimeout(() => showHint(S.floor === 3 ? '3층입니다. 통로로 걸어 들어가면 전시관으로 이동해요 (프로토타입)' : S.floor === 2 ? '2층입니다. 통로로 걸어 들어가면 재현 거리 전시관으로 이동해요' : '통로로 걸어 들어가면 그 시대의 전시실로 이동해요', 5000), 1200);
        setTimeout(scaryTip, 1300);
      });
    };
  });

  /* ---------- 매 프레임 ---------- */
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (S.mode === 'title') {
      // 처음 안내 창 뒤로 로비가 천천히 돌아 보인다
      if (S.place === 'lobby' && lobby) {
        S.yaw += dt * 0.05;
        camera.position.set(lobbyX() + S.lx, EYE, S.lz); camera.rotation.set(-0.04, S.yaw, 0);
        lantern.position.set(lobbyX() + S.lx, 2.6, S.lz);
        lobby.update(dt, now / 1000);
      }
      renderer.render(scene, camera); return;
    }

    const active = S.mode === 'play';
    // 뒤돌기 애니메이션
    if (S.turning > 0) {
      S.turning = Math.min(1, S.turning + dt / 0.35);
      const t = S.turning, e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      S.yaw = S.turnFrom + (S.turnTo - S.turnFrom) * e;
      if (S.turning >= 1) S.turning = 0;
    }
    if (active) {
      const inL = S.place === 'lobby';
      if (keys.left || (!inL && keys.a)) S.yaw += 1.8 * dt;
      if (keys.right || (!inL && keys.d)) S.yaw -= 1.8 * dt;
    }
    // 바라보는 방향 쪽으로 복도를 따라 걷는다
    let moving = 0;
    const inLobby = S.place === 'lobby';
    if (inLobby) moving = lobbyMove(dt, active);
    else if (active && S.turning === 0) {
      const facing = -Math.cos(S.yaw);              // -1: 앞(출구 쪽), +1: 뒤(입구 쪽)
      const dir = Math.abs(facing) < 0.2 ? 0 : Math.sign(facing);
      const input = (keys.fwd ? 1 : 0) - (keys.back ? 1 : 0);
      if (input && dir) {
        const speed = keys.run ? 4.2 : 2.5;
        S.z += dir * input * speed * dt;
        moving = keys.run ? 1.6 : 1;
      } else if (input && !dir) {
        showHint('복도 쪽을 바라보고 걸으세요', 1200);
      }
      const open = S.exitRoom || S.review || S.finalCalm || S.viewed.size >= MIN_VIEWS || (S.chase && S.chase.phase === 'run');
      if (!open && (S.z > -1.1 || S.z < -L + 1.1)) {
        S.z = Math.max(-L + 1.1, Math.min(-1.1, S.z));
        // 닫힌 문을 밀면 덜그럭
        if (!S.rattleT || performance.now() - S.rattleT > 900) { S.rattleT = performance.now(); SFX.rattle(); }
        if (!S.chase) showHint(`전시물을 ${MIN_VIEWS}개 이상 자세히 봐야 문이 열립니다 (${S.viewed.size}/${MIN_VIEWS})`, 1800);
      }
      if (S.z > -0.25) { S.z = -0.25; exitGallery('back'); }
      else if (S.z < -L + 0.25) { S.z = -L + 0.25; exitGallery('forward'); }
    }
    // 흔들림 & 발소리
    if (moving) {
      S.bob += dt * 7.5 * moving;
      const sgn = Math.sign(Math.sin(S.bob));
      if (sgn !== S.lastStepSign) {
        S.lastStepSign = sgn; SFX.step(0.55, 1);
        // 뒤에서 한 박자 늦게 따라오는 발소리 (내가 멈추면 같이 멈춤)
        if (S.follow && era() && settings.scares) setTimeout(() => { if (S.mode === 'play') SFX.step(0.24, 0.82); }, 330);
      }
    }
    const bobY = moving ? Math.abs(Math.sin(S.bob)) * 0.045 : 0;
    const sway = Math.sin(S.bob * 0.5) * (moving ? 0.03 : 0);
    camera.rotation.set(-S.pitch, S.yaw, 0);
    if (inLobby) {
      if (S.cut && S.mode === 'cut') { updateStairCut(dt); camera.rotation.set(-S.pitch, S.yaw, 0); }
      camera.position.set(lobbyX() + S.lx + sway * Math.cos(S.yaw), EYE + bobY + (S.ly || 0), S.lz - sway * Math.sin(S.yaw));
      if (S.shake > 0) { camera.position.add(new THREE.Vector3((Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.06, 0)); S.shake -= dt; }
      lantern.position.set(lobbyX() + S.lx - Math.sin(S.yaw) * 1.2, 2.6 + (S.ly || 0), S.lz - Math.cos(S.yaw) * 1.2);
      lobby.update(dt, now / 1000);
      lantern.intensity = S.lanternBase || 1;
      ambient.intensity = S.ambientBase;
      renderer.render(scene, camera);
      return;
    }
    camera.position.set(sway, EYE + bobY, S.z);
    if (S.shake > 0) camera.position.add(new THREE.Vector3((Math.random() - 0.5) * 0.06, (Math.random() - 0.5) * 0.05, 0));
    lantern.position.set(0, 2.6, S.z - Math.cos(S.yaw) * 1.2);

    updateDoors(dt);
    updateChase(dt, now);
    updateGuide(dt, now);
    // 해설사: 시대마다 다른 방식으로 나타난다
    if (docent.visible && S.mode !== 'ending') updateDocent(dt, now, active);
    // 깜짝 효과, 시대별 장식·떠다니는 것 (깜짝 효과 중에는 더 세게)
    updateScare(dt);
    updateCreeps(dt, now);
    if (S.streetId) streets.update(dt, S.z, seenAt, active);
    const boost = S.boost > 0 ? 4 : 1;
    if (eraDecor) eraDecor.update(dt * boost, now / 1000, S.z, S.boost > 0);
    if (eraParts) eraParts.update(dt * boost, now / 1000, S.z);

    // 힌트 등불 빛
    if (S.lampTarget) {
      const k = 0.5 + 0.5 * Math.sin(now / 450);
      const m = lampGlow[S.lampTarget].material;
      m.opacity = S.lampTarget === 'docent' ? 0.5 + 0.4 * k : (isBright() ? 0.14 : 0.08) + 0.12 * k;
    }

    // 모닥불
    if (fireFx) {
      fireFx.t += dt;
      fireFx.flames.forEach((f, i) => {
        const k = 0.85 + Math.sin(fireFx.t * (7 + i * 3)) * 0.12 + Math.random() * 0.08;
        f.scale.set(0.55 * k, 0.95 * k, 1);
      });
      fireLight.intensity = 1.6 + Math.sin(fireFx.t * 11) * 0.25 + Math.random() * 0.2;
    }

    // 조명 움직임: 시대마다 다르게 (가끔 깜빡 / 횃불 / 숨쉬기 / 맥박 / 촛불 / 고요 / 차례로)
    const fl = S.flicker || 'none', ts = now / 1000, pool = theme().pool;
    lamps.forEach((l, i) => {
      let k = 1;
      if (fl === 'normal') {
        if (l.flick > 0) { l.flick -= dt; k = Math.random() > 0.5 ? 1 : 0.1; if (l.flick <= 0) k = 1; }
        else if (Math.random() < dt * 0.05) { l.flick = 0.2 + Math.random() * 0.5; if (Math.abs(l.z - S.z) < 10) SFX.buzz(); }
      }
      if (fl === 'torch') k = 0.75 + Math.sin(ts * 9 + i * 2) * 0.12 + Math.random() * 0.13;
      if (fl === 'slow') k = 0.55 + 0.45 * Math.sin(ts * 0.6 + i * 0.4);
      if (fl === 'pulse') k = 0.6 + 0.4 * Math.pow(Math.max(0, Math.sin(ts * 1.6)), 3);
      if (fl === 'candle') k = 0.55 + Math.random() * 0.12;
      if (fl === 'sequence') { const head = -((ts * 6) % (L + 10)) + 2; k = Math.max(0.12, 1 - Math.abs(l.z - head) / 7); }
      if (blackoutOn()) k = 0.02;
      if (S.chase && S.chase.kind === 'dark' && S.chase.phase === 'run' && (l.z - S.chase.z) * (S.chase.from === 'back' ? 1 : -1) > 0) k = 0.02;
      l.lampMat.color.copy(S.lampColor).multiplyScalar(k);
      l.pool.material.opacity = pool * k;
    });
    let lk = 1;
    if (fl === 'torch') lk = 0.85 + Math.random() * 0.2;
    if (fl === 'slow') lk = 0.8 + 0.2 * Math.sin(ts * 0.6);
    if (fl === 'normal' && Math.random() < 0.01) lk = 0.5;
    lantern.intensity = (S.lanternBase || 1) * (blackoutOn() ? 0.06 : lk);
    ambient.intensity = blackoutOn() ? 0.05 : S.ambientBase;

    renderer.render(scene, camera);
  }

  /* ---------- 화면 크기 / 탭 전환 ---------- */
  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.fov = camera.aspect < 0.8 ? 85 : 72;
    camera.updateProjectionMatrix();
  });
  window.dispatchEvent(new Event('resize'));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { SFX.suspend(); keys.fwd = keys.back = false; if (S.mode === 'play') openMenu(); }
    else SFX.resume();
  });

  /* ---------- 화면 잡음 ---------- */
  (function grainInit() {
    const g = document.createElement('canvas'); g.width = 160; g.height = 160;
    const ctx = g.getContext('2d'); const img = ctx.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    $('grain').style.backgroundImage = `url(${g.toDataURL()})`;
  })();

  /* ---------- 창 여러 개 막기 ----------
     새로 연 창이 "여기 있나요?"를 묻고, 이미 열린 창이 답하면 새 창에 안내를 띄운다.
     "이 창에서 계속하기"를 누르면 다른 창들이 멈추고 안내를 띄운다. */
  const tabId = Math.random().toString(36).slice(2);
  let blocked = false;
  const chan = (() => {
    if (window.BroadcastChannel) {
      const bc = new BroadcastChannel('mhm');
      return { send: m => bc.postMessage(m), on: f => { bc.onmessage = e => f(e.data); } };
    }
    // BroadcastChannel이 없는 옛 브라우저: localStorage 변경 알림으로 대신 주고받는다
    let handler = null;
    window.addEventListener('storage', e => { if (e.key === 'mhm_msg' && e.newValue && handler) handler(JSON.parse(e.newValue)); });
    return { send: m => { try { localStorage.setItem('mhm_msg', JSON.stringify(Object.assign({ t: Date.now() }, m))); } catch (er) {} }, on: f => { handler = f; } };
  })();
  function block(msg) {
    blocked = true;
    if (S.mode === 'play') { saveProgress(); openMenu(); }
    keys.fwd = keys.back = keys.run = false;
    SFX.suspend();
    $('dupeMsg').innerHTML = msg;
    $('dupe').classList.add('on');
  }
  chan.on(m => {
    if (!m || m.from === tabId) return;
    if (m.type === 'hello' && !blocked) chan.send({ type: 'here', from: tabId, to: m.from });
    if (m.type === 'here' && m.to === tabId) block('이 기기에서 이미 다른 창으로 게임을 하고 있습니다.<br>창이 여러 개면 기록이 꼬일 수 있으니 <b>이 창을 닫아 주세요.</b>');
    if (m.type === 'takeover') block('다른 창에서 게임을 이어서 하고 있습니다.<br><b>이 창은 닫아 주세요.</b>');
  });
  chan.send({ type: 'hello', from: tabId });
  $('dupeTake').onclick = () => {
    chan.send({ type: 'takeover', from: tabId });
    blocked = false;
    $('dupe').classList.remove('on');
    location.reload();   // 다른 창이 저장한 진행 상황을 다시 불러온다
  };

  /* ---------- 교사용 미리보기 ---------- */
  // ?room=번호  → 그 전시실부터 시작
  // ?test=이상현상ID (예: goryeo2.ce_white) → 그 전시실에서 그 이상 현상이 바로 나온다
  const params = new URLSearchParams(location.search);
  const roomParam = parseInt(params.get('room'), 10);
  const roomMode = n => n < 9 ? 'era' + n : n < 17 ? 'f2era' + (n - 9) : 'f3era' + (n - 17);
  if (roomParam >= 0 && roomParam < ROOMS.length) settings.mode = roomMode(roomParam);   // 그 시대 모드 (9번부터는 2층)
  const testId = params.get('test');
  if (testId) {
    S.forced = ALL_ANOMALIES.find(a => a.id === testId || a.id.endsWith('.' + testId)) || null;
    if (S.forced) settings.mode = roomMode(S.forced.room);
  }
  S.gameMode = settings.mode || 'mystery';

  /* ---------- 처음 흐름: 성별 고르기 → 인트로 영상 → 타이틀 화면 → 시작 화면 ----------
     인트로를 처음 볼 때는 조작하면 "건너뛸까요?"를 묻고, 그다음부터는 아무 조작이나 하면 바로 넘어간다. */
  const flowOn = id => ['gender', 'fear', 'intro', 'outro', 'splash'].forEach(f => $(f).classList.toggle('on', f === id));
  // 순한 맛: 인트로 끝의 무서운 장면(쿵·암전·빨간 글씨·"너, 돌아갈 수 없어.")을 빼고 영상만 본다
  function setMild(on) {
    settings.mild = !!on; store.set('settings', settings);
    document.querySelectorAll('.optMild').forEach(c => { c.checked = !!on; });
  }
  document.querySelectorAll('.optMild').forEach(c => { c.onchange = () => setMild(c.checked); });
  // 처음 접속 질문: "무서운 것을 보면 많이 힘든가요?" → 예(순한 맛) / 아니오, 고른 뒤 확인
  let fearPick = null;
  function askFear() {
    fearPick = null;
    document.querySelectorAll('.f-card').forEach(b => b.classList.remove('sel'));
    $('fearOk').disabled = true;
    showScreen(null); flowOn('fear');
  }
  document.querySelectorAll('.f-card').forEach(b => {
    b.onclick = () => {
      fearPick = b.dataset.mild === '1';
      document.querySelectorAll('.f-card').forEach(x => x.classList.toggle('sel', x === b));
      $('fearOk').disabled = false;
    };
  });
  $('fearOk').onclick = () => { if (fearPick == null) return; setMild(fearPick); SFX.init(); playIntro(true); };
  function setGender(g) {
    settings.gender = g; store.set('settings', settings);
    document.querySelectorAll('.p-btn').forEach(b => b.classList.toggle('sel', b.dataset.g === g));
  }
  document.querySelectorAll('.p-btn').forEach(b => { b.onclick = () => setGender(b.dataset.g); });
  document.querySelectorAll('#gender .g-card').forEach(b => {
    b.onclick = () => { setGender(b.dataset.g); SFX.init(); if (settings.mild == null) askFear(); else playIntro(true); };
  });
  // 설정에서 인트로 다시 보기: 다 보면(또는 건너뛰면) 타이틀 화면을 거쳐 설정 창으로 돌아온다
  let afterSplash = null;
  $('replayIntro').onclick = () => { afterSplash = () => showScreen('menu'); SFX.init(); playIntro(true); };

  let introDone = null, introInput = null;
  const gkey = () => settings.gender === 'female' ? 'female' : 'male';
  const INTRO_ARRIVE = { male: 'intro/arrive2_male.mp4?v=1', female: 'intro/arrive2_female.mp4?v=1' };
  let arriveSeen = store.get('arriveSeen', false);    // 2층에 가 본 적이 있는지
  let guideSeen = store.get('f2Guide', false);        // 2층 안내를 본 적이 있는지
  let stairNews = store.get('introSeen', false) && !store.get('stairNews', false);   // 2층이 열리기 전부터 하던 학생
  /* 2층이 열리기 전부터 하던 학생에게 한 번: 계단을 막던 판자가 쓰러진다 (약 3초)
     판자가 잘 보이는 자리로 물러서며 계단 쪽으로 고개를 돌림 → 판자 2장이 차례로 쓰러짐(화면 흔들림·먼지) → 2층 입구 빛이 밝아짐 → 글
     1층 로비에서 자유롭게 움직이는 중이 아니면 다음 기회(로비로 돌아올 때)로 미룬다 */
  function playStairNews() {
    if (!stairNews || S.mode !== 'play' || S.floor !== 1 || S.place !== 'lobby' || S.entering) return;
    stairNews = false; store.set('stairNews', true);
    S.mode = 'cut'; Object.keys(keys).forEach(k => { keys[k] = false; });
    const v = lobby1.plankView();
    if (camera.aspect < 1) v.at = v.atTall;   // 세로 화면은 시야가 좁아 판자 쪽으로 더 돌린다
    const dx = v.at.x - v.from.x, dz = v.at.z - v.from.z;
    let to = Math.atan2(-dx, -dz);
    while (to - S.yaw > Math.PI) to -= Math.PI * 2;
    while (to - S.yaw < -Math.PI) to += Math.PI * 2;
    S.cut = { t: 0, fromYaw: S.yaw, toYaw: to, fromPitch: S.pitch, toPitch: -0.04, fx: S.lx, fz: S.lz, tx: v.from.x, tz: v.from.z, dropped: false };
    // 멀리 있으면 기둥·안내도를 뚫고 미끄러지지 않게 잠깐 어두워진 사이에 그 자리로 옮긴다
    if (Math.hypot(v.from.x - S.lx, v.from.z - S.lz) > 1.5) {
      const c = S.cut; c.wait = true;
      fadeTo(1, 350).then(() => { if (S.cut !== c) return; S.lx = c.fx = c.tx; S.lz = c.fz = c.tz; c.wait = false; fadeTo(0, 450); });
    }
  }
  function updateStairCut(dt) {
    const c = S.cut; if (c.wait) return;
    c.t += dt;
    const k = Math.min(1, c.t / 0.9), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    S.yaw = c.fromYaw + (c.toYaw - c.fromYaw) * e; S.pitch = c.fromPitch + (c.toPitch - c.fromPitch) * e;
    S.lx = c.fx + (c.tx - c.fx) * e; S.lz = c.fz + (c.tz - c.fz) * e; S.ly = 0;   // 판자가 잘 보이는 자리로 물러선다
    if (c.t >= 1.0 && !c.dropped) {
      c.dropped = true;
      lobby1.dropPlanks(() => { SFX.clunk(); S.shake = 0.3; }, () => {
        showHint('쿵… 2층 계단을 막던 판자가 쓰러졌다.', 4500);
        setTimeout(() => { if (S.mode === 'cut') S.mode = 'play'; S.cut = null; }, 600);
      });
    }
  }
  /* 인트로 3가지
     one    1층 인트로: 1층 미스터리를 아직 탈출하지 못한 학생이 접속할 때
     two    2층 인트로: 탈출한 학생이 접속할 때와 탈출한 직후 (끝나면 2층)
     arrive 2층 도착(약 4초, two의 뒷부분): 탈출하지 못한 학생이 2층 계단을 처음 오를 때
     word: 책에 먹물이 번지는 동안 "돌아와"가 떠 있는 시간(초), at: 글씨의 가운데 자리 (영상 화면의 가로·세로 비율) */
  const INTRO2 = {
    male: { src: 'intro/intro2_male.mp4?v=1', word: [7.2, 8.9], at: [0.39, 0.61] },
    female: { src: 'intro/intro2_female.mp4?v=1', word: [7.3, 9.0], at: [0.41, 0.75] } };
  function playIntro(fromGesture, kind, done) {
    const v = $('introVideo');
    kind = kind || (S.floor === 2 ? (isBack() ? 'two' : 'arrive') : 'one');
    const arrive = kind === 'arrive', two = arrive ? { src: INTRO_ARRIVE[gkey()] } : kind === 'two' ? INTRO2[gkey()] : null;
    const seenKey = arrive ? 'arriveSeen' : two ? 'introSeen2' : 'introSeen';
    const firstTime = !store.get(seenKey, false), t0 = performance.now();
    showScreen(null); flowOn('intro');
    $('introTrapped').classList.remove('on');
    $('skipAsk').classList.remove('on');
    $('introHint').style.display = firstTime || arrive ? 'none' : 'block';
    $('introUnmute').style.display = 'none';
    v.src = two ? two.src : 'intro/intro_' + (settings.gender === 'female' ? 'female' : 'male') + '.mp4?v=1';
    v.style.transition = 'none'; v.style.opacity = 1;
    $('introWord').classList.remove('on');
    v.currentTime = 0; v.muted = !settings.sound;
    let trapped = false, finished = false, watch = 0;
    const trappedVoice = new Audio('intro/trapped.mp3?v=5');   // 쿵 소리 + "너, 돌아갈 수 없어." (한 파일이라 어긋나지 않음)
    const finish = () => {
      if (finished) return; finished = true;
      store.set(seenKey, true);
      if (two) { arriveSeen = true; store.set('arriveSeen', true); }
      v.pause(); trappedVoice.pause(); clearInterval(watch);
      $('introWord').classList.remove('on');
      removeEventListener('keydown', introInput, true);
      $('intro').removeEventListener('click', introInput, true);
      (done || showSplash)();
    };
    introDone = finish;
    // 끝부분: 쿵! 화면이 모두 검게 → 빨간 글씨 "너, 돌아갈 수 없어." 와 음성
    const trap = () => {
      if (trapped) return; trapped = true;
      v.pause();
      $('introTrapped').classList.add('on');
      $('introHint').style.display = 'none'; $('introUnmute').style.display = 'none'; $('skipAsk').classList.remove('on');
      if (settings.sound) {
        trappedVoice.currentTime = 0;
        trappedVoice.onended = () => setTimeout(finish, 1300);
        trappedVoice.play().catch(() => setTimeout(finish, 3800));
      } else setTimeout(finish, 3800);
      setTimeout(finish, 7000);   // 혹시 소리가 끝나지 않아도 넘어가도록
    };
    if (two) {
      // 2층 인트로: 책 위에 "돌아와", 끝은 서서히 어둡게
      $('introWord').firstElementChild.textContent = '돌아와';
      // 영상 위아래·양옆에 검은 띠가 생기는 화면에서도 책 위에 오도록 영상 크기를 기준으로 놓는다
      if (two.at) {
        $('introWord').style.left = `calc(50% + ${two.at[0] - 0.5} * min(100vw, 177.78vh))`;
        $('introWord').style.top = `calc(50% + ${two.at[1] - 0.5} * min(100vh, 56.25vw))`;
      }
      const close = hold => {
        if (trapped || finished) return; trapped = true;   // 영상이 멈춘 뒤 다시 재생되지 않게
        v.pause(); $('skipAsk').classList.remove('on'); $('introUnmute').style.display = 'none';
        setTimeout(() => { v.style.transition = 'opacity 0.9s'; v.style.opacity = 0; $('introWord').classList.remove('on'); }, hold);
        setTimeout(finish, hold + 1000);
      };
      const check = () => {
        const t = v.currentTime;
        $('introWord').classList.toggle('on', !!two.word && !trapped && t >= two.word[0] && t < two.word[1]);
      };
      v.ontimeupdate = null; watch = setInterval(check, 30);
      v.onended = () => close(arrive ? 200 : 700);
      v.onerror = () => finish();
      setTimeout(() => { if (!finished && v.paused === false && v.currentTime === 0) finish(); }, 15000);   // 영상을 못 받으면 그냥 넘어간다
    } else if (settings.mild) {
      v.ontimeupdate = null;
      v.onended = () => setTimeout(finish, 600);
    } else {
      v.ontimeupdate = () => { if (v.duration && v.currentTime >= v.duration - 0.6) trap(); };
      v.onended = trap;
    }
    // 조작: 소리가 막혀 있으면 먼저 소리를 켜고, 처음 보는 중이면 건너뛸지 묻고, 아니면 바로 넘어간다
    introInput = e => {
      if (e.repeat || (arrive && performance.now() - t0 < 1000)) return;   // 걷던 손이 그대로 건너뛰기가 되지 않게
      if (e.target && e.target.closest && e.target.closest('#skipAsk .btn')) return;
      e.preventDefault();
      if (v.muted && settings.sound && $('introUnmute').style.display !== 'none') {
        v.muted = false; $('introUnmute').style.display = 'none'; SFX.init();
        // 그래도 브라우저가 막으면 소리 없이 계속 보여 준다
        const pp = v.play();
        if (pp && pp.catch) pp.catch(() => { v.muted = true; v.play().catch(() => {}); $('introUnmute').style.display = 'block'; });
        return;
      }
      // 어떤 이유로든 영상이 멈춰 있으면 먼저 다시 재생
      if (v.paused && !trapped && !finished && !v.ended) {
        v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
        return;
      }
      if (arrive || store.get(seenKey, false)) finish();
      else $('skipAsk').classList.add('on');
    };
    setTimeout(() => {
      addEventListener('keydown', introInput, true);
      $('intro').addEventListener('click', introInput, true);
    }, 300);
    const p = v.play();
    if (p && p.catch) p.catch(() => {   // 브라우저가 소리 나는 자동 재생을 막으면 소리 없이 시작
      v.muted = true; v.play().catch(() => finish());
      if (settings.sound) $('introUnmute').style.display = 'block';
    });
  }
  $('skipYes').onclick = () => introDone && introDone();

  /* ---------- 최고 난이도 미스터리 전시실 탈출 영상 ----------
     남학생 intro/escape_male.mp4, 여학생 intro/escape_female.mp4.
     밝은 박물관이거나 '순한 맛'이면 무서운 장면 전까지만: 남학생 6.8초(창가의 괴물 전), 여학생 6.3초(건물 밖 창문 장면까지, 안쪽 장면으로 바뀌기 전).
     처음 볼 때는 건너뛸 수 없고, 두 번째 탈출부터는 아무 조작이나 하면 넘어간다. */
  // 2층 「끝나지 않는 거리」 엔딩 영상 (준비된 성별만, 없으면 바로 결과 화면). 무서운 장면이 없어 순한 맛도 끝까지 본다.
  //   words: [나타나는 초, 사라지는 초, 글, 글씨 가운데 자리(영상 화면 비율), 모양]
  const OUTRO2 = {
    male: { src: 'intro/escape2_male.mp4?v=1', words: [[9.5, 10.85, '마지막 한 장은…', [0.53, 0.5], 'ink'], [12.2, 99, '…위층에 있다.', [0.5, 0.84], 'light']] },
    female: { src: 'intro/escape2_female.mp4?v=1', words: [[9.65, 10.85, '마지막 한 장은…', [0.71, 0.42], 'ink'], [12.2, 99, '…위층에 있다.', [0.5, 0.84], 'light']] } };
  const outro2 = () => OUTRO2[settings.gender === 'female' ? 'female' : 'male'];
  function playOutro(done) {
    const v = $('outroVideo');
    const female = settings.gender === 'female';
    const two = curMode().last ? outro2() : null, seenKey = two ? 'outroSeen2' : 'outroSeen';
    const seen = store.get(seenKey, false);
    const limit = !two && (isBright() || settings.mild) ? (female ? 6.3 : 6.8) : 0;
    showScreen(null); $('hud').classList.remove('on'); closeBag();
    SFX.suspend();   // 게임 배경음은 잠시 멈춤
    flowOn('outro');
    $('outroHint').style.display = seen ? 'block' : 'none';
    $('outroUnmute').style.display = 'none';
    v.style.transition = 'none'; v.style.opacity = 1;
    const word = $('outroWord'); word.className = ''; let shown = null;
    v.src = two ? two.src : 'intro/escape_' + (female ? 'female' : 'male') + '.mp4?v=1';
    v.currentTime = 0; v.muted = !settings.sound;
    let finished = false, cutting = false, watch = 0;
    const finish = () => {
      if (finished) return; finished = true;
      store.set(seenKey, true); word.className = '';
      v.pause(); v.ontimeupdate = v.onended = null; clearInterval(watch);
      removeEventListener('keydown', input, true); $('outro').removeEventListener('click', input, true);
      flowOn(null); SFX.resume();
      done();
    };
    // 순한 맛: 정해진 초에서 영상을 멈추고 서서히 어둡게 한 뒤 넘어간다
    // (timeupdate는 0.25초까지 늦게 오기도 해서 30ms마다 직접 확인 → 다음 장면이 한 프레임도 나오지 않게)
    const check = () => {
      if (two) {
        const w = two.words.find(x => v.currentTime >= x[0] && v.currentTime < x[1]) || null;
        if (w !== shown) {
          shown = w;
          if (w) {
            word.textContent = w[2];
            word.style.left = `calc(50% + ${w[3][0] - 0.5} * min(100vw, 177.78vh))`;
            word.style.top = `calc(50% + ${w[3][1] - 0.5} * min(100vh, 56.25vw))`;
            word.className = 'on ' + w[4];
          } else word.classList.remove('on');
        }
      }
      if (limit && !cutting && v.currentTime >= limit) {
        cutting = true; v.pause();
        v.style.transition = 'opacity 0.6s'; v.style.opacity = 0;
        setTimeout(finish, 650);
      }
    };
    v.ontimeupdate = check;
    if (limit || two) watch = setInterval(check, 30);
    v.onended = () => setTimeout(finish, two ? 1600 : 300);   // 2층은 마지막 글씨를 잠시 더 보여 준다
    const input = e => {
      e.preventDefault();
      if (v.muted && settings.sound && $('outroUnmute').style.display !== 'none') {
        v.muted = false; $('outroUnmute').style.display = 'none';
        const pp = v.play();
        if (pp && pp.catch) pp.catch(() => { v.muted = true; v.play().catch(() => {}); $('outroUnmute').style.display = 'block'; });
        return;
      }
      if (v.paused && !cutting && !finished && !v.ended) { v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); return; }
      if (seen) finish();   // 두 번째 탈출부터 건너뛰기
    };
    setTimeout(() => { addEventListener('keydown', input, true); $('outro').addEventListener('click', input, true); }, 400);
    const p = v.play();
    if (p && p.catch) p.catch(() => {
      v.muted = true; v.play().catch(() => finish());
      if (settings.sound) $('outroUnmute').style.display = 'block';
    });
    setTimeout(() => { if (!finished && v.paused && !cutting && v.currentTime === 0) finish(); }, 15000);   // 영상을 못 틀면 결과 화면으로
  }
  $('skipNo').onclick = () => $('skipAsk').classList.remove('on');

  // 타이틀 화면: 무서운 BGM + 신비한 애니메이션, 아무것이나 누르면 시작 화면으로
  let splashRaf = 0;
  function showSplash() {
    flowOn('splash');
    SFX.init(); SFX.titleMusic(true);
    const cv = $('splashFx'), ctx = cv.getContext('2d');
    const motes = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), s: 0.5 + Math.random() * 2, v: 0.02 + Math.random() * 0.05, p: Math.random() * 6 }));
    const t0 = performance.now();
    const draw = now => {
      splashRaf = requestAnimationFrame(draw);
      const W = cv.width = cv.clientWidth * Math.min(2, devicePixelRatio || 1), Hh = cv.height = cv.clientHeight * Math.min(2, devicePixelRatio || 1);
      const t = (now - t0) / 1000, cx = W / 2, cy = Hh * 0.42, R = Math.min(W, Hh) * 0.36;
      const bg = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(W, Hh) * 0.75);
      bg.addColorStop(0, '#1e1309'); bg.addColorStop(0.5, '#080503'); bg.addColorStop(1, '#000');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, Hh);
      // 천천히 도는 청동 거울 무늬 고리
      ctx.save(); ctx.translate(cx, cy);
      [[1, 0.06, 0.35], [0.78, -0.09, 0.25], [0.56, 0.13, 0.18]].forEach(([k, sp, a]) => {
        ctx.save(); ctx.rotate(t * sp);
        ctx.strokeStyle = `rgba(214,170,90,${a * (0.75 + 0.25 * Math.sin(t * 1.3))})`; ctx.lineWidth = 1.2 * (devicePixelRatio || 1);
        ctx.beginPath(); ctx.arc(0, 0, R * k, 0, Math.PI * 2); ctx.stroke();
        for (let i = 0; i < 36; i++) {
          const an = i / 36 * Math.PI * 2;
          ctx.beginPath(); ctx.moveTo(Math.cos(an) * R * k, Math.sin(an) * R * k);
          ctx.lineTo(Math.cos(an + 0.08) * R * (k - 0.07), Math.sin(an + 0.08) * R * (k - 0.07)); ctx.stroke();
        }
        ctx.restore();
      });
      ctx.restore();
      // 떠오르는 불티와 먼지
      motes.forEach(m => {
        m.y -= m.v * 0.016; if (m.y < -0.05) { m.y = 1.05; m.x = Math.random(); }
        const x = (m.x + Math.sin(t * 0.5 + m.p) * 0.01) * W, y = m.y * Hh;
        const al = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2 + m.p));
        ctx.fillStyle = `rgba(255,${190 + (m.p * 10 | 0)},120,${al})`;
        ctx.beginPath(); ctx.arc(x, y, m.s * (devicePixelRatio || 1), 0, Math.PI * 2); ctx.fill();
      });
      // 가끔 어둠 속에서 깜빡이는 두 눈
      const e = (t % 9);
      if (e > 6.2 && e < 7.4 && !(e > 6.7 && e < 6.8)) {
        const ex = W * 0.82, ey = Hh * 0.2, gap = 18 * (devicePixelRatio || 1);
        [-gap, gap].forEach(d => { const g = ctx.createRadialGradient(ex + d, ey, 1, ex + d, ey, 12 * (devicePixelRatio || 1)); g.addColorStop(0, 'rgba(255,230,180,0.9)'); g.addColorStop(1, 'rgba(255,150,60,0)'); ctx.fillStyle = g; ctx.fillRect(ex + d - 20, ey - 20, 40, 40); });
      }
    };
    cancelAnimationFrame(splashRaf); splashRaf = requestAnimationFrame(draw);
    const go = e => {
      e.preventDefault();
      removeEventListener('keydown', go, true); $('splash').removeEventListener('pointerdown', go, true);
      cancelAnimationFrame(splashRaf);
      SFX.titleMusic(false);
      flowOn(null);
      const next = afterSplash || showRules; afterSplash = null;
      next();
    };
    setTimeout(() => { addEventListener('keydown', go, true); $('splash').addEventListener('pointerdown', go, true); }, 600);
  }
  // 엔딩 시험: ?ending=2 (2층), ?ending=1 (1층). 기록은 저장되지 않는다
  function previewEnding(f) {
    const pick = { g: gkey(), t: settings.theme || 'dark' };
    S.mode = 'note'; flowOn(null);
    if (f === 2) { clearedModes.add('mystery'); ROOMS2.forEach((r, i) => { clearedModes.add('f2era' + i); pagesIn.add(i); }); }
    arriveSeen = guideSeen = true; stairNews = false; settings.mild = !!settings.mild;
    const id = f === 2 ? 'f2mystery' : 'mystery', card = $('noteCard');
    const draw = () => {
      const b = (k, v, t) => `<button class="btn${pick[k] === v ? '' : ' ghost'}" data-k="${k}" data-v="${v}" style="flex:1">${t}</button>`;
      card.innerHTML = `<h2>${f}층 엔딩 시험</h2>
        <p style="font-size:15px">이 화면에서 한 일은 기록에 저장되지 않아요.</p>
        <div style="display:flex;gap:8px;margin-bottom:8px">${b('g', 'male', '👦 남학생')}${b('g', 'female', '👧 여학생')}</div>
        <div style="display:flex;gap:8px;margin-bottom:18px">${b('t', 'dark', '🌙 으스스한')}${b('t', 'bright', '☀️ 밝은')}</div>
        <button class="btn" id="pvGate" style="width:100%">${f === 2 ? '마지막 관문부터 해 보기' : '마지막 출구부터 해 보기'}</button>
        <button class="btn" id="pvVideo" style="width:100%;margin-top:8px">엔딩 영상부터 보기</button>`;
      card.querySelectorAll('[data-k]').forEach(x => { x.onclick = () => { pick[x.dataset.k] = x.dataset.v; draw(); }; });
      const go = fn => () => {
        $('note').classList.remove('on'); SFX.init();
        setGender(pick.g); setTheme(pick.t); settings.mode = id; S.mode = 'trans';
        fadeTo(1, 400).then(() => { startGame({ streak: modeOf(id).goal, checkpoint: 14, roomIdx: f === 2 ? ROOMS1.length : 0 }); fn(); });
      };
      $('pvGate').onclick = go(() => {});
      $('pvVideo').onclick = go(() => { if (S.chase) endChase(); S.finalGate = S.finalCalm = false; S.mode = 'trans'; playOutro(showEnding); });
    };
    draw(); $('note').classList.add('on');
  }
  function startFlow() {
    setGender(settings.gender);
    if (params.get('demo') === 'meet') {
      $('endStat').innerHTML = '(미리보기) 탈출 뒤, 아직 클리어하지 않은 전시실이 남아 있을 때의 연출입니다.<br><b>화면(빈 곳)을 누를 때마다 다시 볼 수 있어요.</b>';
      showScreen('ending');
      const go = () => { SFX.init(); playMeetAgain(); };
      window.addEventListener('click', e => { if (!e.target.closest('button')) go(); });
      window.addEventListener('keydown', go);
      return;
    }
    // 교사용 주소: ?room=, ?test= 는 그 전시실로 바로, ?nointro=1 은 인트로 없이 규칙 안내부터
    if (params.has('test') || params.has('room') || params.has('chase')) {
      if (!settings.theme) settings.theme = 'dark';
      setTheme(settings.theme); startGame(null); return;
    }
    if (params.has('nointro')) { showRules(); return; }
    if (PREVIEW) return previewEnding(+params.get('ending'));
    document.querySelectorAll('.optMild').forEach(c => { c.checked = !!settings.mild; });
    if (!settings.gender) { showScreen(null); flowOn('gender'); }
    else if (settings.mild == null) askFear();
    else playIntro(false);
  }

  /* ---------- 불러오기 ---------- */
  function timeout(ms) { return new Promise(r => setTimeout(r, ms)); }
  async function boot() {
    try {
      if (document.fonts && document.fonts.load) {
        const text = ART.allText();
        await Promise.race([
          Promise.all([
            document.fonts.load(`700 40px "Noto Serif KR"`, text),
            document.fonts.load(`500 40px "Noto Serif KR"`, text),
            document.fonts.load(`700 40px "Noto Sans KR"`, text),
            document.fonts.load(`500 40px "Noto Sans KR"`, text)
          ]),
          timeout(5000)
        ]);
      }
    } catch (e) { /* 기본 글꼴 사용 */ }
    await Promise.race([ART.loadImages(), timeout(4000)]);
    buildMuseum();
    buildDocent();
    buildGuide();
    streets = STREET.build({ THREE, tex, HW, L, H });
    const forced = S.forced;
    S.streak = 0;
    S.place = 'gallery';
    newGallery();
    S.forced = forced;
    S.history = [];
    lobby1 = LOBBY.build({ THREE, tex, ART, ROOMS: ROOMS1, X0: LX, keyCanvas: (i, kind) => ART.drawKeyPiece(KEY_ART[i], 256, kind) });
    lobby2 = LOBBY2.build({ THREE, tex, ART, ROOMS: ROOMS2, X0: LX2, drawPage, pageName: i => PAGE_NAMES[i] });
    lobby3 = LOBBY2.build({ THREE, tex, ART, ROOMS: ROOMS3, X0: LX3, floor: 3, short: window.SHORT3 });
    [lobby1, lobby2, lobby3].forEach(l => { scene.add(l.group); l.pickables.forEach(p => pickables.push(p)); });
    lobby1.setPlanks(stairNews);   // 아직 판자가 쓰러지는 걸 못 본 학생이면 계단 앞에 세워 둔다
    setBoards(BOARD.cached());
    // 1층 미스터리를 탈출한 학생은 2층에서, 나머지는 1층에서 시작한다 (?floor= 는 점검·교사용)
    useFloor({ 1: 1, 2: 2, 3: 3 }[params.get('floor')] || (isBack() ? 2 : 1));
    // 처음 안내 창 뒤로는 로비가 보인다
    S.place = 'lobby'; S.lx = 0; S.lz = 4; S.ly = 0; S.yaw = 0;
    docent.visible = false; docentHit.visible = false; docentGlow.intensity = 0;
    lobbyRefresh();
    $('loading').textContent = '';
    S.ready = true;
    if (settings.theme) setTheme(settings.theme); else applyTheme();
    startFlow();
    requestAnimationFrame(frame);
  }
  boot();

  window.MHM = {
    state: S,
    streetFx: kind => streets.fire(kind, S.z),   // 2층 공포 연출 바로 보기 (점검용)
    streetPlan: mild => streets.plan(true, !!mild),
    streetDolls: () => streets.get(S.streetId).dolls.map(d => [d.x, d.z, d.s.position.x, d.s.position.z, d.s.material.opacity, d.s.material.rotation]),
    show(id) { S.anomaly = ALL_ANOMALIES.find(a => a.id === id) || null; setupRoom(); },
    goRoom(n) { S.forcedRoom = n; newGallery(); S.anomaly = null; setupRoom(); },
    tick(n) { for (let i = 0; i < (n || 1); i++) frame(last + 16.7); },   // 화면이 가려져도 몇 프레임 진행 (점검용)
    view(n) { room(); Object.keys(room().exhibits).slice(0, n).forEach(markViewed); },
    outro: () => playOutro(showEnding),   // 탈출 영상부터 보기 (점검용)
    ending: () => showEnding(),   // 탈출 화면 바로 보기 (점검용)
    lobby: () => goLobby(null),
    planks() { stairNews = true; lobby1.setPlanks(true); setTimeout(playStairNews, 800); },   // 판자 연출 다시 보기 (점검용, 기록은 '봤음'으로 남음)
    guidePos: () => Object.assign({}, GUIDE),   // 안내원 자리 (점검용)
    // 전시실별 유령·검은 그림자 모습을 한 장에 (점검용)
    chaseSheet() {
      const ids = Object.keys(CHASE_STYLE), c = document.createElement('canvas'); c.width = 9 * 220; c.height = 640;
      const x = c.getContext('2d'); x.fillStyle = '#222'; x.fillRect(0, 0, c.width, c.height);
      ids.forEach((id, i) => {
        x.drawImage(chaseTex('ghost', id).image, i * 220 + 10, 10, 200, 400);
        x.drawImage(chaseTex('person', id).image, i * 220 + 60, 420, 100, 200);
        x.fillStyle = '#fff'; x.font = '16px sans-serif'; x.fillText(id, i * 220 + 12, 630);
      });
      c.style.cssText = 'position:fixed;inset:0;width:100%;height:auto;z-index:999;background:#222'; document.body.appendChild(c); return c;
    },
    // 도망 전시실 바로 시험 (kind: fire|flood|dark|ghost|person, from: front|back)
    chase(kind, from) { setupChase(); if (kind) { S.chase.kind = kind; Object.entries(chaseFx.part).forEach(([k, g]) => { g.visible = k === kind; }); }
      if (from) { S.chase.from = from; S.chase.z = from === 'front' ? -L + 0.8 : -0.8; chaseFx.root.scale.z = from === 'back' ? 1 : -1; chaseFx.root.position.z = S.chase.z; }
      S.mode = 'play'; return S.chase; },
    // 시대별 전시실 탈출 기록(=열쇠 조각)을 n개 준다 (점검용)
    givePages(n) { for (let i = 0; i < n; i++) clearedModes.add('f2era' + i); store.set('clearedModes', [...clearedModes]); lobbyRefresh(); },
    giveKeys(n) { for (let i = 0; i < n; i++) clearedModes.add('era' + i); store.set('clearedModes', [...clearedModes]); lobbyRefresh(); }
  };
})();
