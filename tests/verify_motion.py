import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

def tree(node,deps):
    obj=node.evaluated_get(deps)
    mesh=obj.to_mesh()
    try:
        return BVHTree.FromPolygons([obj.matrix_world@v.co for v in mesh.vertices],
                                    [p.vertices[:] for p in mesh.polygons])
    finally:
        obj.to_mesh_clear()

def parts(node):
    return [obj for obj in [node,*node.children_recursive] if obj.type=="MESH"]

def must(name):
    return bpy.data.objects[name]

samples=0
for tag,sign in (("L",-1),("R",1)):
    front=must("Door_F"+tag)
    rear=must("Door_R"+tag)
    assert must("Side_Glass_Front_"+tag).parent==front
    assert must("Side_Glass_Rear_"+tag).parent==rear
    assert must(front.name+"_Handle").parent==front
    assert must(rear.name+"_Handle").parent==rear
    assert must("Mirror_"+tag).parent==front
    names=["Front_Fender_"+tag,"Rear_Fender_"+tag,"Sill_"+tag,
           "A_Jamb_"+tag,"B_Jamb_"+tag,"C_Jamb_"+tag,
           "B_Pillar_"+tag,"C_Pillar_"+tag,"Roof","Windshield","Rear_Glass",
           "Side_Glass_Quarter_"+tag,"Cabin_Floor","Dashboard"]
    for step in [0,.03,.10,.24,.44,.64,.82,1]:
        for f,r in ((step,0),(0,step),(step,step)) if step else ((0,0),):
            front.rotation_euler.z=sign*.94*f
            rear.rotation_euler.z=sign*.88*r
            bpy.context.view_layer.update()
            deps=bpy.context.evaluated_depsgraph_get()
            front_trees=[(obj.name,tree(obj,deps)) for obj in parts(front)]
            rear_trees=[(obj.name,tree(obj,deps)) for obj in parts(rear)]
            static=[(name,tree(must(name),deps)) for name in names]
            pairs=[(a,b,len(va.overlap(vb))) for aa,bb in
                   [(front_trees,static),(rear_trees,static),(front_trees,rear_trees)]
                   for a,va in aa for b,vb in bb if va.overlap(vb)]
            assert not pairs, (tag,f,r,pairs)
            samples+=1
    front.rotation_euler.z=rear.rotation_euler.z=0

trunk=must("Trunk")
for step in [0,.03,.10,.24,.44,.64,.82,1]:
    trunk.rotation_euler.y=-1.13*step
    bpy.context.view_layer.update()
    deps=bpy.context.evaluated_depsgraph_get()
    neighbors=[obj for obj in bpy.data.objects if obj.name.startswith(("Rear_Bumper","Rear_Deck_Shoulder","Parcel_Shelf","Cargo_"))]
    pairs=[(a.name,b.name,len(tree(a,deps).overlap(tree(b,deps)))) for a in parts(trunk)
           for b in neighbors if tree(a,deps).overlap(tree(b,deps))]
    assert not pairs, ("Trunk",step,pairs)
    samples+=1
print(f"MOTION_QA: {samples} closed, individual and simultaneous sample poses; no tested surface overlaps")

