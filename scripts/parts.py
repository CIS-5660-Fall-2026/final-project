"""Small, self-contained meshes for the B-612 Houdini Python SOPs."""
from math import atan2, cos, degrees, exp, pi, sin
import random
import hou

TAU = 2*pi
ROSE_SCALE = .70
V = hou.Vector3
ROSE = V((-.30, .80, .52)).normalized()
VENT = V((.49, .85, .20)).normalized()
PRINCE = V((.10,.82,.57)).normalized()

class Mesh:
    def __init__(self):
        self.points, self.colors, self.faces = [], [], []
        self.features = {}

    def point(self, pos, color):
        self.points.append(tuple(pos))
        self.colors.append(tuple(color))
        return len(self.points)-1

    def bands(self, rings, wrap=True):
        for a,b in zip(rings,rings[1:]):
            for j in range(len(a) if wrap else len(a)-1):
                k=(j+1)%len(a)
                self.faces.append((a[j],a[k],b[k],b[j]))

    def lathe(self, profile, color, n=32, axis=None):
        rings=[]
        for y,r in profile:
            ring=[]
            for j in range(n):
                a=TAU*j/n
                p=V((r*cos(a),y,r*sin(a)))
                ring.append(self.point(axis(p) if axis else p,color))
            rings.append(ring)
        self.bands(rings)

    def ellipsoid(self, center, radii, color, n=24, steps=12):
        center = V(center)
        rings = []
        for i in range(steps+1):
            latitude = -pi/2 + pi*i/steps
            ring = []
            for j in range(n):
                angle = TAU*j/n
                pos = center + V((radii[0]*cos(latitude)*cos(angle),
                                  radii[1]*sin(latitude),
                                  radii[2]*cos(latitude)*sin(angle)))
                ring.append(self.point(pos,color))
            rings.append(ring)
        self.bands(rings)

    def stem(self, start, end, r1, r2, color):
        start,end=V(start),V(end)
        axis=end-start
        rot=V((0,1,0)).matrixToRotateTo(axis.normalized())
        self.lathe([(0,r1),(axis.length(),r2)],color,7,lambda p: start+p*rot)

    def ribbon(self, start, end, width, side, lift, color):
        start,end,side,lift=V(start),V(end),V(side).normalized(),V(lift)
        rows=[]
        for i in range(6):
            t=i/5
            center=start+(end-start)*t+lift*sin(pi*t)
            w=width*(.04+sin(pi*t)**.8)
            rows.append([self.point(center-side*w,color),self.point(center+lift*.14,color),
                         self.point(center+side*w,color)])
        self.bands(rows,False)

    def finish(self, geo, material, direction=None):
        if direction is not None:
            rot=V((0,1,0)).matrixToRotateTo(direction)
            self.points=[tuple(V(p)*rot+direction*2) for p in self.points]
        geo.createPoints(self.points)
        geo.createPolygons(self.faces)
        geo.addAttrib(hou.attribType.Point,'Cd',(1.,1.,1.))
        geo.setPointFloatAttribValues('Cd',tuple(v for c in self.colors for v in c))
        geo.addAttrib(hou.attribType.Prim,'shop_materialpath','')
        geo.setPrimStringAttribValues('shop_materialpath',[material]*len(self.faces))
        if self.features:
            labels=["body"]*len(self.faces)
            for name,(start,end) in self.features.items():
                labels[start:end]=[name]*(end-start)
            geo.addAttrib(hou.attribType.Prim,"face_part","")
            geo.setPrimStringAttribValues("face_part",labels)


