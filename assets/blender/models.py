"""Original meshes for the combat props. Y is up and +Z faces the camera."""

from math import cos, pi, sin, tau

import bmesh
import bpy
from mathutils import Matrix, Vector

INK, STEEL, GOLD, LACQUER, GLOW, WHITE, GLASS, LEATHER, RIM = range(9)

# Workbench colours for inspecting props in the source reel. The game lights the
# same face groups with the two pigments assigned to the individual performance.
SWATCHES = {
    "Gunmetal": "293349", "Silver": "c0d6ec", "Brass": "eaa548",
    "Enamel": "2866ae", "Emission": "3befff", "Core": "fffce6",
    "Veil": "167ed8", "Leather": "421f23", "Accent": "ff6434"
}


def transform(x=0, y=0, z=0, angle=0, scale=1):
    return Matrix.Translation((x, y, z)) @ Matrix.Rotation(angle, 4, 'Z') @ Matrix.Scale(scale, 4)


class Model:
    def __init__(self):
        self.vertices = []
        self.faces = []
        self.slots = []
        self.smooth = []

    def add(self, other, matrix):
        base = len(self.vertices)
        self.vertices.extend(matrix @ v for v in other.vertices)
        self.faces.extend(tuple(base + v for v in face) for face in other.faces)
        self.slots.extend(other.slots)
        self.smooth.extend(other.smooth)

    def vertex(self, v):
        self.vertices.append(Vector(v))
        return len(self.vertices) - 1

    def face(self, ids, slot, smooth=False):
        self.faces.append(tuple(ids))
        self.slots.append(slot)
        self.smooth.append(smooth)

    def bridge(self, a, b, slot, smooth=False):
        for i in range(len(a)):
            self.face([a[i - 1], a[i], b[i], b[i - 1]], slot, smooth)

    def plate(self, points, z, depth, slot, edge=None, bevel=.08):
        """Extruded profile, cut back to reveal an edge in a second metal."""
        center = sum((Vector(p) for p in points), Vector((0, 0))) / len(points)
        def loop(height, inset):
            return [self.vertex((*Vector(p).lerp(center, inset), z + height * depth)) for p in points]
        back, front = loop(-.5, bevel), loop(.5, bevel)
        self.face(back[::-1], slot)
        self.face(front, slot)
        if bevel:
            waist = loop(0, 0)
            self.bridge(back, waist, slot if edge is None else edge)
            self.bridge(waist, front, slot if edge is None else edge)
        else:
            self.bridge(back, front, slot)

    def box(self, x, y, z, w, h, d, slot, edge=None, bevel=.12):
        self.plate([(x + i*w/2, y + j*h/2) for i, j in [(-1,-1), (1,-1), (1,1), (-1,1)]],
                   z, d, slot, edge, bevel)

    def tube(self, path, radii, slot, sides=8, smooth=False, loop=False):
        """Parallel transported cross-sections for chains, trails, rings and horns."""
        points = [Vector(p) for p in path]
        axis = None
        for i, center in enumerate(points):
            a = points[(i-1) % len(points)] if i or loop else center
            b = points[(i+1) % len(points)] if i+1 < len(points) or loop else center
            tangent = (b - a).normalized()
            if axis is None:
                axis = tangent.orthogonal().normalized()
            cross = tangent.cross(axis).normalized()
            axis = cross.cross(tangent).normalized()
            r = radii[i] if isinstance(radii, (list, tuple)) else radii
            ring = [self.vertex(center + r*(cos(t*tau/sides)*axis + sin(t*tau/sides)*cross))
                    for t in range(sides)]
            if not i:
                start = ring
            else:
                self.bridge(previous, ring, slot, smooth)
            previous = ring
        if loop:
            self.bridge(previous, start, slot, smooth)
        else:
            self.face(start[::-1], slot)
            self.face(previous, slot)

    def ring(self, x, y, z, radius, wire, slot, sides=32, bevel=5, tilt=0):
        self.tube([(x+radius*cos(a), y+radius*sin(a)*cos(tilt), z+radius*sin(a)*sin(tilt))
                   for a in (i*tau/sides for i in range(sides))], wire, slot, bevel, True, True)

    def orb(self, x, y, z, rx, ry, rz, slot, sides=10, rows=6, smooth=False):
        for i in range(1, rows):
            a = pi*i/rows
            ring = [self.vertex((x + rx*sin(a)*cos(b), y + ry*sin(a)*sin(b), z + rz*cos(a)))
                    for b in (tau*j/sides for j in range(sides))]
            if i == 1:
                front = self.vertex((x, y, z+rz))
                back = self.vertex((x, y, z-rz))
                for j in range(sides):
                    self.face([front, ring[j-1], ring[j]], slot, smooth)
            else:
                self.bridge(ring, previous, slot, smooth)
            previous = ring
        for j in range(sides):
            self.face([back, previous[j], previous[j-1]], slot, smooth)

    def loft(self, sections, slot, axis=1, segments=12, shape=1, smooth=True):
        """Connect oval or rounded rectangular cross sections along a limb."""
        def curve(v):
            return (1 if v >= 0 else -1)*abs(v)**shape

        for j,(t, u, z, width, depth) in enumerate(sections):
            row = []
            for i in range(segments):
                a = tau*(i+.5)/segments
                x = u + width*curve(cos(a))
                p = z + depth*curve(sin(a))
                row.append(self.vertex((x,t,p) if axis == 1 else (t,x,p)))
            if j:
                self.bridge(previous, row, slot, smooth)
            else:
                self.face(row[::-1],slot)
            previous = row
        self.face(row,slot)

    def save(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices, [], self.faces)
        for material in SWATCHES:
            mesh.materials.append(bpy.data.materials[material])
        for face, slot, smooth in zip(mesh.polygons, self.slots, self.smooth):
            face.material_index = slot
            face.use_smooth = smooth
        # Resolve concave outlines in Blender, never in the web client.
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()


