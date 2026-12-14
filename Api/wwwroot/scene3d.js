// 3D space station view (Three.js, vendored under vendor/three, MIT licence).
// It draws only what the server confirmed: the board layout, the astronaut's position, which energy
// cores are still there, and the game status. It never decides a move. Coordinates on the page and in
// the scene match: tile (x, y) is the world position (x, 0, y).
// Effects (collection burst, core pickup, rejected-move ring, win celebration) are cosmetic and follow
// server responses. Nothing here changes game state.
import * as THREE from './vendor/three/three.module.js';

// Low-poly sci-fi palette: muted steel and slate, with cyan for energy and amber for hazards only.
const COLOURS = {
  space: 0x070a1a,
  floor: 0x1b2344,
  floorEdge: 0x3c56b8,
  deck: 0x2a3550,
  deckTrim: 0x6a7fae,
  darkMetal: 0x1d2433,
  steel: 0x8593b3,
  hazard: 0xffa62b,
  nav: 0x5ad8ff,
  warning: 0xff8a3d,
  core: 0x39f0ff,
  pod: 0xdfe8f5,
  podGlow: 0x7dff8a,
  reject: 0xff4d5a,
  impact: 0xff8a2a,
  suit: 0xe9eef7,
  visor: 0x0b1a33,
  pack: 0x59606e,
};

const HOVER = 0.12; // astronaut hovers just above the floor
const ASTRONAUT_SCALE = 0.8;
const CORE_HEIGHT = 0.45;
const COLLECT_MS = 460;

