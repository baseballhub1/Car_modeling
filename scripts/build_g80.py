"""Build the G80 exterior blockout, export GLB, and render inspection views."""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
NOSE, TAIL = -2.5025, 2.5025
AXLES = (-1.6545, 1.3555)
HALF_WIDTHS = (.8135, .8295)
RADIUS = .3511
ARCH = .382
ROCKER = .189

# Longitudinal x, belt half width, shoulder height and center height.
BELT = [
    (-2.50,.787,.875,.941), (-2.39,.850,.855,.907), (-2.12,.916,.920,.963),
    (-1.65,.950,.963,1.008), (-1.13,.926,.974,1.025), (-.70,.896,.973,1.023),
    (-.12,.892,.979,1.020), (.52,.912,.983,1.027), (1.0,.940,.982,1.035),
    (1.36,.952,.978,1.031), (1.71,.929,.974,1.027), (2.10,.901,.964,.995),
    (2.36,.850,.944,.976), (2.50,.794,.927,.947),
]
# Roof half-width at the chrome edge, center height, crown.
ROOF = [
    (-.53,.594,1.336,.022), (-.34,.634,1.405,.035), (-.12,.665,1.451,.043),
    (.23,.671,1.465,.046), (.48,.663,1.457,.050), (.73,.636,1.420,.054),
    (.98,.600,1.372,.059), (1.15,.565,1.312,.057),
]

def lerp(a, b, t):
    return a + (b-a)*t

def profile(rows, x):
    x = max(rows[0][0], min(rows[-1][0], x))
    i = next(i for i in range(len(rows)-1) if x <= rows[i+1][0])
    a,b = rows[i:i+2]
    p,q = rows[max(0,i-1)], rows[min(len(rows)-1,i+2)]
    span = b[0]-a[0]
    t = (x-a[0])/span
    result = []
    for j in range(1,len(a)):
        d1=(b[j]-p[j])/(b[0]-p[0])
        d2=(q[j]-a[j])/(q[0]-a[0])
        if i and (a[j]-p[j])*(b[j]-a[j])<=0: d1=0
        if i+2<len(rows) and (b[j]-a[j])*(q[j]-b[j])<=0: d2=0
        result.append(lerp(a[j],b[j],3*t*t-2*t*t*t)+span*(d1*t*(1-t)**2-d2*t*t*(1-t)))
    return result

def material(name, color, metallic=0, roughness=.4, coat=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color,1)
    mat.use_nodes = True
    bsdf=mat.node_tree.nodes.get("Principled BSDF")
    for key,value in {"Base Color":(*color,1),"Metallic":metallic,"Roughness":roughness,
                      "Coat Weight":coat,"Coat Roughness":.22}.items():
        bsdf.inputs[key].default_value=value
    return mat

def object_mesh(name, verts, faces, mat, pivot=(0,0,0), sub=0, reverse=False):
    data=bpy.data.meshes.new(name+" Mesh")
    data.from_pydata([tuple(Vector(p)-Vector(pivot)) for p in verts],[],
                    [tuple(reversed(f)) for f in faces] if reverse else faces)
    data.update()
    obj=bpy.data.objects.new(name,data)
    vehicle.objects.link(obj)
    obj.location=pivot
    obj.data.materials.append(mat)
    for face in data.polygons: face.use_smooth=True
    if sub:
        smooth=obj.modifiers.new("Catmull-Clark","SUBSURF")
        smooth.levels=smooth.render_levels=sub
        smooth.boundary_smooth="PRESERVE_CORNERS"
    return obj

def grid(name, nu, nv, at, mat, pivot=(0,0,0), sub=1, reverse=False):
    stride=nv+1
    pts=[at(i/nu,j/nv) for i in range(nu+1) for j in range(nv+1)]
    faces=[(i*stride+j,(i+1)*stride+j,(i+1)*stride+j+1,i*stride+j+1)
           for i in range(nu) for j in range(nv)]
    return object_mesh(name,pts,faces,mat,pivot,sub,reverse)

def stroke(name, points, radius, mat):
    curve=bpy.data.curves.new(name,"CURVE")
    curve.dimensions="3D"
    curve.resolution_u=10
    curve.bevel_depth=radius
    curve.bevel_resolution=2
    spline=curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points)-1)
    for p,co in zip(spline.bezier_points,points):
        p.co=co
        p.handle_left_type=p.handle_right_type="AUTO"
    obj=bpy.data.objects.new(name,curve)
    vehicle.objects.link(obj)
    obj.data.materials.append(mat)
    return obj