def radial(spoke, count, phase=0):
    result = Model()
    for i in range(count):
        result.add(spoke, transform(angle=phase+i*tau/count))
    return result


def crystal(m, x, y, z, w, h, slot=GLOW):
    m.orb(x, y, z, w, h, w*.7, slot, sides=6, rows=3)


def blades():
    # Crescent-edge katana, wrapped tang, brass octagonal guard and fuller.
    katana = Model()
    katana.tube([(0,-.86,0),(0,-.34,0)], .041, LEATHER)
    for i in range(8):
        y = -.84 + .063*i
        katana.tube([(0,y,0),(0,y+.028,0)], .045, INK)
    katana.tube([(0,-.91,0),(0,-.85,0)], [.055,.05], GOLD)
    katana.tube([(0,-.38,0),(0,-.34,0)], .15, GOLD)
    katana.tube([(0,-.34,0),(0,-.23,0)], [.074,.06], LACQUER)
    katana.plate([(-.064,-.24),(.052,-.24),(.048,.2),(.092,.72),(.16,1.17),
                   (.045,1.02),(-.036,.62),(-.07,.18)], 0, .066, STEEL, WHITE, .17)
    for sign in [-1,1]:
        katana.tube([(.014,-.23,.034*sign),(.011,.21,.034*sign),(.051,.68,.034*sign),
                     (.108,1.017,.026*sign)], [.012,.013,.011,.002], GLOW, 4)
    katana.save("katana")

    great = Model()
    great.tube([(0,-1.03,0),(0,-.4,0)], .06, LEATHER)
    great.tube([(0,-1.07,0),(0,-.94,0)], [.07,.088], GOLD)
    great.plate([(-.17,-.42),(.17,-.42),(.16,.62),(0,1.22),(-.16,.62)], 0, .16, STEEL, WHITE, .21)
    great.plate([(-.09,-.38),(.09,-.38),(.064,.57),(0,1),(-.064,.57)], 0, .167, INK, LACQUER)
    great.tube([(0,-.32,.086),(0,.64,.086)], [.028,.005], GLOW, 4)
    great.plate([(-.5,-.25),(0,-.35),(.5,-.25),(.35,-.48),(0,-.57),(-.35,-.48)], 0, .24, GOLD, STEEL)
    crystal(great, 0,-.4,.13,.13,.155)
    great.save("greatsword")

    axe = Model()
    axe.tube([(0,-1,0),(0,.77,0)], .06, INK)
    for i in (-.98, -.87, -.49, .12, .71):
        axe.tube([(0,i,0),(0,i+.074,0)], .082, GOLD)
    axe.plate([(-.09,.07),(.23,.12),(.49,-.18),(.53,-.45),(.77,-.08),(.86,.4),(.78,.87),
               (.59,1.15),(.55,.88),(.26,.72),(-.11,.67),(-.44,.85),(-.32,.47),(-.1,.28)], 0,.21, STEEL, GLOW,.18)
    axe.plate([(-.12,.2),(.35,.22),(.61,-.055),(.681,.43),(.62,.789),(.31,.64),(-.12,.6)],
              0,.231, INK, GOLD)
    axe.plate([(.2,.41),(.58,.29),(.49,.45),(.54,.601)],.123,.035, GLOW, WHITE)
    axe.orb(.03,.42,0,.18,.18,.17,GOLD)
    crystal(axe,.04,.42,.18,.115,.137)
    axe.save("axe")

    blade = Model()
    blade.plate([(-.06,-.19),(.23,.06),(.54,.09),(.97,-.21),(.65,.26),(.31,.4),(.04,.33)],
                0,.114, STEEL, GLOW,.18)
    blade.plate([(.12,.04),(.48,.146),(.72,.012),(.45,.245),(.16,.22)],0,.12, INK)
    star = radial(blade, 4)
    star.ring(0,0,0,.198,.075,GOLD,16)
    star.ring(0,0,.066,.17,.018,WHITE,16)
    star.save("shuriken")

    scythe = Model()
    scythe.tube([(-.22,-1,0),(-.09,.17,0),(-.19,.71,0),(-.4,.88,0)], [.06,.056,.084,.01], GOLD)
    scythe.plate([(-.3,.72),(.18,.76),(.58,.62),(.84,.24),(1,-.42),(.54,.09),(.22,.25),(-.14,.36)],
                 0,.1, INK, GLOW,.17)
    crystal(scythe,-.128,.526,.047,.143,.165)
    scythe.save("scythe")

    hammer = Model()
    hammer.tube([(0,-1,0),(0,.59,0)], .077, LEATHER)
    hammer.tube([(0,-1.05,0),(0,-.91,0)], [.11,.097], GOLD)
    hammer.box(0,.48,0,1.2,.63,.64,INK,STEEL)
    for s in [-1,1]:
        hammer.box(s*.49,.48,0,.22,.72,.685,STEEL,GOLD)
        hammer.box(s*.317,.48,0,.046,.67,.646,GLOW)
    hammer.ring(0,.48,.327,.191,.04,GOLD,16)
    crystal(hammer,0,.48,.351,.164,.162)
    hammer.save("hammer")