def model_rose(m):
    brass = (.56,.31,.09)
    m.lathe([(-.10,.36),(-.035,.455),(-.004,.475),(.022,.475),
             (.037,.43),(.047,.425),(.057,.425),(.065,.39)],
            brass,80)
    m.lathe([(.06,.39),(.069,.39),(.069,.0001)],(.24,.16,.075),64)
    # Repeated ridges around the plinth make the rose read as a treasured object.
    for j in range(56):
        angle = TAU*j/56
        m.stem((.468*cos(angle),-.006,.468*sin(angle)),
               (.468*cos(angle),.024,.468*sin(angle)),.003,.003,(.76,.48,.15))
    for a,b,r1,r2 in [
        ((0,.065,0),(.028,.31,.015),.021,.018),
        ((.028,.31,.015),(-.015,.51,0),.018,.014),
        ((-.015,.51,0),(0,.68,0),.014,.011)]:
        m.stem(a,b,r1,r2,(.10,.27,.055))
    for base,tip,side in [
        ((.015,.25,0),(-.25,.40,.05),(0,0,1)),
        ((.018,.34,.01),(.23,.48,.06),(0,.10,1)),
        ((-.01,.48,0),(-.14,.56,-.10),(-.5,.1,1))]:
        m.ribbon(base,tip,.067,side,(0,.025,.015),(.10,.31,.075))
    # Five staggered whorls form a bud at the center and rolled outer petals.
    layers = [(5,.052,.34),(6,.105,.32),(8,.165,.29),(9,.225,.25),(11,.286,.20)]
    for layer,(count,radius,height) in enumerate(layers):
        for j in range(count):
            phase = TAU*j/count + layer*.53
            rows=[]
            for i in range(12):
                t=i/11
                row=[]
                for k in range(15):
                    u=k/14*2-1
                    angle=phase+u*(pi/count*1.35)+.18*t
                    radius_at_t=.012+radius*t**.78*(1-.16*u*u)+.032*t**6
                    y=.64+height*t+.045*(1-u*u)*t-.050*t**5-.018*u*u*t
                    red=.30+.42*t
                    color=(red,.014+.038*t,.034+.053*t)
                    row.append(m.point((radius_at_t*cos(angle),y,radius_at_t*sin(angle)),color))
                rows.append(row)
            m.bands(rows,False)
    # Small gold handle and subtle highlights outline the clear bell jar.
    m.ellipsoid((0,1.20,0),(.052,.044,.052),brass)
    for theta,y0,y1,width in [(2.69,.20,1.06,.0035),(.39,.62,1.03,.0025)]:
        rows=[]
        for j in range(28):
            t=j/27
            y=y0+(y1-y0)*t
            radius=(.43**2-max(0,y-.75)**2)**.5+.002
            angle=theta+.09*t
            half_width=width*(.2+.8*sin(pi*t))/radius
            rows.append([m.point((radius*cos(angle+v),y,radius*sin(angle+v)),
                                 (.66,.85,.90)) for v in (-half_width,half_width)])
        m.bands(rows,False)

def model_dome(m):
    radius = .43
    thickness = .006
    outer = [(.037,radius),(.50,radius),(.75,radius)]
    inner = [(.037,radius-thickness),(.50,radius-thickness),(.75,radius-thickness)]
    for i in range(1,29):
        angle=pi*.5*i/28
        outer.append((.75+radius*sin(angle),max(.0001,radius*cos(angle))))
        inner.append((.75+(radius-thickness)*sin(angle),
                      max(.0001,(radius-thickness)*cos(angle))))
    m.lathe(outer+list(reversed(inner))+[outer[0]],(.98,.995,1),80)