def arch_edge(x):
    base=ROCKER + .142*max(0,(x-1.61)/.90)**1.55 + .047*max(0,(-x-1.95)/.55)**2
    for axle in AXLES:
        distance=abs(x-axle)
        if distance<ARCH:
            base=max(base,RADIUS+math.sqrt(ARCH**2-distance**2))
        elif distance<ARCH+.026:
            base=max(base,lerp(RADIUS,ROCKER,(distance-ARCH)/.026))
    return base

def shoulder(x):
    return profile(BELT,x)

def flank(x,height,side):
    height=max(0,min(1,height))
    w,h,_=shoulder(x)
    low=arch_edge(x)
    base_width=w-.053 if low<.28 else w+.005
    side_curve=.021*math.sin(math.pi*height)
    arch_flare=.016*sum(math.exp(-((x-a)/.41)**4) for a in AXLES)
    width=min(.9625,lerp(base_width,w,height)+side_curve+arch_flare*(1-height))
    z=lerp(low,h,height)
    character=.718+.103*math.exp(-((x+1.38)/.92)**2)+.045*math.exp(-((x-1.55)/.86)**2)
    ridge=.014*math.exp(-((z-character)/.026)**2)*(math.sin(math.pi*height)**.6)
    return x,side*min(.9625,width+ridge),z

def side_panel(name,start,end,side,pivot=None):
    grid(name,max(14,math.ceil((end-start)*48)),19,
         lambda u,v:flank(lerp(start,end,u),v,side),paint,
         pivot=pivot or (0,0,0),reverse=side==1)

def deck(name,start,end,pivot,style):
    def point(u,v):
        a=v*2-1
        x=lerp(start,end,u)
        w,edge,center=shoulder(x)
        z=lerp(center,edge,abs(a)**2.7)
        # Suppress the hood creases as they approach the cut lines.
        if style=="hood":
            z+=.022*math.exp(-((abs(a)-.70)/.17)**2)*math.sin(math.pi*u)**.55
        if style in ("hood","rear"):
            front=style=="hood"
            end_blend=(1-u)**4 if front else u**4
            x+=end_blend*(fascia(front,1,v)[0]-(-2.405 if front else 2.405))
        return x,w*a,z
    return grid(name,42,28,point,paint,pivot=pivot)

def roof_edge(x, sign):
    w,z,crown=profile(ROOF,x)
    return x,w*sign,z-crown

def roof_point(u,v):
    x=lerp(ROOF[0][0],ROOF[-1][0],u)
    w,z,crown=profile(ROOF,x)
    a=v*2-1
    return x,w*a,z-crown*a*a

def glass_screen(name, bottom, top, is_front):
    def point(u,v):
        r=v*2-1
        w,z,c=profile(ROOF,top)
        base_width,base_edge,base_center=shoulder(bottom)
        base_z=lerp(base_center,base_edge,abs(r)**2.7)
        flex=math.sin(math.pi*u)*(1-r*r)
        x=lerp(bottom,top,u)+(-.046 if is_front else .038)*flex
        return (x,lerp(base_width,w,u)*r,
                lerp(base_z,z-c*r*r,u)+.013*flex)
    grid(name,22,28,point,glass,reverse=not is_front)
    for v in (0,1):
        stroke(name+(" Pillar L" if v==0 else " Pillar R"),
               [point(u/8,v) for u in range(9)],.017,paint)

def parent_part(child, parent):
    # All parts start at zero rotation; preserve the authored body coordinates.
    child.location -= parent.location
    child.parent=parent
    return child

def door_shell(name,start,end,side):
    pivot=(start-.004,side*(shoulder(start)[0]+.028),.72)
    def shell(x,v):
        minimum=(.257-arch_edge(x))/(shoulder(x)[1]-arch_edge(x))
        return flank(x,lerp(max(0,minimum),1,v),side)
    door=grid(name,52,18,lambda u,v:shell(lerp(start,end,u),v),paint,pivot,
              reverse=side==1)
    solid=door.modifiers.new("Folded door skin","SOLIDIFY")
    solid.thickness=.018
    def inner(u,v):
        x=lerp(start+.021,end-.025,u)
        px,y,z=shell(x,lerp(.063,.946,v))
        return px,y-side*(.044+.034*math.sin(math.pi*u)*math.sin(math.pi*v)),z
    parent_part(grid(name+"_Interior",30,16,inner,leather,reverse=side==-1),door)
    parent_part(stroke(name+"_Inside_Trim",[inner(i/20,.69) for i in range(21)],.009,trim),door)
    x=lerp(start,end,.72)
    level=.866
    def handle(u,v):
        hx=x+.144*(u-.5)
        px,y,z=flank(hx,level+(v-.5)*.039,side)
        return px,y+side*(.004+.017*math.sin(math.pi*u)*math.sin(math.pi*v)),z
    parent_part(grid(name+"_Handle",16,8,handle,trim,reverse=side==1),door)
    return door