def gauntlet():
    # Hockey-style articulated armour. The thumb lies on top of the rolled
    # second knuckles; the narrowest finger sits lower and curls in farther.
    fist = Model()
    fist.loft([(-1.11,0,-.052,.43,.386),(-.78,0,-.04,.38,.35),
               (-.49,0,0,.331,.29),(-.374,0,0,.312,.267),
               (-.2,.015,.019,.408,.304),(.035,0,.02,.498,.317),
               (.351,.02,-.076,.482,.236),(.524,.043,-.133,.344,.119)], INK)
    fist.orb(.019,-.055,.121,.458,.315,.226,LEATHER,16,8,True)
    for y, radius, slot, height in [(-1.12,.47,STEEL,.109),(-.996,.447,INK,.112),
                                    (-.957,.455,GLOW,.042),(-.861,.433,GOLD,.041),
                                    (-.493,.394,STEEL,.104),(-.396,.369,GOLD,.04)]:
        fist.loft([(y,0,-.03,.91*radius,.89*radius),(y+.22*height,0,-.03,radius,.96*radius),
                   (y+.79*height,0,-.03,.974*radius,.934*radius),
                   (y+height,0,-.03,.91*radius,.887*radius)],slot,segments=20)
    # Shingled vambrace and proud hexagonal rivets.
    for i in range(9):
        a = i*tau/9
        panel = Model()
        panel.plate([(-.129,-.914),(.129,-.914),(.096,-.525),(0,-.464),(-.096,-.525)],
                    .375,.076,INK,STEEL,.17)
        panel.tube([(0,-.81,.407),(0,-.638,.416),(0,-.544,.412)],
                   [.003,.018,.012],GLOW,5)
        panel.orb(0,-.849,.421,.029,.029,.019,GOLD,7,4)
        fist.add(panel,transform(z=-.044) @ Matrix.Rotation(a,4,'Y'))
    for i, (x,y,w) in enumerate([(-.389,.348,.218),(-.155,.435,.244),(.106,.478,.263),(.363,.444,.246)]):
        finger = Model()
        b = w*.5
        finger.loft([(-.361,0,.164,b*.74,.088),(-.317,0,.18,b,.118),
                     (-.152,0,.129,b*1.054,.193),(.003,0,.003,b*1.057,.312),
                     (.105,0,-.008,b,.26),(.172,0,.037,b*.69,.123)],
                    LEATHER,segments=10,shape=.73)
        # Recessed hinge and three separately rounded metal shells.
        for y0,z,h,d,slot in [(-.281,.227,.084,.139,INK),(-.115,.227,.092,.165,STEEL),
                              (.077,.026,.119,.305,LACQUER)]:
            finger.loft([(y0+.984*h,0,z,.74*b,.74*d),(y0+.78*h,0,z,.94*b,.93*d),
                         (y0+.13*h,0,z+.011,1.025*b,d),(y0-.73*h,0,z,.96*b,.97*d),
                         (y0-.935*h,0,z,.82*b,.82*d)],slot,shape=.57)
        finger.tube([(-b*.926,-.184,.328),(-b*.63,-.2,.351),(0,-.216,.368),
                     (b*.63,-.2,.351),(b*.926,-.184,.328)],.012,GOLD,6)
        finger.plate([(-b*.92,.124),(0,.18),(b*.92,.124),(b*.76,.026),
                      (0,-.08),(-b*.76,.026)],.33,.078,INK,STEEL,.217)
        finger.plate([(-b*.68,.087),(0,.057),(b*.68,.087),(0,-.021)],.374,.018,GLOW,WHITE,.05)
        finger.tube([(0,.163,-.243),(0,.199,-.052),(0,.19,.178),(0,.139,.279)],
                    [.011,.049,.043,.032],STEEL,7)
        crystal(finger,0,.112,.373,.032,.034)
        fist.add(finger,transform(x,y,-.05*abs(i-1.7),.119-i*.048) @ Matrix.Rotation(.053*(i-1),4,'Y'))
    # The thumb arcs forward out of the palm to brace the remaining fingers.
    fist.tube([(.18,-.311,.103),(.377,-.18,.21),(.487,-.022,.315),
               (.432,.096,.435),(.306,.137,.478),(.119,.128,.489),(-.072,.106,.426)],
              [.092,.165,.17,.156,.144,.132,.076], LEATHER,12,True)
    fist.tube([(.383,-.142,.23),(.477,-.015,.321),(.425,.097,.433),(.316,.145,.48)],
              [.169,.192,.182,.156], LACQUER,12,True)
    fist.tube([(.379,.122,.47),(.31,.14,.478),(.275,.126,.49)],[.184,.179,.148],GOLD,12)
    fist.loft([(-.143,.098,.437,.05,.06),(-.077,.111,.468,.12,.128),(.093,.142,.495,.145,.141),
               (.222,.138,.498,.144,.129),(.255,.139,.479,.108,.097)],STEEL,0,12,.66)
    fist.plate([(-.023,.223),(.179,.233),(.204,.054),(.071,.028),(-.033,.095)],
               .617,.055,INK,GOLD,.145)
    fist.plate([(.027,.173),(.155,.198),(.115,.139),(.162,.112),(.043,.074),(.085,.117)],
               .645,.014,GLOW)
    for side in [-1,1]:
        fist.plate([(0,-.737),(.361*side,-.492),(.312*side,-.452),(.132*side,-.498),
                    (0,-.592)],.36,.139,STEEL,GOLD,.16)
        fist.tube([(.292*side,-.764,.29),(.425*side,-.652,.248),(.527*side,-.461,.186),
                   (.562*side,-.33,.128)],[.1,.092,.054,.004],STEEL,8)
    fist.ring(0,-.696,.393,.18,.039,INK,18)
    fist.ring(0,-.696,.402,.161,.019,GOLD,18)
    crystal(fist,0,-.693,.443,.148,.208)
    fist.save("fist")


