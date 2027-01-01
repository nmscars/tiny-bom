// Airport "brain": runways, the taxiway network and gates, used to finish the
// story for arrivals whose transponder goes quiet: glide down to the right runway,
// roll out, turn off at a real exit, and taxi along real taxiways to a gate.
// World coordinates: x = east, z = south (-north), y = up (metres).
import * as THREE from "three";
import { buildHoldingCircuit, resolveRunwayDesignation, runwayForWind } from "./flight-planning.js";
import { arrivalHoldAlong } from "./runway-sequencing.js";
import { rankGateCandidates } from "./gate-allocation.js";
export { rankGateCandidates } from "./gate-allocation.js";

// Gate allocations at BOM aren't in any free data feed, so arrivals simply head
// for a free gate near where they leave the runway.

const W = (x, north) => new THREE.Vector2(x, -north); // (x, z)


class Heap {
  constructor() { this.a = []; }
  push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a; const top = a[0]; const last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
  get size() { return this.a.length; }
}

function distToSeg(p, a, b) {
  const ab = b.clone().sub(a), t = THREE.MathUtils.clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
  return p.distanceTo(a.clone().addScaledVector(ab, t));
}
function distToPoly(p, flat) {
  let d = Infinity;
  for (let i = 0; i < flat.length; i += 2) {
    const j = (i + 2) % flat.length;
    d = Math.min(d, distToSeg(p, W(flat[i], flat[i + 1]), W(flat[j], flat[j + 1])));
  }
  return d;
}
function closestOnPoly(p, flat) {
  let best = null, bd = Infinity;
  for (let i = 0; i < flat.length; i += 2) {
    const j = (i + 2) % flat.length;
    const a = W(flat[i], flat[i + 1]), b = W(flat[j], flat[j + 1]);
    const ab = b.clone().sub(a), t = THREE.MathUtils.clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
    const q = a.clone().addScaledVector(ab, t);
    const d = p.distanceTo(q);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

const T1_AIRLINES = new Set(["IGO", "AKJ"]);

export class Airport {
  constructor(data) {
    // ---- runways: each physical runway gives two landing directions
    this.ends = [];
    for (const rw of data.runways) {
      const a = W(rw.a[0], rw.a[1]), b = W(rw.b[0], rw.b[1]);
      const len = a.distanceTo(b);
      const ab = b.clone().sub(a).normalize();
      this.ends.push({ name: rw.ends[0], thr: a, dir: ab, len, rw });
      this.ends.push({ name: rw.ends[1], thr: b, dir: ab.clone().negate(), len, rw });
    }
    for (const e of this.ends) e.hdg = (Math.atan2(e.dir.x, -e.dir.y) * 180) / Math.PI; // track in degrees
    this.lastLanding = null;
    this.lastLandingAt = 0;
    this.windRunway = null; // from Mumbai's weather report, when we have one

    // ---- taxiway graph (OSM ways share nodes at junctions, so equal coordinates join up)
    this.nodes = []; // Vector2
    this.adj = []; // [[j, dist]]
    const id = new Map();
    const node = (x, n) => {
      const k = `${x},${n}`;
      if (!id.has(k)) { id.set(k, this.nodes.length); this.nodes.push(W(x, n)); this.adj.push([]); }
      return id.get(k);
    };
    for (const t of data.taxiways) {
      const p = t.p;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const u = node(p[i], p[i + 1]), v = node(p[i + 2], p[i + 3]);
        const d = this.nodes[u].distanceTo(this.nodes[v]);
        this.adj[u].push([v, d]);
        this.adj[v].push([u, d]);
      }
    }
    // keep only the main connected network
    const comp = new Array(this.nodes.length).fill(-1);
    let best = -1, bestSize = 0;
    for (let s = 0, c = 0; s < this.nodes.length; s++) {
      if (comp[s] !== -1) continue;
      let size = 0; const st = [s]; comp[s] = c;
      while (st.length) { const u = st.pop(); size++; for (const [v] of this.adj[u]) if (comp[v] === -1) { comp[v] = c; st.push(v); } }
      if (size > bestSize) { bestSize = size; best = c; }
      c++;
    }
    this.main = comp.map((c) => c === best);

    // ---- runway exits: network nodes lying on a runway centreline
    for (const e of this.ends) {
      e.exits = [];
      this.nodes.forEach((p, i) => {
        if (!this.main[i]) return;
        const rel = p.clone().sub(e.thr);
        const along = rel.dot(e.dir);
        const lat = Math.abs(rel.x * e.dir.y - rel.y * e.dir.x);
        if (lat < 30 && along > 0 && along < e.len) e.exits.push({ node: i, along });
      });
      e.exits.sort((a, b) => a.along - b.along);
    }

    // ---- gates: the aircraft end of each jet bridge, merged when close together
    const terms = data.terminals.map((t) => ({ name: /2/.test(t.name) ? "T2" : /1/.test(t.name) ? "T1" : "GA", p: t.p }));
    const gates = [];
    // Building outlines, to keep every parked plane's nose and tail out of them.
    this.termPolys = data.terminals.map((t) => { const q = []; for (let i = 0; i < t.p.length; i += 2) q.push(W(t.p[i], t.p[i + 1])); return q; });
    // Some stands have a second bridge arm branching off the main bridge (for the
    // second door of a big jet). The end that joins another bridge is its root.
    const bridgeLines = data.bridges.map((br) => { const q = []; for (let i = 0; i < br.length; i += 2) q.push(W(br[i], br[i + 1])); return q; });
    const onOtherBridge = (pt, self) => bridgeLines.some((ln, j) => j !== self && ln.some((q, i) => {
      if (i === 0) return false;
      const a = ln[i - 1], ab = q.clone().sub(a), l2 = ab.lengthSq() || 1;
      const t = Math.max(0, Math.min(1, pt.clone().sub(a).dot(ab) / l2));
      return a.clone().addScaledVector(ab, t).distanceTo(pt) < 3;
    }));
    // Stand lead-in lanes: dead-end taxilanes running up to the terminal. A plane
    // parks along its lane, nose to the building, so the lane sets its heading.
    const lanes = [];
    // (A lane the map leaves unjoined to the network still shows the heading.)
    this.nodes.forEach((n, i) => {
      if (this.adj[i].length !== 1) return;
      let prev = i, cur = this.adj[i][0][0];
      while (n.distanceTo(this.nodes[cur]) < 25 && this.adj[cur].length === 2) {
        const nx = this.adj[cur][0][0] === prev ? this.adj[cur][1][0] : this.adj[cur][0][0];
        prev = cur; cur = nx;
      }
      const back = this.nodes[cur];
      if (n.distanceTo(back) < 12) return;
      lanes.push({ end: n, out: back.clone().sub(n).normalize(), used: false });
    });
    // Each gate's bridge ends in an arm that can move (see jet-bridges.js). The
    // rest of the bridge, up to where the arm is hinged, never moves.
    data.bridgeArms = [];
    data.bridgeFixed = data.bridges.map((br) => br);
    const addArm = (bi, line, gate) => {
      const cab = line[line.length - 1];
      let i = line.length - 1;
      while (i > 0 && line[i - 1].distanceTo(cab) < 10) i--;
      if (i === 0) return; // too short to move
      const a = line[i - 1], d = a.distanceTo(cab);
      // hinge: at a corner of the bridge, or part of the way along a long straight one
      const root = d > 26 ? cab.clone().lerp(a, 24 / d) : a.clone();
      const fixed = line.slice(0, i).map((q) => q.clone());
      if (d > 26) fixed.push(root);
      data.bridgeFixed[bi] = fixed.length > 1 ? fixed.flatMap((q) => [q.x, -q.y]) : [];
      data.bridgeArms.push({ gate, root, cab: cab.clone() });
    };
    for (const [bi, br] of data.bridges.entries()) {
      const s = W(br[0], br[1]), e = W(br[br.length - 2], br[br.length - 1]);
      let term = null, dS = Infinity, dE = Infinity;
      for (const t of terms) {
        const a = distToPoly(s, t.p), b = distToPoly(e, t.p);
        if (Math.min(a, b) < Math.min(dS, dE)) { term = t; dS = a; dE = b; }
      }
      if (!term || Math.min(dS, dE) > 120) continue;
      // An end inside the building outline is the end attached to the terminal.
      const tpoly = []; for (let i = 0; i < term.p.length; i += 2) tpoly.push(W(term.p[i], term.p[i + 1]));
      const within = (q) => { let c = false; for (let i = 0, j = tpoly.length - 1; i < tpoly.length; j = i++) { const a = tpoly[i], b = tpoly[j]; if ((a.y > q.y) !== (b.y > q.y) && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
      if (within(s)) dS = -dS;
      if (within(e)) dE = -dE;
      if (onOtherBridge(s, bi)) dS = -Infinity;
      if (onOtherBridge(e, bi)) dE = -Infinity;
      if (dS < 0 && dE < 0) continue; // wholly inside the building: not a usable bridge
      // A jet bridge meets the side of the plane at a right angle, so the plane lies
      // square to the bridge's last stretch, nose toward the terminal.
      const line = [];
      for (let i = 0; i < br.length; i += 2) line.push(W(br[i], br[i + 1]));
      if (dE < dS) line.reverse(); // now runs from the terminal to the cab
      const cab = line[line.length - 1];
      let k = line.length - 2;
      while (k > 0 && line[k].distanceTo(cab) < 6) k--;
      const reach = cab.clone().sub(line[k]); // last stretch, toward the plane
      if (reach.length() < 1) continue;
      reach.normalize();
      const face = closestOnPoly(cab, term.p); // nearest wall of the terminal
      const out = new THREE.Vector2(-reach.y, reach.x);
      if (out.dot(cab.clone().sub(face)) < 0) out.negate();
      // the cab docks at the left door; the fuselage centreline is ~2.5 m further on
      let door = cab.clone().addScaledVector(reach, 2.5);
      // If a stand lane leads up to this bridge, the plane lies along that lane
      // (nose to the terminal) and the bridge reaches out to its door.
      // A narrowbody lying along the lane must not have any jet bridge through it.
      const bridgeThrough = (centre, u) => {
        const v = new THREE.Vector2(-u.y, u.x);
        return bridgeLines.some((ln, j) => {
          let hits = 0;
          for (let i = 0; i + 1 < ln.length; i++) {
            const a = ln[i], b = ln[i + 1], n = Math.ceil(a.distanceTo(b));
            for (let k = 0; k <= n; k++) {
              const q = a.clone().lerp(b, k / n).sub(centre);
              if (Math.abs(q.dot(u)) < 19 && Math.abs(q.dot(v)) < 2.5) hits++;
            }
          }
          return hits > 2;
        });
      };
      const candidates = [];
      for (const ln of lanes) {
        if (ln.used) continue;
        // the lane must run away from the terminal wall next to this bridge
        const away = ln.end.clone().sub(face);
        if (away.lengthSq() < 1 || ln.out.dot(away.normalize()) < 0.3) continue;
        const rel = cab.clone().sub(ln.end), along = rel.dot(ln.out);
        const lat = Math.abs(rel.x * ln.out.y - rel.y * ln.out.x);
        if (along > 15 || along < -110 || lat >= 30) continue;
        candidates.push({ ln, lat });
      }
      candidates.sort((a, b) => a.lat - b.lat);
      let lane = null;
      for (const { ln } of candidates) {
        const along = cab.clone().sub(ln.end).dot(ln.out);
        const c = ln.end.clone().addScaledVector(ln.out, along + 38 * 0.4);
        if (!bridgeThrough(c, ln.out)) { lane = ln; break; }
      }
      if (lane) {
        const along = cab.clone().sub(lane.end).dot(lane.out);
        const centre = lane.end.clone().addScaledVector(lane.out, along);
        out.copy(lane.out);
        door = centre;
      }
      const shared = gates.find((g) => g.door.distanceTo(door) < 28);
      if (shared) { addArm(bi, line, shared); continue; } // a second bridge at the same stand
      if (lane) lane.used = true;
      // how much room there is in front of the door before the terminal wall
      let room = 0;
      while (room < 60 && !within(door.clone().addScaledVector(out, -(room + 0.5)))) room += 0.5;
      const gate = { door, out, term: term.name, busy: null, bridge: true, room, lane };
      gates.push(gate);
      addArm(bi, line, gate);
    }
    // Passengers board on the left. Where the map paired a stand with a bridge on the
    // plane's right (usually its neighbour's), move the bridge to the stand it belongs to.
    const armsOf = (g) => data.bridgeArms.filter((a) => a.gate === g);
    const onLeft = (root, at, away) => (root.y - at.y) * away.x - (root.x - at.x) * away.y > 4; // away: from the nose to the tail
    // a bridge that starts straight ahead of the nose can still curl round to the left door
    const dead = (root, at, away) => at.clone().sub(root).dot(away) > 18 && Math.abs((root.y - at.y) * away.x - (root.x - at.x) * away.y) <= 4;
    const wrong = gates.filter((g) => { const m = g.door.clone().addScaledVector(g.out, 14), a = armsOf(g); return a.length && !a.some((q) => onLeft(q.root, m, g.out)); });
    const homes = [];
    for (const g of wrong) {
      const arm = armsOf(g)[0];
      let best = null;
      for (const ln of lanes) {
        const holder = gates.find((q) => q.lane === ln);
        const along = THREE.MathUtils.clamp(arm.cab.clone().sub(ln.end).dot(ln.out), -8, 14), door = ln.end.clone().addScaledVector(ln.out, along);
        // where the front door would be: on the left, a little behind the stand's nose mark
        const skin = door.clone().addScaledVector(ln.out, 3).add(new THREE.Vector2(-ln.out.y, ln.out.x).multiplyScalar(5));
        const d = skin.distanceTo(arm.root), turn = Math.abs(arm.cab.clone().sub(arm.root).angleTo(skin.clone().sub(arm.root)));
        if (d < 6 || d > 42 || Math.min(turn, Math.PI * 2 - turn) > 1.55 || !(onLeft(arm.root, door, ln.out) || dead(arm.root, door, ln.out))) continue;
        if (!best || d < best.d) best = { ln, holder, door, d };
      }
      homes.push({ g, arm, best });
    }
    for (const { g } of homes) g.was = { door: g.door, out: g.out, lane: g.lane };
    for (const { g, arm, best } of homes) {
      const keeper = best && best.holder && !wrong.includes(best.holder) ? best.holder : null;
      if (keeper) { arm.gate = keeper; g.bridge = false; } // a big jet there uses it for its second door
      else if (best) { g.door = best.door; g.out = best.ln.out.clone(); g.lane = best.ln; }
      else g.bridge = false;
    }
    // a stand that lost its bridge this way is still a stand: passengers use steps there
    for (const { g } of homes) if (g.bridge && !gates.some((q) => q !== g && q.door.distanceTo(g.was.door) < 30) && g.door.distanceTo(g.was.door) > 30)
      gates.push({ ...g, door: g.was.door, out: g.was.out, lane: g.was.lane, bridge: false, was: undefined });
    // access point: the taxiway node in front of each gate
    for (const g of gates) {
      const front = g.door.clone().addScaledVector(g.out, 70);
      let bi = -1, bd = Infinity;
      this.nodes.forEach((p, i) => { if (!this.main[i]) return; const d = p.distanceTo(front); if (d < bd) { bd = d; bi = i; } });
      g.access = bi;
      g.accessDist = bd;
    }
    this.gates = gates.filter((g) => g.access >= 0 && g.accessDist < 260);

    // ---- private jets: parking spots on the aprons beside the General Aviation terminal
    // and its hangars (no jet bridges there, so lay out a grid of stands on the apron)
    const ga = terms.find((t) => t.name === "GA");
    if (ga) {
      // all shapes here are flat [x, north, x, north, ...] arrays
      const centre = (f) => { let x = 0, y = 0; const n = f.length / 2; for (let i = 0; i < f.length; i += 2) { x += f[i]; y += f[i + 1]; } return W(x / n, y / n); };
      const inside = (pt, f) => {
        let c = false;
        for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) {
          const a = W(f[i], f[i + 1]), b = W(f[j], f[j + 1]);
          if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) c = !c;
        }
        return c;
      };
      const gaC = centre(ga.p);
      const others = terms.filter((t) => t !== ga).map((t) => centre(t.p));
      const sheds = [ga.p, ...(data.hangars || []).map((h) => h.p).filter((f) => centre(f).distanceTo(gaC) < 700)];
      for (const ap of data.aprons || []) {
        const c = centre(ap);
        if (c.distanceTo(gaC) > 450 || others.some((o) => o.distanceTo(c) < c.distanceTo(gaC))) continue;
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (let i = 0; i < ap.length; i += 2) { const q = W(ap[i], ap[i + 1]); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
        for (let x = x0 + 20; x < x1 - 20; x += 36) for (let y = y0 + 20; y < y1 - 20; y += 36) {
          const spot = new THREE.Vector2(x, y);
          if (!inside(spot, ap) || distToPoly(spot, ap) < 18) continue;
          // nose towards the nearest hangar / GA building
          let face = null, fd = Infinity;
          for (const sh of sheds) { const f = closestOnPoly(spot, sh), d = f.distanceTo(spot); if (d < fd) { fd = d; face = f; } }
          if (!face || fd < 15) continue;
          const out = spot.clone().sub(face).normalize();
          const door = spot.clone().addScaledVector(out, -38 * 0.32);
          let bi = -1, bd = Infinity;
          this.nodes.forEach((q, i) => { if (!this.main[i]) return; const d = q.distanceTo(spot); if (d < bd) { bd = d; bi = i; } });
          if (bi < 0 || bd > 300) continue;
          this.gates.push({ door, out, term: "GA", busy: null, access: bi, accessDist: bd, apron: true });
        }
      }
    }

    // ---- remote stands: open apron spots near T1 / T2 with no jet bridge. Turboprops
    // park here, and jets do when every bridge gate is taken; passengers use stairs.
    const mainTerms = terms.filter((t) => t.name !== "GA");
    const tCentre = (f) => { let x = 0, y = 0; const n = f.length / 2; for (let i = 0; i < f.length; i += 2) { x += f[i]; y += f[i + 1]; } return W(x / n, y / n); };
    const insideP = (pt, f) => {
      let c = false;
      for (let i = 0, j = f.length - 2; i < f.length; j = i, i += 2) {
        const a = W(f[i], f[i + 1]), b = W(f[j], f[j + 1]);
        if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) c = !c;
      }
      return c;
    };
    const contact = this.gates.filter((g) => g.bridge).map((g) => g.door.clone().addScaledVector(g.out, 12));
    const gaT = terms.find((t) => t.name === "GA");
    const gaCentre = gaT ? tCentre(gaT.p) : null;
    const remote = [];
    // near a runway centreline (within its length)? then it isn't a parking spot
    const nearRunway = (pt, m) => this.ends.some((e) => {
      const v = pt.clone().sub(e.thr), along = v.dot(e.dir);
      return along > -150 && along < e.len + 150 && Math.abs(v.x * e.dir.y - v.y * e.dir.x) < m;
    });
    const onApron = (pt) => (data.aprons || []).some((ap) => insideP(pt, ap) || distToPoly(pt, ap) < 25);
    // marked stands from the map (lead-in lines): park at the end away from the taxiway
    for (const st of data.stands || []) {
      const a = W(st[0], st[1]), b = W(st[st.length - 2], st[st.length - 1]);
      const near = (q) => { let bi = -1, bd = Infinity; this.nodes.forEach((n, i) => { if (!this.main[i]) return; const d = n.distanceTo(q); if (d < bd) { bd = d; bi = i; } }); return [bi, bd]; };
      const [ia, da] = near(a), [ib, db] = near(b);
      const [spot, entry, bi, bd] = da > db ? [a, b, ib, db] : [b, a, ia, da];
      if (bi < 0 || bd > 320 || nearRunway(spot, 160) || contact.some((d) => d.distanceTo(spot) < 60) || remote.some((r) => r.spot.distanceTo(spot) < 40)) continue;
      let term = null, td = Infinity;
      for (const t of mainTerms) { const d = distToPoly(spot, t.p); if (d < td) { td = d; term = t.name; } }
      if (!term) continue;
      remote.push({ spot, out: entry.clone().sub(spot).normalize(), term, access: bi, accessDist: bd });
    }
    // dead-end taxilanes on the aprons are stand lead-ins: park at the end
    this.nodes.forEach((n, i) => {
      if (!this.main[i] || this.adj[i].length !== 1) return;
      if (nearRunway(n, 160) || !onApron(n)) return;
      if (gaCentre && n.distanceTo(gaCentre) < 450) return;
      if (contact.some((d) => d.distanceTo(n) < 70) || remote.some((r) => r.spot.distanceTo(n) < 40)) return;
      let term = null, td = Infinity;
      for (const t of mainTerms) { const d = distToPoly(n, t.p); if (d < td) { td = d; term = t.name; } }
      if (!term || td > 900 || td < 30) return;
      // walk back along the lane ~60 m for the access point
      let prev = i, cur = this.adj[i][0][0], walked = this.adj[i][0][1];
      while (walked < 60 && this.adj[cur].length === 2) {
        const nx = this.adj[cur][0][0] === prev ? this.adj[cur][1] : this.adj[cur][0];
        prev = cur; cur = nx[0]; walked += nx[1];
      }
      if (walked < 12) return;
      const out = this.nodes[this.adj[i][0][0]].clone().sub(n).normalize();
      remote.push({ spot: n.clone(), out, term, access: cur, accessDist: walked });
    });
    // open apron beside the taxilanes (east of T1, the T2 remote bays): nose-in to the lane
    const segs = [];
    this.adj.forEach((list, u) => { if (this.main[u]) for (const [v] of list) if (v > u) segs.push([this.nodes[u], this.nodes[v], u, v]); });
    const segDist = (pt) => {
      let best = Infinity;
      for (const [a, b] of segs) {
        const ab = b.clone().sub(a), l2 = ab.lengthSq();
        const t = l2 ? Math.min(1, Math.max(0, pt.clone().sub(a).dot(ab) / l2)) : 0;
        best = Math.min(best, a.clone().addScaledVector(ab, t).distanceTo(pt));
      }
      return best;
    };
    const inApron = (pt) => (data.aprons || []).some((ap) => insideP(pt, ap) && distToPoly(pt, ap) > 14);
    for (const [a, b, u, v] of segs) {
      const ab = b.clone().sub(a), len = ab.length();
      if (len < 1) continue;
      const dir = ab.clone().divideScalar(len), perp = new THREE.Vector2(-dir.y, dir.x);
      for (let t = 30; t < len - 20; t += 46) {
        const on = a.clone().addScaledVector(dir, t);
        for (const sgn of [1, -1]) {
          // The plane (about 38 m long) parks centred here, nose away from the lane:
          // 46 m out keeps its tail ~27 m from the lane centre, clear of a passing wing.
          const spot = on.clone().addScaledVector(perp, 46 * sgn);
          const tail = on.clone().addScaledVector(perp, 27 * sgn), nose = on.clone().addScaledVector(perp, 65 * sgn);
          if (!inApron(spot) || nearRunway(spot, 220) || segDist(spot) < 40 || segDist(tail) < 25 || segDist(nose) < 25) continue;
          if (gaCentre && spot.distanceTo(gaCentre) < 450) continue;
          if (contact.some((d) => d.distanceTo(spot) < 75) || remote.some((r) => r.spot.distanceTo(spot) < 50)) continue;
          let term = null, td = Infinity;
          for (const tt of mainTerms) { const d = distToPoly(spot, tt.p); if (d < td) { td = d; term = tt.name; } }
          if (!term || td > 1200) continue;
          const acc = t < len / 2 ? u : v;
          remote.push({ spot, out: perp.clone().multiplyScalar(-sgn), term, access: acc, accessDist: this.nodes[acc].distanceTo(spot) });
        }
      }
    }
    for (const r of remote) {
      const door = r.spot.clone().addScaledVector(r.out, -38 * 0.32);
      this.gates.push({ door, out: r.out, term: r.term, busy: null, access: r.access, accessDist: r.accessDist, remote: true });
    }
  }

  // Is there room at this gate for a plane of this wingspan, given who's parked next door?
  // Parked planes are rectangles (length x wingspan) centred on the stand point,
  // pointing along the stand's direction. Two stands clash if those rectangles,
  // grown by a 5 m safety margin, overlap - whichever way each stand faces.
  // How far out from the jet-bridge door the plane's middle sits. The door is near
  // the nose, so a long-haul jet parks further out than a narrowbody; otherwise
  // its nose would end up inside the terminal. Remote stands are fixed spots.
  standDist(g, len) {
    const L = len || g.len || 38;
    // keep the nose at least 4 m clear of the wall (the roof overhangs it a little)
    return g.bridge ? Math.max(38 * 0.32, L * 0.4, L / 2 + 4 - (g.room ?? 60)) : 38 * 0.32;
  }

  footprint(g, span, len) {
    const c = g.door.clone().addScaledVector(g.out, this.standDist(g, len));
    const u = g.out.clone().normalize(), v = new THREE.Vector2(-u.y, u.x);
    return { c, u, v, hu: (len || 38) / 2 + 2.5, hv: (span || 36) / 2 + 2.5 };
  }
  clash(a, b) {
    const d = b.c.clone().sub(a.c);
    for (const ax of [a.u, a.v, b.u, b.v]) {
      const ra = a.hu * Math.abs(a.u.dot(ax)) + a.hv * Math.abs(a.v.dot(ax));
      const rb = b.hu * Math.abs(b.u.dot(ax)) + b.hv * Math.abs(b.v.dot(ax));
      if (Math.abs(d.dot(ax)) > ra + rb) return false;
    }
    return true;
  }
  fits(g, span, len) {
    const me = this.footprint(g, span, len || (span > 50 ? 66 : 40));
    // nose and tail must stay out of the buildings
    for (const k of [-1, 1]) {
      const end = me.c.clone().addScaledVector(me.u, k * (me.hu - 2.5));
      if (this.inBuilding(end)) return false;
    }
    for (const h of this.gates) {
      if (h === g || !h.busy) continue;
      if (h.door.distanceTo(g.door) > 160) continue;
      if (this.clash(me, this.footprint(h, h.span, h.len))) return false;
    }
    return true;
  }

  inBuilding(p) {
    return (this.termPolys || []).some((P) => {
      let c = false;
      for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; }
      return c;
    });
  }

  occupy(g, hex, span, len) {
    g.busy = hex;
    g.span = span || 36;
    g.len = len || (g.span > 50 ? 66 : 40);
    g.standDist = this.standDist(g, g.len);
  }

  setWind(wind) {
    this.windRunway = runwayForWind(wind, this.ends);
    // A strong opposing wind can supersede an older observed main runway.
    // Retain explicit board assignments and all routes already in motion.
    const observed=this.ends.find(e=>e.name===this.lastLanding);
    this.windOverride=null;
    if(!observed || !["09","27"].includes(observed.name) || wind?.wdir==null)return;
    const tail=-wind.wspd*Math.cos((wind.wdir-observed.hdg)*Math.PI/180);
    if(tail>10 && this.windRunway!==observed.name)this.windOverride=this.windRunway;
  }

  // Best guess at the runway in use when no flight says: a landing seen in the
  // last half hour, then the wind, then the last landing seen, then 27.
  defaultEnd() {
    const by = (n) => n && this.ends.find((e) => e.name === n);
    if (this.windOverride && by(this.windOverride))return by(this.windOverride);
    if (this.lastLanding && Date.now() - this.lastLandingAt < 30 * 60e3) return by(this.lastLanding);
    return by(this.windRunway) || by(this.lastLanding) || by("27") || this.ends[0];
  }

  resolveRunway(value, preferred = null) {
    const name = resolveRunwayDesignation(value, this.ends.map((e) => e.name), preferred);
    return name ? this.ends.find((e) => e.name === name) || null : null;
  }

  // Use the exact runway supplied for this flight first. If it is not yet assigned,
  // infer the active direction from recent actual departures/arrivals on the board,
  // then recent observed landings. The final 27 fallback is explicitly an estimate.
  chooseDepartureRunway(boardRunway, boardList = []) {
    const direct = this.resolveRunway(boardRunway, this.lastLanding);
    if (direct) return { name: direct.name, source: "departure board" };

    const now = Date.now();
    if(this.windOverride)return {name:this.windOverride,source:"wind report"};
    const recent = boardList
      .filter((f) => f.dir === "dep" && f.runway && f.timeKind === "runway" && f.time && now >= f.time && now - f.time < 2 * 3600e3)
      .sort((a, b) => b.time - a.time);
    for (const flight of recent.slice(0, 8)) {
      const end = this.resolveRunway(flight.runway);
      if (end) return { name: end.name, source: "recent departure board traffic" };
    }

    if (this.lastLanding && now - this.lastLandingAt < 30 * 60e3) {
      return { name: this.lastLanding, source: "recent observed landing" };
    }
    if (this.windRunway) return { name: this.windRunway, source: "wind report" };
    const fallback = this.defaultEnd();
    return fallback ? { name: fallback.name, source: "estimated default" } : null;
  }

  // Which runway is this aircraft lining up for? Returns the runway end or null.
  matchRunway(pos2, trackDeg) {
    let best = null, bestScore = Infinity;
    for (const e of this.ends) {
      let dh = Math.abs(((trackDeg - e.hdg + 540) % 360) - 180);
      const rel = pos2.clone().sub(e.thr);
      const along = rel.dot(e.dir); // negative = still before the threshold
      const lat = Math.abs(rel.x * e.dir.y - rel.y * e.dir.x);
      if (along > e.len * 0.5 || along < -30000) continue;
      const score = dh * 60 + lat + (along > 0 ? along : 0);
      if (dh < 40 && lat < 2500 + 0.15 * Math.abs(along) && score < bestScore) { best = e; bestScore = score; }
    }
    return best;
  }

  // Fallback: the runway end most nearly ahead of the plane, for planes on a base turn.
  anyRunway(pos2, trackDeg) {
    let best = null, bd = Infinity;
    for (const e of this.ends) {
      const dh = Math.abs(((trackDeg - e.hdg + 540) % 360) - 180);
      const toThr = e.thr.clone().sub(pos2);
      const before = -toThr.dot(e.dir) < 0 ? 0 : 3000; // prefer approaching from the right side
      const s = dh * 40 + toThr.length() * 0.3 + before;
      if (s < bd) { bd = s; best = e; }
    }
    return best;
  }

  // cost(a, b, metres), when given, makes some taxiways more attractive than others
  route(from, to, cost = null) {
    const n = this.nodes.length;
    const dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1);
    const h = new Heap();
    dist[from] = 0; h.push(0, from);
    while (h.size) {
      const [d, u] = h.pop();
      if (u === to) break;
      if (d > dist[u]) continue;
      for (const [v, w] of this.adj[u]) {
        const nd = d + (cost ? cost(this.nodes[u], this.nodes[v], w) : w);
        if (nd < dist[v]) { dist[v] = nd; prev[v] = u; h.push(nd, v); }
      }
    }
    if (!isFinite(dist[to])) return null;
    const path = [];
    for (let u = to; u !== -1; u = prev[u]) path.push(this.nodes[u]);
    return path.reverse();
  }

  nearestNode(p) {
    let bi = -1, bd = Infinity;
    this.nodes.forEach((q, i) => { if (!this.main[i]) return; const d = q.distanceTo(p); if (d < bd) { bd = d; bi = i; } });
    return bi;
  }

  // Terminal 1 is used only by IndiGo and Akasa (domestic). Everyone else, and their
  // international flights, use Terminal 2. Nothing on screen names the terminal.
  // Private jets park by the General Aviation terminal and hangars.
  terminalFor(airlineCode, intl, priv) {
    if (priv) return "GA";
    return T1_AIRLINES.has(airlineCode) && !intl ? "T1" : "T2";
  }

  // Free stands for a plane: turboprops go to remote (stairs) stands; jets take a
  // jet-bridge gate and fall back to a remote stand when every bridge is taken.
  // At Terminal 2, international carriers come first: IndiGo and Akasa planes
  // there (their international flights) only get a jet bridge while enough
  // bridges stay free for other airlines; otherwise they park at a remote stand.
  t2Yields(airlineCode) { return T1_AIRLINES.has(airlineCode); }

  standPool(term, span, prop, yields = false, len = undefined) {
    // length matters as much as span: a long jet's nose or tail can reach the next stand
    const free = (f) => this.gates.filter((g) => !g.busy && f(g) && this.fits(g, span, len));
    if (term === "GA") return free((g) => g.term === "GA");
    const remoteHere = () => free((g) => g.remote && g.term === term);
    const remoteAny = () => free((g) => g.remote && g.term !== "GA");
    if (prop) {
      let pool = remoteHere();
      if (!pool.length) pool = remoteAny();
      if (!pool.length) pool = free((g) => !g.remote && g.term === term);
      return pool;
    }
    let pool = free((g) => !g.remote && g.term === term);
    if (!pool.length && term === "T2") pool = free((g) => !g.remote && g.term !== "T1" && g.term !== "GA");
    if (yields && term === "T2") {
      const T2_BRIDGES_KEPT_FOR_INTERNATIONAL = 8;
      const freeBridges = free((g) => !g.remote && g.term === "T2").length;
      if (freeBridges <= T2_BRIDGES_KEPT_FOR_INTERNATIONAL) pool = [];
    }
    if (!pool.length) pool = remoteHere();
    if (!pool.length) pool = remoteAny();
    return pool;
  }

  pickGate(airlineCode, near, span, intl, priv, prop, len) {
    const term = this.terminalFor(airlineCode, intl, priv);
    const yields = !priv && this.t2Yields(airlineCode);
    let pool = this.standPool(term, span, prop, yields, len);
    // terminal full: a live plane takes the spot of one we only placed from the schedule
    if (!pool.length && this.evict && !(yields && term === "T2")) {
      // only a stand the newcomer actually fits in once the scheduled plane is gone
      const fitsWithout = (x) => { const who = x.busy; x.busy = null; const ok = this.fits(x, span, len); x.busy = who; return ok; };
      const g = this.gates.find((x) => x.term === term && x.busy && fitsWithout(x) && this.evict(x.busy));
      if (g) { g.busy = null; pool = [g]; }
    }
    if (!pool.length) return null;
    // Prefer the closest compatible stand, with stable tie-breaks.
    return rankGateCandidates(pool, near)[0];
  }

  // ---------- planning ----------
  // Build a full path: approach (in the air), touchdown, rollout, exit, taxi, park.
  // Each waypoint: {x, y, z, v} with v = target speed in m/s at that point.
  planLanding(pos, trackDeg, speed, plane) {
    const p2 = new THREE.Vector2(pos.x, pos.z);
    const hintedRunway = this.resolveRunway(plane?.boardRunway);
    const headingDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
    const hintedRel = hintedRunway ? p2.clone().sub(hintedRunway.thr) : null;
    const hintedAlong = hintedRel?.dot(hintedRunway.dir) ?? Infinity;
    const hintIsPlausible = hintedRunway && hintedAlong < 1000 && hintedAlong > -30000 &&
      headingDiff(trackDeg, hintedRunway.hdg) < 90;
    const e = (hintIsPlausible ? hintedRunway : null) ||
      this.matchRunway(p2, trackDeg) || this.anyRunway(p2, trackDeg);
    if (!e) return null;
    this.lastLanding = e.name;
    this.windOverride=null;
    this.lastLandingAt = Date.now();
    const pts = [];
    const vApp = THREE.MathUtils.clamp(speed, 60, 95);
    const vTd = 68;
    const td = e.thr.clone().addScaledVector(e.dir, 380);
    const rel = p2.clone().sub(e.thr);
    const along = rel.dot(e.dir);
    const lat = Math.abs(rel.x * e.dir.y - rel.y * e.dir.x);
    pts.push({ x: pos.x, y: pos.y, z: pos.z, v: vApp });
    const fwd = new THREE.Vector2(Math.sin((trackDeg * Math.PI) / 180), -Math.cos((trackDeg * Math.PI) / 180));
    const dh = Math.abs(((trackDeg - e.hdg + 540) % 360) - 180);
    if (along > -300) return null; // already over the runway or past it: nothing sensible to draw
    if (dh > 120) return null; // heading away from this runway (downwind): don't fake the circuit

    // Only board-confirmed arrivals receive a finite holding circuit, and only when
    // they are established on a plausible inbound track with enough room to join it.
    // Aircraft already on base/final bypass the hold instead of being sent backwards.
    const holdArrival = plane?.boardArrival === true && along <= -15000 && along >= -30000 && lat < 2500 && dh < 70;
    if (holdArrival) {
      const entryAlong = -13000, fixAlong = -9000;
      const entry = e.thr.clone().addScaledVector(e.dir, entryAlong);
      const fix = e.thr.clone().addScaledVector(e.dir, fixAlong);
      if (dh > 30) {
        const lead = p2.clone().addScaledVector(fwd, Math.min(900, Math.max(400, speed * 6)));
        if (lead.clone().sub(e.thr).dot(e.dir) < entryAlong) {
          pts.push({ x: lead.x, y: pos.y, z: lead.y, v: vApp });
        }
      }
      const holdAltitude = Math.max(300, pos.y);
      pts.push({ x: entry.x, y: holdAltitude, z: entry.y, v: vApp });
      const circuit = buildHoldingCircuit(
        { x: fix.x, z: fix.y },
        { x: e.dir.x, z: e.dir.y },
        { radius: 800, legLength: 3200, altitude: holdAltitude, speed: Math.max(60, vApp * 0.88), arcSegments: 8 },
      );
      pts.push(...circuit);
    } else if (lat < 450 && dh < 35) {
      // On final (or near enough): carry straight on to the threshold.
    } else if (along < -2500) {
      // Not yet lined up: carry on briefly, then join the final approach at a point that is
      // always ahead of the plane, never behind it.
      const finAlong = Math.max(along * 0.55, -9000);
      const fin = e.thr.clone().addScaledVector(e.dir, Math.min(finAlong, -1800));
      if (dh > 30) {
        const lead = p2.clone().addScaledVector(fwd, Math.min(900, Math.max(400, speed * 6)));
        if (lead.clone().sub(e.thr).dot(e.dir) < finAlong) pts.push({ x: lead.x, z: lead.y, v: vApp });
      }
      pts.push({ x: fin.x, z: fin.y, v: vApp });
    } else {
      return null; // close in but well off the centreline: we can't honestly guess its path
    }
    // Board-confirmed arrivals wait at a defined point before the runway threshold.
    const holdAlong = plane?.boardArrival === true ? arrivalHoldAlong(along) : null;
    if (holdAlong !== null) {
      const holdPoint = e.thr.clone().addScaledVector(e.dir, holdAlong);
      pts.push({
        x: holdPoint.x, z: holdPoint.y,
        y: Math.max(25, Math.min(120, 15 + Math.abs(holdAlong) * 0.045)),
        v: Math.max(60, vApp * 0.85), arrivalHold: true,
      });
    }
    const thresholdIndex = pts.length;
    pts.push({ x: e.thr.x, z: e.thr.y, v: vTd + 4, ground: false });
    const touchdownIndex = pts.length;
    pts.push({ x: td.x, z: td.y, y: 0, v: vTd, touchdown: true });
    // A real approach never doubles back: no leg may turn more than ~100 degrees from the
    // one before (starting from the plane's own heading). If ours would, don't draw it.
    {
      const hd = (a, b) => (Math.atan2(b.x - a.x, -(b.z - a.z)) * 180) / Math.PI;
      const diff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
      const holdStartIndex = pts.findIndex((point) => point.holdingStart);
      const holdEndIndex = pts.findIndex((point) => point.holdingEnd);
      let prev = trackDeg;
      for (let i = 1; i < pts.length; i++) {
        // Validate the join into the hold and the return to final, but do not
        // reject the intentional 180-degree turns inside the racetrack itself.
        if (holdStartIndex >= 0 && i > holdStartIndex && i <= holdEndIndex) continue;
        if (holdEndIndex >= 0 && i === holdEndIndex + 1) prev = e.hdg;
        const h = hd(pts[i - 1], pts[i]);
        if (diff(h, prev) > 100) return null;
        prev = h;
      }
    }
    // altitude: steady descent to the threshold (15 m) then touchdown
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      if (pts[i].y === undefined) pts[i].y = Math.max(15, pos.y * (1 - acc / total));
    }
    pts[thresholdIndex].y = 15;
    pts[touchdownIndex].y = 0;

    // rollout to an exit 1.2 – 2.6 km down the runway (shorter for small aircraft)
    const minRoll = plane.span < 30 ? 700 : 1300;
    const exits = e.exits.filter((x) => x.along > 380 + minRoll && x.along < e.len - 200);
    const firstExit = exits[0] ? this.nodes[exits[0].node] : e.thr;
    const gate = this.pickGate(plane.airline, firstExit, plane.span, plane.intl, plane.priv, plane.prop, plane.len);
    let taxi = null, exitUsed = null;
    for (const ex of exits.slice(0, 6)) {
      if (!gate) break;
      const r = this.route(ex.node, gate.access);
      if (r) { taxi = r; exitUsed = ex; break; }
    }
    if (!taxi || !gate) {
      // no route: roll out and stop on the runway
      const stop = e.thr.clone().addScaledVector(e.dir, Math.min(e.len - 300, 380 + minRoll + 600));
      pts.push({ x: stop.x, z: stop.y, y: 0, v: 0 });
      return { pts, runway: e.name, gate: null, holding: holdArrival, runwaySource: plane?.boardRunway ? "arrival board" : "track estimate" };
    }
    this.occupy(gate, plane.hex, plane.span, plane.len);
    const exitOnRwy = e.thr.clone().addScaledVector(e.dir, exitUsed.along - 60);
    pts.push({ x: exitOnRwy.x, z: exitOnRwy.y, y: 0, v: 14 });
    this.appendTaxi(pts, taxi, gate);
    return { pts, runway: e.name, gate, holding: holdArrival, runwaySource: plane?.boardRunway ? "arrival board" : "track estimate" };
  }

  // Taxi from wherever the plane is on the ground to a gate.
  planTaxiIn(pos, plane) {
    const p2 = new THREE.Vector2(pos.x, pos.z);
    const start = this.nearestNode(p2);
    if (start < 0 || this.nodes[start].distanceTo(p2) > 400) return null;
    const gate = this.pickGate(plane.airline, p2, plane.span, plane.intl, plane.priv, plane.prop, plane.len);
    if (!gate) return null;
    const r = this.route(start, gate.access);
    if (!r) return null;
    this.occupy(gate, plane.hex, plane.span, plane.len);
    const pts = [{ x: pos.x, y: 0, z: pos.z, v: 6 }];
    this.appendTaxi(pts, r, gate);
    return { pts, runway: null, gate };
  }

  // A plane that went quiet while sitting at (or creeping onto) a stand: settle it on
  // that stand, nose-in, if the stand is free.
  planIntoStand(pos, plane) {
    const p2 = new THREE.Vector2(pos.x, pos.z);
    let best = null, bd = 80;
    for (const g of this.gates) {
      if (g.busy && g.busy !== plane.hex) continue;
      const stand = g.door.clone().addScaledVector(g.out, this.standDist(g, plane.len));
      const d = stand.distanceTo(p2);
      if (d < bd && this.fits(g, plane.span, plane.len)) { bd = d; best = g; }
    }
    if (!best) return null;
    this.occupy(best, plane.hex, plane.span, plane.len);
    const stand = best.door.clone().addScaledVector(best.out, this.standDist(best));
    const pts = [{ x: pos.x, y: 0, z: pos.z, v: 1 }];
    if (bd > 2) pts.push({ x: stand.x, y: 0, z: stand.y, v: 0, park: true });
    else pts.push({ x: stand.x - best.out.x * 0.5, y: 0, z: stand.y - best.out.y * 0.5, v: 0, park: true });
    return { pts, runway: null, gate: best };
  }

  // A live plane taxiing out that went quiet: carry on from where it is to the runway
  // in use, then take off and climb out.
  planTaxiOutFrom(pos, runwayName) {
    const p2 = new THREE.Vector2(pos.x, pos.z);
    const start = this.nearestNode(p2);
    if (start < 0 || this.nodes[start].distanceTo(p2) > 400) return null;
    const e = this.resolveRunway(runwayName) || this.defaultEnd();
    const entry = e && [...e.exits].sort((a, b) => a.along - b.along)[0];
    if (!entry) return null;
    const r = this.route(start, entry.node);
    if (!r) return null;
    const pts = [{ x: pos.x, y: 0, z: pos.z, v: 4 }];
    this.runwayTail(pts, r, e, entry);
    return { pts, runway: e.name, gate: null, depart: true, runwaySource: "recent observed landing" };
  }

  // Departure from a gate: push back, taxi to the runway in use, take off and climb out.
  planTaxiOut(gate, runwayName, runwaySource = "estimated default", cost = null) {
    const e = this.resolveRunway(runwayName) || this.defaultEnd();
    const entry = [...e.exits].sort((a, b) => a.along - b.along)[0];
    if (!e || !entry) return null;
    const r = this.route(gate.access, entry.node, cost);
    if (!r) return null;
    const sd = this.standDist(gate);
    const stand = gate.door.clone().addScaledVector(gate.out, sd);
    const back = gate.door.clone().addScaledVector(gate.out, sd + 55);
    const pts = [
      { x: stand.x, y: 0, z: stand.y, v: 1.5 },
      { x: back.x, y: 0, z: back.y, v: 1, rev: true }, // pushback: moving tail-first
    ];
    this.runwayTail(pts, r, e, entry);
    // the jet bridge needs a moment to pull clear before the tug pushes
    return { pts, runway: e.name, gate, depart: true, runwaySource, wait: gate.bridge ? 13 : 0 };
  }

  // taxi along r to the runway entry, line up, roll, lift off and climb away
  runwayTail(pts, r, e, entry) {
    const TAXI = 9, TURN = 4;
    r.forEach((p, i) => {
      let v = TAXI;
      if (i > 0 && i < r.length - 1) {
        const a = p.clone().sub(r[i - 1]).normalize(), b = r[i + 1].clone().sub(p).normalize();
        if (a.dot(b) < 0.75) v = TURN;
      }
      if (i === 0) v = 3;
      pts.push({ x: p.x, y: 0, z: p.y, v });
    });
    const at = (d) => e.thr.clone().addScaledVector(e.dir, d);
    const a0 = Math.max(entry.along, 0);
    const lineUp = at(a0 + 40);
    const rollStart = at(a0 + 150);
    const rot = at(Math.min(e.len - 400, a0 + 1700));
    // Stop on the runway heading for a short, explicit line-up interval.
    // The mover releases this hold only after the runway is clear.
    pts.push({ x: lineUp.x, y: 0, z: lineUp.y, v: 4, lineup: true });
    pts.push({ x: rollStart.x, y: 0, z: rollStart.y, v: 8, takeoffRoll: true });
    pts.push({ x: rot.x, y: 0, z: rot.y, v: 80, liftoff: true });
    const c1 = at(a0 + 4200), c2 = at(a0 + 11000), c3 = at(a0 + 24000);
    pts.push({ x: c1.x, y: 160, z: c1.y, v: 88 });
    pts.push({ x: c2.x, y: 950, z: c2.y, v: 115 });
    pts.push({ x: c3.x, y: 1800, z: c3.y, v: 135 });
  }

  appendTaxi(pts, path, gate) {
    const TAXI = 9, TURN = 4;
    for (let i = 0; i < path.length; i++) {
      const p = path[i];
      let v = TAXI;
      if (i > 0 && i < path.length - 1) {
        const a = p.clone().sub(path[i - 1]).normalize(), b = path[i + 1].clone().sub(p).normalize();
        if (a.dot(b) < 0.75) v = TURN;
      }
      pts.push({ x: p.x, z: p.y, y: 0, v });
    }
    // lead-in: line up in front of the stand, then roll in nose-first and stop
    const sd = this.standDist(gate);
    const stand = gate.door.clone().addScaledVector(gate.out, sd);
    const lineUp = gate.door.clone().addScaledVector(gate.out, sd + 45);
    pts.push({ x: lineUp.x, z: lineUp.y, y: 0, v: 3 });
    pts.push({ x: stand.x, z: stand.y, y: 0, v: 0, park: true });
  }

  release(hex) {
    for (const g of this.gates) if (g.busy === hex) g.busy = null;
  }
}