def cabin_sill(side,tag):
    def point(u,v):
        x=lerp(-1.187,.944,u)
        level=max(0,(.253-arch_edge(x))/(shoulder(x)[1]-arch_edge(x)))
        return flank(x,level*v,side)
    grid("Sill_"+tag,64,8,point,paint,reverse=side==1)
    stroke("Sill_Chrome_"+tag,[(x,y-.001,z+.005) for x,y,z in
           (point(i/30,.23) for i in range(1,30))],.0045,trim)
    for name,x in [("A",-1.187),("B",.209),("C",1.105)]:
        def jamb(u,v):
            z=lerp(.254,.98,v)
            _,y,_=flank(x,max(0,(z-arch_edge(x))/(shoulder(x)[1]-arch_edge(x))),side)
            return x+(u-.5)*.028,y-side*(.044+.021*math.sin(math.pi*u)),z
        grid(name+"_Jamb_"+tag,6,18,jamb,black,reverse=side==1)

def side_windows(sign,group,front,rear):
    start,end=-1.006,1.845
    front_width,front_z,_=shoulder(start)
    rear_width,rear_z,_=shoulder(end)
    line=[(start,front_width,front_z),
          *((x,w,z-crown) for x,w,z,crown in ROOF),
          (end,rear_width,rear_z)]
    tag="L" if sign==-1 else "R"
    def at(x,v):
        w,z=profile(line,x)
        low_w,low_z,_=shoulder(x)
        return x,sign*(lerp(low_w,w,v)+.007*math.sin(math.pi*v)),lerp(low_z,z,v)
    cut=lambda v:lerp(1.56,1.40,v)
    split=lambda v:lerp(.214,.166,v)
    quarter=lambda v:lerp(1.092,1.045,v)
    for key,first,last,owner in [
        ("Front",lambda v:start+.035+.010*v,lambda v:split(v)-.026,front),
        ("Rear",lambda v:split(v)+.026,lambda v:quarter(v)-.009,rear),
        ("Quarter",lambda v:quarter(v)+.009,cut,group),
    ]:
        def surface(u,v):
            x,y,z=at(lerp(first(v),last(v),u),v)
            return x,y+sign*.007*v,z-.012*v*v
        part=grid("Side_Glass_"+key+"_"+tag,36,14,surface,glass,reverse=sign==1)
        parent_part(part,owner)
        for kind,v in (("Upper",1),("Lower",0)):
            points=[surface(i/24,v) for i in range(25)]
            parent_part(stroke("Window_"+kind+"_"+key+"_"+tag,points,.0065,trim),owner)
    grid("C_Pillar_"+tag,24,16,lambda u,v:at(lerp(cut(v),end-.002,u),v),
         paint,reverse=sign==1)
    grid("B_Pillar_"+tag,8,14,lambda u,v:(lambda p:(p[0],p[1]-sign*.025,p[2]))(
        at(split(v)+lerp(-.035,.033,u),v)),black,reverse=sign==1)

def compartment_geometry():
    # Under the rockers, carpet spans between the footwells.
    grid("Cabin_Floor",30,18,lambda u,v:(lerp(-1.22,1.24,u),lerp(-.724,.724,v),
         .272+.043*abs(2*v-1)**3+.04*u**4),carpet)
    for zone,center,width in [("Front_Left",-.41,.255),("Front_Right",.41,.255),("Rear",0,.65)]:
        row=1.0 if zone=="Rear" else -.44
        def cushion(u,v):
            x=row+lerp(-.25,.22,u)
            side=2*v-1
            return x,center+width*side,.405+.075*math.sin(math.pi*u)**.55+.037*abs(side)**3
        grid("Seat_Cushion_"+zone,24,18,cushion,leather)
        def back(u,v):
            side=2*v-1
            return row+.205+.16*u+.027*abs(side)**3,center+side*width*(1-.105*u),.46+.43*u
        grid("Seat_Back_"+zone,20,18,back,leather,reverse=True)
        for s in (-1,1):
            stroke("Seat_Stitch_"+zone,[back(i/16,.5+s*.32) for i in range(17)],.0024,stitch)
    def dashboard(u,v):
        across=2*v-1
        return lerp(-1.24,-.80,u)-.047*across**2,across*.80,.795+.114*math.sin(math.pi*u)**.68-.022*across**2
    grid("Dashboard",27,36,dashboard,black)
    stroke("Dashboard_Trim",[dashboard(.77,i/24) for i in range(25)],.011,trim)
    grid("Dashboard_Display",9,26,lambda u,v:(-.953+.045*u,lerp(-.635,.244,v),.94+.075*u),
         screen_material)
    grid("Center_Console",25,14,lambda u,v:(lerp(-.70,.32,u),lerp(-.142,.142,v),
         .49+.16*(1-u)**2+.035*math.sin(math.pi*v)),black)
    wheel_center=Vector((-.743,-.401,.813))
    stroke("Steering_Wheel",[tuple(wheel_center+Vector((-.048*math.sin(a),.174*math.cos(a),.154*math.sin(a))))
           for a in [i*math.tau/30 for i in range(31)]],.019,black)
    for angle in (.2,2.94,4.71):
        stroke("Steering_Spoke",[tuple(wheel_center),tuple(wheel_center+
            Vector((-.048*math.sin(angle),.151*math.cos(angle),.136*math.sin(angle))))],.016,black)
    grid("Cargo_Floor",24,18,lambda u,v:(lerp(1.46,2.423,u),lerp(-.62,.62,v),.432+.042*u**4),carpet)
    for sign in (-1,1):
        grid("Cargo_Side",26,12,lambda u,v:(lerp(1.46,2.393,u),
             sign*lerp(.61,.715,v),lerp(.441,.854,v)),carpet,reverse=sign==1)
    for x in (1.46,2.419):
        grid("Cargo_End",13,20,lambda u,v:(x,lerp(-.625,.625,v),lerp(.434,.795,u)),
             carpet,reverse=x>2)

