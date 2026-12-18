# Tiny BOM: aircraft models built in Blender, for every fixed-wing type the site knows.
#
# Run headless (after refreshing the size table with node tools/blender/export-specs.mjs):
#   blender -b --factory-startup --python tools/blender/build_aircraft.py -- public/models [TYPE ...]
#
# For each type it builds a smooth fuselage (radome, cockpit, tail cone, APU exhaust,
# upper deck where there is one, wing-to-body fairing on low-wing jets), aerofoil
# wings with sharklets / blended winglets, flap-track fairings, and under-wing
# turbofan nacelles with aerodynamic pylons. Sizes and positions come from the
# site's own TYPE_SPECS (tools/blender/specs.json), so landing gear, flaps, fins,
# lights and liveries drawn by the site still line up. Rear-mounted engines,
# propellers and other wingtip shapes are still drawn by the site.
#
# Output per type: <TYPE>.json (part list, fuselage profile table) and <TYPE>.bin
# (Int16 positions x scale, Int8 normals, Uint16 indices), plus index.json listing
# the types. Coordinates are the site's: metres, x forward, y up, z to the side.

import bpy, bmesh, math, json, os, struct, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "public/models"
ONLY = set(argv[1:])
os.makedirs(OUT, exist_ok=True)
HERE = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(HERE, "specs.json")) as fh:
    TYPES = json.load(fh)

def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)

# ---------------------------------------------------------------------------
# Fuselage shape
# ---------------------------------------------------------------------------
def frame(s):
    L, R = s["L"], s["D"] / 2
    noseLen = s["D"] * s["nose"]
    tailLen = L * (0.3 if s.get("engPos") == "rear" else 0.27)
    xNose, xTail = L / 2 - noseLen, -L / 2 + tailLen
    tipY = s.get("noseTip", -0.17) * R
    noseTop = s.get("noseTop", 0.56)
    hump = s.get("hump")

    def H(x):  # top of the fuselage: raised where there is an upper deck (747 hump, A380)
        if not hump: return R
        if hump == 1: return R * 1.32
        e = L / 2 - L * hump
        if x >= e + L * 0.05: return R * 1.3
        if x <= e: return R
        k = (x - e) / (L * 0.05)
        return R * (1 + 0.3 * k * k * (3 - 2 * k))

    def at(x):
        if x > xNose and s.get("engPos") == "nose":  # engine cowling: blunt, round, ending at the spinner
            u = min(1.0, (x - xNose) / noseLen)
            tip_r, tip_c = R * 0.4, -R * 0.1
            k = (max(0.0, 1 - u ** 2.2)) ** 0.62
            top = tip_c + tip_r + (H(x) - tip_c - tip_r) * k
            bot = tip_c - tip_r - (R + tip_c - tip_r) * k
            rz = tip_r + (R - tip_r) * k
            return dict(cy=(top + bot) / 2, rTop=(top - bot) / 2, rBot=(top - bot) / 2, rz=rz, top=top, bot=bot)
        if x > xNose:  # radome and cockpit: full on top, gently rising chin
            u = min(1.0, (x - xNose) / noseLen)
            top = tipY + (H(x) - tipY) * (max(0.0, 1 - u ** 2.5)) ** noseTop
            bot = tipY - (R + tipY) * (max(0.0, 1 - u ** 1.9)) ** 0.5
            rz = R * (max(0.0, 1 - u ** 2.15)) ** 0.5
            return dict(cy=(top + bot) / 2, rTop=max(0.004, (top - bot) / 2), rBot=max(0.004, (top - bot) / 2), rz=max(0.004, rz), top=top, bot=bot)
        if x < xTail:  # tail cone: straight top line, belly sweeping up smoothly
            u = min(1.0, (xTail - x) / tailLen)
            top = H(x) * (1 - 0.22 * u)
            bot = -R + R * 1.5 * (u ** 1.45)
            rz = R * (1 - 0.87 * (u ** 1.25))
            half = max(0.05, (top - bot) / 2)
            return dict(cy=(top + bot) / 2, rTop=half, rBot=half, rz=max(0.05, rz), top=top, bot=bot)
        return dict(cy=0.0, rTop=H(x), rBot=R, rz=R, top=H(x), bot=-R)

    return dict(L=L, R=R, noseLen=noseLen, tailLen=tailLen, xNose=xNose, xTail=xTail, at=at)

