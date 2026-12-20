"""Build Terminal 1, the control tower and the hangars of Mumbai airport in Blender.

Run:  blender -b --factory-startup --python tools/blender/build_airport.py -- public/data/bom.json public/models

Everything starts from the OpenStreetMap outlines in public/data/bom.json:
  * terminal1: glass walls on a plinth, a long gently waved roof that overhangs
    the glass, a white fascia and a few rooftop plant rooms;
  * tower: the ATC tower turned on Blender's spin tool - podium, tapering
    ribbed shaft, flared cab with outward-leaning glass, roof and mast;
  * hangars: rectangular outlines get a barrel-vaulted metal roof, arched
    gable walls and a big door on the end facing the taxiways; other outlines
    get clad walls and a flat metal roof.
Each model is written as <name>.json + .bin in the same compact format as
terminal2 (int16 positions about a centre, int8 normals, float32 UVs), in map
metres: x east, y north, z up.
"""
import bpy, bmesh, json, math, mathutils, struct, sys, os
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
DATA = argv[0] if argv else "public/data/bom.json"
OUT = argv[1] if len(argv) > 1 else "public/models"
data = json.load(open(DATA))


# ---------------------------------------------------------------- helpers
def ring(flat):
    pts = [Vector((flat[i], flat[i + 1])) for i in range(0, len(flat), 2)]
    if len(pts) > 2 and (pts[0] - pts[-1]).length < 0.5:
        pts.pop()
    a = sum(pts[i].x * pts[(i + 1) % len(pts)].y - pts[(i + 1) % len(pts)].x * pts[i].y for i in range(len(pts)))
    if a < 0:
        pts.reverse()
    return pts


def area(pts):
    return abs(sum(pts[i].x * pts[(i + 1) % len(pts)].y - pts[(i + 1) % len(pts)].x * pts[i].y for i in range(len(pts)))) / 2


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-9)))
    return (a + ab * t - p).length


def inside(p, pts):
    c, j = False, len(pts) - 1
    for i in range(len(pts)):
        a, b = pts[i], pts[j]
        if (a.y > p.y) != (b.y > p.y) and p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x:
            c = not c
        j = i
    return c


def edge_dist(p, pts):
    return min(seg_dist(p, pts[i], pts[(i + 1) % len(pts)]) for i in range(len(pts)))