/** Builds the scene on the given canvas. Throws if WebGL is unavailable; the page then keeps the 2D map. */
export function initScene(canvas) {
  // Transparent canvas: the CSS space background shows through the station.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(COLOURS.space, 18, 40);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0x8fb4ff, 0x0b0f22, 0.5));
  scene.add(new THREE.AmbientLight(0x8899ff, 0.3));
  const sun = new THREE.DirectionalLight(0xffffff, 1.0);
  sun.position.set(4, 10, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0008;
  scene.add(sun, sun.target);
  // A cool rim light from behind the station separates the silhouettes from the background.
  const rim = new THREE.DirectionalLight(0x9d7bff, 0.55);
  rim.position.set(-6, 5, -8);
  scene.add(rim);

  // Shadow-only ground: it draws shadows and nothing else, so the background shows through.
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.ShadowMaterial({ opacity: 0.4 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.31; // just under the station deck
  ground.receiveShadow = true;
  scene.add(ground);
  const astronautLight = new THREE.PointLight(COLOURS.core, 1.0, 4.5, 2);
  scene.add(astronautLight);

  const hazardTexture = makeHazardTexture();
  const stars = backgroundPoints(600, 60, 0xffffff, 0.06, 0.2);
  const motes = backgroundPoints(140, 9, COLOURS.core, 0.035, 0.5);
  scene.add(stars, motes);

  const explorer = buildAstronaut();
  explorer.visible = false;
  scene.add(explorer);

  const effects = []; // short-lived bursts and rings: { object, born, life, update }
  let world = null; // { key, cores, visible, collecting, pod, lights, barriers, centre, size }
  let target = null; // { x, y } the astronaut is gliding towards
  let status = '-';
  let celebrated = false;
  let nextWave = 0;

  function resize() {
    const width = canvas.clientWidth || 1;
    const height = canvas.clientHeight || 1;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    fitCamera();
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  // The stage can change size without a window resize (the layout reflows), so watch the canvas too.
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(canvas);

  /** Frames the whole board: the distance grows with the board size and narrows with the viewport. */
  // Camera shake and astronaut recoil are cosmetic only. They never change the board position.
  const IMPACT_MS = 130;
  let camBase = null;
  let shake = null;
  let impacts = 0;
  let shakes = 0;

  function fitCamera() {
    if (!world) return;
    const { centre, size } = world;
    const span = Math.max(size.width, size.height) + 2.6;
    const fit = span / (2 * Math.tan((camera.fov * Math.PI) / 360) * Math.min(1, camera.aspect));
    camera.position.set(centre.x + fit * 0.36, fit * 0.85 + 1.2, centre.z + fit * 0.62);
    camera.lookAt(centre.x, 0, centre.z);
    camBase = camera.position.clone();
    // Shadows cover the whole board, from a light placed above and to the side of it.
    sun.target.position.set(centre.x, 0, centre.z);
    sun.position.set(centre.x + 5, 12, centre.z + 4);
    const reach = span * 0.75;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 40 });
    sun.shadow.camera.updateProjectionMatrix();
  }

  function disposeTree(object) {
    object.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        for (const material of [child.material].flat()) material.dispose();
      }
    });
  }

  function clearWorld() {
    for (const child of [...scene.children]) {
      if (child.userData.world) {
        scene.remove(child);
        disposeTree(child);
      }
    }
  }

  function buildWorld(board, collected) {
    clearWorld();
    celebrated = false;
    const group = new THREE.Group();
    group.userData.world = true;
    const cores = new Map();
    const floorGeometry = new THREE.BoxGeometry(0.92, 0.08, 0.92);
    const edgeGeometry = new THREE.EdgesGeometry(floorGeometry);
    const floorMaterial = new THREE.MeshStandardMaterial({ color: COLOURS.floor, roughness: 0.55, metalness: 0.4 });
    const edgeMaterial = new THREE.LineBasicMaterial({ color: COLOURS.floorEdge, transparent: true, opacity: 0.8 });
    const barrierWalls = new Set(board.walls.map((w) => `${w.x},${w.y}`));

    const deck = buildDeck(board.width, board.height);
    group.add(deck.group);

    // Floors and tile edges are merged into one instanced mesh and one line set, and each barrier part
    // is instanced too. A board of many tiles then costs a handful of draw calls, not one per tile.
    const tileCount = board.width * board.height;
    const floors = new THREE.InstancedMesh(floorGeometry, floorMaterial, tileCount);
    floors.receiveShadow = true;
    const edgeBase = edgeGeometry.attributes.position.array;
    const edgePositions = new Float32Array(tileCount * edgeBase.length);
    const matrix = new THREE.Matrix4();
    const wallTiles = [];
    let index = 0;
    for (let y = 0; y < board.height; y += 1) {
      for (let x = 0; x < board.width; x += 1) {
        matrix.makeTranslation(x, -0.04, y);
        floors.setMatrixAt(index, matrix);
        for (let j = 0; j < edgeBase.length; j += 3) {
          const k = index * edgeBase.length + j;
          edgePositions[k] = edgeBase[j] + x;
          edgePositions[k + 1] = edgeBase[j + 1] - 0.04;
          edgePositions[k + 2] = edgeBase[j + 2] + y;
        }
        if (barrierWalls.has(`${x},${y}`)) wallTiles.push([x, y]);
        index += 1;
      }
    }
    floors.instanceMatrix.needsUpdate = true;
    group.add(floors);
    const edgeGeometryAll = new THREE.BufferGeometry();
    edgeGeometryAll.setAttribute('position', new THREE.BufferAttribute(edgePositions, 3));
    group.add(new THREE.LineSegments(edgeGeometryAll, edgeMaterial));

    for (const part of wallTiles.length ? buildBarrierParts(hazardTexture) : []) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, wallTiles.length);
      wallTiles.forEach(([x, y], i) => {
        matrix.makeTranslation(x + part.offset.x, part.offset.y, y + part.offset.z);
        mesh.setMatrixAt(i, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    for (const treasure of board.treasures) {
      const core = buildCore();
      core.position.set(treasure.x, CORE_HEIGHT, treasure.y);
      cores.set(treasure.id, core);
      group.add(core);
    }
    const pod = buildPod();
    pod.position.set(board.exit.x, 0, board.exit.y);
    pod.traverse((child) => { child.castShadow = true; child.receiveShadow = true; });
    group.add(pod);
    scene.add(group);

    // Cores already collected in the confirmed state (for example after a reload) are hidden without an animation.
    const visible = new Set(board.treasures.map((t) => t.id).filter((id) => !collected.includes(id)));
    for (const id of cores.keys()) cores.get(id).visible = visible.has(id);

    const centre = new THREE.Vector3((board.width - 1) / 2, 0, (board.height - 1) / 2);
    world = {
      key: JSON.stringify([board.width, board.height, board.walls, board.treasures, board.exit]),
      cores,
      visible,
      collecting: new Map(), // id -> { core, born }: a core is shrinking into the astronaut
      pod,
      lights: deck.lights,
      barriers: barrierWalls.size,
      centre,
      size: { width: board.width, height: board.height },
    };
    fitCamera();
  }

  /** Called on every confirmed state. The board argument is the layout from GET /api/boards/{id}. */
  function update(board, state) {
    if (!board) return;
    const key = JSON.stringify([board.width, board.height, board.walls, board.treasures, board.exit]);
    const collected = state?.collected ?? [];
    if (!world || world.key !== key) buildWorld(board, collected);

    const now = performance.now();
    for (const treasure of board.treasures) {
      const core = world.cores.get(treasure.id);
      if (!core) continue;
      const nowVisible = !collected.includes(treasure.id);
      if (!nowVisible && world.visible.has(treasure.id)) {
        world.visible.delete(treasure.id);
        world.collecting.set(treasure.id, { core, born: now });
        burst(treasure.x, 0.5, treasure.y, COLOURS.core, 26);
        if (explorer.visible) explorer.userData.react = now;
      } else if (nowVisible && !world.visible.has(treasure.id)) {
        // The page reloaded or the board was restored: show the core again.
        world.collecting.delete(treasure.id);
        core.visible = true;
        core.scale.setScalar(1);
        world.visible.add(treasure.id);
      }
    }
    status = state?.status ?? '-';
    if (state) {
      explorer.visible = true;
      target = { x: state.position.x, y: state.position.y };
      if (!explorer.userData.placed) {
        explorer.position.set(target.x, HOVER, target.y);
        explorer.userData.placed = true;
      }
    } else {
      explorer.visible = false;
      explorer.userData.placed = false;
    }
    if (status === 'won') celebrate();
    publish(board, state);
  }

  /** Attributes the tests and the demo can read: they describe what the 3D view shows. */
  function publish(board, state) {
    canvas.dataset.explorer = state ? `${state.position.x},${state.position.y}` : '';
    canvas.dataset.barriers = String(world.barriers);
    canvas.dataset.cores = String(world.visible.size);
    canvas.dataset.status = status;
    canvas.dataset.board = `${board.width}x${board.height}`;
  }

  /** A ring on a tile. Used for the red refused-move flash and the green win waves. */
  function wave(x, z, colour, life, grow) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.48, 48),
      new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.03, z);
    effects.push({
      object: ring,
      born: performance.now(),
      life,
      update(p) {
        ring.scale.setScalar(1 + p * grow);
        ring.material.opacity = 0.9 * (1 - p);
      },
    });
    scene.add(ring);
  }

  /**
   * The server refused a move (dx, dy is the attempted step). A boundary hit flashes at the edge; a barrier
   * hit flashes on the barrier's cell. Once per call: the caller sends one call per rejected action.
   * Reduced motion keeps the static flash and drops the shake, tilt and particles.
   */
  function impact(dx, dy, kind) {
    if (!explorer.visible || !world) return false;
    const now = performance.now();
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ex = explorer.position.x;
    const ez = explorer.position.z;
    const px = kind === 'boundary' ? ex + dx * 0.5 : ex + dx;
    const pz = kind === 'boundary' ? ez + dy * 0.5 : ez + dy;
    wave(px, pz, COLOURS.reject, 380, reduced ? 0 : 0.8);
    if (!reduced) burst(px, 0.3, pz, COLOURS.impact, 18);
    impacts += 1;
    canvas.dataset.impacts = String(impacts);
    canvas.dataset.impactKind = kind;
    if (!reduced) {
      shake = { until: now + IMPACT_MS, length: IMPACT_MS };
      explorer.userData.impact = { at: now, dx, dy };
      shakes += 1;
      canvas.dataset.shakes = String(shakes);
    }
    return true;
  }

  /** Win: the pod lifts, its beacons pulse and green rings spread out. */
  function celebrate() {
    if (celebrated || !world) return;
    celebrated = true;
    nextWave = 0;
    burst(world.pod.position.x, 0.8, world.pod.position.z, COLOURS.podGlow, 60);
  }

  function burst(x, y, z, colour, count) {
    const positions = new Float32Array(count * 3);
    const velocities = [];
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      velocities.push(new THREE.Vector3((Math.random() - 0.5) * 2.4, Math.random() * 2.2 + 0.4, (Math.random() - 0.5) * 2.4));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const points = new THREE.Points(geometry, new THREE.PointsMaterial({ color: colour, size: 0.09, transparent: true, opacity: 1 }));
    effects.push({
      object: points,
      born: performance.now(),
      life: 700,
      update(p, dt) {
        const array = geometry.attributes.position.array;
        for (let i = 0; i < count; i += 1) {
          const v = velocities[i];
          v.y -= 4.5 * dt;
          array[i * 3] += v.x * dt;
          array[i * 3 + 1] += v.y * dt;
          array[i * 3 + 2] += v.z * dt;
        }
        geometry.attributes.position.needsUpdate = true;
        points.material.opacity = 1 - p;
      },
    });
    scene.add(points);
  }

  let last = performance.now();
  const startedAt = performance.now();
  function frame(now = performance.now()) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const t = (now - startedAt) / 1000;
    if (world) {
      const won = status === 'won';
      // Energy cores float and turn while they are still there.
      for (const [id, core] of world.cores) {
        if (!world.visible.has(id)) continue;
        core.rotation.y = t * 1.2;
        core.position.y = CORE_HEIGHT + Math.sin(t * 2 + core.position.x + core.position.z) * 0.06;
      }
      // A collected core shrinks, spins faster and rises into the astronaut before it disappears.
      for (const [id, job] of world.collecting) {
        const p = Math.min((now - job.born) / COLLECT_MS, 1);
        job.core.scale.setScalar(Math.max(0.001, 1 - p));
        job.core.rotation.y += dt * 14;
        job.core.position.y = CORE_HEIGHT + p * 0.4;
        if (p >= 1) {
          job.core.visible = false;
          job.core.scale.setScalar(1);
          world.collecting.delete(id);
        }
      }
      // Warning lights blink out of step with each other.
      for (const light of world.lights) {
        light.material.emissiveIntensity = 0.35 + 1.0 * Math.max(0, Math.sin(t * 3 + light.phase));
      }
      // Escape pod: glowing when it is the goal, lifted and pulsing once the mission is won.
      const pod = world.pod;
      const glow = won ? 1.6 + Math.sin(t * 5) * 0.4 : 0.3 + Math.sin(t * 2) * 0.12;
      for (const material of pod.userData.glowMaterials) material.emissiveIntensity = glow;
      pod.userData.ring.material.emissiveIntensity = won ? 1.4 : 0.6 + Math.sin(t * 2) * 0.2;
      const hull = pod.userData.hull;
      hull.position.y += ((won ? 0.25 + Math.sin(t * 2) * 0.03 : 0) - hull.position.y) * 0.06;
      if (won && now >= nextWave) {
        wave(pod.position.x, pod.position.z, COLOURS.podGlow, 900, 3);
        nextWave = now + 700;
      }
    }

    if (explorer.visible && target) {
      const dx = target.x - explorer.position.x;
      const dz = target.y - explorer.position.z;
      const moving = Math.hypot(dx, dz) > 0.04;
      explorer.position.x += dx * 0.18;
      explorer.position.z += dz * 0.18;
      const parts = explorer.userData;
      const swing = moving ? Math.sin(t * 11) * 0.55 : 0;
      parts.legL.rotation.x = swing;
      parts.legR.rotation.x = -swing;
      parts.armL.rotation.x = -swing * 0.8;
      parts.armR.rotation.x = swing * 0.8;
      // Idle float, plus a short hop when a core is collected.
      const react = (now - (parts.react ?? -10000)) / 480;
      const hop = react < 1 ? Math.sin(react * Math.PI) * 0.22 : 0;
      explorer.position.y = HOVER + Math.sin(t * 2.2) * 0.03 + hop;
      parts.chest.emissiveIntensity = react < 1 ? 1.1 + 2.4 * (1 - react) : 1.1;
      parts.visorLight.material.emissiveIntensity = 0.7 + Math.sin(t * 2) * 0.15;
      explorer.rotation.y = Math.sin(t * 0.7) * 0.05;
      // Recoil: a brief lean away from the wall. The position is not changed.
      const hit = parts.impact;
      const k = hit ? (now - hit.at) / 260 : 1;
      const lean = hit && k < 1 ? Math.sin(k * Math.PI) * 0.16 : 0;
      explorer.rotation.x = hit && k < 1 ? -hit.dy * lean : 0;
      explorer.rotation.z = hit && k < 1 ? hit.dx * lean : 0;
      // On a win the astronaut shrinks into the pod; a new mission brings it back to full size.
      const boardScale = status === 'won' ? 0.02 : ASTRONAUT_SCALE;
      explorer.scale.setScalar(explorer.scale.x + (boardScale - explorer.scale.x) * 0.06);
      astronautLight.position.set(explorer.position.x, 1.2, explorer.position.z);
    }
    motes.rotation.y = t * 0.02;
    stars.rotation.y = t * 0.01;

    for (let i = effects.length - 1; i >= 0; i -= 1) {
      const effect = effects[i];
      const p = Math.min((now - effect.born) / effect.life, 1);
      effect.update(p, dt);
      if (p >= 1) {
        scene.remove(effect.object);
        disposeTree(effect.object);
        effects.splice(i, 1);
      }
    }
    // Camera shake: a short jitter around the framed position, fading out over IMPACT_MS.
    if (camBase && shake) {
      if (now < shake.until) {
        const amp = 0.07 * ((shake.until - now) / shake.length);
        camera.position.set(
          camBase.x + Math.sin(now * 0.13) * amp,
          camBase.y + Math.cos(now * 0.17) * amp * 0.5,
          camBase.z + Math.sin(now * 0.21) * amp,
        );
      } else {
        camera.position.copy(camBase);
        shake = null;
      }
    }
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  frame();

  canvas.dataset.ready = '1';
  resize();
  canvas.dataset.impacts = '0';
  canvas.dataset.shakes = '0';
  return { update, impact };
}

