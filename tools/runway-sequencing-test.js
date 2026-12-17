import assert from "node:assert/strict";
import {
  classifyWakeCategory,
  hasWakeSeparation,
  requiredWakeIntervalSeconds,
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
console.log("Runway sequencing audit passed: wake categories and conservative separation intervals.");
