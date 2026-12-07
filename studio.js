import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const host = document.querySelector('#scene');
const error = document.querySelector('#error');
try {
  start();
} catch (cause) {
  console.error(cause);
  error.textContent = '3D 화면을 열 수 없습니다. WebGL을 지원하는 브라우저에서 다시 열어 주세요.';
  error.hidden = false;
}

function start() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  host.append(renderer.domElement);
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', 'G80 3D 모델. 방향키로 회전합니다.');
  const scene = new THREE.Scene();
  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room, 0.08).texture;
  room.dispose();
  pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 80);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1.02, 0);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.minDistance = 4.5;
  controls.maxDistance = 13.5;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.autoRotateSpeed = 1.25;
  controls.listenToKeyEvents(renderer.domElement);
  controls.keyRotateSpeed = 1;
  for (const [code, delta] of Object.entries({ArrowLeft: -0.12, ArrowRight: 0.12})) {
    renderer.domElement.addEventListener('keydown', event => {
      if (event.code !== code) return;
      event.preventDefault();
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), delta);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    });
  }
  const light = new THREE.DirectionalLight(0xfff3e6, 2.5);
  light.position.set(-4, 8, 5);
  scene.add(light, new THREE.HemisphereLight(0xe5eeff, 0x343238, 1.1));

  const car = new THREE.Group();
  scene.add(car);
  const surface = (color, metalness = 0, roughness = 0.35) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness });
  const paint = new THREE.MeshPhysicalMaterial({
    color: 0x69665b, metalness: 0.69, roughness: 0.28, clearcoat: 0.75, clearcoatRoughness: 0.14, envMapIntensity: 0.78,
  });
  const glass = new THREE.MeshPhysicalMaterial({color:0x18242a, metalness:.25, roughness:.21, clearcoat:.8, clearcoatRoughness:.17});
  const chrome = surface(0xa7a29a, 0.82, 0.22);
  const dark = surface(0x101214, 0.23, 0.42);
  const seam = surface(0x262727, 0.2, 0.5);
  const white = new THREE.MeshStandardMaterial({color: 0xfff7df, emissive: 0xffffff, emissiveIntensity: 1.2});
  const red = new THREE.MeshStandardMaterial({color: 0xff3038, emissive: 0xd80010, emissiveIntensity: 1.1});

  function mesh(geometry, material, parent = car) {
    const object = new THREE.Mesh(geometry, material);
    parent.add(object);
    return object;
  }
  function panel(points, material) {
    const geometry = new THREE.BufferGeometry().setFromPoints(points.map(p => new THREE.Vector3(...p)));
    geometry.setIndex(points.slice(2).flatMap((_, i) => [0, i + 1, i + 2]));
    geometry.computeVertexNormals();
    material.side = THREE.DoubleSide;
    return mesh(geometry, material);
  }
  function line(points, radius, material) {
    const vectors = points.map(p => new THREE.Vector3(...p));
    if (points.length === 2) vectors.splice(1, 0, vectors[0].clone().lerp(vectors[1], 0.5));
    return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(vectors), 20, radius, 6, false), material);
  }
  function oval(x, y, z, sx, sy, sz, material) {
    const object = mesh(new THREE.SphereGeometry(1, 24, 12), material);
    object.position.set(x, y, z);
    object.scale.set(sx, sy, sz);
  }
  function loft(rows, material) {
    const geometry = new THREE.BufferGeometry();
    const points = [];
    const indices = [];
    const steps = 96;
    rows.forEach(([x, width, bottom, top], row) => {
      for (let step = 0; step <= steps; step++) {
        const angle = step / steps * Math.PI * 2;
        const round = (v, exponent) => Math.sign(v) * Math.pow(Math.abs(v), exponent);
        const z = width * round(Math.cos(angle), .48);
        let y = (top + bottom) / 2 + (top - bottom) / 2 * round(Math.sin(angle), .58);
        if (Math.sin(angle) < 0 && Math.abs(z) > 0.70) {
          for (const center of [-1.60, 1.61]) {
            const distance = Math.abs(x - center);
            if (distance < 0.49) y = Math.max(y, 0.43 + Math.sqrt(0.49 ** 2 - distance ** 2));
          }
        }
        points.push(x, y, z);
        if (row && step) {
          const d = row * (steps + 1) + step;
          const a = d - steps - 2;
          indices.push(a, d - 1, d, a, d, a + 1);
        }
      }
    });
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return mesh(geometry, material);
  }

  const profile = [
    [-2.62,.01,.59,.97],[-2.60,.52,.45,1.04],[-2.56,.79,.39,1.105],[-2.43,.94,.36,1.15],
    [-2.17,1.04,.35,1.23],[-1.60,1.06,.34,1.30],[-1.12,1.04,.34,1.32],
    [-.55,1.02,.34,1.32],[.55,1.01,.34,1.32],[1.12,1.03,.35,1.33],
    [1.61,1.06,.35,1.33],[2.08,1.04,.36,1.30],[2.38,1.0,.42,1.24],
    [2.54,.87,.47,1.16],[2.60,.59,.55,1.06],[2.62,.01,.68,.90],
  ];
  // Interpolate with tangents measured in vehicle coordinates.
  function smoothProfile(profile, spacing) {
    const points = [];
    profile.slice(0,-1).forEach((row,i) => {
      const next = profile[i+1];
      const before = profile[Math.max(i-1,0)];
      const after = profile[Math.min(i+2,profile.length-1)];
      const length = next[0]-row[0];
      const count = Math.ceil(length/spacing);
      for(let j=0;j<count;j++){
        const t=j/count, t2=t*t, t3=t*t2;
        points.push(row.map((value,k)=>{
          if(k===0) return value+t*length;
          const slope=(next[k]-before[k])/(next[0]-before[0]);
          const nextSlope=(after[k]-value)/(after[0]-row[0]);
          return (2*t3-3*t2+1)*value+(t3-2*t2+t)*length*slope
            +(-2*t3+3*t2)*next[k]+(t3-t2)*length*nextSlope;
        }));
      }
    });
    return [...points,profile.at(-1)];
  }
  const body = loft(smoothProfile(profile,.026), paint);
  body.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  function onFlank(x,y,side,offset=.007){
    ray.set(new THREE.Vector3(x,y,2*side),new THREE.Vector3(0,0,-side));
    const hit=ray.intersectObject(body)[0];
    return [x,y,(hit?hit.point.z:side)+(offset*side)];
  }
  function onNose(y,z,offset=.007){
    ray.set(new THREE.Vector3(-4,y,z),new THREE.Vector3(1,0,0));
    const hit=ray.intersectObject(body)[0];
    return [(hit?hit.point.x:-2.56)-offset,y,z];
  }

  function gridSurface(rows, columns, point, material){
    const positions=[], indices=[];
    for(let row=0;row<=rows;row++) for(let col=0;col<=columns;col++){
      positions.push(...point(row/rows,col/columns));
      if(row&&col){
        const d=row*(columns+1)+col;
        const a=d-columns-2;
        indices.push(a,d-1,d,a,d,a+1);
      }
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    material.side=THREE.DoubleSide;
    return mesh(geometry,material);
  }
  const roof=smoothProfile([[-.63,.67,1.70],[-.37,.705,1.77],[.36,.703,1.79],[.70,.66,1.745],[.96,.597,1.654]],.045);
  const roofPoint=([x,w,y],across)=>[x,y-.052*across**2,w*across];
  gridSurface(roof.length-1,24,(u,v)=>roofPoint(roof[Math.round(u*(roof.length-1))],1-2*v),paint);
  function windscreen(row,x,width,height,bulge){
    gridSurface(12,32,(u,v)=>{
      const across=2*v-1;
      const upper=roofPoint(row,across);
      const bow=Math.sin(u*Math.PI)*bulge*(1-across**2);
      return [THREE.MathUtils.lerp(x,upper[0],u)+bow,
        THREE.MathUtils.lerp(height+.026*(1-across**2),upper[1]+.003,u),
        THREE.MathUtils.lerp(width*across,upper[2],u)];
    },glass);
  }
  windscreen(roof[0],-1.26,.82,1.291,-.049);
  windscreen(roof.at(-1),1.70,.77,1.303,.047);

  for(const side of [-1,1]){
    const p = (x,y,z) => [x,y,z*side];
    const belt = [p(-1.26,1.291,.82),p(.28,1.31,.885),p(1.70,1.303,.77)];
    const edge = roof.map(([x,w,y]) => p(x,y-.052,w));
    for (let i=0;i<edge.length-1;i++) {
      const base = point => p(point[0],1.31,THREE.MathUtils.lerp(.87,.80,Math.max(0,point[0])/1.64));
      panel([base(edge[i]),base(edge[i+1]),edge[i+1],edge[i]],glass);
    }
    panel([belt[0],p(edge[0][0],1.31,.87),edge[0]],glass);
    panel([p(edge.at(-1)[0],1.31,.83),belt.at(-1),edge.at(-1)],glass);
    line([belt[0],...edge,belt.at(-1)],.025,paint);
    line(belt,.016,chrome);
    line([p(.20,1.32,.867),p(.17,1.735,.706)],.026,dark);
    line([p(-1.18,1.25,.91),p(.15,1.24,.94),p(1.62,1.26,.93)],.010,paint);
    for (const x of [-1.08,.21,1.34]) line(Array.from({length:14},(_,i)=>onFlank(x+.055*(i/13)**2,1.245-.70*i/13,side,.002)),.0035,seam);
    for (const x of [-.31,.86]) line([onFlank(x,1.168,side,.014),onFlank(x+.155,1.168,side,.014)],.012,chrome);
    line([p(-1.09,.47,1.00),p(0,.43,1.02),p(1.15,.47,1.01)],.014,chrome);
    oval(-.96,1.29,.98*side,.12,.026,.10,dark);
    oval(-.99,1.34,1.075*side,.17,.071,.115,paint);
    for(const shift of [0,.068]){
      const headlamp=[
        onNose(1.005-shift,.589*side,.018),
        onNose(1.025-shift,.704*side,.018),
        onNose(1.048-shift,.801*side,.018),
        onFlank(-2.42,1.073-shift,side,.015),
        onFlank(-2.24,1.100-shift,side,.015),
        onFlank(-2.08,1.116-shift,side,.015),
      ];
      line(headlamp,.022,dark);
      line(headlamp.map(([x,y,z])=>[x-.012,y+.001,z+.014*side]),.010,white);
      const tailLamp=[
        p(2.604,1.047-shift,.56),p(2.574,1.072-shift,.77),
        p(2.472,1.108-shift,.92),p(2.282,1.143-shift,1.015),
      ];
      line(tailLamp,.026,dark);
      line(tailLamp.map(([x,y,z])=>[x+.017,y,z+.008*side]),.011,red);
    }
    const intake=Array.from({length:12},(_,i)=>onNose(.515+.022*i/11,side*(.30+.502*i/11),.017));
    line(intake,.035,dark);
    line(intake.map(([x,y,z])=>[x-.006,y-.024,z]),.008,chrome);
    line([p(2.48,.58,.65),p(2.46,.56,.77),p(2.40,.56,.89)],.023,chrome);
  }

  const grilleWidth=y=> y<.83 ? .28+(.577-.28)*(y-.49)/.34 : .577-.051*(y-.83)/.20;
  const grillePoint=(y,z,offset=.030)=>onNose(y,z,offset);
  gridSurface(24,40,(u,v)=>{
    const y=.49+.54*u;
    return grillePoint(y,(2*v-1)*grilleWidth(y));
  },dark);
  for(const side of [-1,1]){
    const rim=Array.from({length:24},(_,i)=>{
      const y=.49+.54*i/23;
      return grillePoint(y,side*grilleWidth(y),.041);
    });
    line(rim,.013,chrome);
  }
  for(const y of [.49,1.03]){
    line(Array.from({length:24},(_,i)=>grillePoint(y,grilleWidth(y)*(2*i/23-1),.041)),.013,chrome);
  }
  for(let row=0;row<10;row++){
    const y=.515+row*.052;
    for(let col=-10;col<=10;col++){
      const z=(col+(row%2)*.5)*.054;
      if(Math.abs(z)+.03>grilleWidth(y-.019)) continue;
      line([grillePoint(y,z-.023,.039),grillePoint(y+.018,z,.039),grillePoint(y,z+.023,.039),
        grillePoint(y-.018,z,.039),grillePoint(y,z-.023,.039)],.0029,chrome);
    }
  }
  line([[-2.51,1.112,-.108],[-2.54,1.091,0],[-2.51,1.112,.108]],.008,chrome);

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 128;
  const context = shadowCanvas.getContext('2d');
  const gradient = context.createRadialGradient(64,64,8,64,64,64);
  gradient.addColorStop(0,'rgba(0,0,0,.92)');
  gradient.addColorStop(.53,'rgba(0,0,0,.65)');
  gradient.addColorStop(1,'rgba(0,0,0,0)');
  context.fillStyle=gradient;
  context.fillRect(0,0,128,128);
  const shadow = mesh(new THREE.PlaneGeometry(7.4,3.8),new THREE.MeshBasicMaterial({
    map:new THREE.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false,
  }),scene);
  shadow.rotation.x=-Math.PI/2;
  shadow.position.y=.014;

  const tireMat = surface(0x151516,0,.86);
  const treadMat = surface(0x080809,0,.94);
  const wheelMat = surface(0xb7b2a8,.77,.23);
  const rotorMat = surface(0x565455,.65,.45);
  const caliperMat = surface(0x755d4b,.5,.36);
  const wheels = new THREE.Group();
  car.add(wheels);
  const defaults = {paint:0,wheel:0,tire:0,size:19};
  const state = {...defaults};
  function rebuildWheels(){
    wheels.traverse(object => { if(object.isMesh) object.geometry.dispose(); });
    wheels.clear();
    const radius=[.425,.433,.446][state.tire];
    const rim=.304+(state.size-19)*.016;
    const width=[.238,.252,.278][state.tire];
    for(const x of [-1.60,1.61]) for(const side of [-1,1]){
      const wheel = new THREE.Group();
      wheels.add(wheel);
      wheel.position.set(x,radius+.015,.93*side);
      wheel.rotation.y=side===1?0:Math.PI;
      const shape=[
        [rim,-width/2],[radius-.043,-width/2],[radius-.013,-width*.42],
        [radius,-width*.25],[radius,width*.25],[radius-.013,width*.42],
        [radius-.043,width/2],[rim,width/2],[rim,-width/2],
      ].map(pair=>new THREE.Vector2(...pair));
      mesh(new THREE.LatheGeometry(shape,64),tireMat,wheel).rotation.x=Math.PI/2;
      const cylinder=(r,depth,z,material)=>{
        const object=mesh(new THREE.CylinderGeometry(r,r,depth,48),material,wheel);
        object.rotation.x=Math.PI/2;
        object.position.z=z;
        return object;
      };
      const face=width/2+.009;
      cylinder(rim-.026,.10,face-.09,dark);
      cylinder(rim*.79,.018,face-.047,rotorMat);
      const caliper=mesh(new THREE.BoxGeometry(.087,.145,.036),caliperMat,wheel);
      caliper.position.set(-rim*.64,.058,face-.031);
      mesh(new THREE.TorusGeometry(rim-.01,.016,10,64),wheelMat,wheel).position.z=face;
      for(const offset of state.tire===2?[-.072,-.028,.028,.072]:[-.055,0,.055]){
        mesh(new THREE.TorusGeometry(radius-.003,.004,6,64),treadMat,wheel).position.z=offset;
      }
      const count=[10,5,15][state.wheel];
      wheelMat.color.setHex([0xb7b2a8,0x606263,0xd0c6b6][state.wheel]);
      for(let i=0;i<count;i++){
        const a=i/count*Math.PI*2;
        const length=rim-.060;
        const spoke=mesh(new THREE.BoxGeometry(length,[.027,.062,.019][state.wheel],.022),wheelMat,wheel);
        const center=.047+length/2;
        spoke.position.set(Math.cos(a)*center,Math.sin(a)*center,face);
        spoke.rotation.z=a+.13;
      }
      cylinder(.072,.032,face,wheelMat);
      cylinder(.043,.034,face+.002,dark);
    }
  }

  const palette = [
    ['마칼루 그레이',0x69665b,'#777469'],['우유니 화이트',0xdfded8,'#e8e5dd'],
    ['비크 블랙',0x202125,'#252629'],['한라산 그린',0x29423a,'#466458'],
    ['캐번디시 레드',0x70262c,'#873640'],['태즈먼 블루',0x294562,'#426486'],
  ];
  function options(element, key, labels) {
    const buttons = labels.map((label,i)=>{
      const button=document.createElement('button');
      button.className=key==='paint'?'swatch':'option';
      if(key==='paint'){
        button.style.setProperty('--paint',palette[i][2]);
        button.setAttribute('aria-label',label);
        button.title=label;
      } else {
        button.textContent=label;
      }
      button.addEventListener('click',()=>{state[key]=i;apply(key);});
      element.append(button);
      return button;
    });
    return () => buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(state[key]===i)));
  }
  const sync = [
    options(document.querySelector('#paints'),'paint',palette.map(item=>item[0])),
    options(document.querySelector('#wheels'),'wheel',['멀티 스포크','5 스포크','터빈']),
    options(document.querySelector('#tires'),'tire',['컴포트','스포츠','올시즌']),
  ];
  const size=document.querySelector('#size');
  const spin=document.querySelector('#spin');
  function apply(key){
    paint.color.setHex(palette[state.paint][1]);
    document.querySelector('#paint-name').textContent=palette[state.paint][0];
    size.value=state.size;
    document.querySelector('#size-label').textContent=state.size+'″';
    sync.forEach(update=>update());
    if(key!=='paint') rebuildWheels();
  }
  const views={front:[-7.3,2.60,6.25],side:[0,2.1,9.8],rear:[7.6,3,5.7]};
  const viewButtons=[...document.querySelectorAll('[data-view]')];
  function setView(view){
    camera.position.set(...views[view]);
    controls.update();
  }
  viewButtons.forEach(button=>button.addEventListener('click',()=>setView(button.dataset.view)));
  function setSpin(enabled){
    controls.autoRotate=enabled;
    spin.setAttribute('aria-pressed',String(enabled));
  }
  spin.addEventListener('click',()=>setSpin(!controls.autoRotate));
  size.addEventListener('input',()=>{state.size=Number(size.value);apply('size');});
  document.querySelector('#reset').addEventListener('click',()=>{
    Object.assign(state,defaults);
    apply();
    setSpin(false);
    setView('front');
  });
  function resize(){
    const {clientWidth:width,clientHeight:height}=host;
    if(!width||!height) return;
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    camera.fov=THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(16))/Math.min(1,camera.aspect)));
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(host);
  resize();
  setView('front');
  apply();
  renderer.setAnimationLoop(()=>{
    controls.update();
    renderer.render(scene,camera);
  });
}
