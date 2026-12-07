"""Check the delivered Blender model and GLB structure."""
import json
import math
import struct
from pathlib import Path

import bpy
from mathutils.bvhtree import BVHTree

root = Path(__file__).resolve().parents[1]
required = {
    "Body", "Hood", "Trunk", "Front_Bumper", "Rear_Bumper",
    "Door_FL", "Door_FR", "Door_RL", "Door_RR",
    "Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR",
    "Windshield", "Rear_Glass", "Side_Glass", "Mirror_L", "Mirror_R",
}
scene = bpy.context.scene
assert scene.unit_settings.system == "METRIC"
assert required <= set(bpy.data.objects.keys())
assert bpy.data.objects["Body"].modifiers[0].type == "SUBSURF"

deps = bpy.context.evaluated_depsgraph_get()
def mesh_tree(name):
    obj = bpy.data.objects[name].evaluated_get(deps)
    mesh = obj.to_mesh()
    try:
        verts = [obj.matrix_world @ vertex.co for vertex in mesh.vertices]
        faces = [polygon.vertices[:] for polygon in mesh.polygons]
        return BVHTree.FromPolygons(verts, faces)
    finally:
        obj.to_mesh_clear()

def assert_near(value, expected, tol=.0005):
    assert math.isclose(value, expected, rel_tol=0, abs_tol=tol), (value, expected)

for actual, expected in zip(scene["Evaluated bounds (m)"], (5.005, 1.925, 1.465)):
    assert_near(actual, expected)
for prefix, track in [("F",1.627),("R",1.659)]:
    left = bpy.data.objects[f"Wheel_{prefix}L"].location
    right = bpy.data.objects[f"Wheel_{prefix}R"].location
    assert_near(right.y - left.y, track)
    assert_near(left.x, right.x)
    assert_near(left.z, .3511)

assert_near(bpy.data.objects["Wheel_RL"].location.x - bpy.data.objects["Wheel_FL"].location.x, 3.010)
for side in ("L","R"):
    for pair in ("F","R"):
        name=f"Wheel_{pair}{side}"
        tread=mesh_tree(name)
        shells=[f"Front_Fender_{side}",f"Rear_Fender_{side}",f"Door_F{side}",f"Door_R{side}","Underbody"]
        shells += [f"Wheelhouse_{i}_{-1 if side=='L' else 1}" for i in (0,1)]
        for shell in shells:
            assert not tread.overlap(mesh_tree(shell)), f"Intersection: {name} / {shell}"

asset=(root/"public/models/g80_base.glb").read_bytes()
magic, version, length, chunk_length, chunk_kind=struct.unpack_from("<4sIII4s",asset)
assert (magic,version,length,chunk_kind)==(b"glTF",2,len(asset),b"JSON")
gltf=json.loads(asset[20:20+chunk_length])
assert required <= {node["name"] for node in gltf["nodes"]}
assert "Body Paint" in {material["name"] for material in gltf["materials"]}
print("MODEL_QA",json.dumps({"dimensions_m": list(scene["Evaluated bounds (m)"]),
      "wheelbase_m":3.010,"required_nodes":len(required),"intersections":0,"glb_bytes":len(asset)}))

