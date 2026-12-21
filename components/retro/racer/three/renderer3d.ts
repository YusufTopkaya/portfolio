/**
 * Twingo Racer 3D — a real WebGL view of the SAME simulation.
 *
 * The pseudo-3D engine (engine.ts) stays the single source of truth: it
 * runs physics, fuel, pickups, crashes, bots and the P2P race exactly as
 * in the retro build. This module only DRAWS that state with three.js:
 *
 * - the endless track's per-segment `curve` (a pseudo-3D lateral second
 *   derivative) is integrated into a real heading, so the road actually
 *   turns in world space; hills use the segments' own world.y;
 * - everything is placed camera-relative (the run can be millions of
 *   world units long — float32 would wobble);
 * - roadside props / cans / the cat keep their original pixel-art
 *   canvases as camera-facing billboards; the cars are low-poly Twingos.
 *
 * The engine still paints the HUD (cluster, hearts, banners) on its own
 * transparent 2D canvas layered on top (render(ctx, { hudOnly: true })).
 *
 * This file is the ONLY importer of `three`: it is loaded with a dynamic
 * import when a 3D run boots, so the library never ships to visitors who
 * don't press START on the 3D build.
 */

import * as THREE from "three";
import {
  type CarFrame,
  type CatFrames,
  ENGINE_CONSTANTS,
  type RacerEngine,
  type World3DView,
} from "../engine";

const {
  SEGMENT_LENGTH: SL,
  ROAD_WIDTH: RW,
  PLAYER_Z,
  MAX_SPEED,
  CAMERA_HEIGHT,
} = ENGINE_CONSTANTS;

const AHEAD = 230; // segments drawn ahead of the camera
const BEHIND = 14; // segments kept behind (the chase cam sits back)
const LANES = 3;
const RUMBLE_W = RW / 6;
const LANE_W = RW / 32;
const VERGE_W = RW * 3; // striped grass band
const LAND_W = RW * 14; // plain outer land (no stripes — folds stay invisible)
const SPRITE_K = 4.2; // engine's roadside sprite world factor
const CAN_K = 8; // engine's gas can world factor
const CAT_SCALE = 2.25;
const CL_CAP = 8192; // centerline ring (absolute segment → x/z/heading)
const MAX_BILLBOARDS = 700;

export type Camera3DMode = "chase" | "hood";

export interface Renderer3D {
  render(engine: RacerEngine): void;
  toggleCamera(): Camera3DMode;
  readonly cameraMode: Camera3DMode;
  dispose(): void;
}

export interface Renderer3DAssets {
  gasCan: CarFrame;
  gasCanGolden?: CarFrame;
  cat?: CatFrames | null;
}