def wing_params(s, f):
    R = f["R"]
    semi = s["span"] / 2
    z0 = R * 0.75
    b = semi - z0
    cr = s["span"] * s["cr"]
    ct = cr * s["taper"]
    tanS = math.tan(math.radians(s["sweep"]))
    high = s.get("wing") == "high"
    y0 = R * 0.8 if high else -R * 0.5
    dihedral = -0.01 if high else 0.085
    xLE = -f["L"] * 0.02 + cr * 0.5 if s.get("engPos") == "rear" else f["L"] * 0.08
    return dict(semi=semi, z0=z0, b=b, cr=cr, ct=ct, tanS=tanS, y0=y0, dihedral=dihedral, xLE=xLE, kink=s.get("kink", 0.58),
                tip=(xLE - tanS * b, y0 + b * dihedral), high=high)

def fairing(x, w):
    """Wing-to-body fairing strength along the body (0..1)."""
    x0 = w["xLE"] + 2.2              # starts ahead of the wing
    x1 = w["xLE"] - w["cr"] * 1.15 - 2.6  # ends behind the root trailing edge
    return smooth((x0 - x) / 2.4) * smooth((x - x1) / 3.0)

def ring_point(f, w, x, a):
    r = f["at"](x)
    ca, sa = math.cos(a), math.sin(a)
    y = r["cy"] + (r["rTop"] if ca >= 0 else r["rBot"]) * ca
    z = r["rz"] * sa
    if ca < 0 and not w["high"]:  # belly fairing: wider and slightly deeper below the floor line
        k = fairing(x, w) * (-ca) ** 0.9
        y -= f["R"] * 0.07 * k
        z *= 1 + 0.17 * k * (1 - (-ca) ** 6)
    return (x, y, z)

# ---------------------------------------------------------------------------
# Small mesh helpers (site coordinates; converted to Blender's Z-up on create)
# ---------------------------------------------------------------------------
def to_bl(p):
    return (p[0], -p[2], p[1])