def trunk_deck():
    pivot=(1.835,0,1.041)
    def at(u,v):
        a=v*2-1
        x=lerp(1.849,2.405,u)
        w,edge,center=shoulder(x)
        end=fascia(False,1,v)
        return x+u**4*(end[0]-2.405),w*a,lerp(center,edge,abs(a)**2.7)
    lid=grid("Trunk",32,32,lambda u,v:at(u,lerp(.119,.881,v)),paint,pivot)
    skin=lid.modifiers.new("Lid return","SOLIDIFY")
    skin.thickness=.027
    for lo,hi in ((0,.115),(.885,1)):
        grid("Rear_Deck_Shoulder",32,11,lambda u,v:at(u,lerp(lo,hi,v)),paint)
    parent_part(grid("Trunk_Rear_Edge",14,32,lambda u,v:fascia(False,lerp(.777,1,u),
                     lerp(.119,.881,v)),paint,reverse=True),lid)
    return lid


def fascia(front,u,v):
    sign=-1 if front else 1
    a=2*v-1
    x=sign*2.405
    _,outer,side_z=flank(x,u,1)
    _,edge,center=shoulder(x)
    front_x=2.5025-(.091 if front else .072)*(1-u)**1.8
    depth=lerp(front_x,2.405,abs(a)**3.25)
    if front:
        grille_u=(u-.267)/.619
        if 0<grille_u<1:
            span=grille_width(grille_u)
            margin=min(grille_u*18,(1-grille_u)*18,(1-abs(a)/span)*13)
            depth-=.029*max(0,min(1,margin))**2
    else:
        blend=1-abs(a)**3.25
        license_well=.020*math.exp(-(a/.42)**6-((u-.49)/.125)**4)
        lower_relief=.035*math.exp(-((u-.13)/.12)**2)
        depth-=blend*(license_well+lower_relief)*(1-u**10)
    return (depth*sign,
            outer*a,
            side_z+(center-edge)*u*(1-abs(a)**2.7)-.014*(1-u)*(1-a*a))

def bumper(name,front):
    sign=-1 if front else 1
    if not front:
        grid(name,24,54,lambda u,v:fascia(False,.773*u,v),paint,pivot=(2.405,0,.48),reverse=True)
        for lo,hi in ((0,.115),(.885,1)):
            grid("Rear_Bumper_Corner",12,12,lambda u,v:fascia(False,lerp(.773,1,u),lerp(lo,hi,v)),
                 paint,reverse=True)
        return
    grid(name,26,52,lambda u,v:fascia(front,u,v),paint,
         pivot=(sign*2.405,0,.48),reverse=not front)

