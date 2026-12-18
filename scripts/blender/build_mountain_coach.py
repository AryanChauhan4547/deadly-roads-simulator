"""Build DEADLY ROADS' original Ridgeglass 34 demonstrator; run inside Blender 4.3+.
All geometry, insignia-free paint, lenses, glyphs and studio lighting are generated here.
No image, font file, vehicle CAD, sound, reference model, network or add-on is required.
Blender axes: +Y forward, +X driver/right, +Z up. Metres, ground origin.
"""
import argparse
import math
import sys
from collections import defaultdict
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

a = argparse.ArgumentParser()
a.add_argument('--output', required=True)
a.add_argument('--views', default='front,rear,side,driver', help='comma-separated, or none')
a.add_argument('--width', type=int, default=960)
a.add_argument('--samples', type=int, default=48)
a.add_argument('--threads', type=int, default=3)
a.add_argument('--blend', action='store_true', help='also save authoring scene')
args = a.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
out = Path(args.output).expanduser().resolve()
out.mkdir(parents=True, exist_ok=True)
if args.width < 160 or args.samples < 1 or args.threads < 1:
    raise ValueError("width >=160; samples and threads >0")
views = [] if args.views == 'none' else args.views.split(',')
if any(v not in ('front','rear','side','driver') for v in views):
    raise ValueError('Unknown view: '+args.views)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.unit_settings.system = 'METRIC'
sc.unit_settings.scale_length = 1.0
P = math.pi
sin, cos = math.sin, math.cos

def color(h):
    t=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return tuple(v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4 for v in t)

materials=[]
def mat(name, h, metal=0.0, rough=.45, emit=None, strength=0, alpha=1.0, coat=0.0):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*color(h),alpha)
    m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    for k,v in {'Base Color':(*color(h),1), 'Metallic':metal,'Roughness':rough,
                'Alpha':alpha,'Coat Weight':coat,'Coat Roughness':.22}.items():
        bs.inputs[k].default_value=v
    if emit:
        bs.inputs['Emission Color'].default_value=(*color(emit),1)
        bs.inputs['Emission Strength'].default_value=strength
    if alpha<1:
        m.surface_render_method='DITHERED'
        m.use_transparency_overlap=False
    materials.append(m)
    return len(materials)-1

TEAL=mat('01 Fjord pearl enamel','195257',.37,.28,coat=.55)
CREAM=mat('02 Warm porcelain enamel','D4D9CA',.22,.3,coat=.4)
OCHRE=mat('03 Oxide-copper coachline','D89B59',.46,.32,coat=.20)
INK=mat('04 Window gaskets','161F23',.06,.40)
PANEL=mat('05 Blue-black powder coat','26383D',.18,.4)
RUBBER=mat('06 Tire carbon rubber','242B2C',.02,.73)
WALL=mat('07 Molded sidewall rubber','303637',.02,.60)
SILVER=mat('08 Spun aluminum','ADB7B7',.82,.31)
CHROME=mat('09 Satin brightwork','D4DCD8',.85,.18)
GLASS=mat('10 Windshield | clear mineral tint','96C4C8',.18,.13,alpha=.14,coat=.5)
TINT=mat('11 Side glazing | smoke blue','42646E',.22,.16,alpha=.35,coat=.5)
MIRROR=mat('12 Silvered mirror face','BBCCCE',.91,.12,coat=.35)
LAMP=mat('13 Headlamp ceramic white','DFE9DD',.15,.23,'FFF0CC',2.3)
RED=mat('14 Tail lens ruby','8E252A',.12,.26,'FF3829',1.55)
AMBER=mat('15 Amber lens & route LEDs','CE812C',.05,.26,'FFAC42',1.8)
ICE=mat('16 Instrument phosphor','86C9C4',.05,.36,'B2F2DF',.9)
GRAPH=mat('17 Instrument charcoal','182427',.08,.62)
CLOTH=mat('18 Upholstery | blue wool','345354',.0,.81)
CLOTH2=mat('19 Seat insert | woven sage','78938B',.0,.79)
DASH=mat('20 Dashboard grain | graphite','303B3C',.02,.65)
GRIP=mat('21 Steering grip | pebble rubber','252828',.02,.57)
MARK=mat('22 Marking | chalk white','DDDCCE',.03,.47)
SEAM=mat('23 Rubber seal & underbody','1D2628',.04,.67)
WOOD=mat('24 Coach interior | warm ash','A77955',.08,.55)
SLEEVE=mat('25 Drivers jacket','465952',.02,.78)
GLOVE=mat('26 Drivers glove | umber','705346',.02,.68)
SKIN=mat('27 Drivers skin','AD7860',.0,.62)
PANTS=mat('28 Drivers canvas','2F4246',.02,.82)
DIM=mat('29 Instrument inactive','3E5553',.0,.56)
# Buffers keep authoring fast and export one renderable mesh per moving or static subassembly.
nodes={}
def node(name, parent=None, loc=(0,0,0), **props):
    o=bpy.data.objects.new(name,None); sc.collection.objects.link(o)
    o.empty_display_size=.12
    if parent: o.parent=nodes[parent]
    o.location=loc
    for k,v in props.items(): o[k]=v
    nodes[name]=o
    return name
ROOT=node('Ridgeglass34',asset='Original procedural Ridgeglass 34 coach',units='metres',vehicleForward='+Y Blender / -Z glTF',paint='Fjord / porcelain / copper',capacitySeats=34)
STATIC=node('CoachBody',ROOT)
SHELL=node('PassengerSalon',ROOT)
CAB=node('DriverConsole',ROOT)
DRI=node('DriverFigure',ROOT)
ST=node('Cab_SteeringWheel',ROOT,(.625,4.045,1.640),control='Rotate about wheel normal for steering; see README')
wheel_nodes={}
for side,x in [('L',-1.02),('R',1.02)]:
    front=node('Steer_F'+side,ROOT,(x,2.65,.52),axis='Blender +Z; glTF +Y')
    wheel_nodes['F'+side]=node('Roll_F'+side,front,(0,0,0),axis='local +X')
    wheel_nodes['R'+side]=node('Roll_R'+side,ROOT,(x,-2.65,.52),axis='local +X')
# Structurally separate needles, local +Y with node tilt. Dial zero at rest; no faked telemetry.
G=STATIC
buf=defaultdict(lambda: [[],[],[],[]])
def add(v,faces,m,smooth=False):
    b=buf[G]; start=len(b[0]); b[0].extend(tuple(x) for x in v)
    for f in faces:
        b[1].append(tuple(start+i for i in f)); b[2].append(m); b[3].append(smooth)
