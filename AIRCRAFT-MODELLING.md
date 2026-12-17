# Aircraft model notes and visual QA

Tiny BOM builds aircraft in metres from ICAO type-code specifications in `public/js/aircraft.js`. The values are reference dimensions for visual scale, not engineering or flight-simulation data.

## Changes in this branch

- Cabin window spacing is now selected by aircraft family instead of using one generic pitch.
- Narrowbody and widebody turbofan radii have been tuned by engine family, and jet nacelles now include a visible intake lip and spinner to improve engine readability at airport-scene scale.
- The window texture uses eight narrow, individually framed windows per repeat tile. This reduces the oversized, widely spaced appearance of the previous texture.
- Regional jets, rear-engined regional aircraft, turboprops and small business aircraft use denser window spacing than long-haul widebodies.
- The window material cache key includes both strip length and window pitch. This prevents one aircraft's texture repeat from being reused for a different cabin layout.
- The comparison gallery now includes narrowbody, widebody, regional, turboprop, business, helicopter and military examples.

## International livery artwork

The livery renderer now has carrier-specific fin artwork and fuselage treatments for major international operators, rather than relying only on a solid tail colour and a generic name strip. The first expanded group includes ANA, Japan Airlines, Korean Air, Cathay Pacific, British Airways, Emirates, Qatar Airways, Singapore Airlines, Qantas, Lufthansa, Air France, KLM, Turkish Airlines, United and Delta. Additional operator entries cover Southwest, Ryanair, easyJet, JetBlue, Aer Lingus, TAP Air Portugal, Wizz Air, Icelandair, Norwegian, Aegean, Condor, Spirit, Frontier, Alaska, GOL, Azul, Avianca, Aeromexico, EVA Air and China Airlines.

The ANA standard scheme now uses Triton-blue tail artwork, a light-blue sweep, two fuselage cheatlines and an “Inspiration of Japan” title line. Other carriers receive distinct tail motifs, colour combinations and fuselage stripes inspired by their public fleet identities. These are high-contrast procedural interpretations for the airport viewing distance, not exact vector logos or representations of aircraft-specific special liveries. Brand marks and tagline lettering should be reviewed against current airline references before being described as exact reproductions.

The aircraft audit checks that the international carrier codes exist in both the livery table and the live airline lookup, and that the signature tail-art renderers remain present.

## Phased modelling plan

- Phase 1: family-level proportions, engine nacelles, cabin-window pitch and gallery coverage.
- Phase 2: family-specific passenger-door and emergency-exit overlays, plus metallic wheel hubs on multi-axle landing-gear bogies.
- Phase 3: variant-level door station layouts for major A320/A321, 737, 777, 787, 747, A350 and A380 families; an additional centreline main-gear bogie for the A340-600 (A346).
- Phase 4: improved turbofan intake presentation with an intake lip, spinner and eight visible fan-stage blades; existing airline-specific fuselage and tail palettes remain stylised.
- Phase 5: browser-based multi-angle visual QA, scale checks and regression review before merge.
- Phase 6: live registration markings on the aft fuselage for airline-operated aircraft; private aircraft retain their registration as the main fuselage title.

## Reference dimensions

Selected dimensions below are approximate public manufacturer specifications in metres. They are useful for scale checks in the scene.

| Aircraft family / example | Length | Wingspan |
| --- | ---: | ---: |
| Airbus A319 | 33.8 | 35.8 |
| Airbus A320 | 37.6 | 35.8 |
| Airbus A321 | 44.5 | 35.8 |
| Boeing 737-700 | 33.6 | 35.8 |
| Boeing 737-800 | 39.5 | 35.8 |
| Boeing 737-900ER | 42.1 | 35.8 |
| Embraer E190 | 36.2 | 28.7 |
| Embraer E195-E2 | 41.5 | 35.1 |
| Boeing 787-9 | 62.8 | 60.1 |
| Boeing 777-300ER | 73.9 | 64.8 |
| Airbus A350-900 | 66.8 | 64.75 |
| Airbus A380-800 | 72.7 | 79.75 |
| Boeing 747-400 | 70.7 | 64.4 |
| ATR 72 | 27.2 | 27.05 |
| Dash 8 Q400 | 32.8 | 28.4 |

The in-code specifications remain the source of truth for rendering. Verify every value against the current aircraft variant before using it for any purpose beyond visualisation.

## Visual QA

Run the local preview:

```sh
node tools/dev.js
```

Open `http://localhost:5173/gallery` to inspect the comparison hangar. The gallery can also be filtered with the `list` query parameter, for example:

