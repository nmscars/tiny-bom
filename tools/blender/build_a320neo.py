# Tiny BOM: Airbus A320neo-family aircraft models, built in Blender.
#
# Run headless:
#   blender -b --factory-startup --python tools/blender/build_a320neo.py -- public/models [--render out_dir]
#
# Builds smooth fuselage (with radome, cockpit, tail cone, APU exhaust and
# wing-to-body fairing), wings with blended sharklets and flap-track fairings,
# and LEAP/PW1100G-style nacelles with aerodynamic pylons, for A20N and A21N.
# Positions follow the planform the site already uses (public/js/aircraft.js),
# so landing gear, flaps, slats, spoilers, lights, fins and liveries still line up.
#
# Output per type: <TYPE>.json (part list, fuselage profile table) and <TYPE>.bin
# (Float32 positions, Int8 normals, Uint16 indices). Coordinates are the site's:
# metres, x forward (nose +x), y up, z to the side, fuselage axis at y = 0.

import bpy, bmesh, math, json, os, struct, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "public/models"
RENDER = argv[argv.index("--render") + 1] if "--render" in argv else None
os.makedirs(OUT, exist_ok=True)

# Same specification values as TYPE_SPECS in public/js/aircraft.js
NB = dict(L=37.6, D=3.95, span=35.8, sweep=27, cr=0.17, taper=0.25, engZ=0.34, finH=0.19, nose=1.25)
TYPES = {
    "A20N": dict(NB, engR=1.02, engL=4.5),
    "A21N": dict(NB, L=44.5, engR=1.02, engL=4.5),
}

def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)

# ---------------------------------------------------------------------------
# Fuselage shape
# ---------------------------------------------------------------------------
def frame(s):
    L, R = s["L"], s["D"] / 2
    noseLen = s["D"] * s["nose"]
    tailLen = L * 0.27
    xNose, xTail = L / 2 - noseLen, -L / 2 + tailLen
    tipY = -0.17 * R

    def at(x):
        if x > xNose:  # radome and cockpit: full on top, gently rising chin
            u = min(1.0, (x - xNose) / noseLen)
            top = tipY + (R - tipY) * (max(0.0, 1 - u ** 2.5)) ** 0.56
            bot = tipY - (R + tipY) * (max(0.0, 1 - u ** 1.9)) ** 0.5
            rz = R * (max(0.0, 1 - u ** 2.15)) ** 0.5
            return dict(cy=(top + bot) / 2, rTop=max(0.004, (top - bot) / 2), rBot=max(0.004, (top - bot) / 2), rz=max(0.004, rz), top=top, bot=bot)
        if x < xTail:  # tail cone: straight top line, belly sweeping up smoothly
            u = min(1.0, (xTail - x) / tailLen)
            top = R * (1 - 0.22 * u)
            bot = -R + R * 1.5 * (u ** 1.45)
            rz = R * (1 - 0.87 * (u ** 1.25))
            half = max(0.05, (top - bot) / 2)
            return dict(cy=(top + bot) / 2, rTop=half, rBot=half, rz=max(0.05, rz), top=top, bot=bot)
        return dict(cy=0.0, rTop=R, rBot=R, rz=R, top=R, bot=-R)

    return dict(L=L, R=R, noseLen=noseLen, tailLen=tailLen, xNose=xNose, xTail=xTail, at=at)

def wing_params(s, f):
    R = f["R"]
    semi = s["span"] / 2
    z0 = R * 0.75
    b = semi - z0
    cr = s["span"] * s["cr"]
    ct = cr * s["taper"]
    tanS = math.tan(math.radians(s["sweep"]))
    y0 = -R * 0.5
    dihedral = 0.085
    xLE = f["L"] * 0.08
    return dict(semi=semi, z0=z0, b=b, cr=cr, ct=ct, tanS=tanS, y0=y0, dihedral=dihedral, xLE=xLE, kink=0.58,
                tip=(xLE - tanS * b, y0 + b * dihedral))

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
    if ca < 0:  # belly fairing: wider and slightly deeper below the floor line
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

