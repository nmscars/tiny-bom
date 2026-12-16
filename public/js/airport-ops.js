// Small procedural ramp vehicles placed from the airport's real gate geometry.
// The vehicles are decorative airport activity, not live ground-vehicle tracking.
import * as THREE from "three";

const box = (group, material, size, position) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
};

function makeVehicle(kind, palette) {
  const group = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: palette.body, roughness: 0.78 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xd8dadd, roughness: 0.62, metalness: 0.12 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x29414d, roughness: 0.25, metalness: 0.18 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x202328, roughness: 0.96 });
  const beacon = new THREE.MeshBasicMaterial({ color: 0xffa21a, toneMapped: false });
  const wheels = [];
  const wheel = (x, z) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10), rubber);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, 0.35, z);
    mesh.castShadow = true;
    group.add(mesh);
    wheels.push(mesh);
  };
  // Vehicle nose points along local +X.
  if (kind === "tug") {
    box(group, body, [4.8, 1.1, 2.35], [0, 0.95, 0]);
    box(group, trim, [1.7, 0.55, 2.0], [1.15, 1.62, 0]);
    box(group, glass, [1.48, 0.46, 1.84], [1.18, 1.9, 0]);
    for (const x of [-1.55, 1.55]) for (const z of [-1.18, 1.18]) wheel(x, z);
  } else if (kind === "baggage") {
    box(group, body, [3.9, 1.0, 1.85], [0, 0.85, 0]);
    box(group, glass, [1.25, 0.62, 1.75], [1.0, 1.62, 0]);
    for (const x of [-1.3, 1.25]) for (const z of [-0.96, 0.96]) wheel(x, z);
    // Two low baggage carts form a little train behind the tug.
    for (const x of [-3.35, -5.85]) {
      box(group, trim, [2.1, 0.52, 1.55], [x, 0.78, 0]);
      box(group, body, [1.85, 0.38, 1.38], [x, 1.19, 0]);
      wheel(x - 0.65, -0.82); wheel(x - 0.65, 0.82);
    }
  } else if (kind === "catering") {
    box(group, body, [6.2, 2.8, 2.45], [0, 2.0, 0]);
    box(group, trim, [1.75, 1.6, 2.25], [2.0, 1.75, 0]);
    box(group, glass, [1.45, 0.95, 2.1], [2.1, 2.02, 0]);
    // Raised lift platform with side rails.
    box(group, trim, [2.7, 0.16, 2.25], [-1.0, 3.52, 0]);
    for (const z of [-1.06, 1.06]) box(group, trim, [2.7, 0.65, 0.12], [-1.0, 3.85, z]);
    for (const x of [-2.1, 2.2]) for (const z of [-1.22, 1.22]) wheel(x, z);
  } else {
    box(group, body, [6.8, 1.6, 2.5], [0, 1.3, 0]);
    box(group, trim, [1.7, 1.0, 2.3], [2.15, 1.7, 0]);
    box(group, glass, [1.45, 0.62, 2.15], [2.25, 1.86, 0]);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.96, 3.8, 14), trim);
    tank.rotation.z = Math.PI / 2;
    tank.position.set(-0.6, 2.35, 0);
    tank.castShadow = true;
    group.add(tank);
    for (const x of [-2.1, 2.1]) for (const z of [-1.25, 1.25]) wheel(x, z);
  }
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), beacon);
  lamp.position.set(-0.2, kind === "catering" ? 3.52 : kind === "fuel" ? 2.55 : 2.18, 0);
  group.add(lamp);
  return { group, lamp, wheels };
}

export class AirportOps {
  constructor(scene, airport) {
    this.scene = scene;
    this.airport = airport;
    this.vehicles = [];
    if (!airport?.gates?.length) return;
    const gates = airport.gates.filter((gate) => gate.access >= 0).slice(0, 24);
    const kinds = ["tug", "baggage", "catering", "fuel"];
    const palettes = [
      { body: 0xf3f0e7 },
      { body: 0xe9c43a },
      { body: 0xf2f1e9 },
      { body: 0xd8e2e8 },
    ];
    gates.forEach((gate, index) => {
      if (index % 2 === 1 && !gate.apron) return;
      const kind = kinds[index % kinds.length];
      const vehicle = makeVehicle(kind, palettes[index % palettes.length]);
      const out = new THREE.Vector3(gate.out.x, 0, gate.out.y).normalize();
      const side = new THREE.Vector3(-out.z, 0, out.x);
      const door = new THREE.Vector3(gate.door.x, 0, gate.door.y);
      const lane = door.addScaledVector(out, gate.apron ? 42 : 58).addScaledVector(side, index % 2 ? 26 : -26);
      vehicle.group.position.copy(lane);
      vehicle.group.rotation.y = Math.atan2(-out.z, out.x);
      this.scene.add(vehicle.group);
      this.vehicles.push({
        ...vehicle,
        base: lane.clone(),
        side,
        phase: index * 1.73,
        speed: 0.08 + (index % 5) * 0.012,
        radius: 2.2 + (index % 3) * 1.5,
      });
    });
  }

  tick(_dt, now, mode = "day") {
    const time = now / 1000;
    for (const vehicle of this.vehicles) {
      const wave = time * vehicle.speed + vehicle.phase;
      vehicle.group.position.copy(vehicle.base)
        .addScaledVector(vehicle.side, Math.sin(wave) * vehicle.radius);
      vehicle.group.rotation.y += Math.sin(wave) * 0.0008;
      vehicle.lamp.visible = mode !== "day" || (Math.floor(now / 520 + vehicle.phase) % 4 === 0);
    }
  }

  dispose() {
    for (const vehicle of this.vehicles) this.scene.remove(vehicle.group);
    this.vehicles.length = 0;
  }
}