def beasts():
    # A dragon apparition built as two moving parts sharing a jaw hinge.
    dragon = Model()
    dragon.loft([(-.656,.207,0,.153,.228),(-.463,.244,0,.368,.391),
                 (-.158,.247,0,.431,.443),(.203,.235,0,.311,.384),
                 (.437,.192,0,.181,.276),(.706,.138,0,.142,.237),
                 (.837,.159,0,.181,.232),(1.019,.173,0,.096,.142)],INK,0,14,.92)
    # Angular lamellae follow the narrowing shape of the snout, with each
    # overlapping point standing proud of the following scale.
    for i in range(5):
        x = .28 + i*.153
        y = [.339,.314,.263,.247,.304][i]
        w = [.326,.281,.247,.217,.188][i]
        dragon.loft([(x-.19,y-.08,0,.037,w*.76),(x-.08,y-.038,0,.109,w),
                     (x+.07,y-.039,0,.12,w*.98),(x+.12,y-.045,0,.059,w*.92)],
                    LACQUER,0,10,.73)
    for s in [-1,1]:
        # A pair of sweeping horns, nose spurs and a row of smaller tines.
        dragon.tube([(-.143,.412,.242*s),(-.317,.549,.319*s),(-.498,.671,.403*s),
                     (-.752,.763,.486*s),(-.949,.837,.489*s),(-1.097,.976,.434*s)],
                    [.181,.167,.145,.101,.058,.003],GOLD,11,True)
        for i in range(4):
            x,y,z,size = [(-.362,.581,.35,.18),(-.481,.667,.404,.164),
                          (-.596,.713,.446,.14),(-.697,.751,.482,.122)][i]
            dragon.tube([(x,y,z*s),(x-.06,y+.033,(z+.024)*s)],
                        [size,size*.938],INK if i%2 else LACQUER,10)
        dragon.tube([(-.145,.424,.266*s),(-.438,.59,.42*s),(-.922,.59,.542*s)],
                    [.119,.096,.003],STEEL,8,True)
        for i in range(4):
            x,y = -.324+.093*i,.36-.132*i
            dragon.tube([(x+.231,y+.025,.334*s),(x-.02,y-.022,.41*s),
                         (x-.304,y+.088,.482*s),(x-.599+.075*i,y+.211,.516*s)],
                        [.115,.169,.115,.002], LACQUER if i%2 else GOLD,9)
            dragon.tube([(x-.014,y-.072,.54*s),(x-.308,y+.078,.58*s),
                         (x-.583+.075*i,y+.183,.536*s)],
                        [.027,.042,.002], INK,6)
        dragon.tube([(-.312,.207,.374*s),(-.007,.141,.44*s),(.254,.079,.386*s),
                     (.474,.063,.295*s),(.784,.029,.258*s),(.939,.095,.176*s)],
                    [.134,.142,.098,.067,.06,.031],GOLD,9,True)
        # A raised black socket, a glowing, slit pupil and a heavy swept brow.
        dragon.plate([(-.189,.449),(.394,.263),(.274,.193),(.07,.171),(-.107,.251)],
                     .487*s,.088,INK,STEEL,.095)
        dragon.plate([(-.108,.365),(.332,.253),(.109,.214),(-.041,.264)],
                     .538*s,.035,GLOW,GOLD,.068)
        dragon.orb(.126,.272,.557*s,.076,.051,.021,WHITE,12,6,True)
        dragon.plate([(.104,.323),(.151,.273),(.13,.227),(.107,.275)],.586*s,.013,INK)
        dragon.tube([(-.587,.648,.423*s),(-.135,.453,.464*s),(.093,.397,.502*s),
                     (.326,.278,.437*s),(.511,.252,.337*s)],
                    [.003,.124,.082,.046,.011],GOLD,8)
        dragon.tube([(.352,.071,.316*s),(.491,.163,.307*s),(.712,.162,.245*s),
                     (.892,.252,.195*s)],[.051,.086,.059,.01],LACQUER,8)
        dragon.orb(.798,.243,.216*s,.103,.064,.043,INK,10,6)
        dragon.orb(.818,.252,.252*s,.058,.021,.03,GLOW,9,4)
        dragon.tube([(.872,.241,.108*s),(.904,.346,.118*s),(.849,.455,.09*s)],
                    [.101,.059,.004],GOLD,8)
        for i in range(7):
            x,z = .246+i*.106,(.26-.009*i)*s
            y = -.075-.021*(i%2)-.106*(i in (1,5))
            dragon.tube([(x,.061,z),(x+.021,-.019,z),(x-.049,y,z*.89)],
                        [.055,.044,.002],STEEL,7,True)
    for i in range(4):
        x = .254 - .242*i
        dragon.tube([(x,.38,0),(x-.241,.65,0),(x-.39,.85-.035*i,0)], [.164,.102,.005],
                    GOLD if i%2 else LACQUER, 6)
    dragon.save("dragon")

    jaw = Model()
    jaw.loft([(-.176,-.061,0,.044,.136),(.094,-.168,0,.138,.26),
              (.46,-.174,0,.103,.204),(.68,-.145,0,.097,.204),
              (.849,-.103,0,.082,.176),(.931,-.046,0,.041,.106)], INK,0)
    jaw.tube([(.053,-.106,0),(.363,-.058,0),(.676,-.068,0),(.748,-.092,0)],
             [.145,.118,.089,.02],GLOW,10)
    for s in [-1,1]:
        jaw.tube([(.002,-.112,.209*s),(.279,-.192,.246*s),(.608,-.165,.206*s),
                  (.839,-.114,.165*s),(.94,-.029,.119*s)],
                 [.073,.083,.063,.047,.013],GOLD,9,True)
        for i in range(5):
            x = .295 + i*.118
            jaw.tube([(x,-.102,.166*s),(x+.035,-.04,.169*s),(x-.018,.028+.091*(i==4),.151*s)],
                     [.061,.041,.002],STEEL,6)
            jaw.tube([(x,-.201,.138*s),(x-.029,-.276,.168*s),(x-.133,-.328,.194*s)],
                     [.072,.041,.001],LACQUER,7)
    jaw.tube([(.795,-.154,0),(.551,-.378,0),(.227,-.527,0)], [.118,.059,.001],GOLD,8)
    jaw.save("jaw")

    skull = Model()
    skull.orb(0,.173,-.09,.609,.634,.494,STEEL,12,7)
    skull.plate([(-.576,.29),(.576,.29),(.472,-.281),(.238,-.454),(-.238,-.454),(-.472,-.281)],
                .203,.431,STEEL,GOLD,.21)
    for s in [-1,1]:
        skull.tube([(.404*s,.42,-.08),(.72*s,.59,0),(.841*s,.897,.143),(.676*s,1.12,.209)],
                   [.185,.144,.069,.001],INK)
        skull.plate([(.06*s,.117),(.53*s,.253),(.404*s,-.09),(.185*s,-.14)],.424,.068,INK)
        skull.plate([(.115*s,.062),(.427*s,.182),(.299*s,-.058),(.178*s,-.057)],.469,.037,GLOW)
        skull.plate([(.055*s,.193),(.602*s,.477),(.543*s,.187),(.161*s,.085)],.413,.184,GOLD,STEEL)
        skull.tube([(.275*s,-.224,.321),(.323*s,-.559,.335),(.23*s,-.761,.359)],
                   [.09,.061,.004],STEEL,7)
        for i in (0,1):
            skull.box((.049+i*.102)*s,-.448,.322,.094,.21-.028*i,.177,STEEL,INK)
    skull.plate([(0,-.082),(-.089,-.315),(.089,-.315)],.433,.036,INK)
    crystal(skull,0,.514,.292,.093,.153)
    skull.save("skull")

    # Three rows of tapered vanes, swept back at the tips in Z.
    wing = Model()
    for row, (count, reach, height) in enumerate([(9,1.79,.49),(7,1.32,.33),(6,.926,.221)]):
        for i in range(count):
            feather = Model()
            tip = reach*(1-i/(count*2.12))
            w = .173-row*.023
            feather.plate([(0,0),(.47*tip,w*.86),(tip*.78,height*.48),(tip,height),(.822*tip,.05),
                           (.56*tip,-w*.82),(.19*tip,-w*.64)],0,.113,STEEL if row!=1 else GOLD,WHITE,.146)
            feather.tube([(.04,0,.057),(.57*tip,0,.059),(tip*.898,height*.53,.046)],
                         [.018,.014,.002],GLOW if row!=1 else INK,4)
            sweep = transform(0,.058*row,.103*row,.419-i*.145) @ Matrix.Rotation(.09*i-.224,4,'Y')
            wing.add(feather, sweep)
    wing.ring(.132,.104,.202,.155,.045,GOLD,14)
    crystal(wing,.132,.104,.26,.11,.16)
    wing.save("wing")


