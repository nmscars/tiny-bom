"""Turn raw OpenStreetMap downloads (Overpass JSON) into a compact model file.

Usage: python3 -I tools/build_data.py <raw-data-folder> public/data/bom.json

Coordinates become local metres around the airport reference point:
x = east, y = north (the app maps y -> -z for three.js).
"""
import json, math, sys, os, hashlib

LAT0, LON0 = 19.0887, 72.8679
MLAT = 110574.0
MLON = 111320.0 * math.cos(math.radians(LAT0))


def xy(lat, lon):
    return [round((lon - LON0) * MLON, 1), round((lat - LAT0) * MLAT, 1)]


def flat(geom):
    out = []
    for p in geom:
        out += xy(p["lat"], p["lon"])
    return out


def closed(geom):
    return len(geom) >= 4 and geom[0]["lat"] == geom[-1]["lat"] and geom[0]["lon"] == geom[-1]["lon"]


def area(pts):
    a = 0.0
    n = len(pts) // 2
    for i in range(n):
        x1, y1 = pts[2 * i], pts[2 * i + 1]
        x2, y2 = pts[(2 * ((i + 1) % n))], pts[(2 * ((i + 1) % n)) + 1]
        a += x1 * y2 - x2 * y1
    return abs(a) / 2


def simplify_ring(pts, tol=0.8):
    """Drop near-collinear points (cheap Douglas-Peucker substitute)."""
    n = len(pts) // 2
    if n <= 4:
        return pts
    keep = [pts[0], pts[1]]
    for i in range(1, n - 1):
        ax, ay = keep[-2], keep[-1]
        bx, by = pts[2 * i], pts[2 * i + 1]
        cx, cy = pts[2 * i + 2], pts[2 * i + 3]
        # distance of b from line a-c
        dx, dy = cx - ax, cy - ay
        L = math.hypot(dx, dy) or 1
        d = abs(dx * (ay - by) - dy * (ax - bx)) / L
        if d > tol:
            keep += [bx, by]
    keep += [pts[-2], pts[-1]]
    return keep


def load(path):
    try:
        return json.load(open(path))["elements"]
    except Exception:
        return []


def h01(s):
    return int(hashlib.md5(str(s).encode()).hexdigest()[:6], 16) / 0xFFFFFF


def num(v):
    try:
        return float(str(v).split()[0].replace("m", ""))
    except Exception:
        return None


raw = sys.argv[1]
out_path = sys.argv[2]

airport = load(os.path.join(raw, "osm.json"))
roads = load(os.path.join(raw, "roads.json"))
bfiles = ["b1", "b2", "b4", "c1", "c2", "c3", "c4"]
buildings_raw = []
seen = set()
for f in bfiles:
    for e in load(os.path.join(raw, f + ".json")):
        if e["id"] in seen or "geometry" not in e:
            continue
        seen.add(e["id"])
        buildings_raw.append(e)

data = {
    "origin": [LAT0, LON0],
    "runways": [],
    "taxiways": [],
    "aprons": [],
    "terminals": [],
    "hangars": [],
    "tower": None,
    "bridges": [],
    "stands": [],
    "buildings": [],
    "roads": [],
    "water": [],
    "rivers": [],
    "parks": [],
}

# Runways from published threshold positions (OurAirports), widths in metres.
RWY = [
    {"name": "09/27", "a": xy(19.0884, 72.848), "b": xy(19.0889, 72.881104), "w": 60, "ends": ["09", "27"]},
    {"name": "14/32", "a": xy(19.0985, 72.8573), "b": xy(19.0801, 72.8772), "w": 45, "ends": ["14", "32"]},
]
data["runways"] = RWY

airport_ids = set()
for e in airport:
    t = e.get("tags", {})
    g = e.get("geometry")
    if not g:
        continue
    airport_ids.add(e["id"])
    a = t.get("aeroway")
    if a in ("taxiway", "taxilane") and not closed(g):
        data["taxiways"].append({"p": flat(g), "w": 23 if a == "taxiway" else 12})
    elif a == "apron" and closed(g):
        data["aprons"].append(simplify_ring(flat(g)[:-2], 0.5))
    elif a == "terminal" and closed(g):
        name = t.get("name", "")
        h = 32 if "2" in name else (18 if "1" in name else 9)
        data["terminals"].append({"name": name, "p": simplify_ring(flat(g)[:-2], 0.5), "h": h})
    elif a == "hangar" and closed(g):
        data["hangars"].append({"p": flat(g)[:-2], "h": 14 + round(h01(e["id"]) * 8)})
    elif a == "tower" and closed(g):
        data["tower"] = {"p": flat(g)[:-2], "h": 84}
    elif a == "jet_bridge":
        data["bridges"].append(flat(g))
    elif a == "parking_position":
        data["stands"].append(flat(g))

for e in buildings_raw:
    t = e.get("tags", {})
    g = e["geometry"]
    if e["id"] in airport_ids or not closed(g):
        continue
    p = simplify_ring(flat(g)[:-2])
    if len(p) < 6:
        continue
    A = area(p)
    if A < 12:
        continue
    h = num(t.get("height"))
    if h is None:
        lv = num(t.get("building:levels"))
        if lv:
            h = lv * 3.2
    if h is None:
        r = h01(e["id"])
        if A < 120:
            h = 3.5 + r * 4
        elif A < 800:
            h = 6 + r * 12
        else:
            h = 9 + r * 16
    h = max(3, min(h, 220))
    data["buildings"].append([round(h, 1)] + [round(v) for v in p])

for e in roads:
    t = e.get("tags", {})
    g = e.get("geometry")
    if not g:
        continue
    hw = t.get("highway")
    if hw:
        w = {"motorway": 26, "trunk": 22, "primary": 16, "secondary": 12}.get(hw, 10)
        data["roads"].append({"w": w, "p": [round(v) for v in flat(g)]})
    elif t.get("natural") == "water" and closed(g):
        data["water"].append([round(v) for v in simplify_ring(flat(g)[:-2], 2)])
    elif t.get("waterway") and not closed(g):
        data["rivers"].append({"w": 30 if t["waterway"] == "river" else 12, "p": [round(v) for v in flat(g)]})
    elif t.get("leisure") and closed(g):
        data["parks"].append([round(v) for v in simplify_ring(flat(g)[:-2], 2)])

json.dump(data, open(out_path, "w"), separators=(",", ":"))
print({k: (len(v) if isinstance(v, list) else 1) for k, v in data.items()}, os.path.getsize(out_path))