def build_sharklet(s, w, side):
    h = s["span"] * 0.065
    tipx, tipy = w["tip"]
    ct = w["ct"]
    secs = []
    r_bend = 0.55
    n = 10
    total = r_bend * math.radians(78) + (h - r_bend)
    for i in range(n + 1):
        d = total * i / n
        if d <= r_bend * math.radians(78):
            phi = d / r_bend
            zz = r_bend * math.sin(phi); yy = r_bend * (1 - math.cos(phi))
        else:
            phi = math.radians(78)
            extra = d - r_bend * phi
            zz = r_bend * math.sin(phi) + extra * math.cos(phi)
            yy = r_bend * (1 - math.cos(phi)) + extra * math.sin(phi)
        t = i / n
        chord = ct * (1 - 0.62 * t ** 1.1)
        lead_x = tipx - 0.02 - yy * math.tan(math.radians(36)) - ct * 0.04 * t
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

def build_engine(s, w, side, parts):
    R, Ln = s["engR"], s["engL"]
    z = side * s["engZ"] * s["span"] / 2
    b = abs(z) - w["z0"]
    xw = w["xLE"] - w["tanS"] * max(0, b)
    yw = w["y0"] + max(0, b) * w["dihedral"]
    x = xw + Ln * 0.55
    y = yw - R * 1.15
    c = (x, y, z)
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
    # pylon: a thin aerofoil-shaped wall from the nacelle top up to the wing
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
    return dict(x=x, y=y, z=z)

# ---------------------------------------------------------------------------
# Glass: cockpit panes laid on the new nose
# ---------------------------------------------------------------------------
def build_glass(f, w):
    L, R = f["L"], f["R"]
    tipx = L / 2
    panes = [  # (d0, d1) metres back from the nose tip, (a0, a1) angle from top at d0 and d1
        dict(d=(1.42, 2.08), a0=(0.07, 0.07), a1=(0.66, 0.6), sill=True),
        dict(d=(2.12, 2.62), a0=(0.72, 0.64), a1=(1.16, 1.12)),
        dict(d=(2.7, 3.2), a0=(0.74, 0.7), a1=(1.14, 1.12)),
    ]
    verts, faces = [], []
    for side in (1, -1):
        for p in panes:
            nx, na = 6, 5
            base = len(verts)
            for i in range(nx + 1):
                t = i / nx
                d = p["d"][0] + (p["d"][1] - p["d"][0]) * t
                a0 = p["a0"][0] + (p["a0"][1] - p["a0"][0]) * t
                a1 = p["a1"][0] + (p["a1"][1] - p["a1"][0]) * t
                for j in range(na + 1):
                    a = a0 + (a1 - a0) * j / na
                    x = tipx - d
                    px, py, pz = ring_point(f, w, x, a)
                    r = f["at"](x)
                    # push out along the local cross-section normal
                    ny, nz = (py - r["cy"]) / max(1e-3, r["rTop"]), pz / max(1e-3, r["rz"])
                    ln = math.hypot(ny, nz) or 1
                    off = 0.018
                    verts.append((px + 0.004, py + ny / ln * off, side * (abs(pz) + abs(nz) / ln * off)))
            for i in range(nx):
                for j in range(na):
                    a = base + i * (na + 1) + j
                    q = (a, a + 1, a + na + 2, a + na + 1)
                    faces.append(q if side > 0 else q[::-1])
    return verts, faces

# ---------------------------------------------------------------------------
# Export
# ---------------------------------------------------------------------------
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
        align(4); po = len(blob); blob += struct.pack("<%df" % (len(P) * 3), *[c for p in P for c in p])
        no = len(blob); blob += struct.pack("<%db" % (len(N) * 3), *[c for n in N for c in n])
        align(2); io = len(blob); blob += struct.pack("<%dH" % len(I), *I)
        parts.append(dict(role=role, count=len(P), indices=len(I), position=po, normal=no, index=io))
    with open(os.path.join(OUT, f"{type_code}.bin"), "wb") as fh:
        fh.write(blob)
    with open(os.path.join(OUT, f"{type_code}.json"), "w") as fh:
        json.dump(dict(type=type_code, version=1, source="tools/blender/build_a320neo.py", parts=parts, profile=profile, **meta), fh, separators=(",", ":"))
    tris = sum(p["indices"] for p in parts) // 3
    print(f"EXPORT {type_code}: {len(parts)} parts, {tris} triangles, {len(blob)//1024} KB")

def clear():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me)

def finish(ob, angle=50):
    """Blender smoothing: weld, recalc normals outward, smooth by angle."""
    bpy.context.view_layer.objects.active = ob
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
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