def artifacts():
    tick = Model()
    tick.box(0,.845,0,.111,.273,.194,GOLD,STEEL)
    gear = radial(tick, 18)
    gear.ring(0,0,0,.734,.138,INK,36,8)
    gear.ring(0,0,.089,.768,.028,GLOW,36)
    gear.ring(0,0,0,.531,.039,STEEL)
    spoke = Model()
    spoke.box(0,.364,0,.176,.654,.088,GOLD,INK)
    gear.add(radial(spoke,6),Matrix.Identity(4))
    gear.ring(0,0,0,.197,.079,GOLD,18,7)
    gear.save("gear")

    tick = Model()
    tick.plate([(0,.948),(-.036,.829),(0,.732),(.036,.829)],0,.068,WHITE,GOLD)
    clock = radial(tick, 12)
    clock.ring(0,0,0,.979,.052,GOLD,48)
    clock.ring(0,0,0,.706,.021,GLOW,48)
    clock.ring(0,0,0,.639,.012,STEEL,40)
    clock.save("dial")
    hand = Model()
    hand.plate([(-.058,-.222),(-.029,.529),(-.078,.523),(0,.868),(.078,.523),(.029,.529),(.058,-.222)],
               0,.063,GOLD,WHITE,.093)
    hand.orb(0,0,.02,.111,.111,.117,GLOW)
    hand.save("hand")

    rifle = Model()
    rifle.tube([(-.65,0,0),(0,0,0),(.06,0,0),(.698,0,0),(1.11,0,0)],
               [.092,.092,.158,.152,.003],GOLD,12)
    for x in (.003,.4,.529):
        rifle.tube([(x,0,0),(x+.056,0,0)],.171,INK)
    rifle.tube([(.575,0,0),(.655,0,0)],.163,GLOW,12)
    rifle.save("slug")

    sight = Model()
    sight.box(0,.82,0,.064,.511,.103,INK,GOLD)
    sight.box(0,.75,.056,.028,.35,.015,WHITE)
    sight.plate([(0,.198),(-.062,.552),(.062,.552)],0,.06,GLOW,WHITE)
    scope = radial(sight,4)
    scope.ring(0,0,0,.809,.046,LACQUER,44)
    scope.ring(0,0,.034,.802,.017,WHITE,44)
    scope.ring(0,0,0,.256,.026,GLOW,24)
    scope.save("sight")

    cog = Model()
    cog.plate([(-.108,.674),(.108,.674),(.061,.856),(0,1.043),(-.061,.856)],0,.138,GOLD,INK)
    cog.plate([(-.046,.691),(.046,.691),(0,.918)],.068,.05,GLOW)
    seal = radial(cog,8)
    seal.ring(0,0,0,.672,.034,GLOW)
    seal.ring(0,0,0,.6,.021,WHITE)
    for i in range(2):
        pts = [(.572*cos(a),.572*sin(a),0) for a in [i*pi+j*tau/3 for j in range(3)]]
        seal.tube(pts,.019,GLOW,4,loop=True)
    seal.ring(0,0,0,.234,.035,GOLD,16)
    seal.save("seal")

    shield = Model()
    shield.plate([(0,-1),(-.513,-.47),(-.677,.24),(-.61,.732),(0,.887),(.61,.732),(.677,.24),(.513,-.47)],
                 0,.29,INK,GOLD,.172)
    shield.plate([(0,-.762),(-.416,-.316),(-.483,.556),(0,.676),(.483,.556),(.416,-.316)],
                 .142,.236,LACQUER,STEEL,.148)
    shield.plate([(0,-.62),(-.143,-.076),(-.369,.379),(-.13,.209),(0,.579),(.13,.209),(.369,.379),(.143,-.076)],
                 .26,.123,GOLD,WHITE)
    crystal(shield,0,.081,.336,.12,.206)
    shield.save("shield")

    bomb = Model()
    bomb.orb(0,0,0,.639,.553,.543,INK,14,8)
    bomb.ring(0,0,0,.562,.094,STEEL,24)
    bomb.ring(0,0,.325,.398,.088,GOLD,20)
    bomb.orb(0,0,.498,.251,.251,.125,GLOW,10,5)
    bomb.tube([(0,.477,0),(0,.716,0)],.149,GOLD)
    bomb.tube([(0,.714,0),(.09,.839,0),(.298,.799,.052),(.38,.882,.086)],.033,LEATHER,5)
    crystal(bomb,.385,.89,.085,.072,.122,WHITE)
    for s in [-1,1]:
        bomb.tube([(.304*s,-.248,0),(.699*s,-.314,.07),(.774*s,-.626,.149)],
                  [.123,.088,.046],STEEL)
    bomb.save("mine")

    charm = Model()
    charm.ring(0,0,0,.758,.16,GOLD,20,6)
    charm.ring(0,0,.148,.727,.042,GLOW,20)
    charm.tube([(0,0,-.129),(0,0,.118)],.689,GOLD,20)
    charm.plate([(0,.616),(.41,0),(0,-.616),(-.41,0)],.109,.135,LACQUER,GLOW)
    charm.save("coin")
    chain = Model()
    chain.tube([(.257,.39,0),(0,.571,0),(-.256,.39,0),(-.256,-.39,0),
                (0,-.571,0),(.257,-.39,0)],.09,GOLD,6,loop=True)
    chain.save("chain")