def V(p): return Vector(p)
def mix(a,b,t):return V(a).lerp(V(b),t)
def norm(v):return V(v).normalized()
def box(center,size,m,b=0,rot=0):
    """Truncated-edge box; optional seatback pitch about +X."""
    sx,sy,sz=[x*.5 for x in size]; cx,cy,cz=center
    def move(p):
        x,y,z=p
        return (cx+x,cy+y*cos(rot)-z*sin(rot),cz+y*sin(rot)+z*cos(rot))
    if b<=0:
        v=[move((x*sx,y*sy,z*sz)) for x,y,z in [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]]
        add(v,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],m);return
    b=min(b,sx*.72,sy*.72,sz*.72); dims=[sx,sy,sz]; v=[]; lookup={}
    signs=[(i,j,k) for i in (-1,1) for j in (-1,1) for k in (-1,1)]
    for s in signs:
        for axis in range(3):
            p=[s[j]*(dims[j] if j==axis else dims[j]-b) for j in range(3)]
            lookup[s,axis]=len(v); v.append(p)
    faces=[]
    for axis in range(3):
        u,vv=(axis+1)%3,(axis+2)%3
        for side in (-1,1):
            indices=[]
            for t,q in [(-1,-1),(1,-1),(1,1),(-1,1)]:
                s=[0]*3;s[axis]=side;s[u]=t;s[vv]=q
                indices.append(lookup[tuple(s),axis])
            faces.append(indices)
    for axis in range(3):
        u,vv=(axis+1)%3,(axis+2)%3
        for i in (-1,1):
            for j in (-1,1):
                s0=[0]*3;s0[axis]=-1;s0[u]=i;s0[vv]=j
                s1=s0.copy();s1[axis]=1
                faces.append([lookup[tuple(s0),u],lookup[tuple(s1),u],lookup[tuple(s1),vv],lookup[tuple(s0),vv]])
    for s in signs:faces.append([lookup[s,i] for i in range(3)])
    add([move(p) for p in v],faces,m)