/** throws when WebGL is unavailable — the caller falls back to retro */
export function createRenderer3D(
  canvas: HTMLCanvasElement,
  assets: Renderer3DAssets,
): Renderer3D {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const fog = new THREE.Fog(0xf7b32b, SL * 60, SL * AHEAD * 0.97);
  scene.fog = fog;
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 20, 400000);
  let camMode: Camera3DMode = "chase";

  /* ── lights: unlit road/billboards, lit cars ── */
  const hemi = new THREE.HemisphereLight(0xfff1d6, 0x3a4a30, 1.6);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xffe2b0, 2.2);
  scene.add(sunLight);
  scene.add(sunLight.target);

  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  /* ── sky dome, stars, sun, mountains: all ride with the camera ── */
  const skyGroup = new THREE.Group();
  scene.add(skyGroup);
  const skyGeo = track(new THREE.SphereGeometry(250000, 32, 16));
  const skyCols = new Float32Array(skyGeo.attributes.position.count * 3);
  skyGeo.setAttribute("color", new THREE.BufferAttribute(skyCols, 3));
  const skyMat = track(
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    }),
  );
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.renderOrder = -10;
  skyGroup.add(sky);
  let skyKey = "";

  const starGeo = track(new THREE.BufferGeometry());
  {
    const n = 500;
    const pts = new Float32Array(n * 3);
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < n; i++) {
      const az = rnd() * Math.PI * 2;
      const el = 0.08 + rnd() * 1.4;
      const r = 230000;
      pts[i * 3] = Math.cos(el) * Math.cos(az) * r;
      pts[i * 3 + 1] = Math.sin(el) * r;
      pts[i * 3 + 2] = Math.cos(el) * Math.sin(az) * r;
    }
    starGeo.setAttribute("position", new THREE.BufferAttribute(pts, 3));
  }
  const starMat = track(
    new THREE.PointsMaterial({
      color: 0xffffff,
      size: 2,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    }),
  );
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -9;
  skyGroup.add(stars);

  const sunMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffd34a,
      fog: false,
      depthWrite: false,
    }),
  );
  const sun = new THREE.Mesh(
    track(new THREE.CircleGeometry(11000, 40)),
    sunMat,
  );
  sun.renderOrder = -8;
  skyGroup.add(sun);

  const makeMountains = (
    radius: number,
    base: number,
    peak: number,
    color: number,
    seed: number,
  ) => {
    const n = 160;
    const pos: number[] = [];
    let s = seed;
    const rnd = () => {
      s = (s * 48271) % 2147483647;
      return s / 2147483647;
    };
    const heights: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = i / n;
      heights.push(
        base +
          peak *
            (0.45 +
              0.3 * Math.sin(a * Math.PI * 2 * 3 + seed) +
              0.18 * Math.sin(a * Math.PI * 2 * 11 + seed * 2) +
              0.12 * rnd()),
      );
    }
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      const h0 = heights[i];
      const h1 = heights[(i + 1) % n];
      const x0 = Math.cos(a0) * radius;
      const z0 = Math.sin(a0) * radius;
      const x1 = Math.cos(a1) * radius;
      const z1 = Math.sin(a1) * radius;
      pos.push(x0, -20000, z0, x1, -20000, z1, x1, h1, z1);
      pos.push(x0, -20000, z0, x1, h1, z1, x0, h0, z0);
    }
    const g = track(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    const m = track(
      new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        fog: false,
        depthWrite: false,
      }),
    );
    const mesh = new THREE.Mesh(g, m);
    skyGroup.add(mesh);
    return { mesh, mat: m, base: new THREE.Color(color) };
  };
  const farHills = makeMountains(170000, 2000, 26000, 0x4a2c50, 9);
  farHills.mesh.renderOrder = -7;
  const nearHills = makeMountains(140000, 0, 15000, 0x33203c, 14);
  nearHills.mesh.renderOrder = -6;

  /* ── road: one dynamic vertex-coloured mesh rebuilt each frame ── */
  const MAX_QUADS = (AHEAD + BEHIND + 2) * 12;
  const roadPos = new Float32Array(MAX_QUADS * 6 * 3);
  const roadCol = new Float32Array(MAX_QUADS * 6 * 3);
  const roadGeo = track(new THREE.BufferGeometry());
  const roadPosAttr = new THREE.BufferAttribute(roadPos, 3);
  roadPosAttr.setUsage(THREE.DynamicDrawUsage);
  const roadColAttr = new THREE.BufferAttribute(roadCol, 3);
  roadColAttr.setUsage(THREE.DynamicDrawUsage);
  roadGeo.setAttribute("position", roadPosAttr);
  roadGeo.setAttribute("color", roadColAttr);
  const roadMat = track(
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  );
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.frustumCulled = false;
  scene.add(road);

  const colorCache = new Map<string, THREE.Color>();
  const col = (css: string) => {
    let c = colorCache.get(css);
    if (!c) {
      c = new THREE.Color(css);
      colorCache.set(css, c);
    }
    return c;
  };
  const LAND = new THREE.Color("#2f6e2c");

  /* ── billboards (roadside props, cans) as instanced quads ── */
  const texCache = new WeakMap<CanvasImageSource, THREE.Texture>();
  const texOf = (img: CanvasImageSource) => {
    let t = texCache.get(img);
    if (!t) {
      t = track(new THREE.CanvasTexture(img as HTMLCanvasElement));
      t.colorSpace = THREE.SRGBColorSpace;
      t.magFilter = THREE.NearestFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      texCache.set(img, t);
    }
    return t;
  };
  const quadGeo = track(new THREE.PlaneGeometry(1, 1));
  quadGeo.translate(0, 0.5, 0);

  interface Board {
    mesh: THREE.InstancedMesh;
    mat: THREE.MeshBasicMaterial;
    n: number;
  }
  const makeBoard = (img: CanvasImageSource, max: number): Board => {
    const mat = track(
      new THREE.MeshBasicMaterial({
        map: texOf(img),
        alphaTest: 0.5,
        side: THREE.DoubleSide,
      }),
    );
    const mesh = new THREE.InstancedMesh(quadGeo, mat, max);
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    disposables.push({ dispose: () => mesh.dispose() });
    return { mesh, mat, n: 0 };
  };
  let propBoards: Board[] = [];
  let propSource: unknown = null;
  const canBoard = makeBoard(assets.gasCan.image, 64);
  const goldBoard = makeBoard((assets.gasCanGolden ?? assets.gasCan).image, 32);

  const haloMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffd75e,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const haloGeo = track(new THREE.RingGeometry(0.56, 0.68, 32));
  const halos = new THREE.InstancedMesh(haloGeo, haloMat, 96);
  halos.frustumCulled = false;
  halos.count = 0;
  halos.instanceColor = new THREE.InstancedBufferAttribute(
    new Float32Array(96 * 3),
    3,
  );
  scene.add(halos);

  const holeGeo = track(new THREE.CircleGeometry(1, 24));
  holeGeo.rotateX(-Math.PI / 2);
  const holeMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x0a0a0c,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const holes = new THREE.InstancedMesh(holeGeo, holeMat, 64);
  holes.frustumCulled = false;
  holes.count = 0;
  scene.add(holes);
  const rimMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x3c3a36,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const rims = new THREE.InstancedMesh(holeGeo, rimMat, 64);
  rims.frustumCulled = false;
  rims.count = 0;
  scene.add(rims);

  /* cat: a few single billboards whose texture flips per walk frame */
  const catMeshes: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] =
    [];
  const catMesh = (i: number) => {
    let m = catMeshes[i];
    if (!m) {
      const mat = track(
        new THREE.MeshBasicMaterial({ alphaTest: 0.5, side: THREE.DoubleSide }),
      );
      m = new THREE.Mesh(quadGeo as THREE.PlaneGeometry, mat);
      m.frustumCulled = false;
      scene.add(m);
      catMeshes[i] = m;
    }
    return m;
  };

  /* ── cars ── */
  const player = makeTwingo(0xf08a1c, track);
  scene.add(player.group);
  interface RemoteCar {
    car: TwingoModel;
    tag: THREE.Sprite;
    name: string;
    ghost: boolean | null;
    dead: boolean | null;
  }
  const remoteCars = new Map<string, RemoteCar>();
  const REMOTE_COLORS = [0x2f7fd8, 0xd8342f, 0x3fae49, 0xf2d43a, 0xe8e8ee];
  const hashId = (id: string) => {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
    return Math.abs(h);
  };
  const makeTag = (name: string) => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 64;
    const g = c.getContext("2d");
    if (g) {
      g.fillStyle = "rgba(0,0,0,0.6)";
      g.fillRect(0, 8, 256, 48);
      g.font = "bold 34px monospace";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = "#d7ff9e";
      g.fillText(name.slice(0, 10) || "?", 128, 33);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      depthTest: false,
      transparent: true,
      fog: false,
    });
    const s = new THREE.Sprite(mat);
    s.scale.set(1100, 275, 1);
    s.renderOrder = 5;
    return s;
  };
  const dropTag = (tag: THREE.Sprite) => {
    tag.material.map?.dispose();
    tag.material.dispose();
  };

  /* ── centerline: curve → heading integration, per absolute segment ── */
  const clX = new Float64Array(CL_CAP);
  const clZ = new Float64Array(CL_CAP);
  const clH = new Float64Array(CL_CAP);
  let clFrom = -1;
  let clTo = -1;
  const resetCenterline = (w: World3DView, start: number) => {
    let s = Math.max(0, start);
    // the ring may not reach back that far — walk forward to a live slot
    for (let k = 0; k < 400; k++) {
      if (w.segments[w.ringSlot(s)]?.index === s) break;
      s++;
    }
    clFrom = s;
    clTo = s;
    const k = s % CL_CAP;
    clX[k] = 0;
    clZ[k] = 0;
    clH[k] = 0;
  };
  const extendCenterline = (w: World3DView, upTo: number) => {
    while (clTo < upTo) {
      const seg = w.segments[w.ringSlot(clTo)];
      if (!seg || seg.index !== clTo) break;
      const k = clTo % CL_CAP;
      const h = clH[k];
      const k2 = (clTo + 1) % CL_CAP;
      clX[k2] = clX[k] + Math.sin(h) * SL;
      clZ[k2] = clZ[k] - Math.cos(h) * SL;
      // the pseudo-3D road shifts sideways by dx += curve per segment —
      // a heading change of curve/SL radians in a real world
      clH[k2] = h + (seg.curve * w.curveGain) / SL;
      clTo++;
      if (clTo - clFrom >= CL_CAP - 1) clFrom = clTo - CL_CAP + 2;
    }
  };

  // scratch sample (no per-call allocation)
  const S = { x: 0, y: 0, z: 0, h: 0 };
  const sampleAt = (w: World3DView, s: number) => {
    const i = Math.min(Math.max(Math.floor(s), clFrom), clTo - 1);
    const t = Math.min(Math.max(s - i, 0), 1);
    const k = i % CL_CAP;
    const h = clH[k];
    S.x = clX[k] + Math.sin(h) * SL * t;
    S.z = clZ[k] - Math.cos(h) * SL * t;
    S.h = h + (clH[(i + 1) % CL_CAP] - h) * t;
    const seg = w.segments[w.ringSlot(i)];
    S.y =
      seg && seg.index === i
        ? (seg.p1.world.y + (seg.p2.world.y - seg.p1.world.y) * t) * w.hillGain
        : 0;
    return S;
  };

  /* ── frame state ── */
  let lastTime = -1;
  let camYaw = 0;
  let camYawInit = false;
  let cssW = 0;
  let cssH = 0;
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const tmpV = new THREE.Vector3();
  const tmpS = new THREE.Vector3();
  const tmpC = new THREE.Color();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const dimColor = new THREE.Color();

  const placeBoard = (
    b: Board,
    x: number,
    y: number,
    z: number,
    yaw: number,
    w: number,
    h: number,
  ) => {
    if (b.n >= b.mesh.instanceMatrix.count) return;
    tmpQ.setFromAxisAngle(yAxis, yaw);
    tmpV.set(x, y, z);
    tmpS.set(w, h, 1);
    tmpM.compose(tmpV, tmpQ, tmpS);
    b.mesh.setMatrixAt(b.n++, tmpM);
  };

  function render(engine: RacerEngine) {
    const w = engine.world3d();
    const st = engine.state;
    const dt =
      lastTime < 0 ? 1 / 60 : Math.min(0.1, Math.max(0, st.time - lastTime));
    lastTime = st.time;

    // canvas size follows the HUD canvas it sits under
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (cw > 0 && ch > 0 && (cw !== cssW || ch !== cssH)) {
      cssW = cw;
      cssH = ch;
      renderer.setSize(cw, ch, false);
    }
    const aspect = cssW > 0 && cssH > 0 ? cssW / cssH : 16 / 9;

    // props set (engine passes its roadside list once) → one board each
    if (propSource !== w.roadside) {
      for (const b of propBoards) scene.remove(b.mesh);
      propBoards = w.roadside.map((r) => makeBoard(r.image, MAX_BILLBOARDS));
      propSource = w.roadside;
    }

    /* centerline window */
    const camSeg = Math.floor(st.position / SL);
    const from = camSeg - BEHIND;
    const to = camSeg + AHEAD + 2;
    if (clFrom < 0 || from < clFrom || camSeg > clTo) resetCenterline(w, from);
    extendCenterline(w, to);
    const first = Math.max(from, clFrom);
    const last = Math.min(to, clTo - 1);

    // camera-relative origin: the camera's own road point
    const o = sampleAt(w, st.position / SL);
    const ox = o.x;
    const oz = o.z;
    const oy = o.y; // S is a shared scratch — copy before the next sample

    /* day / night */
    const night = w.night;
    const dim = 1 - 0.55 * night;
    dimColor.setRGB(
      dim * (1 + 0.1 * w.sunset),
      dim * (1 - 0.02 * w.sunset),
      dim * (1 - 0.08 * w.sunset) + 0.06 * night,
    );
    roadMat.color.copy(dimColor);
    for (const b of propBoards) b.mat.color.copy(dimColor);
    canBoard.mat.color.setScalar(Math.max(0.8, dim));
    goldBoard.mat.color.setScalar(Math.max(0.8, dim));
    hemi.intensity = 0.45 + 1.15 * dim;
    sunLight.intensity = 2.2 * (1 - night);
    farHills.mat.color.copy(farHills.base).multiplyScalar(0.55 + 0.45 * dim);
    nearHills.mat.color.copy(nearHills.base).multiplyScalar(0.55 + 0.45 * dim);
    starMat.opacity = night;
    const key = w.sky.map((c) => c.map(Math.round).join(",")).join("|");
    if (key !== skyKey) {
      skyKey = key;
      const pos = skyGeo.attributes.position;
      const stops = w.sky.map((c) =>
        new THREE.Color().setRGB(
          c[0] / 255,
          c[1] / 255,
          c[2] / 255,
          THREE.SRGBColorSpace,
        ),
      );
      const els = [1, 0.42, 0.14, 0.0];
      for (let i = 0; i < pos.count; i++) {
        const el = Math.max(0, pos.getY(i) / 250000);
        let a = stops[stops.length - 1];
        let b = a;
        let t = 0;
        for (let j = 0; j < els.length - 1; j++) {
          if (el <= els[j] && el >= els[j + 1]) {
            a = stops[j];
            b = stops[j + 1];
            t = (els[j] - el) / (els[j] - els[j + 1]);
            break;
          }
        }
        tmpC.copy(a).lerp(b, t);
        skyCols[i * 3] = tmpC.r;
        skyCols[i * 3 + 1] = tmpC.g;
        skyCols[i * 3 + 2] = tmpC.b;
      }
      skyGeo.attributes.color.needsUpdate = true;
      fog.color
        .copy(stops[stops.length - 2])
        .lerp(stops[stops.length - 1], 0.5);
      renderer.setClearColor(fog.color);
    }
    // sun: fixed azimuth, elevation by time of day (noon high, set at 0.45)
    const t = w.dayT;
    const elev =
      t < 0.6
        ? 0.6 * (1 - t / 0.45)
        : t > 0.85
          ? -0.1 + ((t - 0.85) / 0.15) * 0.7
          : -0.4;
    const sunDir = tmpV.set(0.25, Math.sin(elev), -1).normalize();
    sun.position.copy(sunDir).multiplyScalar(200000);
    sun.lookAt(0, 0, 0);
    sun.visible = elev > -0.12;
    sunMat.color.setHSL(0.11 - 0.06 * Math.max(0, 1 - elev / 0.5), 1, 0.6);
    sunLight.position.copy(sunDir).multiplyScalar(10000);
    sunLight.target.position.set(0, 0, 0);

    /* road bands */
    let q = 0;
    const quad = (
      p1x: number,
      p1z: number,
      y1: number,
      r1x: number,
      r1z: number,
      p2x: number,
      p2z: number,
      y2: number,
      r2x: number,
      r2z: number,
      a: number,
      b: number,
      lift: number,
      c: THREE.Color,
    ) => {
      if (q >= MAX_QUADS) return;
      const v = q * 18;
      const A0 = p1x + r1x * a;
      const A2 = p1z + r1z * a;
      const B0 = p1x + r1x * b;
      const B2 = p1z + r1z * b;
      const C0 = p2x + r2x * b;
      const C2 = p2z + r2z * b;
      const D0 = p2x + r2x * a;
      const D2 = p2z + r2z * a;
      const ya = y1 + lift;
      const yb = y2 + lift;
      roadPos[v] = A0;
      roadPos[v + 1] = ya;
      roadPos[v + 2] = A2;
      roadPos[v + 3] = B0;
      roadPos[v + 4] = ya;
      roadPos[v + 5] = B2;
      roadPos[v + 6] = C0;
      roadPos[v + 7] = yb;
      roadPos[v + 8] = C2;
      roadPos[v + 9] = A0;
      roadPos[v + 10] = ya;
      roadPos[v + 11] = A2;
      roadPos[v + 12] = C0;
      roadPos[v + 13] = yb;
      roadPos[v + 14] = C2;
      roadPos[v + 15] = D0;
      roadPos[v + 16] = yb;
      roadPos[v + 17] = D2;
      for (let j = 0; j < 6; j++) {
        roadCol[v + j * 3] = c.r;
        roadCol[v + j * 3 + 1] = c.g;
        roadCol[v + j * 3 + 2] = c.b;
      }
      q++;
    };

    for (const b of propBoards) b.n = 0;
    canBoard.n = 0;
    goldBoard.n = 0;
    let haloN = 0;
    let holeN = 0;
    const camYawNow = camYaw;
    const boardYaw = -camYawNow;

    for (let i = first; i < last; i++) {
      const seg = w.segments[w.ringSlot(i)];
      if (!seg || seg.index !== i) continue;
      const k1 = i % CL_CAP;
      const k2 = (i + 1) % CL_CAP;
      const h1 = clH[k1];
      const h2 = clH[k2];
      const p1x = clX[k1] - ox;
      const p1z = clZ[k1] - oz;
      const p2x = clX[k2] - ox;
      const p2z = clZ[k2] - oz;
      const y1 = seg.p1.world.y * w.hillGain;
      const y2 = seg.p2.world.y * w.hillGain;
      const r1x = Math.cos(h1);
      const r1z = Math.sin(h1);
      const r2x = Math.cos(h2);
      const r2z = Math.sin(h2);
      const cs = seg.color;
      const grass = col(cs.grass);
      const rumble = col(cs.rumble);
      const roadC = col(cs.road);
      // outer land (plain, slightly sunk), striped verge, rumble, tarmac
      quad(
        p1x,
        p1z,
        y1,
        r1x,
        r1z,
        p2x,
        p2z,
        y2,
        r2x,
        r2z,
        -LAND_W,
        -VERGE_W,
        -40,
        LAND,
      );
      quad(
        p1x,
        p1z,
        y1,
        r1x,
        r1z,
        p2x,
        p2z,
        y2,
        r2x,
        r2z,
        VERGE_W,
        LAND_W,
        -40,
        LAND,
      );
      quad(
        p1x,
        p1z,
        y1,
        r1x,
        r1z,
        p2x,
        p2z,
        y2,
        r2x,
        r2z,
        -VERGE_W,
        -RW - RUMBLE_W,
        0,
        grass,
      );
      quad(
        p1x,
        p1z,
        y1,
        r1x,
        r1z,
        p2x,
        p2z,
        y2,
        r2x,
        r2z,
        RW + RUMBLE_W,
        VERGE_W,
        0,
        grass,
      );
      quad(
        p1x,
        p1z,
        y1,
        r1x,
        r1z,
        p2x,
        p2z,
        y2,
        r2x,
        r2z,
        -RW - RUMBLE_W,
        -RW,
        1,
        rumble,
      );
      quad(
        p1x,
        p1z,
        y1,
        r1x,
        r1z,
        p2x,
        p2z,
        y2,
        r2x,
        r2z,
        RW,
        RW + RUMBLE_W,
        1,
        rumble,
      );
      quad(p1x, p1z, y1, r1x, r1z, p2x, p2z, y2, r2x, r2z, -RW, RW, 2, roadC);
      if (cs.lane !== cs.road) {
        const lane = col(cs.lane);
        for (let l = 1; l < LANES; l++) {
          const lx = -RW + ((RW * 2) / LANES) * l;
          quad(
            p1x,
            p1z,
            y1,
            r1x,
            r1z,
            p2x,
            p2z,
            y2,
            r2x,
            r2z,
            lx - LANE_W / 2,
            lx + LANE_W / 2,
            6,
            lane,
          );
        }
      }

      // roadside props
      for (const sp of seg.sprites) {
        const def = w.roadside[sp.sprite];
        const board = propBoards[sp.sprite];
        if (!def || !board) continue;
        const mul = def.scale ?? 1;
        const off = (sp.offset + def.offset) * RW;
        placeBoard(
          board,
          p1x + r1x * off,
          y1,
          p1z + r1z * off,
          boardYaw,
          def.w * SPRITE_K * mul,
          def.h * SPRITE_K * mul,
        );
      }

      // gas can: hovering, bobbing billboard + pulsing halo
      const pk = seg.pickup;
      if (pk && w.pickupActive(seg)) {
        const golden = !!pk.golden;
        const frame =
          golden && assets.gasCanGolden ? assets.gasCanGolden : assets.gasCan;
        const mul = pk.big ? 1.6 : golden ? 1.15 : 1;
        const cw2 = frame.w * CAN_K * mul;
        const chh = frame.h * CAN_K * mul;
        const off = pk.x * w.canSpread * RW;
        const bob = Math.sin(st.time * 4 + i * 0.7) * chh * 0.08;
        const cy = y1 + chh * 0.3 + bob;
        placeBoard(
          golden ? goldBoard : canBoard,
          p1x + r1x * off,
          cy,
          p1z + r1z * off,
          boardYaw,
          cw2,
          chh,
        );
        if (haloN < 96) {
          const hot = pk.big || golden;
          const pulse = 0.5 + 0.5 * Math.sin(st.time * (hot ? 9 : 5) + i);
          const sz =
            Math.max(cw2, chh) * (hot ? 1.5 : 1.3) * (0.95 + 0.1 * pulse);
          tmpQ.setFromAxisAngle(yAxis, boardYaw);
          tmpV.set(p1x + r1x * off, cy + chh * 0.5, p1z + r1z * off);
          tmpS.set(sz, sz, 1);
          tmpM.compose(tmpV, tmpQ, tmpS);
          halos.setMatrixAt(haloN, tmpM);
          const a = (hot ? 0.55 : 0.35) + (hot ? 0.45 : 0.35) * pulse;
          tmpC.setRGB(a, a * 0.85, a * 0.4);
          halos.setColorAt(haloN, tmpC);
          haloN++;
        }
      }

      // pothole: a dark ellipse with a lighter broken rim
      if (seg.hole && holeN < 64) {
        const rx = Math.min(0.26, 1 - Math.abs(seg.hole.x)) * RW;
        const off = seg.hole.x * RW;
        const mx = (p1x + p2x) / 2 + ((r1x + r2x) / 2) * off;
        const mz = (p1z + p2z) / 2 + ((r1z + r2z) / 2) * off;
        const my = (y1 + y2) / 2 + 3;
        tmpQ.setFromAxisAngle(yAxis, -(h1 + h2) / 2);
        tmpV.set(mx, my, mz);
        tmpS.set(rx * 1.12, 1, rx * 0.62);
        tmpM.compose(tmpV, tmpQ, tmpS);
        rims.setMatrixAt(holeN, tmpM);
        tmpS.set(rx, 1, rx * 0.5);
        tmpV.y = my + 1;
        tmpM.compose(tmpV, tmpQ, tmpS);
        holes.setMatrixAt(holeN, tmpM);
        holeN++;
      }
    }
    roadGeo.setDrawRange(0, q * 6);
    roadPosAttr.needsUpdate = true;
    roadColAttr.needsUpdate = true;
    roadPosAttr.addUpdateRange(0, q * 18);
    roadColAttr.addUpdateRange(0, q * 18);
    for (const b of propBoards) {
      b.mesh.count = b.n;
      b.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const b of [canBoard, goldBoard]) {
      b.mesh.count = b.n;
      b.mesh.instanceMatrix.needsUpdate = true;
    }
    halos.count = haloN;
    halos.instanceMatrix.needsUpdate = true;
    if (halos.instanceColor) halos.instanceColor.needsUpdate = true;
    holes.count = holeN;
    rims.count = holeN;
    holes.instanceMatrix.needsUpdate = true;
    rims.instanceMatrix.needsUpdate = true;

    /* cats (ours + peers'): walk-cycle billboards */
    let catN = 0;
    const catFrames = assets.cat;
    if (catFrames) {
      const walkers: { s: number; x: number; d: 1 | -1; front: boolean }[] = [];
      if (w.cat)
        walkers.push({
          s: w.cat.segIdx,
          x: w.cat.x,
          d: w.cat.dir,
          front: w.cat.front,
        });
      for (const c of w.remoteCats)
        walkers.push({ s: c.s, x: c.x, d: c.d, front: false });
      for (const c of walkers) {
        if (c.s < first || c.s >= last) continue;
        const fr = c.front
          ? catFrames.front
          : (c.d > 0 ? catFrames.right : catFrames.left)[
              Math.floor(st.time * 10) % 8
            ];
        const p = sampleAt(w, c.s);
        const m = catMesh(catN++);
        const tex = texOf(fr);
        if (m.material.map !== tex) {
          m.material.map = tex;
          m.material.needsUpdate = true;
        }
        m.material.color.copy(dimColor);
        const off = c.x * RW;
        m.position.set(
          p.x - ox + Math.cos(p.h) * off,
          p.y,
          p.z - oz + Math.sin(p.h) * off,
        );
        m.rotation.set(0, boardYaw, 0);
        m.scale.set(
          fr.width * SPRITE_K * CAT_SCALE,
          fr.height * SPRITE_K * CAT_SCALE,
          1,
        );
        m.visible = true;
      }
    }
    for (let i = catN; i < catMeshes.length; i++) catMeshes[i].visible = false;

    /* player car */
    const speed01 = st.speed / MAX_SPEED;
    const carS = (st.position + PLAYER_Z) / SL;
    const cp = sampleAt(w, carS);
    const carH = cp.h;
    const off = st.playerX * RW;
    const carX = cp.x - ox + Math.cos(carH) * off;
    const carZ = cp.z - oz + Math.sin(carH) * off;
    const carY = cp.y + w.air * 260;
    const carIdx = Math.floor(carS);
    const cseg = w.segments[w.ringSlot(carIdx)];
    const slope =
      cseg && cseg.index === carIdx
        ? ((cseg.p2.world.y - cseg.p1.world.y) * w.hillGain) / SL
        : 0;
    const showPlayer = !w.spectating && camMode === "chase";
    player.group.visible =
      showPlayer && (st.respawn <= 0 || Math.sin(st.time * 18) > -0.3);
    poseCar(
      player,
      carX,
      carY,
      carZ,
      carH + w.steer * 0.12,
      slope,
      w.steer,
      speed01,
      dt,
    );
    player.setBrake(st.braking && !st.gameOver);
    player.setNight(night);

    /* remote cars (VS race + CPU bots) */
    const seen = new Set<string>();
    for (const v of w.remotes) {
      seen.add(v.id);
      let rc = remoteCars.get(v.id);
      if (!rc) {
        const car = makeTwingo(
          REMOTE_COLORS[hashId(v.id) % REMOTE_COLORS.length],
          null,
        );
        scene.add(car.group);
        const tag = makeTag(v.name);
        scene.add(tag);
        rc = { car, tag, name: v.name, ghost: null, dead: null };
        remoteCars.set(v.id, rc);
      }
      if (rc.name !== v.name) {
        scene.remove(rc.tag);
        dropTag(rc.tag);
        rc.tag = makeTag(v.name);
        rc.name = v.name;
        scene.add(rc.tag);
      }
      const ghost = w.ghosts.has(v.id);
      if (rc.ghost !== ghost || rc.dead !== v.dead) {
        rc.ghost = ghost;
        rc.dead = v.dead;
        rc.car.setGhost(ghost, v.dead);
      }
      const rs = (v.pos + PLAYER_Z) / SL;
      const inView = rs >= first && rs < last;
      rc.car.group.visible = inView;
      rc.tag.visible = inView && !v.dead;
      if (!inView) continue;
      const rp = sampleAt(w, rs);
      const roff = v.x * RW;
      const rx = rp.x - ox + Math.cos(rp.h) * roff;
      const rz = rp.z - oz + Math.sin(rp.h) * roff;
      poseCar(
        rc.car,
        rx,
        rp.y,
        rz,
        rp.h + v.steer * 0.12,
        0,
        v.steer,
        v.speed / MAX_SPEED,
        dt,
      );
      rc.car.setBrake(v.braking && !v.dead);
      rc.car.setNight(night);
      if (v.stale) rc.car.group.visible = Math.sin(st.time * 12) > 0;
      rc.tag.position.set(rx, rp.y + 1150, rz);
    }
    for (const [id, rc] of remoteCars) {
      if (seen.has(id)) continue;
      scene.remove(rc.car.group);
      rc.car.dispose();
      scene.remove(rc.tag);
      dropTag(rc.tag);
      remoteCars.delete(id);
    }

    /* camera */
    if (!camYawInit) {
      camYaw = carH;
      camYawInit = true;
    }
    camYaw += (carH - camYaw) * Math.min(1, dt * 5);
    const fx = Math.sin(camYaw);
    const fz = -Math.cos(camYaw);
    const hfov = 78 + speed01 * 10; // horizontal, degrees
    const vfov =
      (2 * Math.atan(Math.tan((hfov * Math.PI) / 360) / aspect) * 180) /
      Math.PI;
    camera.fov = Math.min(100, Math.max(40, vfov));
    camera.aspect = aspect;
    camera.near = 20;
    camera.far = 400000;
    camera.updateProjectionMatrix();
    if (camMode === "chase") {
      const dist = 2900;
      const eyeX = carX - fx * dist;
      const eyeZ = carZ - fz * dist;
      const behind = sampleAt(w, Math.max(carS - dist / SL, clFrom));
      const eyeY = Math.max(carY + CAMERA_HEIGHT * 1.05, behind.y + 320);
      camera.position.set(eyeX, eyeY, eyeZ);
      camera.lookAt(carX + fx * 3200, carY + 140, carZ + fz * 3200);
    } else {
      const eyeY = carY + 420;
      camera.position.set(carX + fx * 220, eyeY, carZ + fz * 220);
      camera.lookAt(
        carX + fx * 4000,
        eyeY - 140 + slope * 3000,
        carZ + fz * 4000,
      );
    }
    skyGroup.position.set(camera.position.x, oy, camera.position.z);

    renderer.render(scene, camera);
  }

  return {
    render,
    toggleCamera() {
      camMode = camMode === "chase" ? "hood" : "chase";
      return camMode;
    },
    get cameraMode() {
      return camMode;
    },
    dispose() {
      for (const rc of remoteCars.values()) {
        rc.car.dispose();
        dropTag(rc.tag);
      }
      remoteCars.clear();
      for (const d of disposables) d.dispose();
      renderer.dispose();
    },
  };
}