def model_volcano(m):
    # The broad foot, broken rim, and recessed bowl are built as one continuous shell.
    segments=144
    profile=[(-.22,.84),(-.045,.76),(.12,.65),(.29,.55),(.47,.465),
             (.65,.395),(.83,.35),(1.00,.315),(1.09,.29),
             (1.065,.215),(.91,.195),(.71,.16),(.49,.095),(.36,.001)]
    shades=[(.24,.225,.20),(.34,.295,.24),(.41,.335,.255),(.30,.27,.235),
            (.44,.36,.27),(.35,.31,.255),(.47,.39,.285),(.50,.425,.32),
            (.67,.55,.39),(.37,.30,.23),(.23,.195,.16),(.14,.12,.10),
            (.095,.078,.060),(.065,.052,.04)]
    rings=[]
    dense_profile=[]
    for index in range(len(profile)-1):
        (y0,r0),(y1,r1)=profile[index:index+2]
        c0,c1=shades[index:index+2]
        for step in range(5):
            t=step/5
            dense_profile.append((y0+(y1-y0)*t,r0+(r1-r0)*t,
                                  tuple(a+(b-a)*t for a,b in zip(c0,c1)),
                                  index<8))
    dense_profile.append((*profile[-1],shades[-1],False))

    def rim_height(angle):
        notch=atan2(sin(angle-1.9),cos(angle-1.9))
        return (.045*sin(5*angle+.4)+.018*cos(11*angle)
                +.008*sin(23*angle)-.07*pow(2.718281828,-pow(notch/.24,2)))

    for height,radius,color,exterior in dense_profile:
        row=[]
        for j in range(segments):
            angle=TAU*j/segments
            folds=.032*sin(7*angle+.8*height)+.020*cos(13*angle-1.5*height)
            channel=pow(.5+.5*sin(12*angle+.45*sin(5*angle)+height),8)
            rock_grain=.004*sin(37*angle+43*height)*sin(19*angle-31*height)
            groove=(.014+.008*height)*channel if exterior else 0
            r=max(.001,radius*(1+folds)-groove+rock_grain)
            rim_weight=max(0,min(1,(height-.55)/.48))
            y=height+(rim_height(angle)-.25*radius*sin(angle))*rim_weight
            ash=pow(.5+.5*sin(37*height+1.1*sin(3*angle)),5)
            shade=1-.13*ash-.12*channel+.04*sin(23*angle+27*height)
            row.append(m.point((r*cos(angle)+.035*height,y,r*sin(angle)),
                               tuple(max(.025,c*shade) for c in color)))
        rings.append(row)
    m.bands(rings)
    rng=random.Random(212)
    # Small fractured stones break the smooth silhouette of the crater lip.
    for i in range(18):
        angle=TAU*(i+rng.uniform(-.18,.18))/18
        radius=rng.uniform(.265,.30)
        y=1.085+rim_height(angle)-.25*radius*sin(angle)
        size=rng.uniform(.022,.044)
        m.ellipsoid((radius*cos(angle)+.038,y,radius*sin(angle)),
                    (size,size*.65,size*.85),
                    rng.choice([(.52,.43,.31),(.64,.53,.38),(.40,.34,.27)]),10,6)
    # Scree follows the spherical ground rather than floating on a flat plane.
    for i in range(38):
        angle=TAU*(i+rng.random()*.6)/38
        radius=rng.uniform(.80,.93)
        size=rng.uniform(.023,.065)
        ground=(4-radius*radius)**.5-2
        m.ellipsoid((radius*cos(angle),ground+size*.28,radius*sin(angle)),
                    (size,size*.60,size*.82),
                    rng.choice([(.30,.27,.23),(.40,.34,.26),(.47,.40,.31)]),10,6)

def model_grass(m):
    rng=random.Random(174)
    for i in range(13):
        angle=TAU*(i+rng.random()*.5)/13
        direction=V((cos(angle),0,sin(angle)))
        side=V((-sin(angle),0,cos(angle)))
        height=rng.uniform(.035,.070)
        base=direction*rng.uniform(.002,.015)
        m.ribbon(base,base+direction*height*.5+V((0,height,0)),rng.uniform(.0045,.0065),
                 side,direction*.018,
                 rng.choice([(.15,.30,.07),(.23,.39,.11),(.34,.46,.16)]))

def model_flower(m):
    for cx,cz,height,scale in [(0,0,.18,1),(.064,.025,.115,.70)]:
        center=V((cx,height,cz))
        m.stem((cx*.35,-.009,cz*.35),center,.005,.0035,(.10,.27,.052))
        m.ribbon((cx*.5,.045,cz*.5),(cx+.045,.10,cz+.01),.018,
                 (0,0,1),(0,.01,0),(.13,.32,.06))
        for i in range(9):
            angle=i*TAU/9
            direction=V((cos(angle),0,sin(angle)))
            m.ribbon(center+direction*.012,
                     center+direction*.075*scale+V((0,-.014,0)),
                     .022*scale,(-sin(angle),0,cos(angle)),
                     (0,.016,0),(.96,.91,.75))
        m.ellipsoid(center+V((0,.005,0)),(.021*scale,.014*scale,.021*scale),
                    (.94,.48,.04),16,8)

