"""Keyed performances in screen-facing Blender space.

a and t are local to the caster and recipient. w crosses the stage. b spans
the stage and stretches to bridge both anchors on wider layouts. Angles here
are in degrees. Frame zero is the exact gameplay contact.
"""

from math import cos, radians, sin, tau

FIRE = ("ff4c12","ffcb3c")
BLOOD = ("e71040","ff7438")
ICE = ("22cfff","487aff")
STORM = ("236bff","72fcff")
SUN = ("ffbb28","fff2ab")
VOID = ("6e27ff","ff45e1")
DREAM = ("fd36ee","5be6ff")
JADE = ("00e6a3","9fff4e")
VENOM = ("8bf030","05d889")
OCEAN = ("0b94ff","33ffcd")
STEEL = ("7fbded","ffbc49")


def k(t, x=0, y=0, z=0, s=1, rx=0, ry=0, rz=0, a=1):
    return (t, x,y,z, *(s if isinstance(s,tuple) else (s,s,s)), radians(rx),radians(ry),radians(rz),a)


def ring(r, side, t=0, size=1, tilt=58, accent=0, y=0, z=-.12, model="ring", duration=25, x=0):
    r.part(model,side,k(t,x,y,z,.03,tilt,a=.9),k(t+duration//3,x,y,z+.06,size*.73,tilt,0,14,.85),
           k(t+duration,x,y,z+.13,size,tilt,0,35,0),accent=accent)


def cut(r, side, t, angle, size=1, tilt=48, accent=0, x=0, y=0, duration=18):
    r.part("crescent",side,
           k(t-12,x-.15,y,-.47,size*.34,tilt,-31,angle-170,0),
           k(t-5,x,y,.01,size*.82,tilt,9,angle-107,.94),
           k(t,x,y,.161,size,tilt,15,angle),
           k(t+6,x,y,.26,size*1.07,tilt,18,angle+77,.82),
           k(t+duration,x,y,.44,size*1.086,tilt,31,angle+152,0),accent=accent)


def summon(r, model, side, size=.6, angle=0, accent=0, t=0, x=0, y=0, yaw=-23):
    r.part(model,side,k(t-33,x,y-.28,-.55,size*.19,18,yaw-139,angle-45,0),
           k(t-13,x,y-.07,-.135,size*.71,7,yaw-47,angle-9,.96),
           k(t,x,y,.19,size,-8,yaw,angle),k(t+12,x,y+.04,.23,size*.94,-10,yaw+15,angle+3),
           k(t+38,x,y+.17,.38,size*.64,-18,yaw+46,angle+8,0),accent=accent)


def bridge(r, model="lance", t=0, width=.065, slope=-4, duration=19, accent=0):
    def beam(f, l, w, opacity):
        # Start at the caster, then pull the tail cleanly off the stage.
        x = (l/2-1) * (1 if f < 0 else -1)
        return k(t+f,x,x*sin(radians(slope)),.12,(l,w,w),f*4,0,slope,opacity)
    r.part(model,"b",beam(-15,.02,width*.15,0),beam(-7,.582,width*.42,.92),
           beam(0,2.12,width,1),beam(duration//2,2.12,width*.85,.9),
           beam(duration,.128,width*.07,0),accent=accent)


def spiral(r, side, size, speed, t=0, tilt=62, accent=0, count=3):
    for i in range(count):
        a = 360*i/count
        y = (i-(count-1)/2)*.152
        r.part("crescent",side,*[
            k(t+f,0,y,.04,s*size,tilt,13*sin(i),a+f*speed,opacity)
            for f,s,opacity in [(-34,.32,0),(-16,.77,.8),(0,1,1),(13,.96,.89),(36,.49,0)]
        ],accent=(accent+i)%2)


def plume(r, anchor, radius, t=0, x=0, y=0, z=-.2, accent=0, lift=.2, strength=.95):
    """Billowing volume behind the contact. Keep silhouettes in front readable."""
    r.part("plume",anchor,
           k(t-7,x,y,z-.22,.032,0,0,0,0),
           k(t,x,y,z,(radius*.46,radius*.41,radius*.55),3,3,15,strength),
           k(t+9,x,y+lift*.17,z,(radius*.96,radius*.91,radius),17,22,32,strength*.84),
           k(t+22,x,y+lift*.57,z+.07,(radius*1.13,radius,radius*1.08),33,37,54,strength*.47),
           k(t+36,x,y+lift,z+.09,(radius*1.31,radius*1.194,radius),38,56,76,0),accent=accent)


def swordplay(r):
    r.take("omnislash",("ff2244","ffbd31"),force=1.95)
    # A draw, three crossing leaps, then a much larger finishing return.
    r.part("katana","w",k(-50,-.97,-.19,-.12,.42,15,55,-125,0),
           k(-41,-1,.03,.155,.531,-16,24,-107),k(-31,-.96,.111,.33,.618,-17,-15,-72),
           k(-22,.98,-.035,.368,.862,37,-21,-123),k(-19,1.36,-.131,.14,.7,43,-28,-149,0))
    for i,(t,angle) in enumerate([(-22,-16),(-14,53),(-7,-56),(0,21),(8,-33),(14,64)]):
        c,s = cos(radians(angle)),sin(radians(angle))
        cut(r,"t",t,angle*2,.78 if i!=3 else .973,31 if i%2 else -37,i%2,duration=13)
        r.part("ray","t",k(t-5,-.98*c,-.98*s,-.52,(.37,.014,.014),0,-22,angle,0),
               k(t,-.09*c,-.09*s,.164,(2.09,.063,.051),0,-17,angle),
               k(t+9,.21*c,.21*s,.251,(2.38,.009,.009),0,1,angle,.61),
               k(t+15,.335*c,.335*s,.3,(2.41,.003,.003),0,1,angle,0),accent=i%2)
        if i in (1,2,4,5):
            r.part("katana","t",k(t-6,-.876*c,-.85*s,-.41,.43,26,45,angle-47,0),
                   k(t,0,0,.211,.68,-10,-15,angle-88),k(t+8,.79*c,.82*s,.78,.96,16,-39,angle-126,0))
        r.burst("t","sparks",13,t,.631,i%2)
    r.part("katana","w",k(-9,1.63,-.372,.695,.41,33,33,19,0),
           k(0,1,.12,.44,.853,-26,-16,46),k(9,-.55,.113,1.42,.937,-22,41,105),
           k(23,-1,-.01,.46,.568,-36,67,148),k(44,-1,-.19,-.24,.416,-21,94,169,0))
    bridge(r,"lance",0,.088,2,14,1)
    ring(r,"t",11,1.08,-25,1)
    for i in range(3):
        plume(r,"t",.524+i*.063,-17+13*i,accent=i%2,lift=-.15,strength=.85)
    r.burst("t","shards",24,12,.79)

    r.take("walrus_punch",ICE,force=2)
    # Knuckles break the ice from below, turn through the shoulder and
    # follow through toward the lens. The wrist and wake stay below them.
    r.part("fist","w",k(-48,-.96,-.17,-.74,.097,61,-58,-49,0),
           k(-29,-.86,-.257,-.16,.424,38,-32,-35),
           k(-16,-.389,-.42,.045,.53,14,-14,-52),
           k(-7,.565,-.45,.189,.681,21,27,-43),
           k(0,.951,-.104,.419,.702,19,-24,-19),
           k(5,1,.104,.697,.798,12,-33,-7),
           k(13,1.02,.334,.762,.814,-12,-42,4),
           k(24,1.026,.51,.73,.791,-16,-48,7,.84),
           k(41,1.069,1.64,.251,.683,-34,-61,16,0))
    for sign in (-1,1):
        plume(r,"t",.588,-3,.393*sign,-.351,-.123,1,.762,.772)
    for i in range(3):
        ring(r,"t",-3+5*i,1.052-i*.126,74,i%2,-.405+.303*i,duration=25)
    for i in range(9):
        a = i*tau/9
        x,z = cos(a),sin(a)
        h = .379+.166*sin(i*5.19)
        r.part("crystal","t",k(-15,.25*x,-.65,.27*z,.018,0,0,-28*x,0),
               k(-3,.474*x,-.504,.44*z,(.275,h,.24),18*z,32,-22*x,.94),
               k(4,.71*x,-.21,.634*z,(.281,h*1.2,.32),31*z,58,-41*x),
               k(31,1.13*x,.98,.922*z,.061,140*z,170,-155*x,0),accent=i%2)
    r.burst("a","motes",22,-47,.58)
    r.burst("t","ice",41,-3,1.05)
    r.burst("t","lift",48,1,1.41,1)
    r.burst("t","sparks",19,2,1.15)

    for name,model,palette,force,angle in [
        ("culling_blade","axe",BLOOD,1.91,-21),("double_edge","greatsword",FIRE,1.14,-38),
        ("boss_slam","hammer",SUN,1.29,27),("blunt","hammer",STEEL,.76,-14)
    ]:
        r.take(name,palette,force=force)
        size = .454*force
        r.part(model,"w",k(-49,-.976,-.029,-.71,size*.53,3,-100,57,0),
               k(-31,-.82,.087,.247,size*.719,21,-42,6),
               k(-19,-.16,.338,.451,size*.789,-16,-21,angle),
               k(-9,.597,.402,.483,size*.91,-21,25,angle-35),
               k(0,.915,.052,.267,size,13,-7,angle-89),
               k(6,.948,-.066,.113,size*.982,16,-10,angle-101),
               k(18,.945,-.106,.031,size*.926,28,-21,angle-105),
               k(37,1.14,-.338,-.46,size*.633,49,-46,angle-98,0))
        cut(r,"t",0,-47,size*1.12,-24)
        ring(r,"t",0,size*1.445,73,1,-.29)
        r.burst("t","rocks",23,0,size*1.242)
        r.burst("t","sparks",28,0,force*.78,1)
        if name=="culling_blade":
            r.part("skull","t",k(-46,0,0,-.91,.047,21,-190,-35,0),
                   k(-26,0,0,-.12,.498,12,-15,9,.9),k(-9,0,0,-.22,.651,-8,-18,-11),
                   k(3,0,-.15,-.91,.09,90,-55,1,0))
            plume(r,"t",.827,3,y=-.219,strength=1)
            r.burst("t","shards",22,0,1.47)
            ring(r,"t",2,1.45,21)
        if name=="double_edge":
            cut(r,"a",6,144,.523,34,1)
            r.burst("a","sparks",12,8,.42)



def choreography(r):
    swordplay(r)
    weapons(r)
    heavens(r)
    apparitions(r)
    magic(r)
    clockwork(r)
    traps(r)
    reactions(r)
    followups(r)



def weapons(r):
    for move, model, palette, scale, angle in [
        ("blade","katana",SUN,.466,-55),("empower","greatsword",FIRE,.654,-33),
        ("coup","scythe",STORM,.792,-121),("jinada","katana",SUN,.454,64),
        ("blink_strike","katana",VOID,.564,107)
    ]:
        r.take(move,palette,force=scale*1.98)
        behind = move == "blink_strike"
        if behind:
            for side,t,x in [("a",-39,0),("t",-17,.53)]:
                ring(r,side,t,.53,14,1,.083,-.27,"seal",22,x)
                r.burst(side,"pull",19,t-8,.67,0,x)
        start = 1.55 if behind else -1
        r.part(model,"w",
               k(-37,start,-.18,-.41,scale*.56,-33,-52,angle+138,0 if behind else .36),
               k(-17,start,.069,-.026,scale*.94,-20,-36,angle+97),
               k(-6,(1+start)*.5,.113,.486,scale,6,17,angle+37),
               k(0,.913,-.031,.313,scale,34,6,angle),
               k(12,1.14,-.13,.244,scale,9,-36,angle-71,.82),
               k(27,1.12,-.14,-.375,scale*.55,-32,-76,angle-118,0))
        cut(r,"t",0,angle,scale*1.31,-36 if behind else 46)
        r.burst("t","sparks",19,0,scale*1.37)
        if move == "empower":
            summon(r,"flame","a",.388,t=4)
            spiral(r,"a",.492,8,6)
        if move == "coup":
            for i in [-1,1]:
                r.part("shield","t",k(-32,0,0,-.4,.25,0,84*i,0,0),
                       k(-6,0,0,-.15,.508,0,42*i,9*i,.78),
                       k(3,.19*i,0,-.05,.38,0,68*i,25*i),
                       k(24,1.1*i,.41,.452,.21,70,158*i,125*i,0))
                cut(r,"t",i*4,90+i*103,.82,-41,1)
            r.burst("t","shards",33,0,1)
        if move == "jinada":
            for j in range(5):
                x = (j-2)*.21
                r.part("coin","t",k(-4,0,0,-.12,.016,0,0,0,0),
                       k(8,x*.773,.273,.095,.096,26,j*85,j*46),
                       k(19,x,.51+.091*sin(j),.16,.087,16,168+j*33,j*18),
                       k(41,x*1.22,-.02,.347,.063,56,435+j*31,j*24,0))

    for name, model, tint, tilt, size in [
        ("blade_fury","katana",FIRE,67,.88),
        ("counter_helix","axe",BLOOD,-51,.693)
    ]:
        r.take(name,tint,force=1.14)
        # The weapon actually orbits the caster with a changing radius.
        for i in range(2):
            keys=[]
            for f in range(-45,46,5):
                orbit = radians((f+45)*10 + i*180)
                x = -.9 + (1-abs(f)/65)*1.427
                keys.append(k(f,x+.59*cos(orbit),.175*sin(orbit),.603*sin(orbit),
                              size*(.44-abs(f)*.003),tilt,-f*9-i*180,-90,min(1,(45-abs(f))/9)))
            r.part(model,"w",*keys)
        for i in range(4):
            r.part("crescent","w",*[
                k(f,-.99+(1-abs(f)/60)*1.463,.158*i-.2,.012,
                  size*(1.13-abs(f)*.013),tilt,10*sin(.12*f)+i*4,10*f+90*i,min(1,(45-abs(f))/11))
                for f in [-45,-28,-13,0,13,28,45]],accent=i%2)
        r.burst("t","sparks",31,-4,.79)

    r.take("shuriken_toss",STEEL)
    r.part("shuriken","w",k(-47,-1,-.04,-.21,.1,55,0,0,0),
           k(-32,-1,.046,0,.328,22,-38,-116),
           k(-14,-.31,.16,.635,.476,11,-25,-433),
           k(0,1,0,.039,.426,-12,21,-708),
           k(7,1.037,-.011,.093,.424,21,12,-764),
           k(30,.41,.54,.651,.29,74,-38,-1124,0))
    cut(r,"t",1,-15,.578,34)
    r.burst("t","sparks",24,1,.67,1)

    r.take("fury_swipes",BLOOD)
    for i in range(3):
        x = .149*(i-1)
        cut(r,"t",i*3-4,145,.589,51,0,x=x)
        r.part("ray","t",k(-11,x-.13,.38,-.14,(.04,.02,.026),0,0,59,0),
               k(i*3,x,0,.036,(1.04,.048,.051),0,-16,61),
               k(29,x+.061,-.113,.148,(1.06,.006,.005),0,-18,64,0))
    r.burst("t","sparks",16,1,.61)

    r.take("gods_strength",("ff3308","ffbe17"),"a",1.88)
    r.part("greatsword","a",k(-47,0,-.61,-.58,.11,6,-116,-83,0),k(-27,0,-.086,-.3,.58,17,-56,-31),
           k(-11,0,-.111,-.03,.67,10,13,-15),k(0,0,.088,.227,.748,-6,-9,-4),
           k(23,0,.056,.189,.72,-12,-22,-7),k(48,0,.309,-.37,.44,-24,-81,6,0))
    for i in range(6):
        s = 1 if i%2 else -1
        x = s*(.16+.16*(i//2))
        r.part("flame","a",k(-24+i,x*.5,-.662,-.351,.024,a=0),
               k(-5+i,x,-.229,-.18,(.365,.32,.421),0,25*i,-s*24),
               k(8+i,x*1.13,.02,-.179,(.44,.81-.135*(i//2),.43),0,i*61,-s*19),
               k(37,x*1.17,.451,-.31,.084,0,132,-s*14,0),accent=i%2)
    spiral(r,"a",.914,9,1,72)
    plume(r,"a",.832,-14,y=-.21,lift=.592)
    r.burst("a","embers",38,-14,.92,1)
    r.burst("a","lift",39,-3,1)
    ring(r,"a",0,1.24,74,1,-.5)

    for name in ["assassinate","assassinate_charge","shot"]:
        big = name!="shot"
        r.take(name, BLOOD if big else FIRE,force=1.78 if big else .68)
        if big:
            r.part("sight","t",k(-50,0,0,-.2,1.21,0,45,-66,0),k(-32,0,0,-.13,.667,0,-12,-32),
                   k(-17,0,0,-.092,.546,0,8,4),k(0,0,0,-.061,.446,0,0,0),
                   k(28,0,0,.348,.712,0,-23,37,0))
            bridge(r,"lance",-13,.014,0,24)
            if name.endswith("_charge"):
                r.burst("t","pull",25,-28,.62)
                continue
        s = .481 if big else .212
        r.part("slug","w",k(-36,-1,0,-.12,s*.22,-36,-51,14,0),
               k(-19,-.96,.038,.031,s*.54,12,-38,6),
               k(-7,-.193,.076,.78,s,129,1,-4),k(0,.9,0,.02,s*.58,229,24,-3),
               k(9,1.73,-.1,-.56,s*.41,339,44,-6,0))
        bridge(r,"ray",0,s*.112,-1,7,1)
        r.burst("t","sparks",33 if big else 11,0,1 if big else .41,1)
        if big:
            for i in range(5):
                ring(r,"a",-14+4*i,.34+.029*i,12,i%2,0,.03,"halo",15,i*.44)
            r.burst("t","shards",32,0,1.17)
            ring(r,"t",-1,1.22,32,0)


def heavens(r):
    r.take("laguna_blade",("ff4719","ffce61"),force=2.16)
    # A wheel of fire gathers between the palms. A lattice of branching
    # electricity overshoots the main discharge and burns away in two beats.
    r.part("orb","a",k(-49,-.04,0,.075,.031,a=0),k(-29,.013,.029,.078,.238),
           k(-13,.071,.051,.146,.31),k(-5,.193,.047,.171,.095),k(4,.397,.032,.17,.03,a=0))
    spiral(r,"a",.575,-9,-12,18)
    r.burst("a","pull",47,-48,.927)
    for i in range(5):
        t = (i%3)*4-3
        r.part("bolt","b",k(t-19,-.95,.034,-.084,(.03,.02,.02),0,0,0,0),
               k(t-9,-.56,.074,-.021,(.86,.38,.6),i*41,0,-4),
               k(t,.004,.013,.052,(2.21,1.51,1.414),i*66+40,0,4-i*2),
               k(t+6,0,-.009,.198,(2.23,2.03,2),i*75+182,0,-8+i*4,.77),
               k(t+18,0,0,.189,(2.22,1.434,1.64),i*75+312,0,-6+i*3,0),accent=i%2)
    plume(r,"a",.526,-22,x=.047,lift=0)
    plume(r,"t",.829,1,lift=.268)
    for i in range(5):
        a = i*tau/5
        plume(r,"t",.402,6+i,.432*cos(a),.383*sin(a),-.06,i%2,lift=.443)
    bridge(r,"lance",-1,.137,-1,17)
    bridge(r,"ray",0,.069,-1,13,1)
    for i in range(3):
        ring(r,"t",i*4-2,1.1+i*.12,30+27*i,i%2)
    r.burst("t","sparks",44,-2,1.41,1)
    r.burst("t","embers",32,4,.861)
    r.burst("t","lift",31,-3,1.021)

    r.take("lightning_bolt",STORM)
    for i, a in enumerate([-14,11,3]):
        r.part("bolt","t",k(-24,.131,1.13,-.13,(.2,.2,.4),21,0,83+a,0),
               k(-7+i,.12,.681,.045,(1.09,.617,.96),i*74,0,86+a),
               k(i*3,0,.311,.051,(1.846,1.48,1.15),165+i*131,0,90+a),
               k(14+i,.031,.341,.12,(1.793,.652,1.43),312+i*52,0,92+a,0),accent=i%2)
    ring(r,"t",1,.824,67,1,-.188)
    r.burst("t","sparks",31,1,.88)
    plume(r,"t",.538,0,y=-.042,strength=.683)
    r.burst("t","rocks",11,2,.42)

    for name in ["illuminate","illuminate_charge","magic"]:
        r.take(name,SUN if name!="magic" else VOID,"a" if name.endswith("_charge") else "t",1.21 if name!="magic" else .68)
        r.burst("a","pull",29,-46,.68,1)
        if name!="magic":
            summon(r,"seal","a",.527,t=-14,yaw=43)
        if name.endswith("_charge"):
            summon(r,"orb","a",.317,accent=1)
            spiral(r,"a",.521,7,1,36)
            continue
        big = name=="illuminate"
        for i in range(4 if big else 1):
            t = i*4-3
            size = (.42-i*.069) if big else .222
            r.part("orb","w",k(-41,-1,0,-.06,.01,a=0),
                   k(-23,-.976,0,.036,size*.726),k(t-10,-.41,0,.084,size),
                   k(t,1,.04,.044,size*.83),k(t+12,1.43,.03,.128,.03,a=0),accent=i%2)
            if big:
                r.part("crescent","w",k(t-22,-1,0,0,.14,0,73,0,0),
                       k(t-11,-.43,0,0,.513,39,62,8),k(t,.97,0,0,.838,6,48,-13),
                       k(t+14,1.63,0,.44,.927,33,46,-45,0),accent=i%2)
        bridge(r,"lance",3,.162 if big else .031,0,13)
        r.burst("t","sparks",29 if big else 11,0,.853 if big else .433)

    r.take("guardian_angel",SUN,"a",1.91)
    plume(r,"a",.91,-9,z=-.449,accent=1,lift=.473)
    for sign in [-1,1]:
        r.part("wing","a",k(-48,0,-.115,-.722,(.16*sign,.16,.16),14,sign*67,sign*49,0),
               k(-23,.067*sign,-.026,-.164,(.496*sign,.49,.49),22,sign*61,sign*44),
               k(-5,.093*sign,.094,-.086,(.618*sign,.618,.618),18,sign*33,sign*17),
               k(3,.101*sign,.124,-.161,(.636*sign,.676,.656),17,sign*16,sign*7),
               k(18,.087*sign,.136,-.198,(.584*sign,.663,.671),39,sign*3,sign*24),
               k(46,0,.299,-.339,(.289*sign,.299,.398),64,sign*64,sign*43,0))
    summon(r,"shield","a",.527,t=-1,y=-.04,yaw=5)
    for i in range(2):
        r.part("halo","a",k(-36,0,-.64,0,.267,68,0,0,0),
               k(-5,0,.54,.127,.396+i*.135,67,-3,6),k(20,0,.621,.113,.429+i*.115,78,6,-9),
               k(44,0,.802,.062,.677,88,19,8,0))
    summon(r,"shell","a",.887,t=2)
    ring(r,"a",0,1.153,76,1,-.493)
    r.burst("a","lift",43,-17,.955,1)
    r.burst("a","motes",31,4,.89)



def apparitions(r):
    for name in ("elder_dragon_form","elder_dragon_form_pulse"):
        first = name=="elder_dragon_form"
        r.take(name,("ff6611","ffcf45"),"a" if first else "t",1.87 if first else 1)
        # A pair of interlocking meshes rotate around the same hinge. The maw
        # opens before the breath starts, closes after the last plume.
        poses = [(-48,-.16,-.44,-.86,.18,50,-33,3,0),(-30,-.108,-.115,-.1,.524,-42,4,7,.996),
                 (-17,-.01,.023,.225,.695,-32,18,31,1),(-6,.084,.117,.369,.743,10,7,44,1),
                 (5,.12,.148,.478,.728,-25,-2,32,1),(18,.074,.11,.284,.633,-33,-7,25,1),
                 (29,.031,.004,.006,.538,-24,-13,4,.77),(47,-.14,-.223,-.537,.267,35,-33,0,0)]
        for model in ["dragon","jaw"]:
            r.part(model,"a",*[k(f,x,y,z,s if first else s*.62,6,yaw,angle-(gape if model=="jaw" else 0),a)
                               for f,x,y,z,s,yaw,angle,gape,a in poses])
        if first:
            for sign in [-1,1]:
                r.part("wing","a",k(-43,0,-.15,-.66,(.104*sign,.104,.104),53,78,11,0),
                       k(-19,0,-.061,-.432,(.531*sign,.512,.505),41,45*sign,19*sign),
                       k(0,0,.183,-.219,(.599*sign,.697,.661),21,12*sign,9*sign),
                       k(29,-.066,.237,-.264,(.409*sign,.644,.583),49,56*sign,16*sign,0),accent=1)
            r.burst("a","embers",33,-24,.91)
        for i in range(8):
            t = i*3-6
            y = .177*sin(i*5.1)
            z = .243*cos(i*2.61)
            r.part("plume","w",k(t-15,-.383 if first else -.604,.075,.161,.05,4,i*64,-91,0),
                   k(t-11,-.152,.049,.161,(.121,.327,.117),14,17*i,-96),
                   k(t-7,.164,.056+y/3,.161+z,(.244,.616,.231),14,21*i,-96),
                   k(t+1,1,y-.02,.128+z,(.531,.898,.451),5,28*i,-96+14*sin(i)),
                   k(t+21,1.244,y+.41,.229+z,(.533,.617,.452),38,43*i,-23,0),accent=i%4==1)
            if i%2:
                r.part("flame","w",k(t-14,-.331,0,.077,.025,11,26,-87,0),
                       k(t-5,.31,.063+y*.24,.081+z*.63,(.169,.44,.158),0,19*i,-89,.87),
                       k(t+9,1.179,y+.11,.097+z,(.204,.41,.213),0,29*i,-71,0),accent=1)
        r.burst("t","embers",36,-4,.81,1)
        r.burst("t","sparks",29,5,.69)

    r.take("doom",("ff1a0a","ff9926"),force=1.98)
    summon(r,"skull","t",.711,angle=5,t=1,yaw=5)
    r.part("seal","t",k(-50,0,-.43,-.55,.062,91,66,176,0),k(-17,0,-.32,-.47,.638,64,14,80),
           k(-3,0,-.03,-.271,.854,23,-11,8),k(21,0,.04,-.239,.968,-10,-6,-82),
           k(49,0,.12,-.806,.407,-64,8,-165,0))
    for i in range(6):
        a = i*tau/6+.228
        # Burning chain links spiral in, then pull taut.
        for j in range(3):
            x, y = cos(a),sin(a)
            d = .713+.179*j
            r.part("chain","t",k(-32+j*5,1.68*x,1.68*y,-.841,.021,0,0,i*60,0),
                   k(-4+j*3,d*x,d*y,-.281,.218,j*77,j*35,i*60-78),
                   k(15,d*x,d*y,-.26+.061*j,.222,3,j*69,i*60-73),
                   k(34,1.442*x,1.442*y,.45,.297,8,117,i*60-66,0))
    ring(r,"t",-6,1.07,71,0,-.504)
    for i in range(5):
        plume(r,"t",.493,-20+i*7,(i-2)*.242,-.473,-.22,i%2,.883,.93)
    r.burst("t","embers",54,-19,1.141)
    r.burst("t","sparks",30,0,.921,1)
    r.burst("t","embers",33,7,1,1)

    r.take("bad_juju",("9438ff","20ffc7"),"a",1.72)
    r.part("seal","a",k(-47,0,0,-.651,.105,0,53,-127,0),
           k(-11,0,0,-.299,.607,0,15,2),k(14,0,0,-.19,.772,0,-22,134),
           k(43,0,0,-.163,.846,0,-14,196,0))
    for i in range(3):
        r.part("skull","a",*[k(t,rad*cos(a),elev+rad*sin(a)*.48,rad*sin(a)*.7,
                                  s,12,27*cos(a),-cos(a)*14,alpha)
                             for t,rad,elev,s,alpha in [(-46,.095,-.36,.011,0),(-27,.47,-.2,.199,1),
                               (-15,.573,.03,.294,1),(0,.52,.06,.356,1),(14,.54,.21,.312,1),
                               (31,.35,.268,.252,.91),(45,.04,.433,.074,0)]
                             for a in [i*tau/3 + t*.103]],accent=i%2)
    ring(r,"a",0,1.082,72,1,-.404)
    r.burst("a","lift",30,-13,.881,1)

    r.take("battle_trance",("fc1335","ffa621"),"a",1.74)
    for s in [-1,1]:
        r.part("axe","a",k(-49,s*.758,-.495,-.18,.297,11,68,s*91,0),
               k(-19,s*.442,-.016,.051,.443,-13,21,s*24),
               k(0,s*.07,.055,s*.156,.676,22,6,s*46),
               k(17,s*.093,.075,s*.166,.657,7,12,s*43),
               k(40,s*.614,.297,-.31,.42,33,95,s*165,0))
        cut(r,"a",s*5,s*78,.878,-38*s)
    r.burst("a","sparks",38,0,1.24,1)
    plume(r,"a",.925,-13,lift=.311)
    r.burst("a","embers",24,-21,.85)

    for name,palette,model in [("boss_ult",BLOOD,"skull"),("boss_spell_block",SUN,"shield"),
                               ("phase_shift",DREAM,"seal"),("mana_shield",OCEAN,"shield"),
                               ("borrowed_time",("128cb8","40ffc6"),"dial")]:
        big = name in ["borrowed_time","boss_ult"]
        r.take(name,palette,"a",1.7 if big else 1)
        summon(r,model,"a",.667 if big else .488,yaw=-18 if big else 21)
        summon(r,"shell","a",.888 if big else .658,yaw=18,accent=1)
        if name == "phase_shift":
            for i in [-1,1]:
                cut(r,"a",i*7,i*69,.682,38*i,i==1)
            r.burst("a","pull",31,-28,.84)
        elif name=="borrowed_time":
            for sign in [-1,1]:
                r.part("hand","a",k(-32,0,-.083,.186,.142,8,17,0,0),
                       k(-12,0,-.054,.214,.53,8,11,127*sign),k(2,0,0,.303,.621,8,0,229*sign),
                       k(31,0,.059,.301,.511,8,-15,329*sign,0))
            spiral(r,"a",.871,-9,1,66)
            r.burst("a","pull",31,-27,.916,1)
        elif name=="boss_ult":
            for i in range(7):
                x = .205*(i-3)
                r.part("crystal","a",k(-31,x,-.31,-.32,.12,a=0),k(0,x,.291,-.271,(.254,.42,.29),0,45,-43*x),
                       k(24,x,.615,-.286,.12,36,95,-93*x,0))
            r.burst("a","rocks",35,-3,.77)
        elif name=="mana_shield":
            bridge(r,"lance",width=.094,accent=1)
            r.burst("t","sparks",17,0,.592,1)
        else:
            r.burst("a","shards",24,1,.582)
        ring(r,"a",1,.925,65,0,-.17)


def stream(r, direction=1, strands=5, width=.089, arc=.31, accent=0):
    # Spiralling wisps transfer energy from one hero to the other. Each
    # strand goes all the way through, including the section behind the beam.
    for i in range(strands):
        t = -28+round(38*i/strands)
        r.part("flame","w",*[
            k(t+j*5,direction*(j/3-1),sin(a)*bend,cos(a)*bend,
              (width,2.85*width,width),36*sin(a),j*47,-direction*90+18*cos(a),min(1,j,6-j))
            for j in range(7) for a in [j*1.16+i*2.45] for bend in [arc*sin(j*tau/12)]],accent=accent)


def magic(r):
    for name, palette, effect, thick in [
        ("static_link",STORM,"bolt",1.266),("life_drain",VENOM,"vine",1.734),
        ("decay",JADE,"vine",.746),("rupture",BLOOD,"vine",1.279),
        ("sunder",("fc2759","31ffd8"),"vine",1.542)
    ]:
        big = name in ["life_drain","rupture","sunder"]
        r.take(name,palette,force=1.76 if big else 1.023)
        for i in range(3 if big else 2):
            r.part(effect,"b",k(-25,0,0,-.04,(.31,.27,.27),66*i,0,0,0),
                   k(-13,0,0,.11,(2.02,thick*.763,thick*.763),120*i+58,0,-4+i*2,.74),
                   k(0,0,0,.023,(2.018,thick,thick),120*i+189,0,0),
                   k(22,0,0,.035,(2.023,thick,thick),120*i+431,0,4-i*2),
                   k(42,0,0,.145,(.968,.311,.311),120*i+593,0,0,0),accent=i%2)
        bridge(r,"ray",2,.041 if big else .017,0,27)
        if name=="rupture":
            cut(r,"t",0,-77,.833,-18,1)
            stream(r,1,7,.094,.214)
            r.burst("t","shards",38,-5,1.123)
        else:
            stream(r,-1,9 if big else 4,.111 if big else .063,.29,1)
            r.burst("a","motes",26,-6,.68,1)
        if name=="sunder":
            stream(r,1,8,.116,.36)
            for i,s in enumerate([-1,1]):
                r.part("skull","w",k(-46,s,0,-.23,.102,a=0),k(-24,s,.132*s,.257,.373,16,-s*44,3),
                       k(0,0,.238*s,s*.415,.347,0,-s*59,18*s),k(22,-s,0,.213,.376,-9,-s*97,11*s),
                       k(41,-s,-.153,-.42,.097,7,-s*171,27*s,0),accent=i)
                ring(r,"t" if i==0 else "a",13,.896,27,i)
        elif name=="life_drain":
            summon(r,"skull","a",.506,11,1,t=3,yaw=44)
            spiral(r,"t",.69,-9,0,31)
            r.burst("t","pull",32,-17,.86)
        elif name=="decay":
            summon(r,"skull","t",.41,t=-5,yaw=-33)
            r.burst("t","motes",22,-8,.46)
        elif name=="static_link":
            for side in ["a","t"]:
                ring(r,side,-4,.452,65,1,-.07)

    for name, palette in [("mana_void",VOID),("pulse_nova",("9e38ff","47e8ff")),
                          ("mana_burn",("2275ff","e545fe")),("death_pulse",JADE)]:
        nova = name in ["pulse_nova","death_pulse"]
        big = name in ["mana_void","pulse_nova"]
        side = "a" if nova else "t"
        r.take(name,palette,side,1.896 if big else 1.042)
        plume(r,side,.82 if big else .47,t=-1,strength=.8)
        if nova:
            for i in range(3 if big else 2):
                t = 7*i
                r.part("ring",side,k(t-29,0,0,0,.085,45,15,9,0),
                       k(t-13,0,0,-.143,1,54,12,7),k(t,0,0,-.238,2.296,63,6,4,.882),
                       k(t+18,0,.06,-.52,3.29,69,-13,14,0),accent=i%2)
            summon(r,"orb",side,.351)
            if big:
                for i in range(7):
                    a = i*tau/7
                    x,y = .547*cos(a),.555*sin(a)
                    r.part("crystal","a",k(-40,0,0,-.19,.016,a=0),
                           k(-14,x,y,.027,(.189,.354,.24),24,32,i*360/7-90),
                           k(1,x*1.37,y*1.37,.052,(.258,.451,.361),8,144,i*360/7-90),
                           k(21,x*2.33,y*2.33,.333,.064,-48,272,i*360/7-90,0),accent=i%2)
                r.burst("a","sparks",41,-7,1.936,1)
                r.burst("t","shards",21,1,.884)
            else:
                stream(r,-1,4,.061,.659,1)
                r.burst("a","lift",23,1,.642)
        else:
            for i in range(3):
                r.part("band" if i==1 else "ring","t",
                       k(-42,0,0,0,.94,i*38,-60,i*19,0),
                       k(-26,0,0,-.079,.78,90+i*75,21,100+i*53),
                       k(-8,0,0,.094,.406,170+i*75,11,169+i*33),
                       k(0,0,0,.07,.036,192+i*82,16,231+i*33,.85),
                       k(7,0,0,-.043,.933 if big else .643,218+i*65,25,301+i*33,.779),
                       k(26,0,0,-.195,1.191,250+i*55,45,437+i*33,0),accent=i%2)
            r.part("stone" if big else "ruby","t",k(-45,0,0,-.213,.09,a=0),
                   k(-24,0,0,-.07,.416,35,33,63),k(-4,0,0,.161,.151,128,91,124),
                   k(1,0,0,.042,.034,176,111,144),
                   k(7,0,0,.024,.576 if big else .31,206,168,178),
                   k(31,0,0,-.38,.264,252,211,312,0))
            r.burst("t","pull",45,-40,.978)
            r.burst("t","ice",34,0,1.01,1)
            r.burst("t","sparks",39,1,1.04)
            if big:
                stream(r,-1,5,.077,.256)
                r.burst("a","lift",25,-2,.74,1)

    for name, palette, target, model in [
        ("fiery_soul",FIRE,"a","flame"),("purifying_flames",SUN,"t","flame"),
        ("maledict",VOID,"t","skull"),("fortunes_end",SUN,"t","seal"),
        ("shadow_word",("a642ed","53e376"),"t","seal"),("shadow_word_heal",JADE,"a","seal"),
        ("chakra_magic",("23ffdc","fff19b"),"a","dial")]:
        r.take(name,palette,target)
        if model=="flame":
            for i in [-1,0,1]:
                r.part(model,target,k(-29,.158*i,-.48,.076,.061,a=0),
                       k(-8,.199*i,-.191,.136,(.46,.51,.32),17,i*41,-28*i),
                       k(0,.242*i,.098,.05,(.464,.768-.25*abs(i),.455),27,-18,-29*i),
                       k(16,.281*i,.47,.084,(.233,.537,.389),8,112,-19*i,.72),
                       k(27,.3*i,.726,.18,.083,7,156,12*i,0),accent=abs(i))
            plume(r,target,.677,-3,y=-.09,lift=.519)
            r.burst(target,"embers",28,-6,.731)
            ring(r,target,-4,.642,67,1,-.314)
            if name=="purifying_flames":
                r.burst(target,"motes",14,9,.55,1)
        else:
            summon(r,model,target,.532,yaw=15)
            if name=="fortunes_end":
                r.part("orb","w",k(-42,-1,0,-.22,.082,a=0),k(-31,-.928,.032,0,.33),
                       k(-18,-.45,.225,.377,.296),k(-4,.95,0,.17,.215),k(4,1,0,.16,.095,a=0))
                r.burst("t","sparks",22,-2,.616)
            elif name=="maledict":
                ring(r,target,0,.779,74,1,-.347,model="seal")
                r.burst(target,"embers",24,-11,.57,1)
            elif name.startswith("shadow_word"):
                for i in range(3):
                    ring(r,target,-13+8*i,.54,58,i%2,-.284+i*.209)
                r.burst(target,"lift",18,-4,.59,1)
            else:
                spiral(r,"a",.642,7,0,45)
                r.burst("a","motes",33,-12,.56)


def clockwork(r):
    r.take("time_lapse",("1dcbff","ffce43"),"a",1.9)
    r.part("dial","a",k(-50,0,0,-.42,.063,46,104,123,0),k(-29,0,0,-.2,.727,20,19,36),
           k(-6,0,0,0,.823,-9,6,-12),k(1,0,0,.147,.733,-7,3,-12),
           k(19,0,0,.164,.848,13,-7,79),k(45,0,0,-.098,.337,21,-68,272,0))
    for i in range(2):
        size = .81-.173*i
        r.part("hand","a",k(-41,0,0,0,.22,7,130,16,0),
               k(-23,0,0,.197,size,14,12,-127+73*i),
               k(-12,0,0,.219,size,6,9,-191+93*i),k(-4,0,0,.23,size,-8,4,-196+97*i),
               k(12,0,0,.229,size,7,-3,360-146*i),k(29,0,0,.216,size,20,-28,629-264*i),
               k(42,0,0,.086,.107,30,-91,797-321*i,0),accent=i)
    # Reverse each echo's fall and rotation as the hands change direction.
    for i in range(11):
        a = i*tau/11
        x,y = cos(a),sin(a)*.713
        r.part("ruby","a",*[k(t,x*d,y*d-h,.323*sin(i)*d,s,18*t,9*t,11*t,opacity)
                             for t,d,h,s,opacity in [(-34,.58,0,.064,0),(-21,.816,.061,.082,1),
                               (-7,1,.343,.157,1),(1,1,.343,.157,1),(11,.816,.061,.082,1),
                               (24,.58,0,.064,.894),(34,0,0,.012,0)]],accent=i%2)
    r.burst("a","pull",51,-28,1.12)
    ring(r,"a",1,1.14,37,1)
    stream(r,1,5,.063,.261,1)

    r.take("rearm",("28e8ff","ffa41c"),"a",1.7)
    for i,(x,y,s) in enumerate([(-.426,.224,.363),(.268,.121,.551),(-.224,-.346,.311)]):
        spin = -1 if i==1 else 1
        r.part("gear","a",k(-42+i*4,x*1.9,y*2,-.648,.104,65,149,30,0),
               k(-16,x,y,0,s,8,-14,77*spin),k(0,x,y,.071,s,0,5,251*spin),
               k(15,x,y,.09,s,4,8,369*spin),k(37,x*1.31,y*1.53,.472,.133,23,111,421*spin,0))
    for i in range(4):
        ring(r,"a",-8+i*6,.894,22,i%2,model="halo",duration=26)
    r.burst("a","sparks",24,-3,.77,1)

    r.take("spell_steal",("2df784","bdff29"),"a",1.78)
    # The stolen sigil folds into a cube and travels back through the link.
    summon(r,"seal","t",.581,t=-21,yaw=-41)
    stream(r,-1,8,.091,.137)
    for i in range(7):
        t = i*5
        r.part("ruby","w",k(t-46,1,0,0,.055,a=0),
               k(t-35,.894,.259*sin(i),0,.153,i*73,i*53,18),
               k(t-21,.147,.114*sin(i),.326,.216,74,56,i*52),
               k(t-8,-.613,.12*cos(i),.261,.144,156,127,19*i),
               k(t+8,-1,0,0,.028,311,159,i*94,0),accent=i%2)
    spiral(r,"a",.796,-11,t=3,tilt=29)
    r.burst("a","sparks",22,3,.753,1)


def traps(r):
    for code,palette,model in [("remote_mines",FIRE,"mine"),("psionic_trap",VOID,"seal"),
                               ("dream_coil",DREAM,"orb")]:
        for phase in ("_plant","_release",""):
            planting = phase=="_plant"
            release = phase=="_release"
            r.take(code+phase,palette,force=1.06 if planting else 1.894)
            mine = model=="mine"
            if not release:
                r.part(model,"w",k(-49,-1,-.1,-.417,.032,44,0,0,0),
                       k(-37,-.676,.232,.071,.246,26,78,-52),
                       k(-23,.099,.381,.322,.323,51,145,-161),
                       k(-12,.717,.172,.129,.419,27,265,-296),
                       k(-4,1,-.238,.061,.471 if mine else .351,11,366,-361))
            # The planting animation deliberately never contains a blast.
            if planting:
                r.part(model,"t",k(-4,0,-.238,.061,.471 if mine else .351,11,6,-1),
                       k(3,0,-.327,.071,.416,18,28,14),
                       k(13,0,-.281,.034,.44,4,1,0),k(44,0,-.278,-.257,.218,17,-43,-14,0))
                ring(r,"t",-6,.781,72,1,-.481)
                ring(r,"t",1,.56,65,0,-.291,model="seal")
                r.burst("t","motes",11,-6,.446,1,y=-.286)
                continue
            pre = -47 if release else -4
            r.part(model,"t",k(pre,0,-.238,.061,.471 if mine else .351,11,6,-1),
                   k(0,0,-.182,.131,.612,-13,21,13),k(7,0,0,.241,.046,8,95,36,0))
            if mine:
                for i in range(8):
                    x = cos(tau*i/8)
                    z = sin(tau*i/8)
                    r.part("flame","t",k(0,0,-.307,.071,.032,a=0),
                           k(8,.254*x,-.1,.311*z,(.533,.647,.461),16*z,145*i,-57*x),
                           k(18,.62*x,.088,.582*z,(.425,.749,.313),32*z,175*i,-27*x,.747),
                           k(41,.754*x,.771,.729*z,.143,54*z,314*i,-17*x,0),accent=i%2)
                ring(r,"t",2,1.442,69,1,-.328)
                plume(r,"t",.954,0,y=-.191,z=.054,lift=.66,strength=1)
                for i in range(6):
                    a = i*tau/6
                    plume(r,"t",.537,i+3,.497*cos(a),.373*sin(a),.163*sin(2*a),i%2,.631,.798)
                r.burst("t","rocks",34,1,1.325)
                r.burst("t","embers",29,0,1.136)
                r.burst("t","sparks",37,0,1.368,1)
            elif code=="psionic_trap":
                plume(r,"t",.832,3,y=-.196,z=-.151,lift=.388)
                for i in range(7):
                    a = i*tau/7
                    x,z = cos(a),sin(a)
                    r.part("crystal","t",k(-4,.282*x,-.51,.343*z,.041,0,0,0,0),
                           k(5,.506*x,-.189,.408*z,(.327,.737,.321),11*z,42*i,14*x),
                           k(14,.539*x,.077,.475*z,(.347,.801,.334),24*z,17*i,16*x),
                           k(33,1.04*x,.538,1.15*z,.158,77*z,91*i,-113*x,0),accent=i%2)
                ring(r,"t",1,1.083,62,1,-.259,model="seal",duration=39)
                r.burst("t","ice",35,9,1)
            else:
                # Four tethers go slack, stretch and break in sequence.
                for i in range(4):
                    a = 45+i*90
                    x,y = cos(radians(a)),sin(radians(a))
                    r.part("vine","t",k(-8,0,-.061,0,.013,0,0,a,0),
                           k(6,.251*x,.273*y,.042,(.716,1.17,1.17),56*i,-12,a),
                           k(17,.41*x,.389*y,.219,(1.11,.551,.551),134*i,12,a),
                           k(26,.788*x,.758*y,.345,(.314,.107,.107),261*i,45,a,0),accent=i%2)
                    r.part("orb","t",k(-2,0,0,0,.033,a=0),k(15,.81*x,.731*y,.321,.15),
                           k(28,1.176*x,1.13*y,.482,.016,a=0),accent=i%2)
                spiral(r,"t",.881,12,9,66)
                r.burst("t","sparks",42,14,1.171,1)
                ring(r,"t",4,1.013,28,0,.041)


def reactions(r):
    for name in ["echo_stomp","echo_stomp_charge"]:
        r.take(name,("ffae27","48fbff"),"a" if name.endswith("_charge") else "t",1.26)
        for i in range(2):
            s = 1 if i else -1
            r.part("hammer","a",k(-47,.116*s,-.337,-.331,.181,82,63,85,0),
                   k(-24,.264*s,.18,.066,.467,-15,59*s,112*s),
                   k(-7,.29*s,.27,.097,.458,-24,38*s,159*s),
                   k(2,.215*s,-.278 if name=="echo_stomp" else .243,.167,.51,-21,15*s,173*s),
                   k(33,.277*s,-.368 if name=="echo_stomp" else .369,-.41,.267,35,79,188*s,0),accent=i)
            if name=="echo_stomp":
                ring(r,"a",i*5-3,2.664,72,i,-.299,duration=22)
                r.burst("t","rocks",19,6*i,.847,i)
                r.burst("a","sparks",17,0,.773,i)
            else:
                r.burst("a","pull",14,-20,.591,i,x=.357*s)

    r.take("feast",("d82524","5df781"),"a",.743)
    for i in [-1,1]:
        r.part("jaw","a",k(-31,-.41,-.43*i,0,(.824,.82*i,.85),0,0,-28*i,0),
               k(-9,-.36,-.259*i,.105,(.807,.81*i,.81),0,0,-18*i),
               k(1,-.282,.041*i,.087,(.792,.79*i,.86),21*i,0,6*i),
               k(23,-.243,-.051*i,.117,(.561,.59*i,.55),36*i,39,18*i,0))
    r.burst("a","motes",19,2,.663,1)

    r.take("boss_bash",FIRE,force=.944)
    summon(r,"fist","t",.452,-83)
    ring(r,"t",0,.691,24)
    r.burst("t","rocks",16,2,.593)

    r.take("stunned",SUN,"a",.64)
    for i in range(3):
        r.part("crystal","a",*[k(t,.424*cos(a),.312+.105*sin(a),.444*sin(a),
                                  (.145,.161,.151),21+t*8,33,18+t*9,alpha)
                               for t,alpha in [(-49,0),(-27,1),(-12,1),(0,1),(11,1),(23,1),(38,1),(48,0)]
                               for a in [i*tau/3+t*.086]])
    r.part("ring","a",k(-44,0,.28,0,.132,76,a=0),k(0,0,.32,0,.434,76),
           k(43,0,.426,0,.492,71,a=0))
    r.take("evade",ICE,"a",.73)
    for i in range(3):
        cut(r,"a",3*i,31,.568,64,i%2,x=-.147*i,y=.105*i)
    r.burst("a","motes",17,-17,.626)

    r.take("guard",SUN,"a",.84)
    summon(r,"shield","a",.481,yaw=38)
    ring(r,"a",0,.691,24)
    r.burst("a","sparks",17,0,.701,1)



def followups(r):
    # Keep a spell's identifying shape on later ticks without staging a
    # second cast on top of the new attack.
    r.take("doom_pulse",("ff2b13","ffc441"),force=.79)
    for side in [-1,1]:
        r.part("chain","t",k(-24,.63*side,-.07,-.22,.043,32,-78,31*side,0),
               k(-9,.29*side,.01,-.158,.296,-14,-16,52*side),
               k(0,.21*side,.02,-.073,.319,7,9,44*side),
               k(27,.54*side,.24,-.36,.166,-31,90,69*side,0))
    r.part("skull","t",k(-13,0,.02,-.21,.17,-19,57,7,0),
           k(1,0,.04,.069,.419,6,-13,-3),k(13,0,.1,.138,.438,4,6,-8),
           k(33,0,.46,-.22,.091,-14,27,19,0))
    plume(r,"t",.444,-6,y=-.112,lift=.58)
    r.burst("t","embers",19,-3,.531,1)

    r.take("fury_swipes_pulse",BLOOD,force=.65)
    for i in range(3):
        x,t = .123*(i-1),i*4
        r.part("ruby","t",k(t-24,x+.215,.267,-.086,.014,0,60,-26,0),
               k(t-4,x,.04,.076,(.061,.311,.079),9,-15,-31),
               k(t+5,x-.076,-.066,.1,(.064,.224,.041),-3,-51,-29),
               k(t+28,x-.311,-.374,.169,.019,31,-96,-9,0))
    r.burst("t","shards",9,-4,.474)

    r.take("rupture_trigger",BLOOD,force=.92)
    # Thorns punch back into whoever set off the reflected damage.
    for i in range(6):
        a = i*tau/6
        x,y = cos(a),sin(a)
        r.part("crystal","t",k(-24,.712*x,.712*y,-.21,.073,9,11,60*i-90,0),
               k(-12,.486*x,.486*y,.164,(.116,.349,.117),-32,126,60*i-90),
               k(0,.126*x,.126*y,.031,(.106,.243,.145),19,171,60*i-90),
               k(10,0,0,-.11,.028,71,221,60*i-90,0))
    cut(r,"t",1,-72,.526,-9,1)
    r.burst("t","shards",19,1,.716)

    r.take("pulse_nova_pulse",("9e38ff","47e8ff"),"a",.87)
    for i in range(2):
        ring(r,"a",i*9-13,.998,51+i*19,i,-.077,model="halo")
    r.part("orb","w",k(-19,-1,0,0,.067,a=0),k(-11,-.67,.06,.16,.157),
           k(-2,.818,.013,.05,.116),k(3,1,0,0,.186),k(17,1,0,-.03,.04,a=0))
    r.burst("t","sparks",15,0,.631,1)

    for name, here, palette, d in [
        ("shadow_word_pulse","t",("a642ed","e186f6"),-1),
        ("shadow_word_restore","a",JADE,1)
    ]:
        r.take(name,palette,here,.67)
        r.part("seal",here,k(-38,0,-.38*d,-.35,.072,-71,18,117,0),
               k(-7,0,-.171*d,-.066,.346,52,11,67),
               k(2,0,.037,.071,.451,32,-21,18),
               k(29,0,.364*d,-.04,.126,65,-8,-76,0))
        r.burst(here,"motes" if d>0 else "pull",17,-19,.537,1)
        ring(r,here,-3,.562,69,1,-.192*d)