/** A 64px diagonal hazard stripe, used on the barrier bands. Made once per scene. */
function makeHazardTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#2a2f3a';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#ffa62b';
  for (let x = -64; x < 128; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 16, 64);
    ctx.lineTo(x + 48, 0);
    ctx.lineTo(x + 32, 0);
    ctx.closePath();
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function backgroundPoints(count, spread, colour, size, opacity) {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < positions.length; i += 1) positions[i] = (Math.random() - 0.5) * spread;
  return new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(positions, 3)),
    new THREE.PointsMaterial({ color: colour, size, transparent: true, opacity }),
  );
}

/**
 * The station section under the board: a metal deck slab with trim and glowing navigation lines,
 * pylons and girders underneath, blinking warning lights and a rear antenna mast.
 * Returns the group and the blinking lights (the render loop animates them).
 */
function buildDeck(width, height) {
  const group = new THREE.Group();
  const lights = [];
  const cx = (width - 1) / 2;
  const cz = (height - 1) / 2;
  const w = width + 0.9; // the tiles plus a half-tile margin on each side
  const d = height + 0.9;
  const minX = cx - w / 2;
  const maxX = cx + w / 2;
  const minZ = cz - d / 2;
  const maxZ = cz + d / 2;
  const railTop = -0.06;

  const plate = new THREE.MeshStandardMaterial({ color: COLOURS.deck, roughness: 0.6, metalness: 0.45 });
  const trim = new THREE.MeshStandardMaterial({ color: COLOURS.deckTrim, roughness: 0.35, metalness: 0.7 });
  const dark = new THREE.MeshStandardMaterial({ color: COLOURS.darkMetal, roughness: 0.7, metalness: 0.4 });
  const nav = new THREE.MeshStandardMaterial({ color: COLOURS.nav, emissive: COLOURS.nav, emissiveIntensity: 0.7 });
  const addBox = (sx, sy, sz, material, x, y, z, shadow = true) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // Deck slab: its top surface sits just under the tiles.
  addBox(w, 0.2, d, plate, cx, -0.18, cz);

  // Raised trim on all four sides, with a thin glowing navigation line along the top.
  const rail = 0.12;
  addBox(rail, 0.06, d, trim, minX + rail / 2, railTop, cz);
  addBox(rail, 0.06, d, trim, maxX - rail / 2, railTop, cz);
  addBox(w, 0.06, rail, trim, cx, railTop, minZ + rail / 2);
  addBox(w, 0.06, rail, trim, cx, railTop, maxZ - rail / 2);
  addBox(0.035, 0.02, d - 0.2, nav, minX + rail / 2, railTop + 0.04, cz, false);
  addBox(0.035, 0.02, d - 0.2, nav, maxX - rail / 2, railTop + 0.04, cz, false);
  addBox(w - 0.2, 0.02, 0.035, nav, cx, railTop + 0.04, minZ + rail / 2, false);
  addBox(w - 0.2, 0.02, 0.035, nav, cx, railTop + 0.04, maxZ - rail / 2, false);

  // Pylons and girders underneath the deck.
  const inset = 0.5;
  const pylonGeometry = new THREE.CylinderGeometry(0.07, 0.09, 1.6, 8);
  for (const [x, z] of [[minX + inset, minZ + inset], [maxX - inset, minZ + inset], [minX + inset, maxZ - inset], [maxX - inset, maxZ - inset]]) {
    const pylon = new THREE.Mesh(pylonGeometry, dark);
    pylon.position.set(x, -1.1, z);
    pylon.castShadow = true;
    group.add(pylon);
  }
  addBox(w - inset * 2, 0.1, 0.1, dark, cx, -1.9, minZ + inset);
  addBox(w - inset * 2, 0.1, 0.1, dark, cx, -1.9, maxZ - inset);
  addBox(0.1, 0.1, d - inset * 2, dark, minX + inset, -1.9, cz);
  addBox(0.1, 0.1, d - inset * 2, dark, maxX - inset, -1.9, cz);

  // Warning lights at the corners, and a beacon on a rear antenna mast.
  let phase = 0;
  const addLight = (x, y, z, radius) => {
    const material = new THREE.MeshStandardMaterial({ color: COLOURS.warning, emissive: COLOURS.warning, emissiveIntensity: 0.6 });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 8), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    lights.push({ material, phase });
    phase += 1.7;
  };
  addLight(minX + 0.12, railTop + 0.05, minZ + 0.12, 0.05);
  addLight(maxX - 0.12, railTop + 0.05, minZ + 0.12, 0.05);
  addLight(minX + 0.12, railTop + 0.05, maxZ - 0.12, 0.05);
  addLight(maxX - 0.12, railTop + 0.05, maxZ - 0.12, 0.05);
  addBox(0.05, 1.3, 0.05, dark, minX + 0.35, 0.6, minZ + 0.35);
  addLight(minX + 0.35, 1.3, minZ + 0.35, 0.06);

  return { group, lights };
}

