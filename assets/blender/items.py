"""Short, secondary animations. One per item code, including forged components."""
from math import cos, sin, tau

from spells import (BLOOD, DREAM, FIRE, ICE, JADE, OCEAN, STEEL, STORM, SUN,
                    VENOM, VOID, bridge, cut, k, ring, stream, summon)


def equipment(r):
    for code, palette, model, style in [
        ("tranquil_boots", JADE, "boot", "motes"),
        ("arcane_boots", STORM, "boot", "lift"),
        ("boots_of_speed", FIRE, "boot", "sparks"),
        ("boots_of_travel", BLOOD, "boot", "embers"),
        ("phase_boots", VOID, "boot", "pull"),
        ("magic_stick", ("4bf8b3","379eff"), "staff", "motes"),
        ("ring_of_tarrasque", ("fc5b1b","b9ff46"), "band", "lift"),
        ("sages_mask", ("3d89ff","ffd747"), "skull", "motes"),
        ("soul_booster", DREAM, "ruby", "lift"),
        ("octarine_core", VOID, "gear", "pull"),
        ("pipe_of_insight", VENOM, "pipe", "motes"),
        ("chainmail", STEEL, "armour", "sparks")
    ]:
        r.take(code,palette,"a",.67)
        summon(r,model,"a",.651,angle=-16 if model=="boot" else 17,yaw=-28)
        if model=="boot":
            if code=="arcane_boots":
                cut(r,"a",2,-65,.763,63,1)
            elif code=="tranquil_boots":
                ring(r,"a",0,.781,69,1,-.372)
            elif code=="boots_of_travel":
                # Twin swept wings flare loose from the heel.
                for sign in (-1,1):
                    r.part("wing","a",
                           k(-21,-.24*sign,-.22,-.23,(.18*sign,.18,.18),9,73*sign,0,0),
                           k(0,-.16*sign,.04,-.06,(.47*sign,.47,.47),-22,38*sign,34*sign),
                           k(27,-.61*sign,.57,-.42,(.31*sign,.31,.31),-19,-46*sign,65*sign,0),accent=1)
            elif code=="phase_boots":
                for i in range(2):
                    ring(r,"a",-14+i*15,.69,67,1,-.37+i*.58,model="halo")
            else:
                for i in range(3):
                    r.part("flare","a",k(-19,.14,-.22,-.47,.01,0,0,71,0),
                           k(i*3,-.47,.23-i*.26,-.16,(.042,.54,.04),0,0,71),
                           k(18,-1.05,.28-i*.26,-.19,.003,0,0,71,0),accent=1)
        if code=="soul_booster":
            for i in range(3):
                ring(r,"a",i*4,.926,13+49*i,i%2)
        if code=="octarine_core":
            summon(r,"dial","a",.884,t=-6,accent=1)
        r.burst("a",style,12,-6,.844,1)

    for code,palette,model in [
        ("vanguard",("fe4637","ffad42"),"shield"),
        ("bkb",SUN,"armour"),("linkens_sphere",("0eb6ff","f3b4ff"),"orb"),
        ("shivas_guard",ICE,"armour"),("assault_cuirass",("1989fe","c8cbdc"),"armour")
    ]:
        r.take(code,palette,"a",.89)
        summon(r,model,"a",.74 if code!="linkens_sphere" else .348,yaw=19)
        if code in ("linkens_sphere","bkb"):
            summon(r,"shell","a",.915,t=-3,accent=1)
            ring(r,"a",-6,.917,57)
        if code=="vanguard":
            r.burst("a","sparks",13,0,.617,1)
        if code=="shivas_guard":
            ring(r,"a",1,1.43,66,1,-.236)
            r.burst("t","ice",12,3,.795)
        if code=="assault_cuirass":
            cut(r,"t",0,65,.63,55,1)

    for code, model, palette, angle in [
        ("blades_of_attack","katana",STEEL,19), ("diffusal_blade","katana",OCEAN,-42),
        ("shadow_blade","katana",VOID,-114), ("silver_edge","greatsword",("cbabff","94eeff"),41),
        ("daedalus","greatsword",BLOOD,-61), ("heavens_halberd","axe",SUN,82),
        ("scythe_of_vyse","scythe",JADE,-25), ("satanic","skull",BLOOD,21)
    ]:
        side = "a" if code=="satanic" else "t"
        r.take(code,palette,side,.78)
        summon(r,model,side,.767,angle,t=-4,yaw=6)
        cut(r,side,2,angle,.892,51)
        if code=="diffusal_blade":
            r.burst("t","ice",11,1,.76)
        elif code=="heavens_halberd":
            summon(r,"chain","t",.77,-48,1)
        elif code=="satanic":
            r.burst("a","pull",17,-21,.792,1)
        elif code=="scythe_of_vyse":
            ring(r,"t",0,.848,31,1,model="seal")
        else:
            r.burst(side,"sparks",11,-2,.84,1)

    for code, palette, size in [("dagon", FIRE, .069), ("dagon5", BLOOD, .136), ("maelstrom", STORM, .035)]:
        r.take(code,palette,force=.8)
        # Put the tip at the origin of the outgoing bolt.
        offset = -.21 if code=="maelstrom" else -.294
        summon(r,"hammer" if code=="maelstrom" else "staff","a",.596,-45,t=-4,x=offset,y=offset,yaw=-8)
        bridge(r,"ray",0,size,0,16,1)
        if code=="maelstrom":
            bridge(r,"bolt",2,.762,0,21)
        elif code=="dagon5":
            ring(r,"t",1,.976,28,1)
            for i in [-1,1]:
                bridge(r,"lance",-3,size*.427,i*2,13)
        r.burst("t","sparks",14,0,.815)

    r.take("orchid_malevolence",("ec1461","ffac44"),force=.78)
    summon(r,"orchid","t",.781,yaw=12)
    for i in range(4):
        a = i*tau/4
        r.part("ruby","t",k(-15,0,0,.2,.02,a=0),k(6,.547*cos(a),.547*sin(a),.21,.168,41,12,i*90),
               k(34,.93*cos(a+.71),.93*sin(a+.71),.321,.08,133,44,i*90+130,0))
    r.take("bloodstone",("d41239","ff836d"),force=.79)
    summon(r,"ruby","t",.589,t=-6)
    ring(r,"t",1,.785,51,1)
    stream(r,-1,3,.135,.116)