def smooth(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def offset_outline(points, dist):
    out, n = [], len(points)
    for i in range(n):
        a, b, c = points[i - 1], points[i], points[(i + 1) % n]
        e1 = (b - a).normalized(); e2 = (c - b).normalized()
        n1 = Vector((e1.y, -e1.x)); n2 = Vector((e2.y, -e2.x))
        m = n1 + n2
        if m.length < 1e-6:
            m = n1
        m.normalize()
        out.append(b + m * min(dist / max(0.35, m.dot(n1)), dist * 2.5))
    return out


class Model:
    def __init__(self, name):
        self.name, self.parts = name, {}

    def tri(self, part, a, b, c, ua=(0, 0), ub=(0, 0), uc=(0, 0)):
        self.parts.setdefault(part, []).append((a, b, c, ua, ub, uc))

    def quad(self, part, a, b, c, d, ua=(0, 0), ub=(0, 0), uc=(0, 0), ud=(0, 0)):
        self.tri(part, a, b, c, ua, ub, uc)
        self.tri(part, a, c, d, ua, uc, ud)

    def box(self, part, cx, cy, z0, sx, sy, sz, ang=0.0):
        """Axis box (rotated by ang about z), UVs in metres."""
        ca, sa = math.cos(ang), math.sin(ang)
        P = lambda x, y, z: Vector((cx + x * ca - y * sa, cy + x * sa + y * ca, z))
        hx, hy = sx / 2, sy / 2
        c = [P(-hx, -hy, z0), P(hx, -hy, z0), P(hx, hy, z0), P(-hx, hy, z0)]
        t = [v + Vector((0, 0, sz)) for v in c]
        for i in range(4):
            j = (i + 1) % 4
            L = (c[j] - c[i]).length
            self.quad(part, c[i], c[j], t[j], t[i], (0, 0), (L, 0), (L, sz), (0, sz))
        self.quad(part, t[0], t[1], t[2], t[3], (0, 0), (sx, 0), (sx, sy), (0, sy))

    def add_mesh(self, part, mesh, uvfn=None, flip=False):
        mesh.calc_loop_triangles()
        for t in mesh.loop_triangles:
            vs = [mesh.vertices[i].co.copy() for i in t.vertices]
            if flip:
                vs = [vs[0], vs[2], vs[1]]
            uv = [uvfn(v) if uvfn else (v.x, v.y) for v in vs]
            self.tri(part, vs[0], vs[1], vs[2], *uv)

    def export(self, uvless=()):
        allv = [v for tris in self.parts.values() for t in tris for v in t[:3]]
        cx = (min(v.x for v in allv) + max(v.x for v in allv)) / 2
        cy = (min(v.y for v in allv) + max(v.y for v in allv)) / 2
        span = max(max(abs(v.x - cx), abs(v.y - cy), v.z) for v in allv)
        Q = max(0.02, math.ceil(span / 32000 * 100) / 100)
        blob = bytearray()
        meta = {"name": self.name, "version": 2, "centre": [round(cx, 2), round(cy, 2)], "quant": Q, "parts": []}

        def align4():
            while len(blob) % 4:
                blob.append(0)
        for name, tris in self.parts.items():
            pos, nor, uvs = [], [], []
            for (a, b, c, ua, ub, uc) in tris:
                n = (b - a).cross(c - a)
                n = n.normalized() if n.length > 1e-9 else Vector((0, 0, 1))
                for v, u in ((a, ua), (b, ub), (c, uc)):
                    pos += [round((v.x - cx) / Q), round((v.y - cy) / Q), round(v.z / Q)]
                    nor += [round(n.x * 127), round(n.y * 127), round(n.z * 127), 0]
                    uvs += [u[0], u[1]]
            e = {"material": name, "count": len(pos) // 3}
            align4(); e["position"] = len(blob); blob += struct.pack(f"<{len(pos)}h", *pos)
            align4(); e["normal"] = len(blob); blob += struct.pack(f"<{len(nor)}b", *nor)
            if name not in uvless:
                align4(); e["uv"] = len(blob); blob += struct.pack(f"<{len(uvs)}f", *uvs)
            meta["parts"].append(e)
            print("PART", self.name, name, len(pos) // 3)
        os.makedirs(OUT, exist_ok=True)
        open(os.path.join(OUT, self.name + ".bin"), "wb").write(blob)
        json.dump(meta, open(os.path.join(OUT, self.name + ".json"), "w"))
        print("EXPORT", self.name, len(blob), "bytes")


def refined_face(outline, max_edge, inner=None):
    """A roof surface over the outline, triangulated and refined to max_edge.

    With inner (the wall line, same point count as outline), the wall line is
    filled and the overhang is added as a band out to the outline: an outward
    offset can fold over itself at tight notches, which breaks a direct fill."""
    bm = bmesh.new()
    # a fill that copes with inward corners; plain ngon triangulation can
    # bridge straight across them and roof over open ground
    from mathutils.geometry import tessellate_polygon
    core = inner if inner is not None else outline
    vs = [bm.verts.new((p.x, p.y, 0)) for p in core]
    for i0, i1, i2 in tessellate_polygon([[Vector((p.x, p.y, 0)) for p in core]]):
        try:
            bm.faces.new((vs[i0], vs[i1], vs[i2]))
        except ValueError:
            pass
    if inner is not None:
        os_ = [bm.verts.new((p.x, p.y, 0)) for p in outline]
        n = len(core)
        for i in range(n):
            j = (i + 1) % n
            for tri3 in ((vs[i], vs[j], os_[j]), (vs[i], os_[j], os_[i])):
                try:
                    bm.faces.new(tri3)
                except ValueError:
                    pass
    for _ in range(10):
        long_edges = [e for e in bm.edges if e.calc_length() > max_edge]
        if not long_edges:
            break
        bmesh.ops.subdivide_edges(bm, edges=long_edges, cuts=1, use_grid_fill=False)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3], quad_method="BEAUTY", ngon_method="BEAUTY")
        bmesh.ops.beautify_fill(bm, faces=bm.faces[:], edges=[e for e in bm.edges if not e.is_boundary])
    return bm


def to_mesh(bm, name):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return mesh


# ---------------------------------------------------------------- Terminal 1
def build_terminal1():
    t = next(t for t in data["terminals"] if t["name"] == "Terminal 1")
    pts = ring(t["p"])
    m = Model("terminal1")
    H = 15.0

    def roof_h(p):
        # gentle waves along the building, rising from the eaves
        return H + 2.2 * smooth(0, 35, edge_dist(p, pts)) + 0.9 * math.sin(p.x / 46.0)

    along = 0.0
    for i in range(len(pts)):
        a, b = pts[i], pts[(i + 1) % len(pts)]
        L = (b - a).length
        n = max(1, math.ceil(L / 4.0))
        for k in range(n):
            p0, p1 = a.lerp(b, k / n), a.lerp(b, (k + 1) / n)
            u0, u1 = along + L * k / n, along + L * (k + 1) / n
            h0, h1 = roof_h(p0) - 2.0, roof_h(p1) - 2.0
            A, B = Vector((p0.x, p0.y, 0)), Vector((p1.x, p1.y, 0))
            up = Vector((0, 0, 1.4))
            m.quad("plinth", A, B, B + up, A + up, (u0, 0), (u1, 0), (u1, 1.4), (u0, 1.4))
            m.quad("glass", A + up, B + up, Vector((p1.x, p1.y, h1)), Vector((p0.x, p0.y, h0)), (u0, 1.4), (u1, 1.4), (u1, h1), (u0, h0))
        along += L

    outline = offset_outline(pts, 5.0)
    bm = refined_face(outline, 10.0, inner=pts)
    for v in bm.verts:
        v.co.z = roof_h(Vector((v.co.x, v.co.y))) - (0.5 if v.is_boundary else 0)
    bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if not v.is_boundary], factor=0.4, use_axis_x=False, use_axis_y=False, use_axis_z=True)
    mesh = to_mesh(bm, "T1roof")
    mesh.calc_loop_triangles()
    for tr in mesh.loop_triangles:
        vs = [mesh.vertices[i].co.copy() for i in tr.vertices]
        if (vs[1] - vs[0]).cross(vs[2] - vs[0]).z < 0:
            vs = [vs[0], vs[2], vs[1]]
        m.tri("roof", *vs)
        cen = (vs[0] + vs[1] + vs[2]) / 3
        c2 = Vector((cen.x, cen.y))
        if not inside(c2, pts) or edge_dist(c2, pts) < 2.5:
            d = Vector((0, 0, 0.45))
            m.tri("soffit", vs[0] - d, vs[2] - d, vs[1] - d)

    along = 0.0
    for i in range(len(outline)):
        a, b = outline[i], outline[(i + 1) % len(outline)]
        L = (b - a).length
        n = max(1, math.ceil(L / 4.0))
        for k in range(n):
            p0, p1 = a.lerp(b, k / n), a.lerp(b, (k + 1) / n)
            z0, z1 = roof_h(p0) - 0.5, roof_h(p1) - 0.5
            m.quad("fascia", Vector((p0.x, p0.y, z0 - 1.3)), Vector((p1.x, p1.y, z1 - 1.3)), Vector((p1.x, p1.y, z1 + 0.05)), Vector((p0.x, p0.y, z0 + 0.05)),
                   (along + L * k / n, 0), (along + L * (k + 1) / n, 0), (along + L * (k + 1) / n, 1), (along + L * k / n, 1))
        along += L

    # rooftop plant rooms on a sparse grid, well inside the roof
    xs, ys = [p.x for p in pts], [p.y for p in pts]
    k = 0
    for gx in range(int(min(xs)), int(max(xs)), 70):
        for gy in range(int(min(ys)), int(max(ys)), 55):
            p = Vector((gx + 20, gy + 15))
            if inside(p, pts) and edge_dist(p, pts) > 28:
                k += 1
                z = roof_h(p) - 0.3
                m.box("plant", p.x, p.y, z, 14 + (k % 3) * 4, 8 + (k % 2) * 3, 3.2, 0.0)
                for j in range(2):
                    m.box("vents", p.x - 4 + j * 8, p.y + 7.5, z, 2.4, 2.4, 1.6)
    m.export(uvless=("roof", "soffit"))