/**
 * A barrier as parts: a dark plinth, a steel block, a hazard-striped band, a cap and two amber lights.
 * Each part has its own geometry and material and an offset from the tile centre; the caller instances them.
 */
function buildBarrierParts(hazardTexture) {
  const plinthMaterial = new THREE.MeshStandardMaterial({ color: COLOURS.darkMetal, roughness: 0.7, metalness: 0.4 });
  const steelMaterial = new THREE.MeshStandardMaterial({ color: COLOURS.steel, roughness: 0.5, metalness: 0.3 });
  const hazardMaterial = new THREE.MeshStandardMaterial({ map: hazardTexture, roughness: 0.6 });
  const lightMaterial = new THREE.MeshStandardMaterial({ color: COLOURS.hazard, emissive: COLOURS.hazard, emissiveIntensity: 0.8 });
  const part = (geometry, material, x, y, z) => ({ geometry, material, offset: new THREE.Vector3(x, y, z) });
  return [
    part(new THREE.BoxGeometry(0.86, 0.14, 0.86), plinthMaterial, 0, 0.07, 0),
    part(new THREE.BoxGeometry(0.7, 0.6, 0.7), steelMaterial, 0, 0.44, 0),
    part(new THREE.BoxGeometry(0.73, 0.12, 0.73), hazardMaterial, 0, 0.5, 0),
    part(new THREE.BoxGeometry(0.78, 0.08, 0.78), plinthMaterial, 0, 0.78, 0),
    part(new THREE.SphereGeometry(0.035, 8, 6), lightMaterial, -0.2, 0.84, 0.2),
    part(new THREE.SphereGeometry(0.035, 8, 6), lightMaterial, 0.2, 0.84, -0.2),
  ];
}

