"""Build Mumbai Terminal 2 in Blender from the OpenStreetMap footprint.

Run:  blender -b --factory-startup --python tools/blender/build_t2.py -- public/data/bom.json public/models

The footprint (public/data/bom.json, "Terminal 2") gives the outline. On top of it:
  * a glass curtain wall all round, on a dark plinth;
  * a long-span roof that overhangs the glass, tallest over the landside
    processor (the "head" of the building) and sweeping down along the piers,
    with a gentle vault across each pier;
  * a white fascia band along the roof edge.
Output: public/models/terminal2.json + .bin (float32, non-indexed triangles, in
map metres: x east, y north, z up), one part per material, with UVs.
"""
import bpy, bmesh, json, math, struct, sys, os
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
DATA = argv[0] if argv else "public/data/bom.json"
OUT = argv[1] if len(argv) > 1 else "public/models"

data = json.load(open(DATA))
term = next(t for t in data["terminals"] if t["name"] == "Terminal 2")
flat = term["p"]
pts = [Vector((flat[i], flat[i + 1])) for i in range(0, len(flat), 2)]
if (pts[0] - pts[-1]).length < 0.5:
    pts.pop()
# counter-clockwise
area = sum(pts[i].x * pts[(i + 1) % len(pts)].y - pts[(i + 1) % len(pts)].x * pts[i].y for i in range(len(pts)))
if area < 0:
    pts.reverse()
N = len(pts)


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-9)))
    return (a + ab * t - p).length


def inside(p):
    c = False
    j = N - 1
    for i in range(N):
        a, b = pts[i], pts[j]
        if (a.y > p.y) != (b.y > p.y) and p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x:
            c = not c
        j = i
    return c


def edge_dist(p):
    return min(seg_dist(p, pts[i], pts[(i + 1) % N]) for i in range(N))


# the landside processor ("head"): the wide rounded block at the north
ys = [p.y for p in pts]
head = Vector((sum(p.x for p in pts if p.y > max(ys) - 80) / max(1, sum(1 for p in pts if p.y > max(ys) - 80)), max(ys) - 120))


def smooth(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def roof_h(p):
    """Roof height (m): high over the processor, lower along the piers, vaulted across."""
    d = (p - head).length
    base = 20.0 + 14.0 * (1 - smooth(120, 420, d))      # 34 m over the head, 20 m on the piers
    vault = 5.0 * smooth(0, 45, edge_dist(p))            # rises 5 m from eave to ridge
    dome = 4.0 * max(0.0, 1 - (d / 200.0) ** 2)          # extra lift at the centre of the head
    return base + vault + dome


def offset_outline(points, dist):
    """Miter offset of a CCW polygon outward by dist (clamped at sharp corners)."""
    out = []
    n = len(points)
    for i in range(n):
        a, b, c = points[i - 1], points[i], points[(i + 1) % n]
        e1 = (b - a).normalized(); e2 = (c - b).normalized()
        n1 = Vector((e1.y, -e1.x)); n2 = Vector((e2.y, -e2.x))   # outward normals for CCW
        m = (n1 + n2)
        if m.length < 1e-6:
            m = n1
        m.normalize()
        k = dist / max(0.35, m.dot(n1))
        out.append(b + m * min(k, dist * 2.5))
    return out


parts = {"glass": [], "plinth": [], "roof": [], "fascia": [], "soffit": []}


def tri(part, a, b, c, uva, uvb, uvc):
    parts[part].append((a, b, c, uva, uvb, uvc))


def quad(part, a, b, c, d, ua, ub, uc, ud):
    tri(part, a, b, c, ua, ub, uc)
    tri(part, a, c, d, ua, uc, ud)


# ---- walls: glass above a 1.2 m plinth, split every ~4 m so the top follows the roof
EAVE_DROP = 2.2           # glass stops below the roof underside
along = 0.0
for i in range(N):
    a, b = pts[i], pts[(i + 1) % N]
    L = (b - a).length
    n = max(1, math.ceil(L / 4.0))
    for k in range(n):
        p0 = a.lerp(b, k / n); p1 = a.lerp(b, (k + 1) / n)
        u0 = (along + L * k / n); u1 = (along + L * (k + 1) / n)
        h0 = roof_h(p0) - EAVE_DROP; h1 = roof_h(p1) - EAVE_DROP
        A = Vector((p0.x, p0.y, 0)); B = Vector((p1.x, p1.y, 0))
        quad("plinth", A, B, B + Vector((0, 0, 1.2)), A + Vector((0, 0, 1.2)), (u0, 0), (u1, 0), (u1, 1.2), (u0, 1.2))
        quad("glass", A + Vector((0, 0, 1.2)), B + Vector((0, 0, 1.2)), Vector((p1.x, p1.y, h1)), Vector((p0.x, p0.y, h0)),
             (u0, 1.2), (u1, 1.2), (u1, h1), (u0, h0))
    along += L

# ---- roof: a Blender ngon from the overhanging outline, triangulated and refined
OVER = 6.0
outline = offset_outline(pts, OVER)
bm = bmesh.new()
verts = [bm.verts.new((p.x, p.y, 0)) for p in outline]
# Split the outline into triangles with a fill that copes with deep inward
# curves (the neck): a plain ngon triangulation bridges straight across them.
from mathutils.geometry import tessellate_polygon
for i0, i1, i2 in tessellate_polygon([[Vector((p.x, p.y, 0)) for p in outline]]):
    try:
        bm.faces.new((verts[i0], verts[i1], verts[i2]))
    except ValueError:
        pass
for _ in range(9):
    long_edges = [e for e in bm.edges if e.calc_length() > 9.0]
    if not long_edges:
        break
    bmesh.ops.subdivide_edges(bm, edges=long_edges, cuts=1, use_grid_fill=False)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3], quad_method="BEAUTY", ngon_method="BEAUTY")
    bmesh.ops.beautify_fill(bm, faces=bm.faces[:], edges=[e for e in bm.edges if not e.is_boundary])