def make_obj(name, verts, faces, smooth_shade=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([to_bl(v) for v in verts], [], faces)
    me.validate()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    for p in me.polygons:
        p.use_smooth = smooth_shade
    return ob

def grid_faces(rows, cols, close_cols=False, flip=False):
    faces = []
    cc = cols if close_cols else cols - 1
    for i in range(rows - 1):
        for j in range(cc):
            a = i * cols + j
            b = i * cols + (j + 1) % cols
            c = (i + 1) * cols + (j + 1) % cols
            d = (i + 1) * cols + j
            faces.append((a, d, c, b) if flip else (a, b, c, d))
    return faces

def lathe(profile, centre, segs=40, flip=False):
    """profile: list of (dx, r) with dx measured aft (towards -x) from centre."""
    cx, cy, cz = centre
    verts = []
    for dx, r in profile:
        for j in range(segs):
            a = 2 * math.pi * j / segs
            verts.append((cx - dx, cy + r * math.cos(a), cz + r * math.sin(a)))
    return verts, grid_faces(len(profile), segs, close_cols=True, flip=flip)

def disc(centre, r, segs=40, facing=1):
    cx, cy, cz = centre
    verts = [(cx, cy, cz)] + [(cx, cy + r * math.cos(2 * math.pi * j / segs), cz + r * math.sin(2 * math.pi * j / segs)) for j in range(segs)]
    faces = []
    for j in range(segs):
        a, b = 1 + j, 1 + (j + 1) % segs
        faces.append((0, a, b) if facing > 0 else (0, b, a))
    return verts, faces

NACA = lambda u: 5 * (0.2969 * math.sqrt(max(0, u)) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4)
def camber(u):
    m, p = 0.02, 0.4
    return (m / p / p) * (2 * p * u - u * u) if u < p else (m / (1 - p) ** 2) * ((1 - 2 * p) + 2 * p * u - u * u)

def cos_stations(n):
    return [0.5 * (1 - math.cos(math.pi * i / n)) for i in range(n + 1)]

# ---------------------------------------------------------------------------
# Parts
# ---------------------------------------------------------------------------
def build_fuselage(s, f, w):
    L = f["L"]
    xs = []
    def add(a, b, n, ease=None):
        for i in range(n):
            t = i / n
            if ease == "in": t = t ** 1.6
            if ease == "out": t = 1 - (1 - t) ** 1.0
            xs.append(a + (b - a) * t)
    add(-L / 2, f["xTail"], 20, "in")
    add(f["xTail"], f["xNose"], 26)
    # nose: denser towards the tip so the radome stays round
    n = 24
    for i in range(n):
        t = 1 - (1 - i / n) ** 1.0
        t = math.sin(t * math.pi / 2) ** 1.15
        xs.append(f["xNose"] + (L / 2 - f["xNose"]) * t)
    xs.append(L / 2 - 0.002)
    SEG = 40
    verts = []
    for x in xs:
        for j in range(SEG):
            verts.append(ring_point(f, w, x, 2 * math.pi * j / SEG))
    faces = grid_faces(len(xs), SEG, close_cols=True, flip=True)
    # close the nose tip and the tail end
    tipi = len(verts); verts.append((L / 2, f["at"](L / 2 - 0.001)["cy"], 0.0))
    last = (len(xs) - 1) * SEG
    for j in range(SEG):
        faces.append((last + j, last + (j + 1) % SEG, tipi)[::-1])
    endi = len(verts); verts.append((-L / 2 - 0.02, f["at"](-L / 2)["cy"], 0.0))
    for j in range(SEG):
        faces.append((j, (j + 1) % SEG, endi))
    return verts, faces

def build_apu(f):
    r = f["at"](-f["L"] / 2)
    c = (-f["L"] / 2 + 0.02, r["cy"], 0.0)
    rr = min(r["rTop"], r["rz"]) * 0.82
    v, fa = lathe([(0.0, rr), (0.22, rr * 0.92), (0.24, rr * 0.7)], c, segs=20)
    v2, f2 = disc((c[0] - 0.24, c[1], c[2]), rr * 0.7, segs=20, facing=-1)
    return (v, fa), (v2, f2)

def airfoil_loft(sections, n_chord=18):
    """sections: list of (le, chord_vec, thick_dir, chord_len, thickness). Returns closed loft."""
    us = cos_stations(n_chord)
    verts = []
    for le, cv, td, c, t in sections:
        ratio = t / max(1e-6, c)
        ring = []
        for u in us:  # upper surface LE -> TE
            base = [le[k] + cv[k] * u + td[k] * camber(u) * c for k in range(3)]
            ring.append([base[k] + td[k] * NACA(u) * ratio * c for k in range(3)])
        for u in reversed(us[1:-1]):  # lower surface TE -> LE
            base = [le[k] + cv[k] * u + td[k] * camber(u) * c for k in range(3)]
            ring.append([base[k] - td[k] * NACA(u) * ratio * c * 0.72 for k in range(3)])
        verts.extend(ring)
    cols = 2 * n_chord
    faces = grid_faces(len(sections), cols, close_cols=True)
    # caps
    first = list(range(cols))
    last = [(len(sections) - 1) * cols + j for j in range(cols)]
    faces.append(tuple(reversed(first)))
    faces.append(tuple(last))
    return verts, faces

def build_wing_side(s, f, w, side):
    secs = []
    def station(frac):
        chord_root_te = w["cr"] * 1.15
        if frac <= w["kink"]:
            k = frac / w["kink"]
            lead_x = w["xLE"] - w["tanS"] * w["b"] * frac
            ck = w["cr"] + (w["ct"] - w["cr"]) * w["kink"]
            root_te_x = w["xLE"] - chord_root_te
            kink_te_x = (w["xLE"] - w["tanS"] * w["b"] * w["kink"]) - ck
            te_x = root_te_x + (kink_te_x - root_te_x) * k
            thick = (w["cr"] * 0.11) + (ck * 0.11 - w["cr"] * 0.11) * k
        else:
            k = (frac - w["kink"]) / (1 - w["kink"])
            ck = w["cr"] + (w["ct"] - w["cr"]) * w["kink"]
            lead_x = w["xLE"] - w["tanS"] * w["b"] * frac
            kink_te_x = (w["xLE"] - w["tanS"] * w["b"] * w["kink"]) - ck
            tip_te_x = w["tip"][0] - w["ct"]
            te_x = kink_te_x + (tip_te_x - kink_te_x) * k
            thick = ck * 0.11 + (w["ct"] * 0.1 - ck * 0.11) * k
        z = side * (w["z0"] + w["b"] * frac) if frac > 0 else 0.0
        y = w["y0"] + w["b"] * frac * w["dihedral"]
        return (lead_x, y, z), lead_x - te_x, thick
    fracs = [0.0] + [w["kink"] * i / 10 for i in range(1, 11)] + [w["kink"] + (1 - w["kink"]) * i / 10 for i in range(1, 11)]
    for fr in fracs:
        le, c, t = station(fr)
        secs.append((le, (-c, 0, 0), (0, 1, 0), c, t))
    return airfoil_loft(secs)

def wing_at(w, frac):
    chord = w["cr"] + (w["ct"] - w["cr"]) * frac
    lead = w["xLE"] - w["tanS"] * w["b"] * frac
    return chord, lead, w["y0"] + w["b"] * frac * w["dihedral"]

TIPS = {  # height (x span*0.065), bend radius (x height), final angle, lean back
    "sharklet": (1.0, 0.24, 78, 36), "blended": (1.05, 0.45, 72, 38),
    "curved": (1.0, 0.75, 62, 42), "winglet": (0.7, 0.12, 84, 30),
}
def build_sharklet(s, w, side):
    hk, rk, ang, lean = TIPS[s["tip"]]
    h = s["span"] * 0.065 * hk
    tipx, tipy = w["tip"]
    ct = w["ct"]
    secs = []
    r_bend = max(0.15, h * rk)
    n = 10
    total = r_bend * math.radians(ang) + (h - r_bend)
    for i in range(n + 1):
        d = total * i / n
        if d <= r_bend * math.radians(ang):
            phi = d / r_bend
            zz = r_bend * math.sin(phi); yy = r_bend * (1 - math.cos(phi))
        else:
            phi = math.radians(ang)
            extra = d - r_bend * phi
            zz = r_bend * math.sin(phi) + extra * math.cos(phi)
            yy = r_bend * (1 - math.cos(phi)) + extra * math.sin(phi)
        t = i / n
        chord = ct * (1 - 0.62 * t ** 1.1)
        lead_x = tipx - 0.02 - yy * math.tan(math.radians(lean)) - ct * 0.04 * t
        le = (lead_x, tipy + yy, side * (w["semi"] + zz))
        td = (0, math.cos(phi), -side * math.sin(phi))  # thickness direction turns inboard
        secs.append((le, (-chord, 0, 0), td, chord, chord * 0.09))
    return airfoil_loft(secs, n_chord=12)

def build_canoe(w, frac, side):
    chord, lead, y = wing_at(w, frac)
    x_front = lead - chord * 0.5
    length = chord * 0.72
    depth, width = 0.5, 0.58
    prof = []
    for i in range(9):
        t = i / 8
        r = math.sin(math.pi * min(1, t * 1.15)) ** 0.7 if t < 0.87 else max(0.04, (1 - t) / 0.13 * 0.35)
        prof.append((t * length, max(0.02, r)))
    verts, faces = [], []
    segs = 10
    for i, (dx, r) in enumerate(prof):
        for j in range(segs):
            a = 2 * math.pi * j / segs
            yy = y - chord * 0.035 - depth * 0.45 * r * (1 - math.cos(a)) * 0.5 * 2
            zz = side * (w["z0"] + w["b"] * frac) + width * 0.5 * r * math.sin(a)
            verts.append((x_front - dx, yy + depth * 0.15, zz))
    faces = grid_faces(len(prof), segs, close_cols=True)
    return verts, faces

def build_engine(s, w, side, parts, zfrac):
    R, Ln = s["engR"], s["engL"]
    z = side * zfrac * s["span"] / 2
    b = abs(z) - w["z0"]
    xw = w["xLE"] - w["tanS"] * max(0, b)
    yw = w["y0"] + max(0, b) * w["dihedral"]
    x = xw + Ln * 0.55
    y = yw - R * 1.15
    turbofan((x, y, z), R, Ln, parts)
    wing_pylon(s, w, (x, y, z), R, Ln, xw, yw, parts)
    return dict(x=x, y=y, z=z)

def turbofan(c, R, Ln, parts, segs=40):
    """A high-bypass nacelle with its intake lip at c, pointing forward (+x)."""
    x, y, z = c
    cowl = [(0.0, 0.88 * R), (0.035, 0.955 * R), (0.12, 0.99 * R), (0.3, R), (0.48 * Ln, R), (0.68 * Ln, 0.95 * R), (0.8 * Ln, 0.86 * R), (0.86 * Ln, 0.8 * R)]
    parts.append(("nacelle",) + lathe(cowl, c, segs=40, flip=True))
    lip = [(0.012, 0.82 * R), (0.0, 0.86 * R), (0.0, 0.88 * R)]
    parts.append(("lip",) + lathe([(0.0, 0.88 * R), (-0.005, 0.85 * R), (0.03, 0.8 * R)], c, segs=40, flip=True))
    duct = [(0.03, 0.8 * R), (0.36, 0.79 * R)]
    parts.append(("intake",) + lathe(duct, c, segs=40))
    parts.append(("intake",) + disc((x - 0.36, y, z), 0.79 * R, segs=40, facing=1))
    # fan nozzle step, core cowl and exhaust plug
    parts.append(("intake",) + lathe([(0.86 * Ln, 0.8 * R), (0.862 * Ln, 0.6 * R)], c, segs=40, flip=True))
    core = [(0.862 * Ln, 0.6 * R), (1.0 * Ln, 0.54 * R), (1.12 * Ln, 0.42 * R)]
    parts.append(("core",) + lathe(core, c, segs=32, flip=True))
    parts.append(("exhaust",) + lathe([(1.12 * Ln, 0.42 * R), (1.122 * Ln, 0.3 * R)], c, segs=32, flip=True))
    plug = [(1.122 * Ln, 0.3 * R), (1.22 * Ln, 0.22 * R), (1.34 * Ln, 0.03 * R)]
    parts.append(("plug",) + lathe(plug, c, segs=24, flip=True))
    spin = [(0.36, 0.27 * R), (0.25, 0.22 * R), (0.14, 0.11 * R), (0.08, 0.005 * R)]
    parts.append(("spinner",) + lathe(spin, c, segs=24, flip=True))
def wing_pylon(s, w, c, R, Ln, xw, yw, parts):
    """A thin aerofoil-shaped wall from the nacelle top up to the wing."""
    x, y, z = c
    nb = 18
    bottom_y = y + R * 0.9
    xs_front, xs_back = x - Ln * 0.22, x - Ln * 1.22
    pv = []
    for i in range(nb + 1):
        u = i / nb
        px = xs_front + (xs_back - xs_front) * u
        wing_y_here = yw - 0.18
        top_y = wing_y_here if px <= xw + 0.2 else wing_y_here + (bottom_y - wing_y_here) * smooth((px - xw - 0.2) / max(0.1, xs_front - xw - 0.2))
        th = 0.2 * NACA(u) / NACA(0.3)
        for yy, zz in ((bottom_y - 0.05, -th), (top_y, -th), (top_y, th), (bottom_y - 0.05, th)):
            pv.append((px, yy, z + zz))
    pf = grid_faces(nb + 1, 4, close_cols=True)
    parts.append(("pylon", pv, pf))

def rear_engines(s, f, parts):
    """Business-jet / CRJ engines on the rear fuselage, where the site puts them."""
    R, Ln = s["engR"], s["engL"]
    x = -f["L"] / 2 + f["tailLen"] * 1.25
    r = f["at"](x - Ln / 2)
    y = r["cy"] + f["R"] * 0.25
    for side in (1, -1):
        z = side * (r["rz"] + R * 1.15)
        turbofan((x, y, z), R, Ln, parts, segs=32)
        # stub pylon: an aerofoil section reaching from inside the fuselage to the nacelle
        z_in, z_out = side * r["rz"] * 0.7, side * (r["rz"] + R * 0.6)
        secs = [((x - Ln * 0.18, y, zz), (-Ln * 0.62, 0, 0), (0, 1, 0), Ln * 0.62, 0.26) for zz in (z_in, z_out)]
        v, fa = airfoil_loft(secs, n_chord=10)
        parts.append(("pylon", v, fa))
    if s.get("eng") == 3:  # centre engine on top of the tail (Falcon 7X/8X/900)
        rc = f["at"](x)
        turbofan((x + 0.5, rc["cy"] + rc["rTop"] + R * 0.6, 0.0), R * 0.9, Ln * 0.9, parts, segs=32)

def prop_nacelle(c, R, Ln, high, parts, wing_y):
    """Turboprop engine housing: round intake behind the spinner, long body running
    under (or over) the wing and tapering aft, joined to the wing by a fillet."""
    x, y, z = c
    prof = [(0.0, 0.62 * R), (0.06 * Ln, 0.86 * R), (0.22 * Ln, R), (0.55 * Ln, 0.98 * R),
            (0.85 * Ln, 0.82 * R), (1.1 * Ln, 0.5 * R), (1.32 * Ln, 0.08 * R)]
    parts.append(("nacelle",) + lathe(prof, c, segs=24, flip=True))
    parts.append(("intake",) + disc((x - 0.02, y, z), 0.62 * R, segs=24, facing=1))
    # fillet between the nacelle and the wing
    top = wing_y
    nb = 12
    pv = []
    for i in range(nb + 1):
        u = i / nb
        px = x - 0.1 * Ln - u * Ln * 0.95
        th = 0.55 * R * (NACA(u) / NACA(0.3))
        y_nac = y + (0.7 * R if high else -0.7 * R)
        for yy, zz in ((y_nac, -th), (top, -th), (top, th), (y_nac, th)):
            pv.append((px, yy, z + zz))
    parts.append(("nacelle", pv, grid_faces(nb + 1, 4, close_cols=True)))
    # exhaust stub on the outboard side
    parts.append(("exhaust",) + lathe([(0.0, 0.16 * R), (0.35 * R, 0.16 * R)], (x - 0.45 * Ln, y + 0.2 * R, z + 0.85 * R * (1 if z > 0 else -1)), segs=10, flip=True))

def spinner_cone(c, R, parts):
    """Propeller spinner as the site places it (base at c, pointing forward)."""
    x, y, z = c
    prof = [(0.0, 0.55 * R), (-0.45 * R, 0.48 * R), (-0.9 * R, 0.28 * R), (-1.25 * R, 0.04 * R)]
    parts.append(("propspinner",) + lathe(prof, (x - 0.05 * R, y, z), segs=20))

def prop_engines(s, f, w, parts):
    R, Ln = s["engR"], s["engL"]
    if s.get("engPos") == "nose":
        x = f["L"] / 2 + 0.05
        spinner_cone((x, -f["R"] * 0.1, 0.0), R, parts)
        return
    high = w["high"]
    for zfrac in ([s["engZ"], s["engZ2"]] if s.get("eng") == 4 else [s["engZ"]]):
        for side in (1, -1):
            z = side * zfrac * s["span"] / 2
            b = abs(z) - w["z0"]
            xw = w["xLE"] - w["tanS"] * max(0, b)
            yw = w["y0"] + max(0, b) * w["dihedral"]
            yy = yw - R * 0.3 if high else yw + R * 0.2
            x = xw + Ln * 0.45
            prop_nacelle((x, yy, z), R, Ln, high, parts, yw)
            spinner_cone((x, yy, z), R, parts)

# ---------------------------------------------------------------------------
# Export
# ---------------------------------------------------------------------------
SCALE = 0.0025  # metres per Int16 step: +-81.9 m, 2.5 mm resolution
def export(type_code, objs, profile, meta):
    dg = bpy.context.evaluated_depsgraph_get()
    blob = bytearray()
    parts = []
    for role, ob in objs:
        eo = ob.evaluated_get(dg)
        me = eo.to_mesh()
        me.calc_loop_triangles()
        # split normals per corner, de-duplicated into (position, normal) vertices
        key_to_index, P, N, I = {}, [], [], []
        for tri in me.loop_triangles:
            for li, vi in zip(tri.loops, tri.vertices):
                co = me.vertices[vi].co
                n = me.corner_normals[li].vector if hasattr(me, "corner_normals") else me.loops[li].normal
                # Blender (x, y, z-up) -> site (x, y-up, z)
                pos = (round(co.x, 4), round(co.z, 4), round(-co.y, 4))
                nor = (int(round(n.x * 127)), int(round(n.z * 127)), int(round(-n.y * 127)))
                k = pos + nor
                if k not in key_to_index:
                    key_to_index[k] = len(P)
                    P.append(pos); N.append(nor)
                I.append(key_to_index[k])
        eo.to_mesh_clear()
        assert len(P) < 65536, (role, len(P))
        def align(n):
            while len(blob) % n: blob.append(0)
        align(2); po = len(blob); blob += struct.pack("<%dh" % (len(P) * 3), *[max(-32767, min(32767, round(c / SCALE))) for p in P for c in p])
        no = len(blob); blob += struct.pack("<%db" % (len(N) * 3), *[c for n in N for c in n])
        align(2); io = len(blob); blob += struct.pack("<%dH" % len(I), *I)
        parts.append(dict(role=role, count=len(P), indices=len(I), position=po, normal=no, index=io))
    with open(os.path.join(OUT, f"{type_code}.bin"), "wb") as fh:
        fh.write(blob)
    with open(os.path.join(OUT, f"{type_code}.json"), "w") as fh:
        json.dump(dict(type=type_code, version=2, scale=SCALE, source="tools/blender/build_aircraft.py", parts=parts, profile=profile, **meta), fh, separators=(",", ":"))
    tris = sum(p["indices"] for p in parts) // 3
    print(f"EXPORT {type_code}: {len(parts)} parts, {tris} triangles, {len(blob)//1024} KB")

def clear():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me)