/* ── low-poly Mk1 Twingo ───────────────────────────────────────────── */

interface TwingoModel {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  body: THREE.Group;
  setBrake(on: boolean): void;
  setNight(n: number): void;
  setGhost(ghost: boolean, dead: boolean): void;
  dispose(): void;
  spin: number;
}

/** world units: ~360 per metre (the engine's car is ~580 wide on a
    4400-wide road). Built facing -Z, origin on the ground at the centre */
function makeTwingo(
  paint: number,
  track: (<T extends { dispose(): void }>(d: T) => T) | null,
): TwingoModel {
  const own: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(d: T): T => {
    own.push(d);
    return d;
  };
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const W = 590;
  const L = 1240;
  const paintMat = keep(new THREE.MeshLambertMaterial({ color: paint }));
  const glassMat = keep(new THREE.MeshLambertMaterial({ color: 0x1d2a33 }));
  const trimMat = keep(new THREE.MeshLambertMaterial({ color: 0x55575c }));
  const tyreMat = keep(new THREE.MeshLambertMaterial({ color: 0x151515 }));
  const hubMat = keep(new THREE.MeshLambertMaterial({ color: 0xb8bcc2 }));
  const tailMat = keep(
    new THREE.MeshLambertMaterial({ color: 0x8a1414, emissive: 0x000000 }),
  );
  const headMat = keep(
    new THREE.MeshLambertMaterial({ color: 0xfff4cc, emissive: 0x000000 }),
  );
  const plateMat = keep(new THREE.MeshLambertMaterial({ color: 0xf2f2f2 }));
  const mats = [
    paintMat,
    glassMat,
    trimMat,
    tyreMat,
    hubMat,
    tailMat,
    headMat,
    plateMat,
  ];

  // one-box side profile (z forward = -Z, y up): long sloping bonnet +
  // windscreen, tall roof, near-vertical hatch — extruded across the width
  const profile = new THREE.Shape();
  const P: [number, number][] = [
    [L / 2, 70], // rear bottom
    [L / 2 + 10, 300], // rear lamp line
    [L / 2 - 20, 470], // hatch top
    [L / 2 - 120, 505], // roof rear
    [-L / 2 + 520, 505], // roof front
    [-L / 2 + 170, 300], // windscreen base / bonnet
    [-L / 2 + 10, 250], // bonnet nose
    [-L / 2, 70], // front bottom
  ];
  profile.moveTo(P[0][0], P[0][1]);
  for (let i = 1; i < P.length; i++) profile.lineTo(P[i][0], P[i][1]);
  profile.closePath();
  const shellGeo = keep(
    new THREE.ExtrudeGeometry(profile, {
      depth: W - 40,
      bevelEnabled: true,
      bevelThickness: 20,
      bevelSize: 18,
      bevelSegments: 2,
    }),
  );
  // the shape lives in XY with x = along-track: rotate so x→+z (rear)
  shellGeo.rotateY(-Math.PI / 2);
  shellGeo.translate((W - 40) / 2, 0, 0);
  const shell = new THREE.Mesh(shellGeo, paintMat);
  body.add(shell);

  // greenhouse: a slightly wider glass band
  const gl = new THREE.Shape();
  const G: [number, number][] = [
    [L / 2 - 12, 318],
    [L / 2 - 32, 462],
    [L / 2 - 125, 492],
    [-L / 2 + 515, 492],
    [-L / 2 + 196, 318],
  ];
  gl.moveTo(G[0][0], G[0][1]);
  for (let i = 1; i < G.length; i++) gl.lineTo(G[i][0], G[i][1]);
  gl.closePath();
  const glassGeo = keep(
    new THREE.ExtrudeGeometry(gl, { depth: W + 6, bevelEnabled: false }),
  );
  glassGeo.rotateY(-Math.PI / 2);
  glassGeo.translate((W + 6) / 2, 0, 0);
  body.add(new THREE.Mesh(glassGeo, glassMat));
  // rear hatch window (the chase cam looks straight at it): a dark pane
  // laid on the hatch slope, with a thin wiper like the key art
  const rearGlass = new THREE.Mesh(
    keep(new THREE.BoxGeometry(W - 150, 140, 14)),
    glassMat,
  );
  rearGlass.position.set(0, 392, L / 2 + 19);
  rearGlass.rotation.x = -0.17;
  body.add(rearGlass);
  const wiper = new THREE.Mesh(
    keep(new THREE.BoxGeometry(200, 12, 10)),
    tyreMat,
  );
  wiper.position.set(-30, 345, L / 2 + 30);
  wiper.rotation.z = 0.35;
  body.add(wiper);
  // B-pillar band in paint over the glass
  const pillar = new THREE.Mesh(
    keep(new THREE.BoxGeometry(W + 12, 180, 70)),
    paintMat,
  );
  pillar.position.set(0, 405, 60);
  body.add(pillar);

  // grey bumpers + side rubbing strips (the Mk1's unpainted plastics)
  const bumpGeo = keep(new THREE.BoxGeometry(W + 20, 120, 90));
  const rearBump = new THREE.Mesh(bumpGeo, trimMat);
  rearBump.position.set(0, 120, L / 2 + 10);
  body.add(rearBump);
  const frontBump = new THREE.Mesh(bumpGeo, trimMat);
  frontBump.position.set(0, 120, -L / 2 - 10);
  body.add(frontBump);
  const stripGeo = keep(new THREE.BoxGeometry(W + 24, 50, L * 0.62));
  const strip = new THREE.Mesh(stripGeo, trimMat);
  strip.position.set(0, 175, 30);
  body.add(strip);

  // lamps + plate
  const tailGeo = keep(new THREE.BoxGeometry(110, 120, 20));
  for (const sx of [-1, 1]) {
    const t = new THREE.Mesh(tailGeo, tailMat);
    t.position.set(sx * (W / 2 - 70), 290, L / 2 + 12);
    body.add(t);
    const h = new THREE.Mesh(keep(new THREE.BoxGeometry(120, 60, 20)), headMat);
    h.position.set(sx * (W / 2 - 80), 240, -L / 2 + 2);
    body.add(h);
  }
  const plate = new THREE.Mesh(
    keep(new THREE.BoxGeometry(200, 50, 12)),
    plateMat,
  );
  plate.position.set(0, 215, L / 2 + 22);
  body.add(plate);

  // wheels
  const tyreGeo = keep(new THREE.CylinderGeometry(105, 105, 80, 16));
  tyreGeo.rotateZ(Math.PI / 2);
  const hubGeo = keep(new THREE.CylinderGeometry(55, 55, 84, 8));
  hubGeo.rotateZ(Math.PI / 2);
  const wheels: THREE.Object3D[] = [];
  for (const [wx, wz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    const wg = new THREE.Group();
    wg.add(new THREE.Mesh(tyreGeo, tyreMat));
    wg.add(new THREE.Mesh(hubGeo, hubMat));
    wg.position.set(wx * (W / 2 - 40), 105, wz * (L / 2 - 230));
    group.add(wg);
    wheels.push(wg);
  }
  // soft contact shadow
  const shadowMat = keep(
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    }),
  );
  const shadowGeo = keep(new THREE.PlaneGeometry(W * 1.15, L * 1.05));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.y = 8;
  group.add(shadow);

  if (track) for (const d of own) track(d);
  return {
    group,
    wheels,
    body,
    spin: 0,
    setBrake(on) {
      tailMat.emissive.setHex(on ? 0xff2a1a : 0x220000);
    },
    setNight(n) {
      headMat.emissive.setRGB(n * 0.9, n * 0.85, n * 0.6);
    },
    setGhost(ghost, dead) {
      for (const m of mats) {
        m.transparent = ghost;
        m.opacity = ghost ? 0.45 : 1;
        m.depthWrite = !ghost;
        m.needsUpdate = true;
      }
      paintMat.color.setHex(dead ? 0x3a3a3a : paint);
    },
    dispose() {
      if (!track) for (const d of own) d.dispose();
    },
  };
}

function poseCar(
  car: TwingoModel,
  x: number,
  y: number,
  z: number,
  heading: number,
  slope: number,
  steer: number,
  speed01: number,
  dt: number,
) {
  car.group.position.set(x, y, z);
  car.group.rotation.order = "YXZ";
  car.group.rotation.set(Math.atan(slope), -heading, 0);
  // body roll leans out of the turn
  car.body.rotation.z = steer * 0.035 * Math.min(1, speed01 * 2);
  car.spin += speed01 * dt * 60;
  for (const wh of car.wheels) wh.rotation.x = -car.spin;
}