/** An energy core: a faceted cyan crystal with a bright heart. Its origin is its centre. */
function buildCore() {
  const group = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.26, 0),
    new THREE.MeshStandardMaterial({ color: COLOURS.core, emissive: COLOURS.core, emissiveIntensity: 0.9, roughness: 0.15, metalness: 0.2, flatShading: true, transparent: true, opacity: 0.92 }),
  );
  shell.scale.set(0.8, 1.35, 0.8);
  const heart = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), new THREE.MeshBasicMaterial({ color: 0xe8ffff }));
  heart.scale.set(0.8, 1.35, 0.8);
  group.add(shell, heart);
  return group;
}

/**
 * The escape pod: a white hull on a landing pad, with a green-lit entrance, struts, roof beacon
 * and a glowing marker ring on the floor. The hull lifts when the mission is won.
 */
function buildPod() {
  const pod = new THREE.Group();
  const hull = new THREE.Group();
  pod.add(hull);

  const dark = new THREE.MeshStandardMaterial({ color: COLOURS.darkMetal, roughness: 0.7, metalness: 0.4 });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.48, 0.06, 24), dark);
  pad.position.y = 0.03;
  pad.receiveShadow = true;
  pod.add(pad);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.4, 0.025, 8, 36),
    new THREE.MeshStandardMaterial({ color: COLOURS.podGlow, emissive: COLOURS.podGlow, emissiveIntensity: 0.6 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.075;
  pod.add(ring);

  const hullMaterial = new THREE.MeshStandardMaterial({ color: COLOURS.pod, roughness: 0.32, metalness: 0.35 });
  const hullShape = [[0, 0], [0.2, 0], [0.3, 0.08], [0.34, 0.3], [0.33, 0.6], [0.26, 0.8], [0.14, 0.92], [0, 0.98]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const shell = new THREE.Mesh(new THREE.LatheGeometry(hullShape, 28), hullMaterial);
  shell.position.y = 0.1;
  shell.scale.set(1, 1.2, 1);
  hull.add(shell);

  const glowMaterial = () => new THREE.MeshStandardMaterial({ color: COLOURS.podGlow, emissive: COLOURS.podGlow, emissiveIntensity: 0.4 });
  const bandMaterial = glowMaterial();
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.02, 8, 32), bandMaterial);
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.46;
  hull.add(band);

  // Entrance on the front (+z) side: a dark door with a green light strip above it.
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.4, 0.05), dark);
  door.position.set(0, 0.36, 0.33);
  hull.add(door);
  const doorMaterial = glowMaterial();
  const doorStrip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.06), doorMaterial);
  doorStrip.position.set(0, 0.6, 0.33);
  hull.add(doorStrip);

  // Roof beacon.
  const beaconMaterial = glowMaterial();
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), beaconMaterial);
  beacon.position.set(0, 1.28, 0);
  hull.add(beacon);

  // Three struts from the hull to the pad.
  for (let i = 0; i < 3; i += 1) {
    const angle = (i * Math.PI * 2) / 3 + Math.PI / 6;
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.04), dark);
    strut.position.set(Math.cos(angle) * 0.26, 0.12, Math.sin(angle) * 0.26);
    strut.rotation.z = Math.cos(angle) * 0.2;
    strut.rotation.x = -Math.sin(angle) * 0.2;
    hull.add(strut);
  }

  pod.userData = { hull, ring, glowMaterials: [bandMaterial, doorMaterial, beaconMaterial] };
  return pod;
}

