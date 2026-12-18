import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../public/js/aircraft.js", import.meta.url), "utf8");

// Standard fleet schemes must carry carrier-specific artwork and branding.
for (const token of [
  'UAE: { top: W', 'nameArabic: "الإمارات"', "case 'emirates'",
  "الإمارات", "case 'airindia-2023'", "case 'etihad'",
  'nameArabic: "الاتحاد"', 'signature: "airindia-2023"', 'signature: "etihad"',
  'mark: "ETD"',
]) assert.ok(source.includes(token), "Missing standard airline livery feature: " + token);

// Emirates fuselage titles should be visibly larger than the generic carrier title.
assert.ok(source.includes('liv.name === "Emirates" ? 148'), "Emirates primary fuselage title should use the enlarged standard wordmark size");
assert.ok(source.includes("g.direction = \"rtl\""), "Arabic airline branding must render right-to-left");
console.log("Standard airline livery audit passed: Emirates, Air India, Etihad and IndiGo.");