def prince_body_rotation():
    radial=V((0,1,0)).matrixToRotateTo(PRINCE)
    toward=ROSE-PRINCE
    toward-=PRINCE*toward.dot(PRINCE)
    local=toward*radial.inverted()
    return hou.hmath.buildRotate((0,degrees(atan2(local[0],local[2])),0))

def prince_head_world():
    pivot=V((0,.80,0))
    return (hou.hmath.buildTranslate(-pivot)*hou.hmath.buildRotate((-12,55,0))
            *hou.hmath.buildTranslate(pivot)*prince_body_rotation()
            *V((0,1,0)).matrixToRotateTo(PRINCE)*hou.hmath.buildTranslate(PRINCE*2))

def hair_surface(angle,theta):
    center=V((0,.905,0))
    radii=(.137,.170,.126)
    point=V((radii[0]*sin(theta)*cos(angle),
             radii[1]*cos(theta),radii[2]*sin(theta)*sin(angle)))
    normal=V(tuple(point[k]/(radii[k]*radii[k]) for k in range(3))).normalized()
    wave=.005*sin(7*angle+4*theta)*sin(9*theta+1.2)+.003*sin(13*angle-7*theta)
    return center+point+normal*(.006+wave),normal

def model_hair_base(m):
    rings=[]
    for i in range(25):
        row=[]
        for j in range(96):
            angle=TAU*j/96
            limit=(1.45-.36*max(0,sin(angle))+.06*max(0,-sin(angle))
                   +.032*sin(7*angle+.6)+.018*sin(13*angle))
            theta=limit*i/24
            position,_=hair_surface(angle,theta)
            shade=.92+.08*sin(9*angle+7*theta)
            row.append(m.point(position,(.59*shade,.37*shade,.09*shade)))
        rings.append(row)
    m.bands(list(reversed(rings)))

def build_hair_curves():
    geo=hou.pwd().geometry()
    rng=random.Random(712)
    world=prince_head_world()
    positions,colors,widths,uvs,curves=[],[],[],[],[]
    for bundle in range(140):
        angle=bundle*2.39996323
        theta=1.5*((bundle+.5)/140)**.53
        front=max(0,sin(angle))
        limit=(1.45-.36*front+.06*max(0,-sin(angle))
               +.032*sin(7*angle+.6)+.018*sin(13*angle))
        if theta>limit:
            continue
        root,normal=hair_surface(angle,theta)
        side=V((-sin(angle),0,cos(angle)))
        side=(side-normal*side.dot(normal)).normalized()
        along=normal.cross(side).normalized()
        phase=pi/2+rng.uniform(-.35,.35) if front>.45 else rng.uniform(0,TAU)
        radius=rng.uniform(.010,.020)
        turns=rng.uniform(.60,1.15)
        drift=-.030 if front>.45 else .024
        for strand in range(48):
            offset_angle=rng.uniform(0,TAU)
            offset_size=.010*rng.random()**.5
            offset=side*offset_size*cos(offset_angle)+along*offset_size*sin(offset_angle)
            strand_phase=phase+rng.uniform(-.35,.35)
            strand_radius=radius*rng.uniform(.45,1.25)
            strand_turns=turns+rng.uniform(-.12,.12)
            diameter=rng.uniform(.00055,.00085)
            tone=rng.uniform(.79,1.0)
            ids=[]
            for j in range(36):
                t=j/35
                a=strand_phase+TAU*strand_turns*t
                wave_radius=strand_radius*(.9+.1*sin(pi*t))
                local=(root+offset
                       +side*(wave_radius*cos(a)-strand_radius*.9*cos(strand_phase))
                       +along*(wave_radius*sin(a)-strand_radius*.9*sin(strand_phase)+drift*t)
                       +normal*(.001+.020*sin(pi*t)+.006*t))
                ids.append(len(positions))
                positions.append(tuple(local*world))
                colors.extend((tone,tone*.99,tone*.97))
                widths.append(diameter*(.95-.75*t*t))
                uvs.extend((0,t,0))
            curves.append(tuple(ids))
    geo.createPoints(positions)
    geo.createPolygons(curves,False)
    geo.addAttrib(hou.attribType.Point,'Cd',(1.,1.,1.))
    geo.setPointFloatAttribValues('Cd',colors)
    geo.addAttrib(hou.attribType.Point,'width',.001)
    geo.setPointFloatAttribValues('width',widths)
    geo.addAttrib(hou.attribType.Point,'uv',(0.,0.,0.))
    geo.setPointFloatAttribValues('uv',uvs)
    geo.addAttrib(hou.attribType.Point,'Alpha',1.0)
    geo.addAttrib(hou.attribType.Prim,'shop_materialpath','')
    geo.setPrimStringAttribValues('shop_materialpath',['/mat/soft_hair']*len(curves))
    geo.addAttrib(hou.attribType.Prim,'hairid',0)
    geo.setPrimIntAttribValues('hairid',list(range(len(curves))))
    geo.addAttrib(hou.attribType.Global,'gl_shadeopencurves',1)

