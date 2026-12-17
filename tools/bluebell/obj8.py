"""Minimal reader for X-Plane OBJ8 text files (Bluebell CSL models, geometry CC0).
Vertices come back as (x, y, z, nx, ny, nz, u, v) in X-Plane axes (x right, y up, z aft);
each TRIS range comes with the animation datarefs that move it (empty when static)."""

def read(path):
    V, I, ranges, stack = [], [], [], [[]]
    with open(path, encoding="latin-1") as fh:
        for line in fh:
            p = line.split()
            if not p:
                continue
            k = p[0]
            if k == "VT":
                V.append(tuple(float(x) for x in p[1:9]))
            elif k in ("IDX10", "IDX"):
                I.extend(int(x) for x in p[1:])
            elif k == "ANIM_begin":
                stack.append(list(stack[-1]))
            elif k == "ANIM_end":
                stack.pop()
            elif k.startswith("ANIM_") and len(p) > 1 and "/" in p[-1]:
                stack[-1].append(p[-1])
            elif k == "TRIS":
                ranges.append((int(p[1]), int(p[2]), tuple(stack[-1])))
    return V, I, ranges

def components(tris, ndigits=3):
    """Split triangles (tuples of 3 points) into connected pieces sharing a vertex position."""
    key = lambda p: (round(p[0], ndigits), round(p[1], ndigits), round(p[2], ndigits))
    parent = {}
    def find(a):
        while parent.setdefault(a, a) != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    for t in tris:
        a = find(key(t[0]))
        for p in t[1:]:
            b = find(key(p))
            if a != b:
                parent[b] = a
    groups = {}
    for t in tris:
        groups.setdefault(find(key(t[0])), []).append(t)
    return list(groups.values())
