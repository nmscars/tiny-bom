import assert from "node:assert/strict";
import {
  arrivalHoldAlong, classifyWakeCategory, hasWakeSeparation,
  requiredWakeIntervalSeconds, shouldHoldArrival, describeRunwayHold,
} from "../public/js/runway-sequencing.js";
assert.equal(classifyWakeCategory({ t: "A388" }), "super");
assert.equal(classifyWakeCategory({ t: "B77W" }), "heavy");
assert.equal(classifyWakeCategory({ t: "A320" }), "medium");
assert.equal(classifyWakeCategory({ t: "AT76" }), "light");
assert.equal(classifyWakeCategory({ category: "A1" }), "light");
assert.equal(requiredWakeIntervalSeconds("super", "light"), 240);
assert.equal(requiredWakeIntervalSeconds("heavy", "medium"), 120);
assert.equal(requiredWakeIntervalSeconds("medium", "light"), 120);
assert.equal(requiredWakeIntervalSeconds("light", "medium"), 60);
const prior = { wakeCategory: "heavy", clearedAt: 100_000 };
assert.equal(hasWakeSeparation(prior, "medium", 219_999), false);
assert.equal(hasWakeSeparation(prior, "medium", 220_000), true);
assert.equal(hasWakeSeparation(prior, "light", 279_999), false);
assert.equal(hasWakeSeparation(prior, "light", 280_000), true);
assert.equal(hasWakeSeparation(null, "light", 0), true);
assert.equal(shouldHoldArrival(true, null, "medium", 0), true);
assert.equal(shouldHoldArrival(false, prior, "medium", 219_999), true);
assert.equal(shouldHoldArrival(false, prior, "medium", 220_000), false);
assert.equal(arrivalHoldAlong(-20_000), -1500);
assert.equal(arrivalHoldAlong(-2_000), -1500);
assert.equal(arrivalHoldAlong(-1_200), -900);
assert.equal(arrivalHoldAlong(-999), null);
assert.equal(arrivalHoldAlong(-300), null);
assert.match(describeRunwayHold("occupied", "arrival"), /runway is occupied/);
assert.match(describeRunwayHold("occupied", "departure"), /Waiting short of the runway/);
assert.match(describeRunwayHold("wake-separation", "arrival"), /wake separation/);
assert.match(describeRunwayHold("wake-separation", "departure", prior, "medium", 190_000), /30s remaining/);
assert.match(describeRunwayHold("wake-separation", "departure", prior, "medium", 220_000), /0s remaining/);
assert.equal(describeRunwayHold(null, "arrival"), null);
console.log("Runway sequencing audit passed: wake categories, arrival holds, separation timing and hold explanations.");