```
/gallery?list=A20N:IGO1,B738:SEJ1,B789:AIC1,A388:UAE1,AT76:IGO1
```

Check each model from top, side and front angles. Compare length-to-span ratio, fuselage diameter, nose and tail taper, engine count and placement, wingtip shape, landing gear stance, cockpit glazing, cabin-window count and aft-fuselage registration placement on both sides.

## Known limitations

- The procedural geometry is intended for a live airport visualisation. It is not a substitute for certified CAD geometry. Engine and fuselage dimensions remain family-level approximations where the live feed does not identify the exact sub-variant.
- Airline markings are stylised carrier-specific colour schemes and tail treatments. Live registrations are shown on the aft fuselage, but exact vector logos, registration typography, special liveries and fleet sub-variants are not comprehensively reproduced.
- Cabin windows are generated as a repeated texture with family-specific spacing. Door and emergency-exit positions are variant-family approximations, not exact per-registration layouts. Live aircraft registrations are rendered as small aft-fuselage markings on airline liveries; private-aircraft registrations remain the primary fuselage title. A340-600 centre gear is explicitly modelled; other special gear arrangements still need variant-specific review.
- Aircraft whose ADS-B type code is unknown use category-based fallback geometry.
- The airport scene should continue to use the live aircraft tracking pipeline; this branch changes aircraft rendering and its test gallery only.


