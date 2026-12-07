import * as THREE from 'three';
import { announce, showGuide } from './interface.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const get = selector => document.querySelector(selector);
const host = get('#scene');
const status = get('#error');
const veil = get('#load-veil');
const progress = get('#load-progress');
const palette = [
  ['마칼루 그레이', '#676b70'], ['우유니 화이트', '#eeeae1'], ['세빌 실버', '#a8adb5'],
  ['비크 블랙', '#212225'], ['한라산 그린', '#35493d'], ['태즈먼 블루', '#354c6b'],
  ['브루클린 브라운', '#62524b'], ['베르비에 화이트 무광', '#d9d7ce'], ['마칼루 그레이 무광', '#5d6061'],
];
const defaults = { paint: 0, wheel: 0, tire: 0, size: 18, mode: 0 };
const state = { ...defaults };
const controlsToEnable = [...document.querySelectorAll('[data-vehicle]')];
controlsToEnable.forEach(element => { element.disabled = true; });

get('#info-colors').textContent = palette.map(([name]) => name).join(' · ');
start().catch(showFailure);

function showFailure(error) {
  console.error(error);
  progress.hidden = true;
  host.setAttribute('aria-busy', 'false');
  status.textContent = '3D 차체를 불러오지 못했습니다. 연결을 확인한 뒤 페이지를 새로고침해 주세요.';
  status.hidden = false;
}

async function loadEmbeddedModel(loader, element) {
  status.textContent = '내장 3D 모델 준비 중';
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const encoded = element.textContent.trim();
  const bytes = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(encoded)
    : Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
  element.remove();
  return loader.parseAsync(bytes.buffer, '');
}