def elements():
    for key, slot, smooth in [("orb",GLOW,True), ("shell",GLASS,True), ("stone",INK,False),
                              ("plume",GLOW,True),
                              ("flare",WHITE,False), ("ruby",LACQUER,False)]:
        m = Model()
        if smooth:
            m.orb(0,0,0,1,1,1,slot,24,14,True)
        else:
            m.orb(0,0,0,1,1,1,slot,6 if key == "stone" else 5,4 if key == "stone" else 3)
        m.save(key)

    for key, slot in [("ring",GLOW),("halo",WHITE),("band",GOLD)]:
        m = Model()
        m.ring(0,0,0,1,.021 if key == "halo" else .045,slot,48,7)
        m.save(key)

    shard = Model()
    shard.tube([(0,-1,0),(.033,-.392,0),(0,.069,.044),(-.125,1,.015)],
               [.002,.324,.321,.003],LACQUER,5)
    shard.tube([(.274,-.38,.015),(.262,.052,.03),(-.125,.98,0)],[.048,.038,.002],WHITE,4)
    shard.save("crystal")
    for key, slot in [("ray",WHITE),("lance",GLOW),("bolt",GLOW),("vine",LACQUER)]:
        m = Model()
        if key == "bolt":
            path = [(i/20-.5, .053*sin(i*2.49)+.029*cos(i*1.61), .051*sin(i*8.55)) for i in range(21)]
            path[0],path[-1]=(-.5,0,0),(.5,0,0)
            m.tube(path,[.011+.005*sin(17*i) for i in range(21)],slot,5)
            for i in [3, 8, 16]:
                x, y, z = path[i]
                m.tube([path[i],(x+.05,y*2+.06,.066),(x+.098,y,.03),(x+.126,.177*(1 if i!=8 else -1),.06)],
                       [.012,.009,.006,.001],WHITE,4)
        elif key == "vine":
            m.tube([(i/32-.5,.087*cos(i*.59),.087*sin(i*.59)) for i in range(33)],.018,slot,5)
        else:
            m.tube([(-.5,0,0),(-.44,0,0),(.42,0,0),(.5,0,0)],[.001,.5,.5,.001],slot,8,True)
        m.save(key)

    # A tapering curved blade with a real cross-section, bright leading edge
    # and shaded inner bevel. It has a pitch in depth like a corkscrew.
    arc = Model()
    for i in range(31):
        t = i/30
        a = (t-.5)*pi*1.268
        width = .004+.255*(sin(pi*t)**.67)*(.41+t)
        cross = [arc.vertex((r*cos(a),r*sin(a),.34*(t-.5)+z)) for r,z in
                 [(1,0),(1-width*.18,width*.32),(1-width,0),(1-width*.18,-width*.32)]]
        if i:
            for j in range(4):
                arc.face([previous[j-1],previous[j],cross[j],cross[j-1]], WHITE if j in (0,1) else GLOW,True)
        else:
            arc.face(cross, GLOW)
        previous = cross
    arc.face(cross[::-1],GLOW)
    arc.save("crescent")

    fire = Model()
    fire.tube([(0,-.76,0),(-.061,-.443,.06),(.015,-.11,.091),(.133,.271,.06),(.124,.552,0),(-.031,1,.17)],
              [.031,.316,.311,.237,.132,.002],GLOW,8,True)
    fire.tube([(.141,-.543,.192),(.18,-.166,.251),(.318,.31,.156)], [.092,.151,.002],WHITE,6)
    fire.save("flame")