def tire(name, x, y, side):
    pivot=(x,y,RADIUS)
    section=[(.228,-.098),(.251,-.112),(.302,-.122),(.333,-.115),(.346,-.095),
             (RADIUS,-.073),(RADIUS,.073),(.346,.095),(.333,.115),(.302,.122),
             (.251,.112),(.228,.098),(.225,0)]
    def lathe(label,points,mat):
        count=80
        verts=[(x+r*math.cos(2*math.pi*i/count),y+side*offset,RADIUS+r*math.sin(2*math.pi*i/count))
               for r,offset in points for i in range(count)]
        faces=[(j*count+i,j*count+(i+1)%count,((j+1)%len(points))*count+(i+1)%count,
                ((j+1)%len(points))*count+i) for j in range(len(points)) for i in range(count)]
        return object_mesh(label,verts,faces,mat,pivot,reverse=side==1)
    rubber=lathe(name,section,rubber_mat)
    rim=lathe(name+"_Rim",[(.214,.066),(.228,.068),(.234,.093),(.230,.109),(.218,.112),(.211,.098)],alloy)
    hub=lathe(name+"_Hub",[(.001,.060),(.068,.062),(.074,.088),(.065,.105),(.001,.105)],alloy)
    hub_cap=lathe(name+"_Rotor",[(.002,.022),(.151,.025),(.156,.035),(.149,.042),(.002,.043)],rotor)
    def spoke_point(theta,u,v):
        radius=lerp(.051,.222,u)
        angle=theta+lerp(-.052,.16,u)+(v-.5)*lerp(.52,.156,u)
        return x+radius*math.cos(angle),y+side*(.098-.026*math.sin(math.pi*u)+.009*math.sin(math.pi*v)),RADIUS+radius*math.sin(angle)
    # A machined split-spoke appearance for the 18-inch blockout.
    parts=[rim,hub,hub_cap]
    for i in range(10):
        spoke=grid(name+"_Spoke_"+str(i+1),9,3,lambda u,v:spoke_point(i*math.tau/10,u,v),
                   alloy,pivot=pivot,reverse=side==1)
        solid=spoke.modifiers.new("Spoke thickness","SOLIDIFY")
        solid.thickness=.012
        parts.append(spoke)
    for child in parts:
        child.parent=rubber
        child.location=(0,0,0)
    return rubber

def mirror(side):
    tag="L" if side==-1 else "R"
    pivot=(-.959,.890*side,1.001)
    def point(u,v):
        theta=math.tau*v
        t=math.pi*u
        curve=math.sin(t)
        x=-.914+.127*math.cos(t)
        return x,side*(.991+.101*curve*math.cos(theta)),1.030+.051*curve*math.sin(theta)
    shell=grid("Mirror_"+tag,22,32,point,paint,pivot=pivot,sub=1,reverse=side==-1)
    def reflective(u,v):
        a=math.tau*v
        r=u**.78
        return -.797+.009*(1-r*r),side*(.992+r*.076*math.cos(a)),1.031+r*.043*math.sin(a)
    parent_part(grid("Mirror_Glass_"+tag,11,32,reflective,mirror_glass,reverse=side==-1),shell)
    parent_part(stroke("Mirror_Edge_"+tag,[reflective(1,i/32) for i in range(33)],.006,black),shell)
    stroke("Mirror_Mount_"+tag,[pivot,(-.953,.935*side,1.009),(-.932,.967*side,1.03)],.025,black)

def underbody():
    grid("Underbody",46,15,lambda u,v:(lerp(-2.43,2.40,u),lerp(-.655,.655,v),
                                        .167+.064*abs(2*u-1)**4),black,reverse=True)
    for sign in (-1,1):
        for index,axle in enumerate(AXLES):
            def liner(u,v):
                theta=lerp(.19,math.pi-.19,u)
                x=axle+ARCH*math.cos(theta)
                _,outer,z=flank(x,0,sign)
                return x,lerp(outer,sign*.645,v),z+.016*v
            grid(f"Wheelhouse_{index}_{sign}",40,10,liner,black,reverse=sign==1)

def grille_width(u):
    return lerp(.205,.652,u)+.052*math.sin(math.pi*u)