/** A low-poly astronaut built from separate parts, origin at the feet. Legs and arms swing while it moves. */
function buildAstronaut() {
  const group = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color: COLOURS.suit, roughness: 0.55, metalness: 0.05 });
  const trim = new THREE.MeshStandardMaterial({ color: COLOURS.pack, roughness: 0.6, metalness: 0.35 });
  const boot = new THREE.MeshStandardMaterial({ color: COLOURS.pack, roughness: 0.8, metalness: 0.2 });
  const chest = new THREE.MeshStandardMaterial({ color: COLOURS.core, emissive: COLOURS.core, emissiveIntensity: 1.1 });
  const visorMaterial = new THREE.MeshStandardMaterial({ color: COLOURS.visor, emissive: COLOURS.core, emissiveIntensity: 0.7, metalness: 0.85, roughness: 0.12 });
  const add = (geometry, material, x, y, z, parent = group) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // Legs: a hip block and two legs with boots, pivoting at the hip.
  const legL = new THREE.Group();
  legL.position.set(-0.09, 0.42, 0);
  const legR = new THREE.Group();
  legR.position.set(0.09, 0.42, 0);
  group.add(legL, legR);
  for (const leg of [legL, legR]) {
    add(new THREE.BoxGeometry(0.14, 0.34, 0.16), suit, 0, -0.17, 0, leg);
    add(new THREE.BoxGeometry(0.17, 0.1, 0.22), boot, 0, -0.37, 0.02, leg);
  }
  add(new THREE.BoxGeometry(0.34, 0.12, 0.22), trim, 0, 0.44, 0);

  // Torso with a glowing chest panel and a backpack with two tanks.
  add(new THREE.BoxGeometry(0.38, 0.36, 0.26), suit, 0, 0.66, 0);
  add(new THREE.BoxGeometry(0.2, 0.12, 0.02), chest, 0, 0.7, 0.14);
  add(new THREE.BoxGeometry(0.32, 0.36, 0.14), trim, 0, 0.66, -0.2);
  add(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 8), trim, -0.08, 0.7, -0.29).rotation.x = Math.PI / 2;
  add(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 8), trim, 0.08, 0.7, -0.29).rotation.x = Math.PI / 2;

  // Arms pivot at the shoulders.
  const armL = new THREE.Group();
  armL.position.set(-0.25, 0.78, 0);
  const armR = new THREE.Group();
  armR.position.set(0.25, 0.78, 0);
  group.add(armL, armR);
  for (const arm of [armL, armR]) add(new THREE.CapsuleGeometry(0.065, 0.26, 4, 8), suit, 0, -0.17, 0, arm);

  // Helmet: a neck ring, a round helmet with a dark tinted visor band across the front, an antenna and a beacon.
  add(new THREE.TorusGeometry(0.11, 0.03, 8, 16), trim, 0, 0.86, 0).rotation.x = Math.PI / 2;
  add(new THREE.SphereGeometry(0.25, 20, 16), suit, 0, 1.04, 0);
  const visor = add(new THREE.SphereGeometry(0.255, 20, 12, 0, Math.PI, Math.PI * 0.34, Math.PI * 0.26), visorMaterial, 0, 1.04, 0);
  visor.castShadow = false;
  add(new THREE.SphereGeometry(0.04, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 }), -0.09, 1.12, 0.2).castShadow = false;
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 6), trim, 0.08, 1.36, -0.04);
  const beacon = add(new THREE.SphereGeometry(0.03, 8, 6), chest, 0.08, 1.47, -0.04);
  beacon.castShadow = false;

  group.scale.setScalar(ASTRONAUT_SCALE);
  group.userData = { legL, legR, armL, armR, visorLight: visor, chest, react: -10000 };
  return group;
}
