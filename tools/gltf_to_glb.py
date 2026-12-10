#!/usr/bin/env python3
"""Convert a .gltf with embedded (data URI) or sibling .bin buffers into a single .glb.

Usage: python3 tools/gltf_to_glb.py <in.gltf> <out.glb>
No dependencies. Merges all buffers into one BIN chunk.
"""
import base64, json, os, struct, sys

def load_buffer(uri, base):
    if uri.startswith("data:"):
        return base64.b64decode(uri.split(",", 1)[1])
    with open(os.path.join(base, uri), "rb") as f:
        return f.read()

def main(src, dst):
    base = os.path.dirname(src)
    with open(src) as f:
        g = json.load(f)
    blobs, offsets, total = [], [], 0
    for b in g.get("buffers", []):
        data = load_buffer(b["uri"], base)
        pad = (-total) % 4
        if pad:
            blobs.append(b"\0" * pad); total += pad
        offsets.append(total); blobs.append(data); total += len(data)
    for bv in g.get("bufferViews", []):
        bv["byteOffset"] = bv.get("byteOffset", 0) + offsets[bv["buffer"]]
        bv["buffer"] = 0
    for img in g.get("images", []):
        if "uri" in img:
            raise SystemExit("external images not supported")
    bin_data = b"".join(blobs)
    bin_data += b"\0" * ((-len(bin_data)) % 4)
    g["buffers"] = [{"byteLength": len(bin_data)}] if bin_data else []
    js = json.dumps(g, separators=(",", ":")).encode()
    js += b" " * ((-len(js)) % 4)
    chunks = struct.pack("<II", len(js), 0x4E4F534A) + js
    if bin_data:
        chunks += struct.pack("<II", len(bin_data), 0x004E4942) + bin_data
    with open(dst, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + len(chunks)) + chunks)

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