def front_and_rear_details():
    def on_fascia(front,u,v,offset=.003):
        x,y,z=fascia(front,u,v)
        return x+(-offset if front else offset),y,z

    def grille(u,v,offset=.008):
        return on_fascia(True,lerp(.267,.886,u),.5+(v-.5)*grille_width(u),offset)

    grid("Crest_Grille_Backing",22,30,grille,black)
    for v in (0,1):
        stroke("Crest_Bright_Rim",[grille(i/20,v,.019) for i in range(21)],.011,trim)
    for u in (0,1):
        stroke("Crest_Bright_Rim",[grille(u,i/22,.019) for i in range(23)],.010,trim)

    # Parallel screen layers are separated in depth. Each bar is a swept ribbon.
    for layer,(step,offset,mat) in enumerate(((.128,.026,trim),(.090,.017,grille_metal))):
        verts,faces=[],[]
        for direction in (-1,1):
            for index in range(-14,16):
                p=[]
                for sample in range(81):
                    u=.015+.970*sample/80
                    v=.50+index*step+direction*.65*u+(layer*.035)
                    if .020 < v < .98:
                        p.append((u,v))
                if len(p)<2: continue
                base=len(verts)
                for u,v in p:
                    for dv,depth in [(-.004,offset),(.004,offset),(.004,offset-.003),(-.004,offset-.003)]:
                        verts.append(grille(u,v+dv,depth))
                for k in range(len(p)-1):
                    for edge in range(4):
                        a=base+4*k+edge
                        b=base+4*k+(edge+1)%4
                        faces.append((a,b,b+4,a+4))
        object_mesh("Crest_Mesh_"+str(layer+1),verts,faces,mat)

    def lamps(front,side,level,label,element,frame,steps):
        def path(t):
            if t<=.51:
                u=t/.51
                return on_fascia(front,level+(.070 if front else .029)*u,
                                 .5+side*(.327+.173*u),.009)
            u=(t-.51)/.49
            x=lerp(-2.405,-2.10,u) if front else lerp(2.405,2.13,u)
            h=lerp(level+(.070 if front else .029),level+(.106 if front else .043),u)
            px,y,z=flank(x,min(.996,h),side)
            return px,y+side*.010,z
        def window(t,v,offset=0):
            x,y,z=path(t)
            blend=max(0,min(1,(t-.38)/.23))
            return x+(-1 if front else 1)*offset*(1-blend),y+side*offset*blend,z+v
        stroke(label+"_Housing",[window(i/22,0,.003) for i in range(23)],.019,black)
        stroke(label+"_Lens",[window(i/24,0,.012) for i in range(25)],.010,frame)
        positions,faces=[],[]
        for index in range(steps):
            t=(index+.45)/steps
            first=len(positions)
            for dt,dz in [(-.28,-.005),(.28,-.005),(.28,.005),(-.28,.005)]:
                positions.append(window(t+dt/steps,dz,.026))
            faces.append(tuple(range(first,first+4)))
        object_mesh(label+"_Emitters",positions,faces,element)
    for sign,tag in [(-1,"L"),(1,"R")]:
        for nr,level in enumerate((.867,.791)):
            lamps(True,sign,level,f"MLA_{tag}_{nr+1}",lamp,head_lens,29)
        for nr,level in enumerate((.849,.774)):
            lamps(False,sign,level,f"Tail_{tag}_{nr+1}",tail_lamp,red_lens,24)
        def intake(u,v):
            return on_fascia(True,.125+(.164+.062*(1-v))*u,
                             .5+sign*lerp(.112,.466,v),.006)
        grid("Front_Intake_"+tag,14,20,intake,black,reverse=sign==-1)
        for u in (.22,.43,.64,.85):
            stroke("Intake_Slat_"+tag,[intake(u,i/18) for i in range(19)],.005,grille_metal)
        stroke("Intake_Bright_Outer_"+tag,[intake(i/18,1) for i in range(19)],.006,trim)
    def valance(u,v):
        return on_fascia(False,.054+u*(.127+.054*math.sin(math.pi*v)),.05+.90*v)
    grid("Rear_Diffuser",16,44,valance,black,reverse=True)
    stroke("Rear_V_Trim",[valance(1,i/24) for i in range(25)],.007,trim)
    grid("Plate_Recess",10,26,lambda u,v:on_fascia(False,lerp(.405,.549,u),lerp(.345,.655,v),.004),
         grille_metal,reverse=True)
    for sign in (-1,1):
        stroke("Rear_Reflector",[on_fascia(False,.292,.5+sign*lerp(.32,.445,i/16),.006)
               for i in range(17)],.009,red_lens)

def pose_open(fraction):
    for letter in ("F","R"):
        for tag,sign in (("L",-1),("R",1)):
            bpy.data.objects["Door_"+letter+tag].rotation_euler.z=sign*fraction*(.94 if letter=="F" else .88)
    bpy.data.objects["Trunk"].rotation_euler.y=-1.13*fraction


def measure(scene):
    deps=bpy.context.evaluated_depsgraph_get()
    lo=[math.inf]*3
    hi=[-math.inf]*3
    for obj in vehicle.objects:
        if obj.type!="MESH" or obj.name.startswith(("Mirror","Crest","MLA","Tail","Front_Intake","Window_","Rear_Reflector")):
            continue
        evaluated=obj.evaluated_get(deps)
        for point in evaluated.bound_box:
            p=evaluated.matrix_world@Vector(point)
            for i,value in enumerate(p):
                lo[i]=min(lo[i],value)
                hi[i]=max(hi[i],value)
    dimensions=[hi[i]-lo[i] for i in range(3)]
    print("VEHICLE_DIMENSIONS",json.dumps(dimensions))
    for actual,target in zip(dimensions,(5.005,1.925,1.465)):
        assert abs(actual-target)<.009,(dimensions,target)
    assert abs(AXLES[1]-AXLES[0]-3.010)<1e-8
    assert ARCH-RADIUS>.030
    return dimensions

