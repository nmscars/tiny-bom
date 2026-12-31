import * as THREE from "three";

// Shared geometry holds only relative displacements. Each Mesh owns its weights.
export function bendAt(z, semi, rise) {
  const u = Math.min(1, Math.max(0, (Math.abs(z) / semi - 0.42) / 0.58));
  return rise * u * u;
}

export function addFlex(geometry, ranges, semi, rise) {
  const p = geometry.attributes.position;
  let start = 0, delta;
  for (const { role, count } of ranges) {
    if (role === "wing" || role === "winglet" || role === "canoe") {
      delta ??= new Float32Array(p.count * 3);
      for (let i = start; i < start + count; i++)
        delta[i * 3 + 1] = bendAt(p.getZ(i), semi, rise);
    }
    start += count;
  }
  if (delta) {
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = [new THREE.BufferAttribute(delta, 3)];
  }
}

// Intersect the actual triangle soup with a span station. Interpolate the
// upper surface along the chord so the hinges follow sweep and dihedral.
function section(geometries, z) {
  let lead = -Infinity, trail = Infinity;
  const lines = [];
  for (const geometry of geometries) {
    const p = geometry.attributes.position.array;
    for (let i = 0; i < p.length; i += 9) {
      let x0, y0;
      for (let j = 0; j < 3; j++) {
        const a = i + j * 3, b = i + ((j + 1) % 3) * 3;
        if ((p[a+2] > z) === (p[b+2] > z)) continue;
        const u = (z - p[a+2]) / (p[b+2] - p[a+2]);
        const x = p[a] + u * (p[b] - p[a]), y = p[a+1] + u * (p[b+1] - p[a+1]);
        lead = Math.max(lead, x);
        trail = Math.min(trail, x);
        if (x0 === undefined) { x0 = x; y0 = y; }
        else lines.push([x0, y0, x, y]);
      }
    }
  }
  const chord = lead - trail;
  if (!(chord > 0.1)) return null;
  return fraction => {
    const x = lead - fraction * chord;
    let y = -Infinity;
    for (const [a,b,c,d] of lines) {
      if (a === c || x < Math.min(a,c) || x > Math.max(a,c)) continue;
      y = Math.max(y, b + (d-b) * (x-a) / (c-a));
    }
    return Number.isFinite(y) ? { x, y, z, chord } : null;
  };
}

export function surfacePanels(geometries, semi, rise, lift, jets) {
  const panels = [], materials = new Map();
  for (const side of [-1, 1]) {
    const sections = new Map();
    function panel(kind, from, to, hinge, edge, drop, travel) {
      const pos = [], flex = [], deploy = [], index = [];
      for (let j = 0; j <= 4; j++) {
        const z = side * semi * (from + (to - from) * j / 4);
        if (!sections.has(z)) sections.set(z, section(geometries, z));
        const at = sections.get(z);
        const a = at?.(hinge), b = at?.(edge);
        if (!a || !b) return;
        const length = Math.abs(a.x-b.x);
        for (const p of [a,b]) {
          pos.push(p.x, p.y + lift + 0.012, z);
          flex.push(0, bendAt(z, semi, rise), 0);
          const free = p === b;
          deploy.push(length * (travel + (free ? Math.sign(edge-hinge)*(1-Math.cos(drop)) : 0)),
            free ? -length * Math.sin(drop) : 0, 0);
        }
        const k = j * 2;
        if (j) index.push(k-2,k-1,k,k,k-1,k+1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos,3));
      g.setIndex(index);
      g.computeVertexNormals();
      g.morphTargetsRelative = true;
      g.morphAttributes.position = [flex,deploy].map(v => new THREE.Float32BufferAttribute(v,3));
      if (!materials.has(kind)) materials.set(kind, new THREE.MeshStandardMaterial({
        color: kind === "spoiler" ? 0x89949f : 0xc6ced6, side: THREE.DoubleSide, roughness: 0.7
      }));
      panels.push({ kind, geometry:g, material:materials.get(kind) });
    }
    // Translate the flaps aft beyond the original trailing edge and the slats forward.
    panel("flap", .23, .46, .76, .995, .62, -.91);
    panel("flap", .465, .70, .76, .995, .62, -.91);
    if (jets) {
      panel("slat", .22, .53, .09, .005, .39, .95);
      panel("slat", .535, .88, .09, .005, .39, .95);
      for (const start of [.30,.43,.56]) panel("spoiler",start,start+.122,.52,.72,-.96,0);
    }
  }
  return panels;
}

export function createSurfaces(descriptors, group) {
  return descriptors.map(({kind,geometry,material}) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.visible = false;
    group.add(mesh);
    return {kind,mesh};
  });
}

export function updateSurfaces(plane, dt, highLift, spoilerTarget, reverserOn, speed, lod) {
  const rig = plane.wingRig;
  if (!rig) return;
  const ease = (old, goal, rate) => goal + (old - goal) * Math.exp(-rate * Math.max(0, dt));
  const load = plane.onGround ? (spoilerTarget ? 0 : Math.min(.55, Math.max(0,(speed-65)/140))) : 1;
  rig.flex = ease(rig.flex, load, 2.4);
  rig.flap = ease(rig.flap, highLift, .68);
  rig.slat = ease(rig.slat, Math.min(1, highLift * 1.35), .95);
  rig.spoiler = ease(rig.spoiler, spoilerTarget, 4.5);
  rig.reverse = ease(rig.reverse, reverserOn ? 1 : 0, 3.2);
  for (const mesh of rig.wings) mesh.morphTargetInfluences[0] = rig.flex;
  for (const {kind,mesh} of rig.panels) {
    mesh.visible = lod > 0 && rig[kind] > .025;
    mesh.morphTargetInfluences[0] = rig.flex;
    mesh.morphTargetInfluences[1] = rig[kind];
  }
  for (const {lamp,y,dy} of rig.lamps) lamp.position.y = y + dy * rig.flex;
  for (const sleeve of plane.reverserPanels) {
    sleeve.visible = lod > 0 && rig.reverse > .02;
    sleeve.position.x = sleeve.userData.stowedX - sleeve.userData.travel * rig.reverse;
    sleeve.scale.x = rig.reverse;
  }
}

export function surfaceTargets(plane, movementPhase, climbing, groundSpeed) {
  const takeoffPhase = movementPhase === "takeoff" || movementPhase === "lineup";
  // Live tracks lack a phase label. Only latch rollout after an airborne transition.
  if (!plane.onGround || groundSpeed < 28 || takeoffPhase) plane.liveRollout = false;
  else if (!movementPhase && plane.wasAirborne && groundSpeed > 45) plane.liveRollout = true;
  plane.wasAirborne = !plane.onGround;
  const rollout = plane.onGround && (movementPhase === "rollout" || (!movementPhase && !!plane.liveRollout));
  const approach = !plane.onGround && !climbing && movementPhase !== "holding" && plane.pos.y < 1800;
  const departure = takeoffPhase || (!plane.onGround && climbing && plane.pos.y < 450) ||
    (!movementPhase && plane.onGround && groundSpeed > 55 && !rollout);
  const highLift = rollout || approach ? 1 : departure ? 0.48 : 0;
  const spoilerTarget = rollout && groundSpeed > 30 ? 1 : 0;
  const reverserOn = rollout && groundSpeed > 45;
  return { highLift, spoilerTarget, reverserOn };
}
