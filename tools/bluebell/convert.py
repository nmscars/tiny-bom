"""Convert Bluebell CSL aircraft into Tiny BOM model files.

Bluebell (https://github.com/oktal3700/bluebell) is a set of X-Plane multiplayer
aircraft by oktal3700 and contributors. Its text files, including all geometry, are
CC0 (public domain). Its texture images are licensed separately and are NOT used:
Tiny BOM paints its own liveries.

  python3 tools/bluebell/convert.py <bluebell checkout> public/models [TYPE ...]

For each Tiny BOM type listed in MAP below it takes the matching Bluebell airframe,
keeps the fuselage, wings (with slats and flaps at rest) and engines, and drops the
fin, tailplanes, gear, propellers and small bits (the site draws those). It measures
the fuselage cross-sections, wing planform and engine positions and writes them into
the model's .json, so the site's fin, gear, flaps, lights, windows and liveries line up.
Stretched or re-engined versions (787-9, 777-9, A320neo, 737 MAX ...) are made by
lengthening the cabin ahead of and behind the wing and resizing the engines.
"""
import glob, json, math, os, struct, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import obj8

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SPECS = json.load(open(os.path.join(ROOT, "tools/blender/specs.json")))
SCALE = 0.0025  # metres per Int16 step

# Tiny BOM type -> (Bluebell folder, change engines to the Tiny BOM size?)
MAP = {
    "A319": ("BB_Airbus/A319", False), "A19N": ("BB_Airbus/A319", True),
    "A320": ("BB_Airbus/A320", False), "A20N": ("BB_Airbus/A320", True),
    "A321": ("BB_Airbus/A321", False), "A21N": ("BB_Airbus/A321", True), "A21F": ("BB_Airbus/A321", True),
    "A306": ("BB_Airbus/A306", False), "A310": ("BB_Airbus/A310", False),
    "A332": ("BB_Airbus/A332", False), "A338": ("BB_Airbus/A332", True),
    "A333": ("BB_Airbus/A333", False), "A339": ("BB_Airbus/A333", True),
    "A342": ("BB_Airbus/A342", False), "A343": ("BB_Airbus/A343", False),
    "A345": ("BB_Airbus/A345", False), "A346": ("BB_Airbus/A346", False),
    "A388": ("BB_Airbus/A388", False),
    "B737": ("BB_Boeing/B737", False), "B738": ("BB_Boeing/B738", False), "B739": ("BB_Boeing/B739", False),
    "B37M": ("BB_Boeing/B737", True), "B38M": ("BB_Boeing/B738", True), "B39M": ("BB_Boeing/B739", True),
    "P8": ("BB_Boeing/B738", False), "B737P": ("BB_Boeing/B738", False),
    "B752": ("BB_Boeing/B752", False), "B763": ("BB_Boeing/B763", False), "B763F": ("BB_Boeing/B763", False),
    "B772": ("BB_Boeing/B772", False), "B77L": ("BB_Boeing/B77L", False), "B77F": ("BB_Boeing/B77L", False),
    "B77W": ("BB_Boeing/B77W", False), "B779": ("BB_Boeing/B77W", True),
    "B788": ("BB_Boeing/B788", False), "B789": ("BB_Boeing/B788", False), "B78X": ("BB_Boeing/B788", False),
    "B744": ("BB_Boeing/B744", False), "B744F": ("BB_Boeing/B74F", False),
    "B748": ("BB_Boeing/B744", True), "B748F": ("BB_Boeing/B74F", True),
    "AT72": ("BB_Props/AT72", False), "AT75": ("BB_Props/AT72", False), "AT76": ("BB_Props/AT72", False),
    "AT43": ("BB_Props/AT42", False), "AT45": ("BB_Props/AT42", False), "AT46": ("BB_Props/AT42", False),
    "E170": ("BB_Jets/E170", False), "E175": ("BB_Jets/E175", False), "E75L": ("BB_Jets/E175", False), "E75S": ("BB_Jets/E175", False),
    "E190": ("BB_Jets/E190", False), "E195": ("BB_Jets/E195", False), "E290": ("BB_Jets/E190", True), "E295": ("BB_Jets/E195", True),
    "CRJ1": ("BB_Jets/CRJ2", False), "CRJ2": ("BB_Jets/CRJ2", False), "CRJ7": ("BB_Jets/CRJ7", False),
    "CRJ9": ("BB_Jets/CRJ9", False), "CRJX": ("BB_Jets/CRJX", False),
}
SKIP_ANIM = ("gear", "prop", "rotor", "rev", "door", "lite", "light", "tire", "wheel", "strobe")