def setup_studio(scene):
    floor_mat=material("Stage floor",(.075,.083,.094),.12,.36)
    bpy.ops.mesh.primitive_plane_add(size=2000,location=(0,0,-.012))
    floor=bpy.context.object
    floor.name="Studio floor"
    floor.data.materials.append(floor_mat)
    scene.world=bpy.data.worlds.new('Studio World')
    scene.world.color=(.12,.14,.18)
    for name,position,energy,size,color,shape in [
        ("Key",(-3,0,6),1900,7,(.83,.91,1),"RECTANGLE"),
        ("Long softbox",(1,-5,4),2000,7,(1,.91,.80),"RECTANGLE"),
        ("Rear rim",(4,4,4),1750,5,(.82,.92,1),"RECTANGLE"),
        ("Nose fill",(-5,2,2.6),1000,4,(1,.96,.92),"DISK"),
    ]:
        data=bpy.data.lights.new(name,"AREA")
        data.energy=energy
        data.shape=shape
        data.size=size
        if shape=="RECTANGLE": data.size_y=2.2
        data.color=color
        obj=bpy.data.objects.new(name,data)
        scene.collection.objects.link(obj)
        obj.location=position
        obj.rotation_euler=(Vector((0,0,.60))-obj.location).to_track_quat("-Z","Y").to_euler()
    camera=bpy.data.objects.new("Inspection Camera",bpy.data.cameras.new("Inspection Camera"))
    scene.collection.objects.link(camera)
    scene.camera=camera
    scene.render.engine="CYCLES"
    scene.cycles.samples=16
    scene.cycles.use_denoising=True
    scene.render.resolution_x=1100
    scene.render.resolution_y=670
    scene.render.resolution_percentage=100
    scene.view_settings.view_transform="AgX"
    return camera

def aim(camera,location,target,scale=None):
    camera.location=location
    camera.rotation_euler=(Vector(target)-camera.location).to_track_quat("-Z","Y").to_euler()
    camera.data.type="ORTHO" if scale else "PERSP"
    if scale: camera.data.ortho_scale=scale
    else: camera.data.lens=47

def render_views(scene,camera,directory,only):
    views={
        "front":((-8,0,.74),(0,0,.74),3.85),
        "rear":((8,0,.74),(0,0,.74),3.85),
        "side":((0,-8,.74),(0,0,.74),6.12),
        "side_right":((0,8,.74),(0,0,.74),6.12),
        "top":((0,0,8),(0,0,0),6.12),
        "front_45":((-6.35,5.85,2.84),(0,0,.73),None),
        "rear_45":((6.40,5.65,2.65),(0,0,.73),None),
        "wireframe":((-6.35,5.85,2.84),(0,0,.73),None),
        "stage3_doors":((-3.4,-7.6,2.8),(-.16,0,.68),None),
        "stage3_cargo":((6.40,4.4,3.12),(.65,0,.76),None),
    }
    for name,(position,target,scale) in views.items():
        if only and name not in only: continue
        aim(camera,position,target,scale)
        pose_open(1 if name in ("stage3_doors","stage3_cargo") else 0)
        wire_collection=None
        if name=="wireframe":
            wire_collection=bpy.data.collections.new("Render wireframe")
            scene.collection.children.link(wire_collection)
            wire=material("Topology lines",(.02,.025,.036),.1,.38)
            for source in list(vehicle.objects):
                if source.type!="MESH": continue
                overlay=source.copy()
                overlay.data=source.data.copy()
                overlay.matrix_world=source.matrix_world.copy()
                overlay.parent=None
                overlay.matrix_world=source.matrix_world.copy()
                overlay.modifiers.clear()
                overlay.data.materials.clear()
                overlay.data.materials.append(wire)
                wire_collection.objects.link(overlay)
                edges=overlay.modifiers.new("Control cage","WIREFRAME")
                edges.thickness=.0011
        scene.render.filepath=str(directory/(name+".png"))
        bpy.ops.render.render(write_still=True)
        if wire_collection:
            for mesh in list(wire_collection.objects): bpy.data.objects.remove(mesh,do_unlink=True)
            bpy.data.collections.remove(wire_collection)