# ---------------------------------------------------------------- control tower
def build_tower():
    tw = data["tower"]
    pts = ring(tw["p"])
    c = Vector((sum(p.x for p in pts) / len(pts), sum(p.y for p in pts) / len(pts)))
    H = float(tw.get("h", 84))
    s = H / 84.0
    m = Model("tower")
    # profile (radius, height) from the ground up; the spin tool turns it into a solid
    sections = [
        ("concrete", [(16, 0), (16, 7 * s), (12, 8 * s)]),                   # podium
        ("concrete", [(6.0, 8 * s), (5.6, 30 * s), (4.6, 58 * s), (5.0, 62 * s)]),  # tapering shaft
        ("concrete", [(5.0, 62 * s), (9.0, 67 * s)]),                         # flare under the cab
        ("fascia", [(9.0, 67 * s), (9.4, 68 * s)]),                           # cab floor band
        ("glass", [(9.0, 68 * s), (10.0, 75 * s)]),                           # outward-leaning glass
        ("fascia", [(10.6, 75 * s), (10.6, 76.4 * s), (6.0, 78 * s)]),        # roof
        ("concrete", [(2.2, 78 * s), (2.2, 80 * s)]),                         # equipment drum
        ("mast", [(0.35, 80 * s), (0.2, H)]),                                 # mast
    ]
    SEG = 32
    for part, prof in sections:
        bm = bmesh.new()
        prev = None
        edges = []
        for r, z in prof:
            v = bm.verts.new((r, 0, z))
            if prev is not None:
                edges.append(bm.edges.new((prev, v)))
            prev = v
        geom = bm.verts[:] + edges
        bmesh.ops.spin(bm, geom=geom, cent=(0, 0, 0), axis=(0, 0, 1), angle=2 * math.pi, steps=SEG, use_merge=True)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        mesh = to_mesh(bm, "tower_" + part)
        mesh.transform(Matrix.Translation((c.x, c.y, 0)))

        def uvfn(v):
            ang = math.atan2(v.y - c.y, v.x - c.x)
            return ((ang + math.pi) * 10.0, v.z)
        m.add_mesh(part, mesh, uvfn)
    # flat podium roof
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, segments=SEG, radius=12)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    mesh = to_mesh(bm, "podium_roof")
    mesh.transform(Matrix.Translation((c.x, c.y, 8 * s)))
    m.add_mesh("concrete", mesh)
    m.export()


