import assert from "node:assert";
import { pickPinned, pinIsOver, readFlightNo } from "../public/js/my-flight.js";
import { refreshSeconds } from "../api/routes.js";
for (const [typed, want] of [["6e-5034", "6E5034"], ["6E 5034", "6E5034"], ["igo5034", "6E5034"], ["AI 131", "AI131"], ["ai0131", "AI131"], ["EK500", "EK500"], ["QP 1125", "QP1125"], ["UAE508", "EK508"], ["hello", null], ["", null], ["5034", null], ["6E", null], ["6E 50345", null], ["<b>AI1</b>x", null]]) assert.equal(readFlightNo(typed), want, typed);
const H = 3600e3, now = 1.8e12, f = (off, dir = "arr", label = "6E 5034") => ({ label, dir, time: now + off * H, scheduledTime: now + off * H });
const list = [f(-2.5), f(3), f(8), f(1, "dep", "AI 131")];
assert.equal(pickPinned(list, { no: "6E5034" }, now), list[1], "the next one, not the one already in");
assert.equal(pickPinned([list[0]], { no: "6E5034" }, now), list[0], "or the last one, if that's all there is");
assert.equal(pickPinned(list, { no: "6E5034", dir: "arr", due: now - 2.5 * H }, now), list[0], "stays with the day it was pinned to");
assert.equal(pickPinned(list, { no: "EK500" }, now), null); assert.equal(pickPinned(null, { no: "EK500" }, now), null);
assert.ok(!pinIsOver({ done: now - H }, now)); assert.ok(pinIsOver({ done: now - 5 * H }, now)); assert.ok(!pinIsOver({ added: now - 30 * H }, now)); assert.ok(pinIsOver({ added: now - 80 * H }, now));
// the airport board's allowance: normal months every 4 hours, short ones spaced out, never more than 9
const day = 24 * H;
assert.equal(refreshSeconds(null, now), 4 * 3600);
assert.equal(refreshSeconds({ remaining: 390, resetAt: now + 30 * day }, now), 4 * 3600);
assert.equal(refreshSeconds({ remaining: 48, resetAt: now + 20 * day }, now), 9 * 3600);
assert.equal(refreshSeconds({ remaining: 48, resetAt: now + 6 * day }, now), 6 * 3600);
assert.equal(refreshSeconds({ remaining: 0, resetAt: now - 1 }, now), 4 * 3600, "a new month starts afresh");
console.log("my flight, board allowance: ok");