def model_prince(m):
    green=(.10,.27,.095)
    gold=(.95,.56,.055)
    skin=(.78,.50,.33)
    boots=(.17,.085,.039)
    for x in (-.06,.06):
        m.ellipsoid((x,.045,.035),(.047,.045,.085),boots,18,8)
        m.stem((x,.07,0),(x,.34,0),.031,.038,(.19,.28,.105))
    m.lathe([(.29,.17),(.36,.155),(.49,.119),(.62,.145),
             (.70,.14),(.735,.08),(.735,.034)],green,40,lambda p:V((p[0],p[1],p[2]*.62)))
    # A belt, lapels, and buttons make the small coat recognizable from the camera.
    m.lathe([(.475,.121),(.497,.121)],gold,40,lambda p:V((p[0],p[1],p[2]*.64)))
    for x in (-1,1):
        m.ribbon((x*.075,.72,.04),(x*.023,.57,.085),.027,
                 (1,0,0),(0,0,.012),(.20,.38,.12))
        shoulder=V((x*.13,.67,0))
        elbow=V((x*.185,.54,.015))
        wrist=V((x*.16,.435,.045))
        m.stem(shoulder,elbow,.049,.042,green)
        m.stem(elbow,wrist,.042,.031,green)
        m.ellipsoid(wrist+V((0,-.021,.009)),(.031,.041,.028),skin,16,8)
    for y in (.55,.605,.66):
        m.ellipsoid((0,y,.09),(.009,.009,.006),gold,10,6)
    m.stem((0,.72,0),(0,.81,0),.033,.037,skin)
    head_start=len(m.points)

    def jaw_width(y):
        t=max(0,min(1,(y-.77)/.13))
        return .84+.16*t*t*(3-2*t)

    def face_surface(x,y):
        ny=(y-.905)/.158
        base=.110*max(0,1-ny*ny-(x/(.124*jaw_width(y)))**2)**.5
        cheek=.005*exp(-((abs(x)-.067)/.033)**2-((y-.880)/.035)**2)
        bridge=.009*exp(-(x/.014)**2-((y-.909)/.032)**2)
        tip=.014*exp(-(x/.017)**2-((y-.883)/.016)**2)
        socket=.003*exp(-((abs(x)-.040)/.024)**2-((y-.918)/.018)**2)
        fade=base/(.110*max(.0001,1-ny*ny)**.5)
        return base+(cheek+bridge+tip-socket)*fade*fade

    rings=[]
    for i in range(65):
        latitude=-pi/2+pi*i/64
        y=.905+.158*sin(latitude)
        row=[]
        for j in range(96):
            angle=TAU*j/96
            x=.124*jaw_width(y)*cos(latitude)*cos(angle)
            z=.110*cos(latitude)*sin(angle)
            if z>=0:
                z=face_surface(x,y)
            blush=.13*exp(-((abs(x)-.072)/.026)**2-((y-.878)/.022)**2)*max(0,sin(angle))
            color=tuple(a*(1-blush)+b*blush for a,b in zip(skin,(.88,.37,.27)))
            row.append(m.point((x,y,z),color))
        rings.append(row)
    m.bands(rings)

    def face_patch(cx,cy,rx,ry,offset,color):
        middle=m.point((cx,cy,face_surface(cx,cy)+offset),color)
        rings=[]
        for ring in range(1,5):
            amount=ring/4
            row=[]
            for j in range(40):
                angle=TAU*j/40
                x=cx+rx*amount*cos(angle)
                y=cy+ry*amount*sin(angle)
                row.append(m.point((x,y,face_surface(x,y)+offset),color))
            rings.append(row)
        for j in range(40):
            m.faces.append((middle,rings[0][(j+1)%40],rings[0][j]))
        m.bands(rings)

    for sign,label in [(-1,"L"),(1,"R")]:
        begin=len(m.faces)
        m.ellipsoid((sign*.122,.891,-.002),(.020,.032,.014),skin,24,16)
        m.ellipsoid((sign*.131,.891,.010),(.007,.019,.0035),(.69,.36,.23),18,12)
        m.features["ear_"+label]=(begin,len(m.faces))

        begin=len(m.faces)
        x,y=sign*.040,.917
        face_patch(x,y,.0175,.010,.0011,(.34,.21,.12))
        face_patch(x,y,.0154,.0081,.0016,(.87,.85,.77))
        face_patch(x-.001,y,.0071,.0078,.0021,(.13,.105,.075))
        face_patch(x-.001,y,.0038,.0052,.0026,(.025,.027,.030))
        face_patch(x-.0038,y+.0028,.0017,.0021,.0031,(.99,.99,.94))
        m.features["eye_"+label]=(begin,len(m.faces))

        begin=len(m.faces)
        rows=[]
        for j in range(13):
            u=j/12*2-1
            bx=x+.0215*u
            by=.942+.0035*(1-u*u)
            width=.0004+.0013*(1-u*u)
            rows.append([m.point((bx,by+v,face_surface(bx,by+v)+.0011),
                                 (.34,.23,.10)) for v in (-width,width)])
        m.bands(rows,False)
        m.features["brow_"+label]=(begin,len(m.faces))

    begin=len(m.faces)
    face_patch(0,.886,.0045,.006,.0009,tuple(c*1.025 for c in skin))
    for sign in (-1,1):
        face_patch(sign*.006,.878,.0018,.0010,.0012,(.48,.27,.18))
    m.features["nose"]=(begin,len(m.faces))

    begin=len(m.faces)
    rows=[]
    for j in range(19):
        u=j/18*2-1
        x=.022*u
        y=.849+.0045*u*u
        width=.00035+.0011*(1-u*u)
        rows.append([m.point((x,y+v,face_surface(x,y+v)+.0012),
                             (.40,.21,.16)) for v in (-width,width)])
    m.bands(rows,False)
    m.features["mouth"]=(begin,len(m.faces))
    begin=len(m.faces)
    model_hair_base(m)
    m.features["hair_base"]=(begin,len(m.faces))
    pivot=V((0,.80,0))
    tilt=hou.hmath.buildRotate((-12,55,0))
    for index in range(head_start,len(m.points)):
        m.points[index]=tuple((V(m.points[index])-pivot)*tilt+pivot)
    m.lathe([(.733,.089),(.750,.107),(.778,.090),(.778,.034)],gold,32,
            lambda p:V((p[0],p[1],p[2]*.85)))
    m.ellipsoid((.08,.753,-.025),(.035,.037,.045),gold,16,10)
    for length,offset in [(.68,0),(.46,.028)]:
        rows=[]
        for j in range(27):
            t=j/26
            center=V((.10+.055*sin(pi*t)+offset,
                      .754+.07*sin(2*pi*t)*t+.10*t,
                      -.045-length*t))
            width=.055*(1-.35*t)
            rows.append([m.point(center+V((width*u,.018*(1-u*u)*sin(pi*t),0)),gold)
                         for u in (-1,0,1)])
        m.bands(rows,False)
    # Face the rose along the tangent plane while standing radially upright.
    yaw=prince_body_rotation()
    m.points=[tuple(V(point)*yaw) for point in m.points]