// Follows a planned path with a smooth speed profile.
export class Mover {
  constructor(plan) {
    this.plan = plan;
    const pts = plan.pts;
    this.pts = pts.map((p) => new THREE.Vector3(p.x, p.y, p.z));
    this.v = pts.map((p) => p.v);
    this.cum = [0];
    for (let i = 1; i < this.pts.length; i++) this.cum.push(this.cum[i - 1] + this.pts[i].distanceTo(this.pts[i - 1]));
    this.total = this.cum[this.cum.length - 1];
    this.touch = pts.findIndex((p) => p.touchdown);
    const arrivalHoldIndex = pts.findIndex((p) => p.arrivalHold);
    this.arrivalHoldS = arrivalHoldIndex >= 0 ? this.cum[arrivalHoldIndex] : Infinity;
    this.arrivalHold = false;
    this.arrivalHoldComplete = false;
    this.rev = pts.map((p) => !!p.rev);
    const lo = pts.findIndex((p) => p.liftoff);
    this.liftoffS = lo >= 0 ? this.cum[lo] : Infinity;
    const lineup = pts.findIndex((p) => p.lineup);
    this.lineupS = lineup >= 0 ? this.cum[lineup] : Infinity;
    this.lineupDuration = 3.2;
    this.lineupElapsed = 0;
    this.lineupComplete = false;
    const holdingStart = pts.findIndex((p) => p.holdingStart);
    const holdingEnd = pts.findIndex((p) => p.holdingEnd);
    this.holdingStartS = holdingStart >= 0 ? this.cum[holdingStart] : Infinity;
    this.holdingEndS = holdingEnd >= 0 ? this.cum[holdingEnd] : Infinity;
    this.depart = !!plan.depart;
    this.s = 0;
    this.wait = plan.wait || 0; // seconds to sit still before setting off
    this.speed = this.wait ? 0 : pts[0].v;
    this.done = false;
  }