# ---------------------------------------------------------------- hangars
def min_rect(pts):
    """Minimum-area bounding rectangle: (centre, axis unit u, half lengths hu, hv)."""
    best = None
    for i in range(len(pts)):
        e = (pts[(i + 1) % len(pts)] - pts[i])
        if e.length < 1e-6:
            continue
        u = e.normalized(); v = Vector((-u.y, u.x))
        us = [p.dot(u) for p in pts]; vs = [p.dot(v) for p in pts]
        a = (max(us) - min(us)) * (max(vs) - min(vs))
        if best is None or a < best[0]:
            c = u * ((max(us) + min(us)) / 2) + v * ((max(vs) + min(vs)) / 2)
            best = (a, c, u, (max(us) - min(us)) / 2, (max(vs) - min(vs)) / 2)
    _, c, u, hu, hv = best
    if hv > hu:                      # make u the long axis
        u, hu, hv = Vector((-u.y, u.x)), hv, hu
    return c, u, hu, hv


tax_pts = [Vector((t["p"][i], t["p"][i + 1])) for t in data["taxiways"] for i in range(0, len(t["p"]), 2)]


def near_taxi(p):
    return min((q - p).length_squared for q in tax_pts)


def build_hangars():
    m = Model("hangars")
    NSEG = 10
    for hg in data["hangars"]:
        pts = ring(hg["p"])
        if len(pts) < 3:
            continue
        H = float(hg.get("h", 16))
        c, u, hu, hv = min_rect(pts)
        v = Vector((-u.y, u.x))
        rect_area = 4 * hu * hv
        if area(pts) / rect_area > 0.85 and hv > 8:
            # barrel-vaulted hangar: span across v, vault runs along u
            eave = H * 0.72
            rise = min(H - eave + hv * 0.12, hv * 0.4)
            P = lambda a, b, z: Vector(((c + u * a + v * b).x, (c + u * a + v * b).y, z))
            big = area(pts) > 20000   # the large maintenance hangars are painted white
            def oquad(part, q0, q1, q2, q3, *uv):
                # face every quad away from the hangar's centre line, so roofs,
                # walls and gables are all seen from outside whatever the winding
                cen = (q0 + q1 + q2 + q3) / 4
                al = max(-hu * 0.9, min(hu * 0.9, (Vector((cen.x, cen.y)) - c).dot(u)))
                ref = Vector(((c + u * al).x, (c + u * al).y, 0))
                if (q1 - q0).cross(q2 - q0).dot(cen - ref) < 0:
                    q0, q1, q2, q3 = q1, q0, q3, q2
                    uv = (uv[1], uv[0], uv[3], uv[2]) if uv else uv
                if big and part in ("metal", "clad"):
                    part += "W"
                m.quad(part, q0, q1, q2, q3, *uv)
            arc = [(-hv + 2 * hv * k / NSEG, eave + rise * (1 - (2 * k / NSEG - 1) ** 2)) for k in range(NSEG + 1)]
            # roof (corrugated metal, UV: along the vault x across in metres)
            for k in range(NSEG):
                (b0, z0), (b1, z1) = arc[k], arc[k + 1]
                s0 = sum(math.hypot(arc[j + 1][0] - arc[j][0], arc[j + 1][1] - arc[j][1]) for j in range(k))
                s1 = s0 + math.hypot(b1 - b0, z1 - z0)
                oquad("metal", P(-hu - 0.6, b0, z0), P(-hu - 0.6, b1, z1), P(hu + 0.6, b1, z1), P(hu + 0.6, b0, z0),
                       (s0, -hu), (s1, -hu), (s1, hu), (s0, hu))
            # long side walls
            for sgn in (-1, 1):
                A, B = P(-hu, sgn * hv, 0), P(hu, sgn * hv, 0)
                At, Bt = P(-hu, sgn * hv, eave), P(hu, sgn * hv, eave)
                if sgn > 0:
                    oquad("clad", B, A, At, Bt, (0, 0), (2 * hu, 0), (2 * hu, eave), (0, eave))
                else:
                    oquad("clad", A, B, Bt, At, (0, 0), (2 * hu, 0), (2 * hu, eave), (0, eave))
            # gable ends: the end nearer the taxiways gets the big door
            ends = [-1, 1]
            door_end = min(ends, key=lambda e: near_taxi(Vector(((c + u * hu * e).x, (c + u * hu * e).y))))
            for e in ends:
                a = e * hu
                for k in range(NSEG):
                    (b0, z0), (b1, z1) = arc[k], arc[k + 1]
                    q = [P(a, b0, 0), P(a, b1, 0), P(a, b1, z1), P(a, b0, z0)]
                    if e < 0:
                        q = [q[1], q[0], q[3], q[2]]
                    oquad("clad", *q, (b0, 0), (b1, 0), (b1, z1), (b0, z0)) if e > 0 else oquad("clad", *q, (b1, 0), (b0, 0), (b0, z0), (b1, z1))
                if e == door_end:
                    dw, dh = hv * 0.86, min(eave * 0.92, eave - 0.5)
                    off = u * (e * 0.15)
                    q = [P(a, -dw, 0.05), P(a, dw, 0.05), P(a, dw, dh), P(a, -dw, dh)]
                    q = [x + Vector((off.x, off.y, 0)) for x in q]
                    if e < 0:
                        q = [q[1], q[0], q[3], q[2]]
                    oquad("door", *q, (0, 0), (2 * dw, 0), (2 * dw, dh), (0, dh))
        else:
            # irregular outline: clad walls and a flat metal roof with a parapet
            along = 0.0
            for i in range(len(pts)):
                a, b = pts[i], pts[(i + 1) % len(pts)]
                L = (b - a).length
                m.quad("clad", Vector((a.x, a.y, 0)), Vector((b.x, b.y, 0)), Vector((b.x, b.y, H)), Vector((a.x, a.y, H)), (along, 0), (along + L, 0), (along + L, H), (along, H))
                m.quad("clad", Vector((b.x, b.y, 0)), Vector((a.x, a.y, 0)), Vector((a.x, a.y, H)), Vector((b.x, b.y, H)), (along + L, 0), (along, 0), (along, H), (along + L, H))
                along += L
            # roof: ear-clip the outline (an ngon triangulation can bridge across notches)
            tris = mathutils.geometry.tessellate_polygon([[Vector((p.x, p.y, 0)) for p in pts]])
            for t in tris:
                vs = [Vector((pts[i].x, pts[i].y, H - 0.4)) for i in t]
                if (vs[1] - vs[0]).cross(vs[2] - vs[0]).z < 0:
                    vs = [vs[0], vs[2], vs[1]]
                ux = [(w.dot(Vector((u.x, u.y, 0))), w.dot(Vector((v.x, v.y, 0)))) for w in vs]
                m.tri("metal", *vs, *ux)
    m.export()


build_terminal1()
build_tower()
build_hangars()