## Livery reference notes
The Indian-carrier tail treatments in this phase were refined against published brand references:
- Air India: [official livery announcement](https://www.airindia.com/in/en/newsroom/press-release/a-new-air-india-is-unveiled--representing-bold-new-india-on-the-.html) describes deep red, aubergine and gold with a chakra-inspired pattern.
- IndiGo: [official fleet imagery](https://www.goindigo.in/content/dam/goindigo/investor-relations/policies/2025/Annual_Report_FY25.pdf) shows the white-and-blue aircraft treatment.
- Akasa Air: [official brand identity announcement](https://www.akasaair.com/news-room/akasa-press-releases/akasa-air-unveils-its-brand-identity-with-the-rising-a-symbol) identifies Sunrise Orange, Passionate Purple and the Rising A symbol.
- Air India Express: [official Tales of India description](https://www.airindiaexpress.com/en/book-flights/) explains that aircraft tails use different Indian art-form inspirations, including Bandhani, Kalamkari, Warli and Patola.

The canvas treatments are deliberately simplified, geometry-friendly interpretations, not exact vector reproductions of airline marks. Air India Express' registration-based motif selection is illustrative only and does not identify the actual artwork assigned to a specific tail.


## Phases 8–12 implementation

- Phase 8: preserve ICAO-specific geometry cache identities and expand type audit coverage. Dimensions remain approximate visual references and require reference-image verification.
- Phase 9: replace the single generic helicopter profile with per-type dimensions for Bell 206/407/412/429, AS50/AS65, H160, AW139, Sikorsky S-76/S-92, Robinson R44/R66 and HAL Dhruv/ALH. Rotor diameter, blade count, fuselage proportions and tail-boom proportions vary by model.
- Phase 10: add carrier-specific international tail artwork, swept fuselage bands, larger titles and tagline support. Exact vector logos and registration-specific special liveries remain outside this procedural pass.
- Phase 11: add a Node source-integrity audit and broaden the hangar set. This does not replace browser screenshot comparison or geometry-level tests.
- Phase 12: registration materials and canvas textures are per-aircraft owned resources and are disposed when an aircraft is rebuilt or removed. Mobile rendering uses a lower pixel-ratio and shadow-map budget, and hidden tabs skip scene updates and rendering.


## Fleet realism refinements

- Turbofan intakes use swept, curved fan blades with 12 or 16 blades based on engine scale, a recessed spinner, intake lip, dark exhaust throat and a distinct nozzle ring.
- Main and nose landing gear include tyre sidewall/bead definition, metallic hub and cap details, shock-strut sleeves, diagonal braces and bogie beams. Gear-unit and axle counts remain aircraft-specification driven.
- Main wings are lofted from cambered upper/lower airfoil skins using 16 spanwise stations and 20 chordwise samples per panel. This gives the leading edge and wing thickness a rounded cross-section instead of a flat slab.
- Navigation lights remain steady at the wingtips. White strobes flash, red anti-collision beacons flash on the upper/lower fuselage, and landing lamps illuminate on the ground and at low altitude.
- Cockpit glazing, cabin windows and door outlines are treated as close-range detail. They are hidden beyond approximately 18 km from the camera, while airline markings and navigation lights remain visible.
- Cabin windows use a larger 256 x 32 texture tile with dark frames and restrained glass reflections. Door decals remain single, unfilled perimeter outlines only.
- Additional international livery and live callsign entries cover Air New Zealand, Royal Air Maroc, RwandAir, FlySafair, Brussels Airlines, Eurowings, Vueling, Transavia, Jet2, Pegasus, airBaltic, Air Serbia, Air Europa, Copa Airlines, Aerolineas Argentinas, LATAM, LAM Mozambique and TUI fly.

This procedural work is intended to improve readability and visual identity in the live airport view. Brand marks remain simplified interpretations rather than exact vector reproductions. LOD is currently a single near/far detail switch, not a multi-resolution mesh replacement.


## Airport simulation extensions

### Flight-control animation

The fixed-wing models expose separate flap, leading-edge slat and spoiler groups. The live movement estimate drives these through broad flight phases: approach/low-altitude descent deploys high-lift devices, the take-off roll uses a partial setting, and the estimated landing rollout raises spoilers. These are illustrative phase estimates because the ADS-B position feed does not publish aircraft-specific flap or spoiler telemetry.

Landing gear is grouped so it can retract after climb-out and deploy again during descent. It remains visible during taxi, pushback and take-off roll. Engine fan discs rotate separately from the static nacelle geometry; turboprop propellers use a phase-dependent illustrative speed. Reverser cowl panels are shown during estimated landing rollout. The pushback tug is visible only while the ground movement planner is in its pushback phase.

### Airport environment and camera

The scene adds procedural terminal window bands, jet-bridge glazing and support columns, apron service vehicles, a small amount of animated service traffic, runway edge lights, taxiway edge lights and taxiway centreline lights. The Night control changes the scene lighting and switches the airport-light instances on. The camera includes apron, approach, spotter and tower presets; the main-branch on-screen rotate/zoom/tilt pad remains available.

Service vehicles are placed from the mapped gate/jet-bridge geometry, not from a surveyed vehicle-stand database. Their movement is decorative and does not yet include collision avoidance or route planning.

### Livery regression audit

The aircraft audit checks that the airline lookup table and livery table contain exactly matching unique codes, that every configured fin style has a renderer, that livery colours are valid hexadecimal values, and that fuselage titles have a minimum 2.4:1 contrast against the top paint colour. It also verifies the eight explicit special/heritage variants and their gallery entries.

The audit currently covers 145 airline/livery entries, 34 fin render styles and eight explicit special/legacy gallery variants. The special variants are illustrative reconstructions, not claims that a particular registration operated that historic paint scheme. Standard live-flight rendering continues to use the mapped airline livery unless a variant is selected explicitly in the gallery.

### Validation scope

The automated test command syntax-checks the aircraft, fleet, airline lookup, scene and application modules, then runs the source-level aircraft/livery/scene audit. It does not replace visual WebGL inspection. Geometry, paint layouts, terminal glazing and ground equipment still require review in the deployed preview at both close and airport-wide scales.


### KLM reference correction

The KLM standard livery was checked against KLM's own A321neo livery announcement and current fleet imagery. The aircraft now uses a KLM-blue upper fuselage, white lower fuselage, dark-blue dividing cheatline, blue sweep over the nose, and a white vertical tail carrying a blue crown/wordmark. The KLM alternate gallery scheme keeps the same recognisable blue-over-white identity. A dedicated regression check asserts these properties so KLM cannot silently revert to a white-top / blue-tail treatment.


## Airline lettering and Lufthansa reference correction

Airline names and registrations use the same mirrored texture orientation on both fuselage sides. The side strips share one tail-to-nose UV direction, so side-specific mirroring made one side display its lettering in reverse. The corrected renderer now mirrors the artwork consistently on both sides, so brand names and registrations remain readable.

The Lufthansa standard scheme follows the current reference: a dark navy tail with a gold roundel and navy crane silhouette, without a second Lufthansa wordmark on the tail. The selectable classic scheme uses the white crane and white circular outline on navy. The standard fuselage Lufthansa title is bold and unobstructed. The regression audit checks the two-sided text orientation and both tail emblem variants.


## British Airways and KLM two-sided livery correction

The fuselage-side UVs increase from tail to nose on both sides. Because the viewer looks along opposite world axes on the +Z and -Z sides, the -Z title/registration textures are mirrored conditionally while the +Z textures remain natural. Vertical-tail decals now use independent +Z and -Z materials with separate texture orientation; the fin's front, back and exposed edges are separate geometry groups.

British Airways uses a Chatham Dockyard-inspired Union Flag tail on a navy field. The previous isolated "BA" tail badge and abstract ribbon mash-up are removed. KLM retains its blue upper fuselage, white lower fuselage, dark-blue separator and white tail with blue crown/wordmark. These specific paint-layout and texture-orientation rules are covered by regression checks.


## Departure-board runway selection and arrival holding

The AeroDataBox airport board response now carries the movement runway, gate/terminal, scheduled/revised times and runway time. A matched outbound flight only enters the estimated pushback sequence when the board provides a planned/revised departure time. Pushback is scheduled ten minutes before that time. A recorded runway time or a departed/en-route status is treated as an actual movement and is never replayed.

For departures, runway selection uses this order: the runway for that flight from the board, recent actual departure runways from the board, a recently observed arrival runway, and finally a clearly-labelled default estimate. The movement plan retains the selection source so the aircraft detail can explain whether it came from board data or an estimate.

For a board-confirmed arrival that is still well outside the threshold, close to the extended centreline and aligned with the approach, the simulator can add one finite racetrack circuit before final. The aircraft joins at an entry point about 13 km before the threshold, circles a holding fix about 9 km out, completes one lap and returns to that fix before continuing to the runway. Arrivals already on base/final, or without a matched arrival-board record, do not get sent back around the pattern.

AeroDataBox describes runway/time enrichment as dependent on local ADS-B coverage and not guaranteed for every movement. Its runway data is generally retrospective, not a guaranteed pre-departure clearance. When a flight-specific runway is absent, Tiny BOM labels its choice as an estimate rather than presenting it as an assigned runway. The holding circuit is a visual simulation, not an ATC clearance, published procedure or navigation instruction.

## Blender-built models (all fixed-wing types)

- `tools/blender/build_aircraft.py` builds a model for every fixed-wing type in the
  site's size table and writes `public/models/<TYPE>.json` + `.bin` and `index.json`.
  Rebuild after changing sizes in `public/js/aircraft.js`:
  1. `node tools/blender/export-specs.mjs` (refreshes `tools/blender/specs.json`)
  2. `blender -b --factory-startup --python tools/blender/build_aircraft.py -- public/models`
     (add type codes at the end to rebuild only those).
- Blender builds the fuselage (incl. 747/A380 upper decks and nose-engine cowlings),
  wings, sharklets / blended / curved winglets, flap-track fairings, under-wing
  turbofans with pylons, rear-mounted engines (incl. Falcon centre engines),
  turboprop nacelles and propeller spinners. Spinning propeller blades and fans,
  raked / scimitar / fence wingtips, fin, stabiliser, gear, flight controls, lights,
  windows, doors and titles are still drawn in code.
- The site reads `index.json` at start-up, preloads the commonest types, and fetches
  any other type's model the first time it appears; planes swap to it when it arrives.
  If a model fails to load, that type keeps the built-in shape.
- Liveries: for every model-based type the fuselage paint is drawn into a
  1024x256 image (length x height, as seen from the side) and wrapped onto the body,
  so stripes and belly lines stay smooth whatever the model's facets. Planes using
  the built-in fallback shape still colour their vertices.
- Gallery comparison: `/gallery?list=B77W:UAE1,AT76:IGO1` (add `&models=0` for the old shapes).

## Bluebell shapes (most airliners)

- Airliners and regional types that Bluebell covers (A319–A321 incl. neo, A300/A310,
  A330, A340, A380, 737 incl. MAX, 747, 757, 767, 777, 787, ATR 42/72, E-Jets, CRJs)
  now use geometry from [Bluebell](https://github.com/oktal3700/bluebell) by oktal3700
  and contributors. Its text files (the geometry) are CC0. Its textures are licensed
  separately and are **not** used: Tiny BOM paints its own liveries.
- Convert: clone Bluebell, then
  `python3 tools/bluebell/convert.py <bluebell checkout> public/models [TYPE ...]`.
  Run it after the Blender build, as it overwrites those types.
- The converter keeps fuselage, wings (slats/flaps at rest), wingtip devices, engines and
  pylons; drops fin, tailplanes, gear and propellers (drawn in code). Stretched or
  re-engined variants (787-9/-10, 777-9, 747-8, neo, MAX, E2) are made by lengthening the
  cabin ahead of and behind the wing and resizing the engines.
- Each model's `.json` also carries the measured wing (`wing`), engine positions
  (`engines`) and the real skin distance by station and angle (`sect` for the nose,
  `hull` for the whole body). The site uses these to place lights, gear, fans, props,
  windows, doors, titles and cockpit glass on the faceted Bluebell skin.
- Types not in Bluebell or not converted (A350, Q400, business jets, Caravan, PC-12,
  military, Cessnas…) keep their Blender models.