def tube(p,q,r,m,n=10,r2=None):
    p,q=V(p),V(q); w=norm(q-p)
    if w.length_squared<.01:return
    u=norm(w.cross((0,0,1) if abs(w.z)<.85 else (0,1,0))); vv=w.cross(u)
    v=[a+rr*(cos(2*P*i/n)*u+sin(2*P*i/n)*vv) for a,rr in [(p,r),(q,r if r2 is None else r2)] for i in range(n)]
    fs=[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
    add(v,fs+[tuple(reversed(range(n))),tuple(range(n,2*n))],m,True)
def line(points,r,m,n=8):
    for p,q in zip(points,points[1:]):tube(p,q,r,m,n)
def ell(center,rad,m,n=12,k=7):
    c=V(center); rx,ry,rz=rad
    v=[c+V((0,0,-rz))]
    for i in range(1,k):
        phi=-P/2+P*i/k
        for j in range(n):
            u=2*P*j/n;v.append(c+V((rx*cos(phi)*cos(u),ry*cos(phi)*sin(u),rz*sin(phi))))
    v.append(c+V((0,0,rz)));fs=[]
    for j in range(n):fs.append((0,1+j,1+(j+1)%n))
    for i in range(k-2):
        a=1+i*n
        for j in range(n):fs.append((a+j,a+(j+1)%n,a+n+(j+1)%n,a+n+j))
    for j in range(n):fs.append((len(v)-1,1+(k-2)*n+(j+1)%n,1+(k-2)*n+j))
    add(v,fs,m,True)
def skin(rings,m,cap=True,smooth=False):
    n=len(rings[0]); v=sum([list(r) for r in rings],[])
    fs=[]
    for i in range(len(rings)-1):
        for j in range(n):fs.append((i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j))
    if cap:fs.extend([tuple(reversed(range(n))),tuple(range((len(rings)-1)*n,len(rings)*n))])
    add(v,fs,m,smooth)
def poly(p,m):add(p,[tuple(range(len(p)))],m)
def planar_prism(coords, lift, thickness, m):
    # Triangulated caps preserve wheel arch cutouts (concave outline).
    points=[Vector((a,b,0)) for a,b in coords]
    tris=tessellate_polygon([points]);n=len(coords)
    v=[lift(u,v,t) for t in (-thickness/2,thickness/2) for u,v in coords]
    fs=[tuple(reversed(tri)) for tri in tris]+[tuple(n+i for i in tri) for tri in tris]
    fs += [(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
    add(v,fs,m)
def torus(center,u,v,radius,section,m,n=32,s=8):
    c=V(center);u,v=norm(u),norm(v);axis=u.cross(v);vv=[]
    for i in range(n):
        a=2*P*i/n;rad=cos(a)*u+sin(a)*v
        vv.append([c+(radius+section*cos(2*P*j/s))*rad+section*sin(2*P*j/s)*axis for j in range(s)])
    skin(vv+[vv[0]],m,False,True)
def lathe_x(profile,m,n=36):
    rings=[[(x,rr*cos(2*P*i/n),rr*sin(2*P*i/n)) for i in range(n)] for x,rr in profile]
    skin(rings,m,False,True)

# Lower body and wheel wells. The cutout is geometry, not a painted black circle.
G=STATIC
for side in (-1,1):
    outline=[(-4.91,.43)]
    for yc in [-2.65,2.65]:
        outline.append((yc-.69,.43))
        for j in range(17):
            aj=P-j*P/16;outline.append((yc+.675*cos(aj),.51+.665*sin(aj)))
        outline.append((yc+.69,.43))
    outline += [(4.94,.48),(4.99,.77),(4.88,1.61),(4.63,1.78),(-4.88,1.78),(-4.96,1.54)]
    planar_prism(outline,lambda y,z,t:(side*(1.209+t),y,z),.052,TEAL)
    # Rolled metal arch lip with narrower brushed chamfer.
    for yc in [-2.65,2.65]:
        pts=[(side*1.238,yc+.665*cos(j*P/24),.515+.656*sin(j*P/24)) for j in range(25)]
        line(pts,.032,PANEL,6)
        pts=[(side*1.257,yc+.689*cos(j*P/24),.515+.675*sin(j*P/24)) for j in range(25)]
        line(pts,.009,SILVER,5)
    # Two swept coachlines: not a logo, not a texture decal.
    shape=[(-4.95,1.565),(-4.01,1.555),(-2.12,1.280),(1.08,1.245),(4.78,1.397),(4.8,1.48),(1.15,1.338),(-2.04,1.375),(-4.0,1.64),(-4.92,1.64)]
    planar_prism(shape,lambda y,z,t:(side*(1.240+t),y,z),.004,CREAM)
    shape=[(-4.94,1.513),(-4.03,1.505),(-2.13,1.232),(1.1,1.196),(4.78,1.350),(4.79,1.371),(1.11,1.222),(-2.12,1.256),(-4.01,1.529),(-4.94,1.537)]
    planar_prism(shape,lambda y,z,t:(side*(1.241+t),y,z),.004,OCHRE)
    # Three separate luggage lockers with inset seam, handles and unlocked service access.
    for j,(y0,y1) in enumerate([(-1.92,-.69),(-.64,.65),(.70,1.93)]):
        x=side*1.241
        line([(x,y0,.49),(x,y0,1.14),(x,y1,1.14),(x,y1,.49)],.009,SEAM,5)
        box((side*1.247,(y0+y1)/2,1.061),(.016,.165,.044),INK,.01)
        box((side*1.255,(y0+y1)/2,1.07),(.011,.102,.012),SILVER,.002)
    for yc,span in [(-1.97,1.32),(-.05,1.95),(1.26,.67),(-4.18,1.10),(4.13,1.20)]:
        # Omit the front-left run for a double entrance step.
        if side==-1 and yc>3:continue
        start=max(yc-span*.5,-4.86);end=min(yc+span*.5,4.75)
        if -1.99<start<2.0 and end>1.96:end=1.95
        if start< -1.96 and end>-3.31:
            continue
        if end>start:box((side*1.211,(start+end)/2,.475),(.07,end-start,.071),PANEL,.016)
    for yc in [-4.54,-1.72,.0,1.83,4.52]:
        box((side*1.245,yc,.83),(.014,.098,.039),AMBER,.005)
    # Side rear radiator: deep bezel + regularly pitched diagonal-edged louvers.
    y0=-4.35
    box((side*1.24,y0,1.067),(.026,.92,.60),INK,.027)
    for j in range(7):
        box((side*1.258,y0, .837+.074*j),(.025,.80,.023),PANEL,.007)
# Narrow structural underfloor doesn't fill open wheel wells; floor above tyre apex.
box((0,-.05,.60),(1.27,9.52,.35),SEAM,.09)
box((0,-.10,1.149),(2.35,9.34,.12),DASH,.035)
for x in [-.57,.57]:box((x,-.20,.43),(.15,8.97,.17),PANEL,.02)
for y in [-2.65,2.65]:tube((-.99,y,.52),(.99,y,.52),.115,SEAM,14)
for side in [-1,1]:
    for y in [-2.65,2.65]:box((side*.88,y,1.025),(.51,1.21,.31),DASH,.10)

# Front and rear molded shell profiles. Octagonal sections round the shoulders in plan.
def nose_section(y,x,zlo,zhi,cut=.13):
    b=.085
    return [(-x+cut,y,zlo),(x-cut,y,zlo),(x,y,zlo+b),(x,y,zhi-b),(x-cut,y,zhi),(-x+cut,y,zhi),(-x,y,zhi-b),(-x,y,zlo+b)]
skin([nose_section(4.49,1.206,.48,1.65),nose_section(4.87,1.217,.45,1.66),nose_section(5.075,1.105,.58,1.61)],TEAL)
skin([nose_section(-4.61,1.208,.43,1.76),nose_section(-4.9,1.218,.44,1.75),nose_section(-5.069,1.115,.58,1.73)],TEAL)
def front_face(shape,m,y=5.081):
    planar_prism(shape,lambda x,z,t:(x,y+t,z),.006,m)
def rear_face(shape,m,y=-5.077):
    planar_prism(shape,lambda x,z,t:(x,y+t,z),.006,m)
# Integrated front impact beam, chin, grille aperture, floating blank plate.
front_face([(-1.05,.63),(-.83,.525),(.83,.525),(1.05,.63),(.97,.806),(-.97,.806)],PANEL)
front_face([(-.83,.553),(.83,.553),(.75,.588),(-.76,.588)],SILVER,5.091)
front_face([(-.69,.82),(-.57,.69),(.57,.69),(.69,.82)],INK,5.095)
for j in range(3):
    w=.51+j*.06;box((0,5.104,.714+j*.037),(2*w,.012,.009),SILVER,.002)
front_face([(-.53,1.31),(.53,1.31),(.44,1.218),(-.44,1.218)],INK)
for j in range(2):box((0,5.093,1.235+j*.039),(.84+.08*j,.014,.010),SILVER,.002)
# Layered original notch-shaped optical clusters; neutral reflective face, warm DRL, amber corner.
for side in [-1,1]:
    def F(shape,m,y):front_face([(side*x,z) for x,z in shape],m,y)
    F([(.48,1.366),(1.057,1.405),(1.07,1.168),(.84,1.132),(.60,1.185)],INK,5.085)
    F([(.58,1.328),(1.011,1.355),(.989,1.215),(.853,1.196),(.67,1.226)],SILVER,5.092)
    F([(.567,1.338),(1.024,1.366),(1.026,1.339),(.58,1.309)],LAMP,5.101)
    for j in range(3):
        x=.69+j*.086
        F([(x,1.282),(x+.062,1.285),(x+.053,1.241),(x-.009,1.239)],LAMP,5.104)
    F([(1.019,1.309),(1.043,1.306),(1.037,1.222),(1.016,1.218)],AMBER,5.105)
    F([(.792,.905),(.964,.934),(.959,.897),(.794,.876)],LAMP,5.089)
    line([(side*.55,5.089,1.392),(side*1.055,5.086,1.426),(side*1.19,4.897,1.482)],.012,OCHRE,6)
# Lower rear: access panel with inset shape, louvered heat exchanger, low bumper and swept tail lenses.
rear_face([(-1.056,.78),(-.98,.585),(.98,.585),(1.056,.78)],PANEL)
rear_face([(-.97,.62),(.97,.62),(.91,.649),(-.91,.649)],SILVER,-5.085)
rear_face([(-.63,.862),(.63,.862),(.67,1.361),(-.67,1.361)],INK,-5.082)
for j in range(7):box((0,-5.091,.905+j*.062),(1.155+j*.013,.018,.026),PANEL,.007)
for side in [-1,1]:
    def R(shape,m,y):rear_face([(side*x,z) for x,z in shape],m,y)
    R([(.78,1.518),(1.046,1.527),(1.06,1.018),(.904,.967),(.80,1.083)],INK,-5.083)
    R([(.834,1.471),(.998,1.478),(1.00,1.442),(.866,1.436),(.879,1.074),(.844,1.091)],RED,-5.093)
    for j in range(3):R([(.908,1.19+j*.064),(1.021,1.197+j*.064),(1.021,1.221+j*.064),(.908,1.218+j*.064)],RED,-5.094)
    R([(.927,1.076),(1.012,1.082),(1.010,1.113),(.926,1.106)],AMBER,-5.095)
box((0,-5.09,.77),(.47,.014,.096),SILVER,.014)
box((0,5.106,.648),(.38,.012,.056),PANEL,.004)
# Beltline & glazing are separated panels with visible mullions and true transparent surfaces.
def wx(z):return 1.222-.072*(z-1.7)
def sidex(side,y,z,d=0):return (side*(wx(z)+d),y,z)
def sideglass(side,outline,m,d=0):
    poly([sidex(side,y,z,d) for y,z in outline],m)
for side in [-1,1]:
    sideglass(side,[(-4.91,1.676),(4.91,1.676),(4.80,1.807),(-4.94,1.807)],INK,.009)
    line([sidex(side,-4.90,1.708,.020),sidex(side,4.88,1.708,.020)],.013,CHROME,7)
    spans=[(-4.78,-3.43),(-3.43,-2.11),(-2.11,-.79),(-.79,.53),(.53,1.85),(1.85,3.06),(3.06,4.58)]
    for k,(ya,yb) in enumerate(spans):
        a,b=ya+.023,yb-.023
        shape=[(a+.035,1.79),(b-.035,1.79),(b,1.824),(b,2.826),(b-.041,2.87),(a+.041,2.87),(a,2.828),(a,1.823)]
        sideglass(side,shape,GLASS if k==6 else TINT,.004)
        # Slim structural pillars, including lower trim. No opaque black side-wall behind transparent glazing.
        if k<6:
            sideglass(side,[(yb-.039,1.765),(yb+.038,1.765),(yb+.040,2.895),(yb-.040,2.895)],INK,.009)
            line([sidex(side,yb,1.809),sidex(side,yb,2.865)],.017,PANEL,6)
        if k in (1,3,5):
            line([sidex(side,a,2.57,.009),sidex(side,b,2.57,.009)],.010,INK,6)
            line([sidex(side,a+.44,2.57,.009),sidex(side,a+.44,2.864,.009)],.010,INK,6)
    # Front side quarter pane and rear structural shoulder.
    sideglass(side,[(4.569,1.787),(4.914,1.697),(4.829,2.088),(4.60,2.832),(4.553,2.846)],GLASS)
    sideglass(side,[(-4.96,1.706),(-4.73,1.751),(-4.73,2.873),(-4.88,2.832),(-4.974,2.456)],CREAM,.015)
    for y,z0,z1 in [(4.57,1.77,2.86),(-4.76,1.77,2.862)]:
        line([sidex(side,y,z0,.007),sidex(side,y,z1,.007)],.026,INK)
    # Lamp-independent window rail on the interior.
    line([sidex(side,-4.64,1.73,-.047),sidex(side,4.42,1.73,-.047)],.027,WOOD)
    # Left side front entrance with low vision panel and two skirt steps. No invented logo/badge.
    if side==-1:
        sideglass(side,[(3.31,.479),(4.55,.486),(4.64,1.655),(3.33,1.655)],PANEL,.022)
        for lo,hi in [(3.385,3.91),(3.969,4.475)]:
            sideglass(side,[(lo,.709),(hi,.71),(hi+.010,1.599),(lo,1.599)],TINT,.032)
        line([sidex(side,3.937,.51,.027),sidex(side,3.937,2.855,.021)],.014,INK)
        for y in [3.315,4.55]:
            line([sidex(side,y,.506,.025),sidex(side,y,2.855,.018)],.014,INK)
        for z in [.463,.596]:
            box((-1.238,3.935,z),(.05,1.20,.037),SILVER,.010)
    else:
        # Driver's hatch outline, handle and side turn repeater.
        line([sidex(side,3.30,1.66,.022),sidex(side,3.29,.67,.022),sidex(side,4.45,.69,.022)],.011,SEAM)
        box((1.253,3.48,1.526),(.017,.142,.029),CHROME,.005)

def roofring(z,x,back,front,c):
    return [(-x+c,back,z),(x-c,back,z),(x,back+c,z),(x,front-c,z),
            (x-c,front,z),(-x+c,front,z),(-x,front-c,z),(-x,back+c,z)]
skin([roofring(2.862,1.153,-4.94,4.79,.19),roofring(2.934,1.189,-4.995,4.824,.22),
      roofring(3.066,1.178,-4.96,4.79,.23),roofring(3.143,1.085,-4.85,4.68,.22),
      roofring(3.166,.932,-4.73,4.54,.20)],CREAM)
skin([roofring(2.864,1.161,-4.95,4.80,.19),roofring(2.901,1.172,-4.975,4.816,.20)],PANEL)
for side in [-1,1]:
    line([(side*1.170,-4.709,2.918),(side*1.170,4.559,2.918)],.011,CHROME)
# Low-profile roof hatches (highest point 3.20 m); service seams and clearing gutters.
for yc in [-2.41,.73]:
    box((0,yc,3.177),(.89,1.02,.044),PANEL,.018)
    box((0,yc,3.192),(.79,.901,.016),CREAM,.006)
for x in [-.83,.83]:
    box((x,-.07,3.166),(.024,8.51,.012),SILVER,.004)
# Windscreen and rear glass facets wrap at the corners. Glass is real; not an opaque blue sticker.
def wind(x,z):
    u=(z-1.64)/(2.875-1.64)
    return (x,5.023-.275*u-.052*(abs(x)/1.19)**2,z)
def backglass(x,z):
    u=(z-1.745)/(2.88-1.745)
    return (x,-5.057+.125*u+.048*(abs(x)/1.17)**2,z)
outline=[(-1.016,1.635),(1.016,1.635),(1.153,1.727),(1.107,2.742),(.986,2.875),(-.986,2.875),(-1.107,2.742),(-1.153,1.727)]
poly([wind(x,z) for x,z in outline],GLASS)
line([wind(x,z) for x,z in outline+[outline[0]]],.034,INK,9)
for side in [-1,1]:
    a0=wind(side*1.152,1.717); b0=wind(side*1.102,2.81)
    a1=sidex(side,4.896,1.696); b1=sidex(side,4.596,2.869)
    poly([a0,a1,b1,b0],CREAM)
    line([a0,b0],.032,CREAM,9)
# Painted brow with an amber departure display embedded behind a smoked face.
def front_hdr(x,z):
    return (x,4.83-.19*(z-2.88)-.042*(abs(x)/1.09)**2,z)
poly([front_hdr(x,z) for x,z in [(-1.02,2.893),(1.02,2.893),(.995,3.038),(-.995,3.038)]],PANEL)
poly([(x,4.844-.15*(z-2.90),z) for x,z in [(-.82,2.891),(.82,2.891),(.81,3.046),(-.81,3.046)]],INK)
backshape=[(-.99,1.751),(.99,1.751),(1.126,1.86),(1.09,2.712),(.97,2.855),(-.97,2.855),(-1.09,2.712),(-1.126,1.86)]
poly([backglass(x,z) for x,z in backshape],TINT)
line([backglass(x,z) for x,z in backshape+[backshape[0]]],.038,INK,9)
for side in [-1,1]:
    poly([backglass(side*1.115,1.871),sidex(side,-4.951,1.73),sidex(side,-4.846,2.844),backglass(side*1.081,2.748)],CREAM)
    box((side*.76,-4.967,2.952),(.248,.018,.034),RED,.007)
# Real wiper geometry with bearing nuts, dogleg arm and elastomer blade; no textured strokes.
for sx in [-.67,.60]:
    p0=V(wind(sx,1.671))+V((0,.029,0));p1=V(wind(sx-.20,2.005))+V((0,.031,0))
    pa=V(wind(sx-.444,1.964))+V((0,.033,0));pb=V(wind(sx+.032,2.046))+V((0,.033,0))
    tube(p0,p1,.010,PANEL,7);tube(pa,pb,.014,INK,7)
    tube(p0,p0+V((0,.023,0)),.022,SEAM,10)
# Axle/steer-pivot modules: concentric tire molding, cut-in wheel face and bolt circle.
for tag,w in wheel_nodes.items():
    G=w;side=1 if tag[1]=='R' else -1
    def xp(profile):return [(side*x,r) for x,r in profile]
    lathe_x(xp([(-.143,.278),(-.152,.416),(-.136,.474),(-.111,.504),(-.084,.520),(-.047,.520),
                (-.042,.508),(-.033,.508),(-.028,.520),(.026,.520),(.032,.508),(.043,.508),(.049,.520),
                (.088,.520),(.110,.510),(.136,.485),(.154,.429),(.148,.340),(.146,.278),(-.143,.278)]),RUBBER,48)
    lathe_x(xp([(.149,.31),(.159,.346),(.166,.373),(.165,.409),(.157,.438)]),WALL,48)
    lathe_x(xp([(.152,.307),(.168,.295),(.172,.274),(.150,.261),(.139,.223),(.112,.185),(.109,.107),
                (.154,.064),(.160,.001)]),SILVER,40)
    lathe_x(xp([(-.143,.280),(-.131,.24),(-.081,.110),(-.063,.001)]),PANEL,32)
    torus((side*.165,0,0),(0,1,0),(0,0,1),.289,.008,CHROME,40,6)
    torus((side*.163,0,0),(0,1,0),(0,0,1),.395,.003,WALL,40,5)
    lathe_x(xp([(.14,.105),(.171,.107),(.191,.087),(.199,.058),(.200,.001)]),PANEL,28)
    # Recesses have dark back plates, not floating black spokes.
    for j in range(10):
        aj=2*P*j/10
        yy,zz=cos(aj),sin(aj)
        tube((side*.128,.218*yy,.218*zz),(side*.149,.218*yy,.218*zz),.031,INK,10)
        tube((side*.121,.133*yy,.133*zz),(side*.155,.133*yy,.133*zz),.013,CHROME,6)
    for j in range(25):
        aj=2*P*j/25
        p=(side*.158,.429*cos(aj),.429*sin(aj));q=(side*.144,.465*cos(aj+.030),.465*sin(aj+.030))
        tube(p,q,.0025,WALL,4)
# Mirrors have structural arms, shells, rim and an actual separate silver face (no RTT in asset).
G=STATIC
for side in [-1,1]:
    xx=side*1.408
    line([(side*1.139,4.36,2.754),(side*1.307,4.51,2.755),(xx,4.55,2.565)],.030,PANEL,10)
    line([(side*1.196,4.40,2.278),(side*1.296,4.465,2.259),(xx,4.514,2.36)],.017,INK)
    box((xx,4.56,2.400),(.22,.162,.446),PANEL,.044)
    box((xx,4.473,2.441),(.183,.014,.283),MIRROR,.006)
    box((xx,4.467,2.249),(.180,.014,.079),MIRROR,.006)
    box((xx,4.645,2.487),(.142,.012,.029),AMBER,.003)

# Handmade pixel type. Each lit run is a small face; no fonts or image textures.
glyphs={
'0':['01110','10001','10011','10101','11001','10001','01110'],'1':['00100','01100','00100','00100','00100','00100','01110'],
'2':['01110','10001','00001','00010','00100','01000','11111'],'3':['11110','00001','00001','01110','00001','00001','11110'],
'4':['00010','00110','01010','10010','11111','00010','00010'],'5':['11111','10000','10000','11110','00001','00001','11110'],
'6':['01110','10000','10000','11110','10001','10001','01110'],'7':['11111','00001','00010','00100','01000','01000','01000'],
'8':['01110','10001','10001','01110','10001','10001','01110'],'9':['01110','10001','10001','01111','00001','00001','01110'],
'A':['01110','10001','10001','11111','10001','10001','10001'],'B':['11110','10001','10001','11110','10001','10001','11110'],
'D':['11110','10001','10001','10001','10001','10001','11110'],'E':['11111','10000','10000','11110','10000','10000','11111'],
'G':['01111','10000','10000','10111','10001','10001','01110'],'H':['10001','10001','10001','11111','10001','10001','10001'],
'I':['01110','00100','00100','00100','00100','00100','01110'],'K':['10001','10010','10100','11000','10100','10010','10001'],
'M':['10001','11011','10101','10101','10001','10001','10001'],'N':['10001','11001','11001','10101','10011','10011','10001'],
'O':['01110','10001','10001','10001','10001','10001','01110'],'P':['11110','10001','10001','11110','10000','10000','10000'],
'R':['11110','10001','10001','11110','10100','10010','10001'],'S':['01111','10000','10000','01110','00001','00001','11110'],
'T':['11111','00100','00100','00100','00100','00100','00100'],'/':['00001','00001','00010','00100','01000','10000','10000'],
' ':['00000']*7}
def quad(c,u,v,w,h,m):
    c,u,v=V(c),V(u),V(v)
    poly([c-u*w/2-v*h/2,c+u*w/2-v*h/2,c+u*w/2+v*h/2,c-u*w/2+v*h/2],m)
def label(text,center,u,v,h,m):
    c,u,v=V(center),norm(u),norm(v);d=h/7;total=(len(text)*6-1)*d
    for ci,letter in enumerate(text):
        for row,bits in enumerate(glyphs[letter]):
            col=0
            while col<5:
                if bits[col]=='0':col+=1;continue
                end=col+1
                while end<5 and bits[end]=='1':end+=1
                xx=(ci*6+(col+end)*.5)*d-total/2; zz=(3-row)*d
                quad(c+xx*u+zz*v,u,v,(end-col-.11)*d,.90*d,m);col=end
label('08  RIDGE PASS',(0,4.851,2.962),(-1,0,0),(0,-.15,1),.109,AMBER)
label('08',(0,-5.103,.77),(1,0,0),(0,0,1),.058,INK)
# Passenger saloon: 8 full rows of four, then 2 front-right seats = 34 passenger seats.
G=SHELL
box((0,-.20,1.219),(.43,8.69,.021),GRAPH,.008)
for side in [-1,1]:
    box((side*.88,-.39,2.679),(.44,8.03,.057),CREAM,.026)
    line([(side*.66,-4.41,2.63),(side*.66,3.59,2.63)],.022,SILVER)
    for y in [-3.80,-2.10,-.40,1.30,2.93]:
        line([(side*1.096,y,2.806),(side*.72,y,2.806),(side*.67,y,2.655)],.013,PANEL,6)
    box((side*.86,-.4,2.68),(.035,7.94,.019),LAMP,.006)
def seat(x,y,driver=False):
    floor=1.205
    box((x,y,1.323),(.20,.24,.25),PANEL,.026)
    box((x,y+.017,1.491),(.455,.446,.137),CLOTH,.053)
    box((x,y+.040,1.562),(.335,.322,.025),CLOTH2,.010)
    box((x,y-.215,1.832),(.465,.145,.590),CLOTH,.060,.115)
    box((x,y-.136,1.842),(.342,.022,.374),CLOTH2,.010,.115)
    box((x,y-.249,2.115),(.316,.141,.146),CLOTH,.047,.115)
    for sx in [-1,1]:
        box((x+sx*.202,y-.008,1.707),(.041,.244,.049),PANEL,.016)
    # Copper grab lip and seatback pocket detail.
    box((x,y-.312,2.00),(.28,.016,.024),OCHRE,.005)
    box((x,y-.288,1.764),(.285,.018,.133),DASH,.007,.115)
for yc in [-4.24,-3.45,-2.66,-1.87,-1.08,-.29,.50,1.29]:
    for xx in [-.891,-.416,.416,.891]:seat(xx,yc)
for xx in [.416,.891]:seat(xx,2.085)
seat(.625,3.53,True)
# Partition/entrance rails and warm teak ledge on the left keep the cockpit from feeling hollow.
for xx in [-.98,-.24]:
    tube((xx,2.93,1.22),(xx,2.93,2.55),.024,OCHRE)
line([(-.98,2.93,2.55),(-.98,2.93,2.64),(-.32,2.93,2.64),(-.24,2.93,2.55)],.024,OCHRE)
box((-.65,2.93,1.66),(.65,.049,.65),DASH,.015)
poly([(-.944,2.924,1.973),(-.26,2.924,1.973),(-.26,2.924,2.50),(-.944,2.924,2.50)],GLASS)
for i in range(3):
    box((-1.02+i*.125,3.64,.75+i*.148),(.301,.905,.056),PANEL,.014)
    box((-1.159+i*.125,3.64,.779+i*.148),(.025,.875,.008),OCHRE,.003)
# Original wraparound driver console, raised twin gauges, switch cluster and passenger grab-rail.
G=CAB
def dashboard_ring(y,x,zlo,zhi):
    return [(-x+.040,y,zlo),(x-.035,y,zlo),(x,y,zlo+.07),(x,y,zhi-.048),
            (x-.06,y,zhi),(-x+.06,y,zhi),(-x,y,zhi-.04),(-x,y,zlo+.08)]
skin([dashboard_ring(4.098,1.12,1.293,1.60),dashboard_ring(4.285,1.15,1.23,1.74),
      dashboard_ring(4.803,1.138,1.302,1.728),dashboard_ring(4.903,1.055,1.434,1.715)],DASH)
line([(-1.041,4.089,1.527),(-.69,4.085,1.526),(-.310,4.084,1.555),(-.057,4.074,1.573)],.013,OCHRE)
box((-.647,4.072,1.449),(.545,.034,.089),GRAPH,.014)
for j in range(15):box((-.89+j*.034,4.050,1.449),(.009,.016,.060),DASH,.003)
# Tilted instrument panels; all artwork is physical geometry and survives an unlit GLB viewport.
U=V((1,0,0));UP=norm((0,.25,1));N=U.cross(UP)
def pface(cx,w,h,depth,m,bev=.0):
    c=V(cx);u,v,n=U,UP,N
    if bev:
        pts=[(-w/2+bev,-h/2),(w/2-bev,-h/2),(w/2,-h/2+bev),(w/2,h/2-bev),
             (w/2-bev,h/2),(-w/2+bev,h/2),(-w/2,h/2-bev),(-w/2,-h/2+bev)]
    else:pts=[(-w/2,-h/2),(w/2,-h/2),(w/2,h/2),(-w/2,h/2)]
    skin([[c+u*x+v*z+n*t for x,z in pts] for t in [-depth/2,depth/2]],m)
c0=V((.604,4.253,1.826))
pface(c0,.91,.389,.082,PANEL,.068)
pface(c0+N*.049,.846,.337,.018,GRAPH,.052)
# Overhung visor: narrow so gauges read from the actual eye point.
pface(c0+UP*.198+N*.048,.858,.026,.103,DASH,.009)
def dial(c,r,unit,max_val,needle_name):
    global G
    c=V(c);tube(c-N*.015,c+N*.006,r,INK,52)
    torus(c+N*.010,U,UP,r*.96,.006,SILVER,48,7)
    tube(c+N*.007,c+N*.012,r*.89,GRAPH,48)
    # Sweep counterclockwise on dial from lower-left to lower-right via 12 o'clock.
    for j in range(41):
        ang=math.radians(220-j*260/40)
        d=cos(ang)*U+sin(ang)*UP
        rad=r*(.72 if j%5==0 else .795)
        tube(c+N*.015+d*rad,c+N*.015+d*r*.86,.0022 if j%5==0 else .00115,
             AMBER if (unit=='RPM' and j>32) else MARK,5)
    for j in range(5):
        ang=math.radians(220-j*65);d=cos(ang)*U+sin(ang)*UP
        label(str(round(max_val*j/4)),c+N*.019+d*r*.57,U,UP,.0118,MARK)
    label(unit,c-UP*r*.45+N*.020,U,UP,.0115,ICE)
    # The little hub spindle is the real transform origin; local XY basis lives on dial plane.
    nm=node(needle_name,CAB,tuple(c+N*.022),axis='Blender local Y (normal after parent-basis tilt)')
    nodes[nm].rotation_euler.x=math.atan2(N.z,-N.y)*-1
    # At zero rotation local +Z lies in the gauge plane and local -Y faces the driver.
    gg=G;G=nm
    an=math.radians(220);rd=V((cos(an),0,sin(an)));perp=V((-rd.z,0,rd.x))
    poly([rd*(-.016)+perp*.005,rd*(r*.78),rd*(-.016)-perp*.005],AMBER)
    tube((0,.001,0),(0,-.006,0),.009,SILVER,12);G=gg
dial(c0-U*.218+N*.059,.152,'KM/H',120,'Needle_Speed')
dial(c0+U*.216+N*.059,.139,'RPM',24,'Needle_RPM')
# Central matrix speed + small indicator field. Digits read zero at rest.
pface(c0+N*.066,.116,.100,.011,INK,.006)
label('00',c0+UP*.011+N*.073,U,UP,.049,ICE)
label('KM/H',c0-UP*.027+N*.073,U,UP,.0095,MARK)
for j in range(3):
    p=c0+U*(j-1)*.029+UP*.082+N*.070
    quad(p,U,UP,.015,.007,AMBER if j==1 else DIM)
# Passenger-side switch stack: nav display and 8 tactile switchcaps.
cc=V((-.213,4.207,1.695))
pface(cc,.465,.24,.053,PANEL,.022)
pface(cc+N*.034,.303,.172,.014,INK,.014)
label('08 PASS',cc+UP*.054+N*.044,U,UP,.023,ICE)
qpts=[(-.12,-.046),(-.081,-.019),(-.04,-.02),(-.016,-.005),(-.040,.010),(-.006,.025),(.04,.022),(.099,.033)]
line([cc+U*x+UP*z+N*.043 for x,z in qpts],.0032,ICE,6)
for j in range(4):
    for sign in [-1,1]:
        d=cc+U*sign*.193+UP*(-.074+j*.044)+N*.036
        pface(d,.037,.025,.016,GRAPH,.004)
        quad(d+N*.010,U,UP,.018,.004,AMBER if j==3 else MARK)
# Driver-side HVAC vents, slim passenger-side grab bar, column levers and pedals.
for x in [-.765,-.515,1.012]:
    p=V((x,4.208,1.635));pface(p,.178,.078,.023,INK,.009)
    for j in range(4):
        pface(p+UP*((j-1.5)*.013)+N*.018,.152,.004,.008,SILVER)
line([(-.99,4.068,1.579),(-.967,4.00,1.598),(-.480,4.00,1.598),(-.45,4.068,1.579)],.016,SILVER)
tube((.625,4.20,1.429),(.625,4.045,1.640),.049,DASH,16)
for sx in [-1,1]:
    line([(.625+sx*.067,4.082,1.594),(.625+sx*.210,4.074,1.628),(.625+sx*.255,4.065,1.651)],.012,INK)
    box((.625+sx*.254,4.064,1.651),(.057,.029,.033),PANEL,.011)
for x,sz in [(.561,.091),(.786,.063)]:
    box((x,4.198,1.325),(sz,.102,.04),GRIP,.012,.36)
# Steering ring tilted toward the seated driver's chest; hub, 3 spokes, stitching and horn pad.
G=ST
steer_pitch=-.460
nodes[ST].rotation_euler.x=steer_pitch
torus((0,0,0),(1,0,0),(0,0,1),.224,.0176,GRIP,56,12)
for d in [(-.198,0,.042),(.198,0,.042),(.002,0,-.202)]:
    pt=V(d)
    tube(tuple(pt*.22+V((0,.004,0))),tuple(pt*.90),.0235,PANEL,10,.0145)
    tube(tuple(pt*.31+V((0,-.013,0))),tuple(pt*.86+V((0,-.010,0))),.008,SILVER,8,.0035)
box((0,-.014,-.008),(.137,.052,.089),DASH,.019)
# Original gloved driver: complete seated body, cap, articulated sleeves, palms on steering rim.
# Camera is in front of the eyes, so it never sees the inside of the head in the cockpit view.
G=DRI
ell((.625,3.482,1.769),(.236,.139,.264),SLEEVE,16,9)
ell((.625,3.488,1.571),(.206,.146,.115),PANTS)
for side in [-1,1]:
    x=.625+side*.109
    tube((x,3.54,1.556),(x+side*.035,3.84,1.512),.084,PANTS,12,.070)
    tube((x+side*.035,3.84,1.512),(x+side*.053,3.958,1.292),.067,PANTS,12,.047)
    ell((x+side*.050,4.01,1.278),(.061,.094,.044),INK)
tube((.625,3.479,1.978),(.625,3.487,2.061),.069,SKIN,12)
ell((.625,3.495,2.139),(.108,.103,.143),SKIN,20,12)
ell((.625,3.487,2.226),(.114,.108,.078),PANEL,20,8)
ell((.625,3.565,2.230),(.104,.094,.013),PANEL,16,6)
ell((.625,3.590,2.137),(.026,.029,.032),SKIN)
for side in [-1,1]:
    ell((.625+side*.107,3.489,2.137),(.014,.022,.033),SKIN)
    p0=V((.625+side*.194,3.492,1.926));el=V((.625+side*.244,3.713,1.592))
    wrist=V((.625+side*.205,3.986,1.662)); palm=V((.625+side*.205,4.024,1.674))
    tube(p0,el,.077,SLEEVE,14,.059);ell(tuple(p0),(.082,.078,.083),SLEEVE)
    ell(tuple(el),(.066,.069,.066),SLEEVE)
    tube(el,wrist,.059,SLEEVE,14,.037);tube(wrist,mix(wrist,palm,.38),.041,DASH,12)
    ell(palm,(.037,.056,.032),GLOVE,14,8)
    for j in range(4):
        f=.625+side*(.197+j*.007);z=1.653+j*.012
        line([(f,4.030,z),(f+side*.010,4.051,z+.005),(f+side*.002,4.065,z-.012)],.007,GLOVE,6)
    tube(palm+V((-side*.014,.013,.009)),palm+V((-side*.037,.019,-.008)),.010,GLOVE,8)
# Build buffers with a compact material table per part (important for glTF primitive count).
for dest,(verts,faces,mids,smooths) in buf.items():
    me=bpy.data.meshes.new(dest+'_Geometry');me.from_pydata(verts,[],faces);me.update()
    used=sorted(set(mids)); mapping={m:k for k,m in enumerate(used)}
    for m in used:me.materials.append(materials[m])
    for f,mi,sm in zip(me.polygons,mids,smooths):
        f.material_index=mapping[mi];f.use_smooth=sm
    bm=bmesh.new();bm.from_mesh(me)
    # Coordinate-order independence: recalc normals per connected procedural component.
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(me);bm.free();me.update()
    o=bpy.data.objects.new(dest+'_Mesh',me);sc.collection.objects.link(o);o.parent=nodes[dest]
    o.select_set(True)
for o in nodes.values():o.select_set(True)
bpy.context.view_layer.objects.active=nodes[ROOT]
glb=out/'ridgeglass-34.glb'
bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',use_selection=True,
    export_yup=True,export_materials='EXPORT',export_normals=True,export_texcoords=False,
    export_tangents=False,export_animations=False,export_extras=True)
print('ASSET_EXPORTED',glb,glb.stat().st_size,flush=True)
if not args.blend and not views:
    sys.exit(0)

# Temporary proof studio outside the selection above. None of this stage enters the GLB.
sc.render.engine='CYCLES';sc.cycles.device='CPU';sc.cycles.samples=args.samples
sc.cycles.use_denoising=False;sc.cycles.max_bounces=5;sc.cycles.diffuse_bounces=3
sc.cycles.glossy_bounces=3;sc.cycles.transparent_max_bounces=8
sc.cycles.sample_clamp_indirect=2.0;sc.cycles.seed=17
sc.render.threads_mode='FIXED';sc.render.threads=args.threads
sc.render.resolution_x=args.width;sc.render.resolution_y=round(args.width*0.625)
sc.render.resolution_percentage=100;sc.render.image_settings.file_format='PNG'
sc.render.film_transparent=False;sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - Medium High Contrast'
world=bpy.data.worlds.new('Neutral proof studio')
sc.world=world;world.use_nodes=True
bg=world.node_tree.nodes['Background'];bg.inputs[0].default_value=(*color('C7DBE2'),1);bg.inputs[1].default_value=.45
def area(name,pos,target,power,size,hexcolor,size_y=None):
    d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK' if size_y is None else 'RECTANGLE';d.size=size
    if size_y is not None:d.size_y=size_y
    d.color=color(hexcolor);o=bpy.data.objects.new(name,d);sc.collection.objects.link(o);o.location=pos
    o.rotation_euler=(V(target)-V(pos)).to_track_quat('-Z','Y').to_euler()
def lighting():
    area('01 longbox | window',(-5,3,8),(0,0,1.25),2450,8.5,'F7EEDE',4)
    area('02 longbox | edge',(5.4,-4.2,6.5),(0,-1,1.5),2450,7.5,'D2E6F5',3)
    area('03 front glint',(1.1,9.2,4.7),(0,1.5,1.5),1850,5,'FFE6C8',3.2)
    area('04 rear card',(-3,-8,4.2),(0,-3.5,1.4),1400,5,'E5F4F5',2.5)
    area('05 cabin window card',(-2.8,5.7,3.8),(.65,4.0,1.63),130,1.8,'FFE9D1')
    area('06 cabin ceiling bounce',(0,2.2,2.64),(.65,4.0,1.60),18,1.6,'F0E0C6')
lighting()
floor_mat=materials[mat('Proof floor | slate','69777B',.08,.52)]
bpy.ops.mesh.primitive_plane_add(size=500,location=(0,0,-.003))
bpy.context.object.name='PROOF floor | not exported';bpy.context.object.data.materials.append(floor_mat)
# Tall, swept cyclorama eliminates the hard world/floor horizon in all four views.
tverts=[];tf=[];nseg=96
for radius,z in [(16,0),(16.8,.08),(17.6,.30),(18.35,.78),(18.87,1.52),(19.15,2.53),(19.25,3.71),(19.25,16)]:
    tverts.extend([(radius*cos(i*2*P/nseg),radius*sin(i*2*P/nseg),z-.006) for i in range(nseg)])
for ri in range(7):
    for j in range(nseg):
        lo=ri*nseg;hi=lo+nseg;tf.append((lo+j,hi+j,hi+(j+1)%nseg,lo+(j+1)%nseg))
stg=bpy.data.meshes.new('Backdrop sweep');stg.from_pydata(tverts,[],tf);stg.materials.append(floor_mat)
for f in stg.polygons:f.use_smooth=True
sobj=bpy.data.objects.new('PROOF cyclorama | not exported',stg);sc.collection.objects.link(sobj)
camera_data=bpy.data.cameras.new('Evidence camera');camera=bpy.data.objects.new('Evidence camera',camera_data)
sc.collection.objects.link(camera);sc.camera=camera
# Driver is a real seated viewpoint slightly forward of the cap/face. The cluster isn't a HUD.
shots={
 'front':((6.65,11.95,4.02),(.03,1.16,1.50),45,'PERSP',0),
 'rear':((-6.75,-12.00,3.86),(-.03,-1.12,1.49),45,'PERSP',0),
 'side':((-16.4,.0,2.30),(0,0,1.56),51,'PERSP',0),
 'driver':((.625,3.635,2.215),(.43,4.70,1.515),13.5,'PERSP',0)
}
def setview(key):
    pos,target,lens,typ,scale=shots[key]
    camera.location=pos;camera.rotation_euler=(V(target)-V(pos)).to_track_quat('-Z','Y').to_euler()
    camera_data.type=typ;camera_data.lens=lens;camera_data.clip_start=.025;camera_data.clip_end=200.
    if scale:camera_data.ortho_scale=scale
setview('front')
if args.blend:
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'ridgeglass-34.blend'))
for key in views:
    setview(key);sc.render.filepath=str(out/('coach-'+key+'.png'))
    bpy.ops.render.render(write_still=True)
    print('PROOF_RENDERED',key,sc.render.filepath,flush=True)
