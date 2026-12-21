# Tiny BOM

A small live 3D model of Mumbai airport (BOM / VABB). The planes are real.

## How it fits together
- `public/` – the website itself (page, styling, 3D code, airport model data).
- `public/data/bom.json` – the airport and surrounding city, converted from OpenStreetMap.
- `api/flights.js` – a tiny server function that fetches live aircraft positions
  from adsb.lol and adsb.fi (browsers can't read adsb.lol directly).
- `tools/build_data.py` – rebuilds `bom.json` from fresh OpenStreetMap downloads.
- `tools/dev.js` – local preview: `node tools/dev.js`, then open http://localhost:5173

Hosted on Vercel; every push to `main` redeploys automatically.

## Credits
Map © OpenStreetMap contributors (ODbL). Runway positions: OurAirports. Positions: adsb.lol (ODbL) and adsb.fi.
Routes: adsbdb.com. 3D: three.js (MIT). Not affiliated with the airport or any airline. Not for navigation.


## Live experience

- **Live traffic:** arrivals, departures, aircraft on the ground and overhead traffic are separated into dedicated views. Search covers callsigns, registrations, aircraft types, airlines, route endpoints and airport-board entries.
- **Aircraft detail:** selecting a live aircraft shows its available identity, route, altitude, speed, heading, climb/descent rate, squawk and recorded recent flight legs. Missing data is shown as unknown rather than fabricated.
- **Airport operations:** mapped runway and taxiway geometry supports estimated landing rollout, taxi routing, gate selection, pushback sequencing and apron-service routing. When simulated traffic is held at a runway, the selected aircraft detail explains whether the runway is occupied or a wake-separation interval is being observed, including the estimated remaining interval when that calculation is available. These are visual estimates, not live ATC instructions or airport dispatch data. Taxiway holds now explain whether an aircraft is yielding to a reserved segment, opposing traffic or another aircraft's clearance envelope, including a simulated wait duration when available. The ground tab also shows a compact pulse of estimated movements, separating moving aircraft from runway, taxiway and other simulated holds. This pulse excludes live ADS-B ground targets. It also summarises the modelled stand pool by terminal and contact, remote or GA stand type, showing estimated free and occupied capacity. Ground rows and selected aircraft cards identify the simulated stand category when one has been assigned. These figures describe Tiny BOM's local reservations, not live airport gate availability. Live aircraft are matched to board records using their ADS-B identity, remembered registrations and available FR24 flight-number aliases, preventing an already tracked aircraft from being added a second time as a parked stand-in. Ground-tab aircraft rows also identify the current simulated phase or hold reason, and distinguish live ground reports from older last-confirmed positions. Quick filters isolate moving, holding, servicing, ready-for-departure, parked and recently reported aircraft, with counts for each group. Parked aircraft show their estimated turnaround stage and progress, such as refuelling or boarding. The list also shows the estimated time until the current service stage ends, or the scheduled pushback time once the aircraft is ready. When a scheduled departure cannot push back, the aircraft shows the specific simulated blocker, elapsed wait and can be isolated with an Awaiting pushback filter. These are timetable-derived estimates and simulated clearances, not confirmed operational times. Held aircraft show elapsed simulated wait time, and the Holding filter automatically places the longest waits first. The timer is a simulation duration, not an operational estimate.
- **Aircraft presentation:** ICAO-type geometry, variant dimensions, cabin windows, doors, landing gear, lights and procedural airline liveries are rendered in 3D. Some model dimensions and brand artwork are approximations; the aircraft modelling notes describe the current limits and QA process.
- **Environment and cameras:** the scene includes terminal and apron details, day/night lighting, weather effects, and overview, terminal, runway, approach, apron, tower and spotting camera presets. The weather label includes the METAR observation age and flags reports older than 90 minutes.
- **Feed outage transparency:** when a live poll fails, the status indicator reports how long ago the last successful snapshot arrived and distinguishes a brief retry from delayed or stale data. It does not present the retained snapshot as live.
- **Aircraft motion sanity:** position updates are checked against conservative horizontal and vertical movement bounds. Implausible jumps snap to the latest reported position rather than being animated across the airport; this is a display safeguard, not a data-integrity guarantee.
- **Aircraft tracking confidence:** selected aircraft distinguish recent live position reports, delayed or stale fixes, held ground positions and estimated movement after a transponder goes quiet. Estimated movement is labelled rather than presented as a fresh ADS-B fix.
- **Aircraft data transparency:** selected aircraft cards distinguish ADS-B position age from browser receipt time and show which identity fields are available. Missing fields are labelled unavailable rather than inferred.\n- **Accessibility and performance:** keyboard flight search is available with /, Escape clears the search, and reduced-motion preferences are respected. Flight-category tabs support arrow-key navigation plus Home and End. Mobile rendering uses a reduced pixel-ratio and shadow budget. The live status indicator also reports snapshot freshness and exposes provider counts or availability details in its tooltip.

## Deliberate scope

Tiny BOM is a live airport visualisation. Historical flight tracking, playback and replay timelines are not part of this release. ADS-B coverage can be incomplete, route and airport-board data can be delayed or unavailable, and simulated ground movements must not be treated as operational instructions.