def finish(ob, angle=50, orient=True):
    """Blender smoothing: weld, recalc normals outward, smooth by angle."""
    bpy.context.view_layer.objects.active = ob
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    if orient:  # open shells (intake ducts, discs) keep the winding they were built with
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data); bm.free()
    for p in ob.data.polygons:
        p.use_smooth = True
    try:
        ob.data.set_sharp_from_angle(angle=math.radians(angle))
    except Exception:
        pass
    mod = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
    mod.keep_sharp = True
    return ob

OPEN_ROLES = {"intake", "lip"}
def build(type_code, s):
    clear()
    f = frame(s)
    w = wing_params(s, f)
    objs = []
    def add(role, verts, faces, angle=50, recalc=True):
        ob = make_obj(f"{type_code}_{role}_{len(objs)}", verts, faces)
        if recalc: finish(ob, angle, orient=role not in OPEN_ROLES)
        objs.append((role, ob))
        return ob
    add("body", *build_fuselage(s, f, w), angle=60)
    eparts = []
    if s.get("engPos") == "rear":
        rear_engines(s, f, eparts)
    elif s.get("engPos") in ("prop", "nose"):
        prop_engines(s, f, w, eparts)
    for role, v, fa in eparts:
        add(role, v, fa, angle=35 if role not in ("pylon",) else 30)
    (av, af), (dv, df) = build_apu(f)
    add("exhaust", av, af); add("exhaust", dv, df)
    jet_wing = s.get("engPos") == "wing"
    for side in (1, -1):
        add("wing", *build_wing_side(s, f, w, side), angle=40)
        if s.get("tip") in TIPS:
            add("winglet", *build_sharklet(s, w, side), angle=40)
        if jet_wing and s["sweep"] >= 20 and not w["high"]:
            for frac in (0.2, 0.45, 0.66):
                add("canoe", *build_canoe(w, frac, side))
        if jet_wing:
            for zfrac in ([s["engZ"], s["engZ2"]] if s.get("eng") == 4 else [s["engZ"]]):
                eparts = []
                e = build_engine(s, w, side, eparts, zfrac)
                for role, v, fa in eparts:
                    if s.get("flatEngine") and role != "pylon":  # 737: flattened bottom of the nacelle
                        v = [(p[0], e["y"] + (p[1] - e["y"]) * (0.8 if p[1] < e["y"] else 1), p[2]) for p in v]
                    add(role, v, fa, angle=35 if role != "pylon" else 30)
    # Body profile for the site's frame: windows, doors, titles, cockpit glass,
    # fin and stabiliser all read the fuselage cross-section from this table.
    xs = sorted(set([round(-f["L"] / 2 + f["L"] * i / 240, 4) for i in range(241)]))
    profile = [[x] + [round(f["at"](x)[k], 4) for k in ("cy", "rTop", "rBot", "rz")] for x in xs]
    export(type_code, objs, profile, dict(L=f["L"], R=f["R"], noseLen=f["noseLen"], tailLen=f["tailLen"], xNose=f["xNose"], xTail=f["xTail"]))
    return objs

built = []
for code, spec in TYPES.items():
    if spec.get("heli") or (ONLY and code not in ONLY):
        continue
    build(code, spec)
    built.append(code)
if not ONLY:
    with open(os.path.join(OUT, "index.json"), "w") as fh:
        json.dump(dict(version=2, types=sorted(built)), fh)
    print(f"INDEX {len(built)} types")