def build(type_code, s):
    clear()
    f = frame(s)
    w = wing_params(s, f)
    objs = []
    def add(role, verts, faces, angle=50, recalc=True):
        ob = make_obj(f"{type_code}_{role}_{len(objs)}", verts, faces)
        if recalc: finish(ob, angle)
        objs.append((role, ob))
        return ob
    add("body", *build_fuselage(s, f, w), angle=60)
    (av, af), (dv, df) = build_apu(f)
    add("exhaust", av, af); add("exhaust", dv, df)
    for side in (1, -1):
        add("wing", *build_wing_side(s, f, w, side), angle=40)
        add("winglet", *build_sharklet(s, w, side), angle=40)
        for frac in (0.2, 0.45, 0.66):
            add("canoe", *build_canoe(w, frac, side))
        eparts = []
        build_engine(s, w, side, eparts)
        for role, v, fa in eparts:
            add(role, v, fa, angle=35 if role != "pylon" else 30)
    # Body profile for the site's frame: windows, doors, titles, cockpit glass,
    # fin and stabiliser all read the fuselage cross-section from this table.
    xs = sorted(set([round(-f["L"] / 2 + f["L"] * i / 240, 4) for i in range(241)]))
    profile = [[x] + [round(f["at"](x)[k], 4) for k in ("cy", "rTop", "rBot", "rz")] for x in xs]
    export(type_code, objs, profile, dict(L=f["L"], R=f["R"], noseLen=f["noseLen"], tailLen=f["tailLen"], xNose=f["xNose"], xTail=f["xTail"]))
    return objs

def render_preview(type_code, path):
    scn = bpy.context.scene
    colours = dict(body=(0.97, 0.97, 0.96), wing=(0.84, 0.85, 0.87), winglet=(0.1, 0.16, 0.48), canoe=(0.79, 0.81, 0.83),
                   nacelle=(0.95, 0.95, 0.95), lip=(0.77, 0.8, 0.82), intake=(0.12, 0.13, 0.15), core=(0.6, 0.63, 0.66),
                   exhaust=(0.13, 0.14, 0.16), plug=(0.38, 0.41, 0.45), spinner=(0.55, 0.58, 0.6), pylon=(0.9, 0.91, 0.92), glass=(0.05, 0.07, 0.1))
    mats = {}
    for ob in [o for o in bpy.data.objects if o.type == "MESH"]:
        role = ob.name.split("_")[1]
        if role not in mats:
            m = bpy.data.materials.new(role); m.use_nodes = True
            bsdf = m.node_tree.nodes.get("Principled BSDF")
            bsdf.inputs["Base Color"].default_value = colours.get(role, (0.8, 0.8, 0.8)) + (1,)
            bsdf.inputs["Roughness"].default_value = 0.15 if role == "glass" else 0.45
            mats[role] = m
        ob.data.materials.append(mats[role])
    bpy.ops.object.light_add(type="SUN", rotation=(math.radians(50), math.radians(10), math.radians(-35)))
    bpy.context.object.data.energy = 3.2
    world = bpy.data.worlds.new("w"); scn.world = world; world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.9, 0.89, 0.86, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.9
    scn.render.engine = "CYCLES"; scn.cycles.samples = 24; scn.cycles.device = "CPU"
    scn.render.resolution_x, scn.render.resolution_y = 1400, 820
    L = TYPES[type_code]["L"]
    views = (("side", (0, -60, 0), (math.radians(90), 0, 0), L * 1.08),
             ("top", (0, 0, 60), (0, 0, 0), L * 1.08),
             ("front", (60, 0, 0), (math.radians(90), 0, math.radians(90)), 38),
             ("three-quarter", (L * 0.75, -L * 0.75, L * 0.35), None, 0))
    for name, loc, rot, scale in views:
        cam = bpy.data.cameras.new(name)
        co = bpy.data.objects.new(name, cam); scn.collection.objects.link(co)
        co.location = loc
        if rot:
            cam.type = "ORTHO"; cam.ortho_scale = scale; co.rotation_euler = rot
        else:
            cam.lens = 45
            co.rotation_euler = (Vector((0, 0, -0.5)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scn.camera = co
        scn.render.filepath = os.path.join(path, f"{type_code}-{name}.png")
        bpy.ops.render.render(write_still=True)

for code, spec in TYPES.items():
    build(code, spec)
    if RENDER and code == "A20N":
        os.makedirs(RENDER, exist_ok=True)
        render_preview(code, RENDER)