async function start() {
  status.textContent = '3D 모델 불러오는 중';
  status.hidden = false;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  host.append(renderer.domElement);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(room, .07);
  scene.environment = environment.texture;
  room.dispose();
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xe8f0ff, 0x48464a, 1.6));
  const key = new THREE.DirectionalLight(0xffeee2, 2.4);
  key.position.set(-3, 6, 5);
  scene.add(key);

  const loader = new GLTFLoader();
  const embeddedModel = get('#embedded-model');
  const { scene: car } = embeddedModel
    ? await loadEmbeddedModel(loader, embeddedModel)
    : await loader.loadAsync('./models/g80_base.glb', event => {
    if (!event.lengthComputable || !event.total) return;
    const percent = Math.min(100, Math.round(event.loaded / event.total * 100));
    progress.max = 100;
    progress.value = percent;
    status.textContent = percent === 100 ? '3D 모델 준비 중' : '3D 모델 불러오는 중 · ' + percent + '%';
  });
  if (!car.getObjectByName('Body') || !car.getObjectByName('Wheel_FL')) {
    throw new Error('Required Blender nodes missing');
  }
  scene.add(car);
  host.dataset.model = 'g80_base.glb';

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 128;
  const draw = shadowCanvas.getContext('2d');
  const gradient = draw.createRadialGradient(64, 64, 8, 64, 64, 64);
  gradient.addColorStop(0, '#000e');
  gradient.addColorStop(.55, '#0009');
  gradient.addColorStop(1, '#0000');
  draw.fillStyle = gradient;
  draw.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(7.3, 3.75),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -.007;
  scene.add(shadow);

  const normalMaterials = new Map();
  const paints = new Set();
  const rubber = new Set();
  const alloys = new Set();
  const wheelNodes = [];
  for (const name of ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR']) {
    const tire = car.getObjectByName(name);
    const spokes = tire.children.filter(node => node.name.startsWith(name + '_Spoke_'));
    if (spokes.length !== 10) throw new Error('Unexpected stock spoke count: ' + name);
    const alternatives = [[], []];
    for (const [index, count] of [5, 14].entries()) {
      for (let i = 0; i < count; i++) {
        const spoke = spokes[0].clone();
        spoke.rotation.z = i / count * Math.PI * 2;
        if (index === 1) {
          spoke.geometry = spoke.geometry.clone();
          const positions = spoke.geometry.getAttribute('position');
          for (let j = 0; j < positions.count; j++) {
            const x = positions.getX(j);
            const y = positions.getY(j);
            const r = Math.hypot(x, y);
            const a = Math.atan2(y, x) + .25 * ((r - .05) / .17) ** 2;
            positions.setXY(j, Math.cos(a) * r, Math.sin(a) * r);
          }
          spoke.geometry.computeVertexNormals();
          spoke.geometry.computeBoundingSphere();
        }
        tire.add(spoke);
        alternatives[index].push(spoke);
      }
    }
    wheelNodes.push({ tire, spokes: [spokes, ...alternatives], rim: car.getObjectByName(name + '_Rim') });
  }

  car.traverse(object => {
    if (!object.isMesh) return;
    normalMaterials.set(object, object.material);
    if (object.material.name === 'Body Paint') paints.add(object.material);
    if (object.material.name === 'Tire Rubber') rubber.add(object.material);
    if (object.material.name === 'Wheel Alloy') alloys.add(object.material);
  });
  if (paints.size === 0) throw new Error('GLB does not contain Body Paint material');
  const clay = new THREE.MeshStandardMaterial({ color: 0xb8b8b8, roughness: .75, side: THREE.DoubleSide });
  const wire = new THREE.MeshBasicMaterial({ color: 0xe6bd9f, wireframe: true, side: THREE.DoubleSide });

  const axis = new THREE.AxesHelper(1.5);
  axis.position.set(0, .007, 0);
  axis.visible = false;
  scene.add(axis);
  const dimensions = new THREE.Group();
  dimensions.visible = false;
  scene.add(dimensions);
  addDimension([-2.5025, .025, 1.34], [2.5025, .025, 1.34], '전장 5,005 mm', [0, 0, .17]);
  addDimension([-1.6545, .025, -1.33], [1.3555, .025, -1.33], '축거 3,010 mm', [0, 0, -.17]);
  addDimension([-2.75, .025, -.9625], [-2.75, .025, .9625], '전폭 1,925 mm', [-.19, 0, 0]);
  addDimension([2.76, 0, 0], [2.76, 1.465, 0], '전고 1,465 mm', [.16, .09, 0]);

  function addDimension(a, b, label, labelOffset) {
    const start = new THREE.Vector3(...a);
    const end = new THREE.Vector3(...b);
    const direction = end.clone().sub(start).normalize();
    const offset = new THREE.Vector3(...labelOffset).normalize().multiplyScalar(.095);
    const segment = (point, sense) => [
      point, point.clone().addScaledVector(direction, sense * .105).addScaledVector(offset, .42),
      point, point.clone().addScaledVector(direction, sense * .105).addScaledVector(offset, -.42),
    ];
    const markers = [start, end, ...segment(start, 1), ...segment(end, -1)];
    dimensions.add(new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(markers),
      new THREE.LineBasicMaterial({ color: 0xffcda5, depthTest: false }),
    ));
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 72;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#22211f';
    ctx.fillRect(0, 0, 384, 72);
    ctx.fillStyle = '#fff0dc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '34px system-ui';
    ctx.fillText(label, 192, 36);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
    sprite.renderOrder = 5;
    sprite.position.copy(start).lerp(end, .5).add(new THREE.Vector3(...labelOffset));
    sprite.scale.set(1.15, .215, 1);
    dimensions.add(sprite);
  }

  const motion = new Map([
    ['Door_FL', ['y', -.94]], ['Door_FR', ['y', .94]],
    ['Door_RL', ['y', -.88]], ['Door_RR', ['y', .88]],
    ['Trunk', ['z', 1.13]],
  ].map(([name, [axis, limit]]) => {
    const node = car.getObjectByName(name);
    if (!node) throw new Error('Missing moving part: ' + name);
    return [name, { node, axis, limit, zero: node.quaternion.clone(),
      vector: new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0),
      angle: 0, goal: 0 }];
  }));
  const doors = [...motion.keys()].filter(name => name.startsWith('Door_'));
  const quaternion = new THREE.Quaternion();
  const partButtons = [...document.querySelectorAll('[data-part]')];
  const groupButton = get('#all-doors');

  const lampState = { 'MLA Emitters': true, 'Tail Emitters': true };
  const lampMaterials = new Map();
  car.traverse(object => {
    if (!object.isMesh || !(object.material.name in lampState)) return;
    lampMaterials.set(object.material, object.material.emissiveIntensity);
  });
  if (lampMaterials.size !== 2) throw new Error('The two lighting materials are required');

  function syncParts() {
    for (const button of partButtons) {
      const part = motion.get(button.dataset.part);
      button.setAttribute('aria-pressed', String(Boolean(part.goal)));
      button.querySelector('.shown-state').textContent =
        part.angle === part.goal ? (part.goal ? '열림' : '닫힘') : (part.goal ? '열리는 중' : '닫히는 중');
    }
    const allOpen = doors.every(name => motion.get(name).goal !== 0);
    groupButton.setAttribute('aria-pressed', String(allOpen));
    groupButton.textContent = allOpen ? '전체 도어 닫기' : '전체 도어 열기';
  }
  function setPart(name, open) {
    const part = motion.get(name);
    part.goal = open ? part.limit : 0;
    host.dataset[name] = 'moving';
  }
  for (const button of partButtons) {
    button.addEventListener('click', () => {
      const { part } = button.dataset;
      setPart(part, !motion.get(part).goal);
      syncParts();
    });
  }
  groupButton.addEventListener('click', () => {
    const open = !doors.every(name => motion.get(name).goal !== 0);
    doors.forEach(name => setPart(name, open));
    syncParts();
  });
  function updateLamps() {
    for (const [material, base] of lampMaterials) {
      material.emissiveIntensity = lampState[material.name] ? base : 0;
    }
    for (const button of document.querySelectorAll('[data-lamp]')) {
      const enabled = lampState[button.dataset.lamp];
      button.setAttribute('aria-pressed', String(enabled));
      button.querySelector('.shown-state').textContent = enabled ? '켜짐' : '꺼짐';
    }
  }
  for (const button of document.querySelectorAll('[data-lamp]')) {
    button.addEventListener('click', () => {
      const name = button.dataset.lamp;
      lampState[name] = !lampState[name];
      updateLamps();
    });
  }

  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'G80 3D 모델. 방향키로 회전합니다.');
  const perspective = new THREE.PerspectiveCamera(34, 1, .1, 80);
  const ortho = new THREE.OrthographicCamera(-3, 3, 2, -2, .1, 80);
  let camera = perspective;
  const target = new THREE.Vector3(0, .72, 0);
  let orbit;
  let spin = false;
  let transition = null;
  function bindOrbit() {
    orbit?.dispose();
    orbit = new OrbitControls(camera, canvas);
    orbit.target.copy(target);
    orbit.enableDamping = true;
    orbit.enablePan = false;
    orbit.minDistance = 4.7;
    orbit.maxDistance = 14;
    orbit.minZoom = .65;
    orbit.maxZoom = 1.55;
    orbit.maxPolarAngle = Math.PI / 2;
    orbit.autoRotate = spin;
    orbit.autoRotateSpeed = 1.25;
    orbit.addEventListener('start', () => { transition = null; if (camera === perspective) markView('free'); });
    orbit.update();
  }

  const views = {
    front: { position: [-9.35, 1.68, 0], label: '전면' },
    rear: { position: [9.35, 1.68, 0], label: '후면' },
    side: { position: [0, 1.68, 9.4], label: '좌측면' },
    right: { position: [0, 1.68, -9.4], label: '우측면' },
    front45: { position: [-7.05, 2.30, 6.45], label: '전면 45도' },
    rear45: { position: [7.04, 2.25, 6.25], label: '후면 45도' },
    orthoFront: { position: [-9, .72, 0], label: '정면 정사영' },
    orthoSide: { position: [0, .72, 9], label: '측면 정사영' },
  };
  const viewButtons = [...document.querySelectorAll('[data-view]')];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  function markView(name) {
    get('#view-label').textContent = views[name]?.label ?? '자유 시점';
    for (const button of viewButtons) button.setAttribute('aria-pressed', String(button.dataset.view === name));
  }
  function setView(name, immediate = false) {
    const next = name.startsWith('ortho') ? ortho : perspective;
    markView(name);
    if (name === 'free') {
      transition = null;
      if (camera !== perspective) {
        perspective.position.copy(camera.position);
        camera = perspective;
        bindOrbit();
        resize();
      }
      return;
    }
    const position = new THREE.Vector3(...views[name].position);
    if (camera !== next || immediate || reducedMotion.matches) {
      camera = next;
      camera.position.copy(position);
      camera.zoom = 1;
      transition = null;
      bindOrbit();
      resize();
      return;
    }
    transition = { start: performance.now(), from: camera.position.clone(), to: position };
  }

  canvas.addEventListener('keydown', event => {
    const direction = { ArrowLeft: -.1, ArrowRight: .1 }[event.key];
    if (direction === undefined) return;
    event.preventDefault();
    transition = null;
    if (camera === perspective) markView('free');
    const offset = camera.position.clone().sub(target).applyAxisAngle(new THREE.Vector3(0, 1, 0), direction);
    camera.position.copy(target).add(offset);
    orbit.update();
  });

  const wheelLabels = ['기본형', '5 스포크', '터빈'];
  const tireLabels = ['컴포트', '스포츠', '올시즌'];
  const tireSizes = {
    18: '카탈로그 18″ · 앞·뒤 245/50 R18',
    19: '카탈로그 19″ · 앞 245/45 / 뒤 275/40 ZR19',
    20: '카탈로그 20″ · 앞 245/40 / 뒤 275/35 ZR20',
    21: '21″ 가상 림 지름',
  };
  const quality = get('#quality');
  function updateQuality(display = true) {
    const ratio = {
      low: Math.min(.75, devicePixelRatio),
      balanced: Math.min(1.25, devicePixelRatio),
      high: THREE.MathUtils.clamp(devicePixelRatio, 1.5, 2),
    }[quality.value];
    renderer.setPixelRatio(ratio);
    resize();
    if (display) host.dataset.quality = quality.value;
  }
  quality.addEventListener('change', () => updateQuality());


  const options = [
    buttons('#paints', 'paint', palette.map(([label]) => label)),
    buttons('#wheels', 'wheel', wheelLabels),
    buttons('#tires', 'tire', tireLabels),
    buttons('#modes', 'mode', ['일반', '클레이', '와이어프레임']),
  ];
  function buttons(selector, property, labels) {
    const elements = labels.map((name, index) => {
      const button = document.createElement('button');
      button.className = property === 'paint' ? 'swatch' : 'option';
      if (property === 'paint') {
        button.style.setProperty('--paint', palette[index][1]);
        button.setAttribute('aria-label', name);
        button.title = name;
      } else if (property === 'wheel') {
        const label = document.createElement('span');
        const note = document.createElement('small');
        label.textContent = name;
        note.textContent = index === 0 ? '18″ 디자인 참고' : '가상 디자인';
        button.append(label, note);
      } else button.textContent = name;
      button.addEventListener('click', () => { state[property] = index; apply(); });
      get(selector).append(button);
      return button;
    });
    return () => elements.forEach((button, i) => button.setAttribute('aria-pressed', String(state[property] === i)));
  }

  function apply() {
    const [paintName, color] = palette[state.paint];
    get('#paint-name').textContent = paintName;
    get('#paint-indicator').style.backgroundColor = color;
    get('#wheel-summary').textContent = wheelLabels[state.wheel] + ' · ' + tireLabels[state.tire] + ' 표현 / ' + tireSizes[state.size];
    for (const material of paints) {
      material.color.set(color);
      material.roughness = state.paint >= 7 ? .57 : .28;
      if ('clearcoat' in material) material.clearcoat = state.paint >= 7 ? .10 : .61;
    }
    for (const material of rubber) material.color.set(['#222327', '#17191b', '#2c2d30'][state.tire]);
    for (const material of alloys) material.color.set(['#c8ccd0', '#797e82', '#bbaa94'][state.wheel]);
    const diameterScale = 1 + (state.size - 18) * .052;
    for (const { tire, spokes, rim } of wheelNodes) {
      tire.scale.z = [1, .95, .98][state.tire];
      rim.scale.set(diameterScale, diameterScale, 1);
      for (const [index, group] of spokes.entries()) {
        for (const spoke of group) {
          spoke.visible = index === state.wheel;
          spoke.scale.set(diameterScale, diameterScale, 1);
        }
      }
    }
    for (const [mesh, original] of normalMaterials) mesh.material = [original, clay, wire][state.mode];
    shadow.visible = state.mode !== 2;
    get('#size').value = state.size;
    get('#size-label').textContent = state.size + '″';
    options.forEach(sync => sync());

    let triangles = 0, vertices = 0;
    car.traverseVisible(object => {
      if (!object.isMesh) return;
      const geometry = object.geometry;
      vertices += geometry.attributes.position.count;
      if (object.isLine) return;
      triangles += (geometry.index?.count ?? geometry.attributes.position.count) / 3;
    });
    get('#mesh-stats').textContent = `삼각형 ${Math.round(triangles).toLocaleString('ko-KR')} · 정점 ${vertices.toLocaleString('ko-KR')}`;
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    const aspect = width / height;
    renderer.setSize(width, height, false);
    perspective.aspect = aspect;
    const wide = THREE.MathUtils.clamp((aspect - .95) / .45, 0, 1);
    const halfFov = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(17, 15.1, wide));
    perspective.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(halfFov) / Math.min(1, aspect)));
    perspective.updateProjectionMatrix();
    const horizontal = Math.max(3.30, 2.18 * aspect);
    ortho.left = -horizontal; ortho.right = horizontal;
    ortho.top = horizontal / aspect; ortho.bottom = -ortho.top;
    ortho.updateProjectionMatrix();
  }

  function setSpin(enabled) {
    spin = enabled;
    orbit.autoRotate = enabled;
    get('#spin').setAttribute('aria-pressed', String(enabled));
  }
  function toggle(button, object) {
    button.addEventListener('click', () => {
      object.visible = !object.visible;
      button.setAttribute('aria-pressed', String(object.visible));
    });
  }
  toggle(get('#axis'), axis);
  toggle(get('#dimensions'), dimensions);
  get('#size').addEventListener('input', event => { state.size = Number(event.target.value); apply(); });
  for (const button of document.querySelectorAll('[data-view]')) {
    button.addEventListener('click', () => {
      setSpin(false);
      setView(button.dataset.view);
    });
  }
  get('#spin').addEventListener('click', () => {
    if (!spin) setView('free');
    setSpin(!spin);
  });
  get('#camera-reset').addEventListener('click', () => {
    setSpin(false);
    setView('front45', true);
  });
  get('#reset').addEventListener('click', () => {
    Object.assign(state, defaults);
    motion.forEach((_, name) => setPart(name, false));
    syncParts();
    for (const name of Object.keys(lampState)) lampState[name] = true;
    updateLamps();
    announce('설정을 초기화했습니다.');
    quality.value = 'balanced';
    get('#png-size').value = 'view';
    updateQuality();
    setSpin(false);
    axis.visible = dimensions.visible = false;
    get('#axis').setAttribute('aria-pressed', 'false');
    get('#dimensions').setAttribute('aria-pressed', 'false');
    setView('front45', true);
    apply();
  });

  get('#save-png').addEventListener('click', () => {
    const hd = get('#png-size').value === 'hd';
    try {
      const originalWidth = canvas.width;
      const originalHeight = canvas.height;
      const output = document.createElement('canvas');
      output.width = hd ? 1920 : originalWidth;
      output.height = hd ? 1080 : originalHeight;
      const ctx = output.getContext('2d');
      const radius = Math.hypot(output.width, output.height) * .61;
      const background = ctx.createRadialGradient(output.width * .48, output.height * .62, 0,
        output.width * .48, output.height * .62, radius);
      background.addColorStop(0, '#4b4c4d');
      background.addColorStop(.58, '#292a2c');
      background.addColorStop(1, '#1d1e20');
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, output.width, output.height);
      const scale = Math.min(output.width / originalWidth, output.height / originalHeight);
      const width = Math.round(originalWidth * scale);
      const height = Math.round(originalHeight * scale);
      try {
        if (hd) {
          renderer.setPixelRatio(1);
          renderer.setSize(width, height, false);
        }
        renderer.render(scene, camera);
        ctx.drawImage(canvas, (output.width - width) / 2, (output.height - height) / 2, width, height);
      } finally {
        if (hd) {
          updateQuality(false);
          renderer.render(scene, camera);
        }
      }
      output.toBlob(blob => {
        if (!blob) {
          announce('PNG를 저장할 수 없습니다.');
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = hd ? 'Genesis-G80-Showroom-FHD.png' : 'Genesis-G80-Showroom.png';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        announce('3D 장면을 PNG로 저장했습니다.');
      }, 'image/png');
    } catch {
      announce('PNG를 저장할 수 없습니다.');
    }
  });


  new ResizeObserver(resize).observe(host);
  setView('front45', true);
  apply();
  syncParts();
  updateLamps();
  controlsToEnable.forEach(element => { element.disabled = false; });
  updateQuality();
  veil.hidden = true;
  host.setAttribute('aria-busy', 'false');
  showGuide();
  let frames = 0;
  let interval = performance.now();
  let previousFrame = interval;
  renderer.setAnimationLoop(now => {

    const dt = Math.min(.06, Math.max(0, (now - previousFrame) / 1000));
    previousFrame = now;
    for (const [name, part] of motion) {
      if (part.goal !== part.angle) {
        part.angle = THREE.MathUtils.damp(part.angle, part.goal, 8.5, dt);
        if (Math.abs(part.angle - part.goal) < .002) part.angle = part.goal;
        part.node.quaternion.copy(part.zero).multiply(quaternion.setFromAxisAngle(part.vector, part.angle));
      }
      if (part.angle === part.goal) {
        const phase = part.goal ? 'open' : 'closed';
        if (host.dataset[name] !== phase) {
          host.dataset[name] = phase;
          syncParts();
        }
      }
    }

    if (transition) {
      const t = Math.min(1, (now - transition.start) / 460);
      const smooth = t * t * (3 - 2 * t);
      const a = new THREE.Spherical().setFromVector3(transition.from.clone().sub(target));
      const b = new THREE.Spherical().setFromVector3(transition.to.clone().sub(target));
      const thetaDelta = THREE.MathUtils.euclideanModulo(b.theta - a.theta + Math.PI, 2 * Math.PI) - Math.PI;
      camera.position.setFromSphericalCoords(
        THREE.MathUtils.lerp(a.radius, b.radius, smooth),
        THREE.MathUtils.lerp(a.phi, b.phi, smooth),
        a.theta + thetaDelta * smooth,
      ).add(target);
      if (t === 1) transition = null;
    }
    orbit.update();
    renderer.render(scene, camera);
    frames++;
    if (now - interval >= 1000) {
      get('#fps').textContent = Math.round(frames * 1000 / (now - interval)) + ' FPS';
      interval = now;
      frames = 0;
    }
  });
}