for v in bm.verts:
    v.co.z = roof_h(Vector((v.co.x, v.co.y)))
# carry the eave a little lower at the edge so the overhang reads from above
for v in bm.verts:
    if v.is_boundary:
        v.co.z -= 0.6
# let Blender relax the interior so the surface is smooth
bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if not v.is_boundary], factor=0.5, use_axis_x=False, use_axis_y=False, use_axis_z=True)

mesh = bpy.data.meshes.new("T2roof")
bm.to_mesh(mesh)
bm.free()
obj = bpy.data.objects.new("T2roof", mesh)
bpy.context.collection.objects.link(obj)
mesh.calc_loop_triangles()
for t in mesh.loop_triangles:
    vs = [mesh.vertices[i].co.copy() for i in t.vertices]
    # make the roof face up
    nrm = (vs[1] - vs[0]).cross(vs[2] - vs[0])
    if nrm.z < 0:
        vs = [vs[0], vs[2], vs[1]]
    uv = [(v.x, v.y) for v in vs]
    tri("roof", vs[0], vs[1], vs[2], *uv)
    # underside (soffit), only where the roof overhangs the glass
    cen = (vs[0] + vs[1] + vs[2]) / 3
    if inside(Vector((cen.x, cen.y))) and edge_dist(Vector((cen.x, cen.y))) > 3:
        continue
    tri("soffit", vs[0] - Vector((0, 0, 0.5)), vs[2] - Vector((0, 0, 0.5)), vs[1] - Vector((0, 0, 0.5)), uv[0], uv[2], uv[1])

# ---- fascia: a 1.6 m white band round the roof edge
along = 0.0
M = len(outline)
for i in range(M):
    a, b = outline[i], outline[(i + 1) % M]
    L = (b - a).length
    n = max(1, math.ceil(L / 4.0))
    for k in range(n):
        p0 = a.lerp(b, k / n); p1 = a.lerp(b, (k + 1) / n)
        z0 = roof_h(p0) - 0.6; z1 = roof_h(p1) - 0.6
        A = Vector((p0.x, p0.y, z0 - 1.6)); B = Vector((p1.x, p1.y, z1 - 1.6))
        quad("fascia", A, B, Vector((p1.x, p1.y, z1 + 0.05)), Vector((p0.x, p0.y, z0 + 0.05)),
             (along + L * k / n, 0), (along + L * (k + 1) / n, 0), (along + L * (k + 1) / n, 1), (along + L * k / n, 1))
    along += L

# ---- export: positions int16 (5 cm, about the centre), normals int8, wall UVs float32
os.makedirs(OUT, exist_ok=True)
cx = sum(p.x for p in pts) / N; cy = sum(p.y for p in pts) / N
Q = 0.05
blob = bytearray()
meta = {"name": "Terminal 2", "version": 2, "centre": [round(cx, 2), round(cy, 2)], "quant": Q, "parts": []}


def align4():
    while len(blob) % 4:
        blob.append(0)


for name, tris in parts.items():
    pos, nor, uvs = [], [], []
    for (a, b, c, ua, ub, uc) in tris:
        n = (b - a).cross(c - a)
        n = n.normalized() if n.length > 1e-9 else Vector((0, 0, 1))
        for v, u in ((a, ua), (b, ub), (c, uc)):
            pos += [round((v.x - cx) / Q), round((v.y - cy) / Q), round(v.z / Q)]
            nor += [round(n.x * 127), round(n.y * 127), round(n.z * 127), 0]
            uvs += [u[0], u[1]]
    entry = {"material": name, "count": len(pos) // 3}
    align4(); entry["position"] = len(blob); blob += struct.pack(f"<{len(pos)}h", *pos)
    align4(); entry["normal"] = len(blob); blob += struct.pack(f"<{len(nor)}b", *nor)
    if name not in ("roof", "soffit"):
        align4(); entry["uv"] = len(blob); blob += struct.pack(f"<{len(uvs)}f", *uvs)
    meta["parts"].append(entry)
    print("PART", name, len(pos) // 3)
open(os.path.join(OUT, "terminal2.bin"), "wb").write(blob)
json.dump(meta, open(os.path.join(OUT, "terminal2.json"), "w"))
print("EXPORT terminal2", len(blob), "bytes")
