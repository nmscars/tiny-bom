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