def build_models():
    for name, colour in SWATCHES.items():
        mat = bpy.data.materials.new(name)
        mat.diffuse_color = [pow(b/255,2.2) for b in bytes.fromhex(colour)]+[1]
        mat.metallic = .72
        mat.roughness = .31
    for create in [blades, gauntlet, beasts, artifacts, elements, equipment_models]:
        create()


def equipment_models():
    boot = Model()
    boot.plate([(-.611,.882),(.113,.794),(.186,-.06),(.514,-.291),(.821,-.366),
                (.871,-.633),(-.525,-.656),(-.581,-.442),(-.427,.029)],0,.648,LACQUER,STEEL,.194)
    boot.box(.12,-.668,0,1.51,.183,.638,INK,GOLD)
    boot.box(-.248,.787,0,.913,.172,.777,GOLD)
    for i in range(3):
        boot.box(-.167+i*.041,.522-i*.226,.345,.752,.122,.102,LEATHER,GOLD)
    crystal(boot,-.162,.281,.379,.129,.258)
    boot.plate([(.192,-.132),(.906,-.347),(.911,-.57),(.306,-.594)],0,.689,STEEL,GOLD)
    boot.save("boot")

    cuirass = Model()
    cuirass.plate([(-.68,.667),(-.32,.797),(0,.46),(.32,.797),(.68,.667),(.522,-.702),
                   (0,-.923),(-.522,-.702)],0,.54,INK,GOLD,.14)
    for s in (-1,1):
        cuirass.plate([(.036*s,.421),(.43*s,.66),(.589*s,.34),(.377*s,-.041),(.031*s,-.173)],
                      .32,.287,LACQUER,STEEL,.23)
        cuirass.plate([(.452*s,.393),(.505*s,.863),(.841*s,.735),(1.046*s,.278),(.774*s,.098)],
                      .059,.69,STEEL,GOLD,.21)
    for i in range(3):
        y=-.124-i*.205
        cuirass.plate([(-.51,y),(0,y-.175),(.51,y),(.444,y-.166),(0,y-.324),(-.444,y-.166)],
                      .251,.174,STEEL,GOLD)
    crystal(cuirass,0,.222,.464,.114,.232)
    cuirass.save("armour")

    staff = Model()
    staff.tube([(0,-1.04,0),(0,.328,0)], [.037,.108],LEATHER)
    staff.tube([(0,.137,0),(0,.403,0)], [.137,.089],GOLD)
    for s in (-1,1):
        staff.tube([(0,.307,0),(.264*s,.537,0),(.307*s,.846,0),(.194*s,1.117,0)],
                   [.138,.088,.046,.004],GOLD,6)
    crystal(staff,0,.73,0,.206,.418)
    staff.ring(0,.692,0,.381,.033,STEEL,18)
    staff.save("staff")

    pipe = Model()
    pipe.tube([(-.951,.187,0),(-.633,.086,0),(-.48,-.249,.01),(-.047,-.415,.018),(.338,-.331,0)],
              [.086,.084,.102,.131,.167],GOLD,8)
    pipe.tube([(.407,-.547,0),(.397,-.328,0),(.403,.275,0)],[.195,.302,.395],LACQUER,10)
    pipe.ring(.403,.28,0,.366,.081,GOLD,16,6,pi/2)
    pipe.tube([(.401,.221,0),(.401,.32,0)],.321,GLOW,12)
    pipe.save("pipe")

    petal = Model()
    petal.plate([(-.104,.12),(-.211,.537),(0,.965),(.198,.618),(.121,.251),(0,.089)],
                0,.144,LACQUER,GLOW,.213)
    petal.tube([(0,.19,.065),(0,.64,.076)],[.044,.003],WHITE,4)
    blossom = radial(petal,8)
    for i in range(5):
        blossom.add(petal,transform(0,0,.094,i*tau/5,.739) @ Matrix.Rotation(.55,4,'X'))
    blossom.orb(0,0,.203,.228,.228,.169,GOLD)
    blossom.save("orchid")