def model_sky(m):
    def sky_color(x,y):
        grain=.5+.25*sin(.8*x+.69*y)+.15*sin(1.9*x-1.3*y)+.1*cos(3.4*y+.9*x)
        glow=max(0,1-((x+1)/9)**2-((y+1)/8)**2)
        distance=(x*x+(y+1.25)*(y+1.25))**.5
        halo=exp(-((distance-2.2)/.75)**2)
        return (.012+.014*glow+.014*halo+.004*grain,
                .020+.028*glow+.015*halo+.003*grain,
                .065+.075*glow+.060*halo+.008*grain)

    n=48
    grid=[]
    for j in range(n+1):
        y=-12+24*j/n
        row=[]
        for i in range(n+1):
            x=-15+30*i/n
            row.append(m.point((x,y,-6.5),sky_color(x,y)))
        grid.append(row)
    for a,b in zip(grid,grid[1:]):
        for i in range(n):
            m.faces.append((a[i],a[i+1],b[i+1],b[i]))
    rng=random.Random(612)
    # Large, warm four-point stars echo the reference's illustrated sky.
    stars=[(-3.05,1.15,.115),(-2.8,-.35,.07),(-3.2,-2.25,.095),
           (2.8,1.35,.09),(3.05,-.25,.125),(2.7,-2.55,.11),
           (-1.8,1.55,.06),(.1,1.7,.06),(-1.1,-3.45,.07),
           (1.45,-3.25,.09),(-3.35,-1.25,.045),(3.35,-1.35,.055)]
    stars += [(rng.uniform(-4,4),rng.uniform(-4.1,1.8),rng.uniform(.009,.026))
              for _ in range(180)]
    for x,y,radius in stars:
        if radius>.045:
            rings=[]
            for ring in range(9):
                t=ring/8
                r=radius*3.5*t
                strength=.20*exp(-7*t*t)*(1-t*t)
                row=[]
                for j in range(40):
                    a=TAU*j/40
                    px,py=x+r*cos(a),y+r*sin(a)
                    color=sky_color(px,py)
                    color=tuple(c+strength*warm for c,warm in zip(color,(1,.65,.22)))
                    row.append(m.point((px,py,-6.45),color))
                rings.append(row)
            m.bands(rings)
        center=m.point((x,y,-6.43),(2.1,1.38,.50))
        ring=[]
        twist=rng.uniform(-.18,.18)
        for k in range(8):
            a=TAU*k/8+twist
            r=radius*(1 if k%2==0 else .22)
            ring.append(m.point((x+r*cos(a),y+r*sin(a)*1.3,-6.43),
                                 (1.45,.78,.16)))
        for k in range(8):
            m.faces.append((center,ring[k],ring[(k+1)%8]))

def build_part(part):
    if part=="hair":
        build_hair_curves()
        return
    shapes={'rose':(model_rose,'paint',ROSE),'dome':(model_dome,'glass',ROSE),
            'volcano':(model_volcano,'paint',VENT),'grass':(model_grass,'paint',None),
            'flower':(model_flower,'paint',None),'sky':(model_sky,'starlight',None),
            'prince':(model_prince,'paint',PRINCE)}
    draw,material,axis=shapes[part]
    mesh=Mesh()
    draw(mesh)
    if part in ("rose","dome"):
        mesh.points=[tuple(V(point)*ROSE_SCALE) for point in mesh.points]
    geo=hou.pwd().geometry()
    mesh.finish(geo,'/mat/'+material,axis)
    geo.addAttrib(hou.attribType.Point,'Alpha',1.0)
    if part=='dome':
        geo.setPointFloatAttribValues('Alpha',[.045]*len(mesh.points))
