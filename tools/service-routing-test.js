import assert from "node:assert/strict";
import { buildApronRouteNetwork, routeServiceVehicle, isServiceStandClear, hasVehicleClearance } from "../public/js/service-routing.js";

const network = buildApronRouteNetwork([
  { p: [0, 0, 10, 0] },
  { p: [10, 0, 10, -10] },
  { p: [10, -10, 20, -10, 30, -10] },
  { p: [30, -10, 30, 0] },
]);
const route = routeServiceVehicle(network, { x: 1, z: 1 }, { x: 29, z: 1 }, 5);
assert.ok(route, "A connected apron route should be found");
assert.deepEqual(route[0], { x: 1, z: 1 });
assert.deepEqual(route[route.length - 1], { x: 29, z: 1 });
assert.ok(route.some((point) => point.z === 10), "Shortest route should follow the connected apron route graph");
assert.equal(routeServiceVehicle(network, { x: 100, z: 100 }, { x: 20, z: 0 }, 5), null, "Do not invent a long off-network connector");

const restricted = buildApronRouteNetwork([{ p: [-20, 0, 20, 0] }], 5, [{ a: [-5, 0], b: [5, 0], w: 20 }]);
assert.equal(routeServiceVehicle(restricted, { x: -19, z: 0 }, { x: 19, z: 0 }, 5), null, "Routes must not cross a runway safety strip");

const aircraft = { hex: "A", onGround: true, span: 40, pos: { x: 0, z: 0 } };
assert.equal(isServiceStandClear({ x: 30, z: 0 }, "A", [aircraft]), true);
assert.equal(isServiceStandClear({ x: 10, z: 0 }, "B", [aircraft]), false, "Stand approach must respect neighbouring aircraft clearance");
assert.equal(hasVehicleClearance({ x: 4, z: 0 }, [{ position: { x: 0, z: 0 } }], null), false);
assert.equal(hasVehicleClearance({ x: 10, z: 0 }, [{ position: { x: 0, z: 0 } }], null), true);
console.log("Apron routing audit passed: apron route graph, connector limits, stand clearance and vehicle separation.");