  seg() {
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < this.s) i++;
    return i;
  }

  step(dt) {
    if (this.done) return;
    if (this.wait > 0) { this.wait -= dt; this.speed = 0; return; }
    // Pause an arrival at its planned final hold-short point, never mid-approach.
    if (this.arrivalHoldS !== Infinity && !this.arrivalHoldComplete && this.s >= this.arrivalHoldS - 0.05) {
      if (this.arrivalHold) { this.speed=0; return; }
      this.arrivalHoldComplete=true;
    }
    // Hold the aircraft at the runway entry until it is aligned and the
    // runway is available. The pause is part of the motion plan, not a label.
    if (this.lineupS !== Infinity && !this.lineupComplete && this.s >= this.lineupS - 0.05) {
      this.s = this.lineupS;
      this.speed = 0;
      if (!this.hold) this.lineupElapsed += dt;
      if (this.lineupElapsed >= this.lineupDuration) this.lineupComplete = true;
      return;
    }
    const i = this.seg();
    const segLen = Math.max(1e-3, this.cum[i] - this.cum[i - 1]);
    const k = THREE.MathUtils.clamp((this.s - this.cum[i - 1]) / segLen, 0, 1);
    let target = THREE.MathUtils.lerp(this.v[i - 1], this.v[i], k);
    // take-off power: accelerate steadily from the start of the roll
    if (this.depart && this.lineupComplete && this.v[i] >= 60 && this.s < this.liftoffS) target = this.v[i];
    // look ahead: brake early for slow points coming up
    for (let j = i; j < this.v.length; j++) {
      const dist = this.cum[j] - this.s;
      if (dist > 1500) break;
      const vmax = Math.sqrt(this.v[j] * this.v[j] + 2 * 1.6 * Math.max(0, dist));
      target = Math.min(target, vmax);
    }
    if (this.hold) target = 0; // waiting for another plane to clear
    const acc = target > this.speed ? (target > 30 ? 2.0 : 1.2) : (this.hold ? 4.5 : 2.2);
    this.speed += THREE.MathUtils.clamp(target - this.speed, -acc * dt, acc * dt);
    const approachingLineup = this.lineupS !== Infinity && !this.lineupComplete && this.lineupS - this.s < 150;
    if (!this.hold && !approachingLineup) this.speed = Math.max(this.speed, this.s < this.total - 2 ? 1.2 : 0);
    const nextS = Math.min(this.total, this.s + this.speed * dt);
    if (this.lineupS !== Infinity && !this.lineupComplete && nextS >= this.lineupS) {
      this.s = this.lineupS;
      this.speed = 0;
      if (!this.hold) this.lineupElapsed += dt;
      if (this.lineupElapsed >= this.lineupDuration) this.lineupComplete = true;
      return;
    }
    this.s = nextS;
    if (this.s >= this.total - 0.05) { this.done = true; this.speed = 0; }
  }

  position(out) {
    const i = this.seg();
    const segLen = Math.max(1e-3, this.cum[i] - this.cum[i - 1]);
    const k = THREE.MathUtils.clamp((this.s - this.cum[i - 1]) / segLen, 0, 1);
    return out.lerpVectors(this.pts[i - 1], this.pts[i], k);
  }

  // direction of travel in degrees (0 = north, clockwise)
  track() {
    let i = this.seg();
    let a = this.pts[i - 1], b = this.pts[i];
    if (this.done && this.pts.length > 1) { i = this.pts.length - 1; a = this.pts[i - 1]; b = this.pts[i]; }
    const deg = (Math.atan2(b.x - a.x, -(b.z - a.z)) * 180) / Math.PI;
    return this.rev[i] ? deg + 180 : deg; // pushback: the nose points the other way
  }

  // climb angle for the nose attitude
  slope() {
    const i = this.seg();
    const a = this.pts[i - 1], b = this.pts[i];
    const d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return Math.atan2(b.y - a.y, d);
  }

  get phase() {
    if (this.plan.divert || (this.plan.attempts && this.s<this.holdingStartS))return "climb";
    if (this.depart) {
      if (this.s >= this.liftoffS) return "climb";
      const i = this.seg();
      if (this.rev[i]) return "pushback";
      if (this.lineupS !== Infinity && !this.lineupComplete && this.s >= this.lineupS - 0.05) return "lineup";
      if (this.lineupS !== Infinity && this.lineupComplete && this.s >= this.lineupS - 0.05) return "takeoff";
      return this.v[i] >= 30 ? "takeoff" : "taxi";
    }
    if (this.done) return "parked";
    if (this.arrivalHoldS !== Infinity && !this.arrivalHoldComplete && this.s >= this.arrivalHoldS - 0.05) return "holding";
    if (this.holdingStartS !== Infinity && this.holdingEndS !== Infinity &&
      this.s >= this.holdingStartS && this.s < this.holdingEndS) return "holding";
    if (this.touch >= 0 && this.s < this.cum[this.touch]) return "approach";
    const i = this.seg();
    return this.v[i] >= 14 && this.speed > 16 ? "rollout" : "taxi";
  }
}