def build(args):
    global vehicle,paint,glass,black,trim,rubber_mat,alloy,rotor,lamp,tail_lamp,leather,stitch,carpet,screen_material,grille_metal,head_lens,red_lens,mirror_glass
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.unit_settings.system="METRIC"
    vehicle=bpy.data.collections.new("G80 Exterior")
    scene.collection.children.link(vehicle)
    paint=material("Body Paint",(.10,.135,.17),.60,.24,.77)
    glass=material("Glass",(.014,.023,.033),.0,.18,.25)
    black=material("Anthracite",(.018,.021,.025),.18,.42)
    trim=material("Bright Trim",(.44,.48,.52),.81,.24)
    rubber_mat=material("Tire Rubber",(.019,.021,.024),0,.83)
    alloy=material("Wheel Alloy",(.45,.48,.52),.80,.27)
    rotor=material("Brake Rotor",(.15,.16,.18),.66,.45)
    leather=material("Cabin Leather",(.14,.072,.043),.0,.57)
    carpet=material("Cabin Carpet",(.030,.027,.024),0,.93)
    stitch=material("Leather Stitch",(.29,.184,.12),0,.55)
    screen_material=material("Display Glass",(.022,.043,.068),.24,.22)
    lamp=material("MLA Emitters",(.50,.56,.63),.2,.19)
    tail_lamp=material("Tail Emitters",(.32,.014,.023),.23,.21)
    grille_metal=material("Dark Mesh Metal",(.048,.054,.063),.61,.33)
    head_lens=material("Smoked Headlamp Lens",(.13,.18,.21),.45,.21,.6)
    mirror_glass=material("Mirror Glass",(.34,.40,.48),.88,.13)
    red_lens=material("Red Tail Lens",(.18,.008,.015),.34,.22,.65)
    for mat,color,strength in [(lamp,(.81,.91,1),4.0),(tail_lamp,(1,.017,.026),1.5)]:
        bsdf=mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Emission Color"].default_value=(*color,1)
        bsdf.inputs["Emission Strength"].default_value=strength
    deck("Hood",-2.405,-1.008,(-1.25,0,1.010),"hood")
    deck("Body",-1.006,-.925,(0,0,0),"belt")
    deck("Parcel_Shelf",1.373,1.845,(0,0,0),"belt")
    trunk_deck()
    grid("Roof",32,28,roof_point,paint)
    glass_screen("Windshield",-1.006,ROOF[0][0],True)
    glass_screen("Rear_Glass",1.845,ROOF[-1][0],False)
    root=bpy.data.objects.new("Side_Glass",None)
    vehicle.objects.link(root)
    for sign,tag in ((-1,"L"),(1,"R")):
        side_panel("Front_Fender_"+tag,-2.405,-1.185,sign)
        front=door_shell("Door_F"+tag,-1.177,.206,sign)
        rear=door_shell("Door_R"+tag,.221,1.093,sign)
        side_panel("Rear_Fender_"+tag,1.101,2.405,sign)
        cabin_sill(sign,tag)
        side_windows(sign,root,front,rear)
        mirror(sign)
        parent_part(bpy.data.objects["Mirror_"+tag],front)
        parent_part(bpy.data.objects["Mirror_Mount_"+tag],front)
        for index,axle in enumerate(AXLES):
            tire("Wheel_"+("F" if index==0 else "R")+tag,axle,sign*HALF_WIDTHS[index],sign)
    bumper("Front_Bumper",True)
    bumper("Rear_Bumper",False)
    underbody()
    compartment_geometry()
    front_and_rear_details()
    camera=setup_studio(scene)
    aim(camera,(-6.35,5.85,2.84),(0,0,.73))
    bpy.context.view_layer.update()
    dimensions=measure(scene)
    if not args.only:
        bpy.ops.object.select_all(action="DESELECT")
        for obj in vehicle.objects: obj.select_set(True)
        bpy.context.view_layer.objects.active=bpy.data.objects["Body"]
        glb=ROOT/"public/models/g80_base.glb"
        glb.parent.mkdir(parents=True,exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=str(glb),export_format="GLB",use_selection=True,
                                  export_apply=True,export_extras=True)
        scene["Vehicle length (m)"]=5.005
        scene["Vehicle width excluding mirrors (m)"]=1.925
        scene["Vehicle height (m)"]=1.465
        scene["Wheelbase (m)"]=3.010
        scene["Evaluated bounds (m)"]=dimensions
        scene["Source"]="Genesis G80 Korea, May 2024 catalog, p.16"
        for screen in bpy.data.screens:
            for area in screen.areas:
                if area.type=="VIEW_3D":
                    region=area.spaces.active.region_3d
                    region.view_rotation=camera.rotation_euler.to_quaternion()
                    region.view_location=(0,0,.73)
                    region.view_distance=7.2
        bpy.context.preferences.filepaths.save_version=0
        bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/"models/g80_base.blend"))
    if not args.no_render:
        directory=ROOT/"renders"
        directory.mkdir(exist_ok=True)
        render_views(scene,camera,directory,args.only)

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--no-render",action="store_true")
    parser.add_argument("--only",nargs="+")
    build(parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []))