def pick_obj(folder):
    files = sorted(glob.glob(os.path.join(folder, "*.obj")))
    plain = [f for f in files if "_" not in os.path.basename(f)[:-4] or os.path.basename(f)[:-4].endswith("_ZZZZ")]
    return (plain or files)[0]

def site_vertex(v):
    # X-Plane: x right, y up, z aft  ->  site: x forward, y up, z right
    return (-v[2], v[1], v[0], -v[5], v[4], v[3])

def load_tris(path):
    V, I, ranges = obj8.read(path)
    tris = []
    for off, cnt, refs in ranges:
        if any(any(s in r.lower() for s in SKIP_ANIM) for r in refs):
            continue
        for t in range(off, off + cnt, 3):
            # X-Plane faces wind clockwise; three.js expects counter-clockwise
            tris.append(tuple(site_vertex(V[I[t + k]]) for k in (0, 2, 1)))
    return tris

def bbox(tris):
    pts = [p for t in tris for p in t]
    return [min(p[k] for p in pts) for k in range(3)], [max(p[k] for p in pts) for k in range(3)]

def centroid(t):
    return [sum(p[k] for p in t) / 3 for k in range(3)]

def split(tris, spec):
    """Sort Bluebell's pieces into body / wing / nacelle / pylon / winglet; the rest is dropped."""
    lo, hi = bbox(tris)
    L = hi[0] - lo[0]
    hw = spec["D"] / 2
    x_mid = (hi[0] + lo[0]) / 2
    x_tail = x_mid - 0.27 * L
    out = {"body": [], "wing": [], "nacelle": [], "pylon": [], "winglet": []}
    pieces = obj8.components(tris)
    main = max(pieces, key=len)
    engines = []
    rest = []
    for piece in pieces:
        if piece is main:
            continue
        (x0, y0, z0), (x1, y1, z1) = bbox(piece)
        lx, ly, lz = x1 - x0, y1 - y0, z1 - z0
        zc = (z0 + z1) / 2
        round_ = ly > 0.5 and 0.6 < ly / max(lz, 1e-6) < 1.7
        if round_ and lx > 0.8 and len(piece) >= 30 and (abs(zc) > hw * 0.9 or (x1 < x_tail + 0.15 * L and ly > 0.9)):
            engines.append(((x0, y0, z0), (x1, y1, z1), piece))
        else:
            rest.append(piece)
    # small round shapes under the wing are flap-track fairings, not engines
    big = max((e[1][2] - e[0][2] for e in engines), default=0)
    for e0, e1, piece in [e for e in engines]:
        if e1[2] - e0[2] < 0.45 * big:
            engines.remove((e0, e1, piece))
            rest.append(piece)
        else:
            out["nacelle"].extend(piece)
    engines = [(e0, e1) for e0, e1, _ in engines]
    span = hi[2]
    for piece in rest:
        (x0, y0, z0), (x1, y1, z1) = bbox(piece)
        xc, yc, zc = (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2
        lx, ly, lz = x1 - x0, y1 - y0, z1 - z0
        touches_engine = any(e0[2] - 0.3 < zc < e1[2] + 0.3 and e0[0] - 2 < xc < e1[0] + 4 for e0, e1 in engines)
        if xc < x_tail and (abs(zc) < 0.5 or yc > hw * 0.5):
            continue                                        # fin and tailplanes: the site draws them
        if len(piece) < 12 and abs(zc) < hw:
            continue                                        # antennas, beacons
        if lz > 0.4 * 2 * span and ly < 0.35 * lz:
            out["wing"].extend(piece)                       # one-piece wing across the body
            continue
        if abs(zc) < 0.5 and lz < hw * 2.6 and lx > 1.5:
            out["body"].extend(piece)                       # belly fairings, sponsons, humps
            continue
        if abs(zc) > span - 1.0 and lz < 0.6:
            out["winglet"].extend(piece)                    # wingtip fences / sharklets
        elif touches_engine and abs(zc) > hw:
            out["pylon"].extend(piece)
        elif abs(zc) > hw * 0.8:
            out["wing"].extend(piece)                       # slats, flaps, spoilers, tip pieces
    for t in main:
        c = centroid(t)
        if c[0] < x_tail and (abs(c[2]) > hw * 1.15 or c[1] > hw * 1.2):
            continue                                        # tailplanes / fin fused to the body
        if c[0] < x_tail and c[1] > hw * 0.6 and max(abs(p[2]) for p in t) < 0.4:
            continue                                        # dorsal fin fillet
        (out["body"] if abs(c[2]) < hw * 1.08 else out["wing"]).append(t)
    return out

def engine_faces(parts, engines):
    """Paint the front face of each nacelle as a dark intake and the back as an exhaust."""
    keep, intake, exhaust = [], [], []
    for t in parts["nacelle"]:
        c = centroid(t)
        n = [sum(p[3 + k] for p in t) for k in range(3)]
        nl = math.sqrt(sum(v * v for v in n)) or 1
        e = min(engines, key=lambda e: (c[2] - e["z"]) ** 2 + (c[1] - e["y"]) ** 2) if engines else None
        if e and n[0] / nl > 0.6 and c[0] > e["x"] - 0.25 * e["L"] and math.hypot(c[1] - e["y"], c[2] - e["z"]) < e["R"] * 0.88:
            intake.append(t)
        elif e and n[0] / nl < -0.6 and c[0] < e["x"] - 0.7 * e["L"] and math.hypot(c[1] - e["y"], c[2] - e["z"]) < e["R"] * 0.75:
            exhaust.append(t)
        else:
            keep.append(t)
    parts["nacelle"], parts["intake"], parts["exhaust"] = keep, intake, exhaust

def profile_of(body, n=241):
    """Cross-sections of the fuselage: x, centre height, top/bottom half-height, half-width."""
    lo, hi = bbox(body)
    xs = [lo[0] + (hi[0] - lo[0]) * i / (n - 1) for i in range(n)]
    xs[0] += 1e-3; xs[-1] -= 1e-3
    rows = []
    edges = [(t[i], t[(i + 1) % 3]) for t in body for i in range(3)]
    edges = [(a, b) if a[0] <= b[0] else (b, a) for a, b in edges]
    edges.sort(key=lambda e: e[0][0])
    import bisect
    starts = [e[0][0] for e in edges]
    for x in xs:
        top, bot, wid = -1e9, 1e9, 0.0
        for a, b in edges[: bisect.bisect_right(starts, x)]:
            if b[0] < x or b[0] == a[0]:
                continue
            k = (x - a[0]) / (b[0] - a[0])
            y = a[1] + (b[1] - a[1]) * k; z = a[2] + (b[2] - a[2]) * k
            top = max(top, y); bot = min(bot, y); wid = max(wid, abs(z))
        if top < bot:
            top = bot = 0.0
        rows.append([x, (top + bot) / 2, (top - bot) / 2, wid])
    # fill any empty slices from neighbours
    for i, r in enumerate(rows):
        if r[2] <= 0 and i:
            r[1:] = rows[i - 1][1:]
    return rows

def sections(body, x0, x1, n=40, m=48, cy_at=None):
    """Distance from the body axis to the real skin, for n stations x m angles (from the top,
    clockwise seen from the front, i.e. towards +z first). Lets windows follow the facets."""
    out = []
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        segs = []
        for t in body:
            pts = []
            for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                if (a[0] - x) * (b[0] - x) < 0:
                    k = (x - a[0]) / (b[0] - a[0])
                    pts.append((a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k))
            if len(pts) == 2:
                segs.append(pts)
        cy = cy_at(x)
        row = []
        for j in range(m):
            ang = 2 * math.pi * j / m
            dy, dz = math.cos(ang), math.sin(ang)
            best = 0.0
            for (y1, z1), (y2, z2) in segs:
                # ray (cy,0) + s*(dy,dz) against segment
                ey, ez = y2 - y1, z2 - z1
                den = dy * ez - dz * ey
                if abs(den) < 1e-9:
                    continue
                wy, wz = y1 - cy, z1
                s_ = (wy * ez - wz * ey) / den
                u = (wy * dz - wz * dy) / den
                if s_ > 0 and -1e-6 <= u <= 1 + 1e-6:
                    best = max(best, s_)
            row.append(round(best, 3))
        out.append(row)
    return out

def measure_wing(wing, hw):
    """Leading/trailing edge and height of the right wing, from cuts across it."""
    zmax = max(p[2] for t in wing for p in t)
    def chord_at(z):
        pts = []
        for t in wing:
            for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                if (a[2] - z) * (b[2] - z) <= 0 and a[2] != b[2]:
                    k = (z - a[2]) / (b[2] - a[2])
                    pts.append((a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k))
        if not pts:
            return None
        return max(p[0] for p in pts), min(p[0] for p in pts), sum(p[1] for p in pts) / len(pts)
    zr = hw * 1.15
    zt = zmax - max(0.3, 0.03 * zmax)
    root, tip = chord_at(zr), chord_at(zt)
    if not root or not tip:
        raise RuntimeError("could not measure the wing")
    tanS = (root[0] - tip[0]) / (zt - zr)
    return dict(zmax=zmax, root_le=root[0], root_te=root[1], root_y=root[2], tip_le=tip[0], tip_te=tip[1],
                tip_y=tip[2], tanS=tanS, dihedral=(tip[2] - root[2]) / (zt - zr), zr=zr, zt=zt)

def measure_engines(nacelle, hw):
    eng = []
    for piece in obj8.components(nacelle, ndigits=2):
        if len(piece) < 40:
            continue
        (x0, y0, z0), (x1, y1, z1) = bbox(piece)
        R = (z1 - z0) / 2
        if R < 0.25 or x1 - x0 < 1.0:
            continue
        eng.append(dict(x=x1, y=(y0 + y1) / 2, z=(z0 + z1) / 2, R=R, L=x1 - x0))
    # keep the biggest shell per engine position (the nacelle, not an inner fan or exhaust)
    eng.sort(key=lambda e: -e["R"] * e["L"])
    best = []
    for e in eng:
        if not any(abs(e["z"] - b["z"]) < b["R"] and abs(e["y"] - b["y"]) < b["R"] * 1.5 for b in best):
            best.append(e)
    return sorted(best, key=lambda e: (e["z"], e["x"]))

def stretch(parts, dL, x_front, x_back):
    """Lengthen the cabin by dL metres: half ahead of x_front, half behind x_back."""
    def mv(p):
        x = p[0]
        if x > x_front: x += dL / 2
        elif x < x_back: x -= dL / 2
        return (x,) + tuple(p[1:])
    # The wing and everything hung under it (engines, pylons, winglets) stay in
    # one piece: a swept wing reaches behind x_back, and moving only that part
    # tore the outer wing off. Body pieces (fuselage, tailplane, fin) move.
    rigid = {"wing", "nacelle", "pylon", "winglet"}
    for role in parts:
        if role in rigid:
            continue
        parts[role] = [tuple(mv(p) for p in t) for t in parts[role]]

def resize_engines(parts, engines, spec):
    """Re-engine (neo, MAX ...): scale each nacelle about its centre to the Tiny BOM size."""
    if not engines:
        return
    kR = spec["engR"] / (sum(e["R"] for e in engines) / len(engines))
    kL = spec["engL"] / (sum(e["L"] for e in engines) / len(engines))
    kR = max(0.8, min(1.35, kR)); kL = max(0.8, min(1.35, kL))
    def near(p):
        return min(engines, key=lambda e: (p[0] - (e["x"] - e["L"] / 2)) ** 2 + (p[1] - e["y"]) ** 2 + (p[2] - e["z"]) ** 2)
    out = []
    for t in parts["nacelle"]:
        e = near(centroid(t))
        cx, cy, cz = e["x"] - e["L"] / 2, e["y"], e["z"]
        nt = []
        for p in t:
            # grow downward and forward so the nacelle stays under the wing
            nx = cx + (p[0] - cx) * kL + e["L"] * (kL - 1) * 0.3
            ny = cy + (p[1] - cy) * kR - e["R"] * (kR - 1)
            nz = cz + (p[2] - cz) * kR
            nt.append((nx, ny, nz) + tuple(p[3:]))
        out.append(tuple(nt))
    parts["nacelle"] = out

def write(type_code, parts, meta, out_dir):
    blob = bytearray(); plist = []
    for role in ("body", "wing", "winglet", "nacelle", "pylon", "intake", "exhaust"):
        tris = parts.get(role) or []
        if not tris:
            continue
        # de-duplicate (position, normal) vertices; chunks stay under 65k vertices
        chunk = []
        def flush(chunk):
            idx, P, N, I = {}, [], [], []
            for t in chunk:
                for p in t:
                    pos = tuple(max(-32767, min(32767, round(c / SCALE))) for c in p[:3])
                    nl = math.sqrt(sum(c * c for c in p[3:6])) or 1
                    nor = tuple(int(round(c / nl * 127)) for c in p[3:6])
                    k = pos + nor
                    if k not in idx:
                        idx[k] = len(P); P.append(pos); N.append(nor)
                    I.append(idx[k])
            while len(blob) % 2: blob.append(0)
            po = len(blob); blob.extend(struct.pack("<%dh" % (len(P) * 3), *[c for p in P for c in p]))
            no = len(blob); blob.extend(struct.pack("<%db" % (len(N) * 3), *[c for n in N for c in n]))
            while len(blob) % 2: blob.append(0)
            io = len(blob); blob.extend(struct.pack("<%dH" % len(I), *I))
            plist.append(dict(role=role, count=len(P), indices=len(I), position=po, normal=no, index=io))
        for i in range(0, len(tris), 20000):
            flush(tris[i:i + 20000])
    with open(os.path.join(out_dir, type_code + ".bin"), "wb") as fh:
        fh.write(blob)
    with open(os.path.join(out_dir, type_code + ".json"), "w") as fh:
        json.dump(dict(type=type_code, version=2, scale=SCALE, parts=plist, **meta), fh, separators=(",", ":"))
    return sum(p["indices"] for p in plist) // 3, len(blob)

def convert(bluebell, type_code, out_dir):
    folder, reengine = MAP[type_code]
    spec = SPECS[type_code]
    src = pick_obj(os.path.join(bluebell, folder))
    tris = load_tris(src)
    parts = split(tris, spec)
    if not parts["body"]:
        raise RuntimeError("no fuselage found in " + src)
    hw = spec["D"] / 2
    # centre: fuselage from -L/2 to L/2, cabin axis at y = 0
    lo, hi = bbox(parts["body"])
    dx = -(lo[0] + hi[0]) / 2
    prof = profile_of(parts["body"], 61)
    mid = [r for r in prof if lo[0] + 0.35 * (hi[0] - lo[0]) < r[0] < lo[0] + 0.6 * (hi[0] - lo[0])]
    dy = -sorted(r[1] for r in mid)[len(mid) // 2]
    for role in parts:
        parts[role] = [tuple((p[0] + dx, p[1] + dy, p[2]) + tuple(p[3:]) for p in t) for t in parts[role]]
    lo, hi = bbox(parts["body"])
    L0 = hi[0] - lo[0]
    w = measure_wing(parts["wing"], hw) if parts["wing"] else None
    # stretched versions: add cabin ahead of and behind the wing
    if abs(spec["L"] - L0) > 0.03 * spec["L"] and w:
        stretch(parts, spec["L"] - L0, w["root_le"] + 1.0, w["root_te"] - 1.0)
        lo, hi = bbox(parts["body"])
        dx2 = -(lo[0] + hi[0]) / 2
        for role in parts:
            parts[role] = [tuple((p[0] + dx2,) + tuple(p[1:]) for p in t) for t in parts[role]]
        w = measure_wing(parts["wing"], hw)
    engines = measure_engines(parts["nacelle"], hw) if parts["nacelle"] else []
    if reengine and engines and spec.get("engPos") == "wing":
        resize_engines(parts, engines, spec)
        engines = measure_engines(parts["nacelle"], hw)
    if engines:
        engine_faces(parts, engines)
    lo, hi = bbox(parts["body"])
    L = hi[0] - lo[0]
    prof = profile_of(parts["body"])
    cab = [r for r in prof if -0.15 * L < r[0] < 0.15 * L]
    R = sorted(r[3] for r in cab)[len(cab) // 2]
    # cabin = the stretch around the middle where the body keeps (nearly) its full width
    mid_i = min(range(len(prof)), key=lambda i: abs(prof[i][0]))
    i = mid_i
    while i + 1 < len(prof) and prof[i + 1][3] > 0.9 * R: i += 1
    j = mid_i
    while j > 0 and prof[j - 1][3] > 0.9 * R: j -= 1
    xNose, xTail = prof[i][0], prof[j][0]
    profile = [[round(r[0], 4), round(r[1], 4), round(max(0.02, r[2]), 4), round(max(0.02, r[2]), 4), round(max(0.02, r[3]), 4)] for r in prof]
    def cy_at(x):
        i = min(len(prof) - 1, max(0, round((x - prof[0][0]) / (prof[-1][0] - prof[0][0]) * (len(prof) - 1))))
        return prof[i][1]
    sx0, sx1 = L / 2 - 2.4 * R * 1.15, L / 2 - 0.02
    meta_sect = dict(x0=round(sx0, 3), x1=round(sx1, 3), rows=sections(parts["body"], sx0, sx1, cy_at=cy_at))
    hx0, hx1 = -L / 2 + 0.05, L / 2 - 0.05
    meta_hull = dict(x0=round(hx0, 3), x1=round(hx1, 3), rows=sections(parts["body"], hx0, hx1, n=int(L / 0.5), m=32, cy_at=cy_at))
    meta = dict(sect=meta_sect, hull=meta_hull, source="Bluebell CSL (CC0) " + os.path.relpath(src, bluebell).replace(os.sep, "/"),
                L=round(L, 3), R=round(R, 3), noseLen=round(L / 2 - xNose, 3), tailLen=round(xTail + L / 2, 3),
                xNose=round(xNose, 3), xTail=round(xTail, 3), profile=profile)
    if w:
        meta["wing"] = {k: round(v, 3) for k, v in w.items()}
    if engines:
        meta["engines"] = [{k: round(v, 3) for k, v in e.items()} for e in engines]
    tri_count, size = write(type_code, parts, meta, out_dir)
    print(f"BLUEBELL {type_code:6s} <- {os.path.basename(src):18s} {tri_count:6d} tris {size // 1024:4d} KB  L {L:5.1f} (spec {spec['L']})  engines {len(engines)}")

if __name__ == "__main__":
    bluebell, out_dir = sys.argv[1], sys.argv[2]
    only = sys.argv[3:] or list(MAP)
    for t in only:
        try:
            convert(bluebell, t, out_dir)
        except Exception as e:
            print(f"FAILED  {t}: {e}")
