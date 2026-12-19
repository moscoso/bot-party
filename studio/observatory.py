"""Optional observatory set and alternate competitor silhouettes for the odds pickup."""
import math


def dress(rig, accused, witness, speaker, encore=False):
    block, sphere, surface = rig["block"], rig["joint"], rig["surface"]
    gold, copper = rig["brass"], surface("Anodized orange", (.91, .19, .026), .58)
    enamel = surface("Petrol", (.006, .036, .061), .42)
    violet = surface("Aubergine", (.14, .028, .29), .34)
    warm = surface("Pin lamps", (1, .54, .15), 0, 2.4)
    aqua = surface("Dial lamps", (.22, .93, 1), 0, 2.3)

    # A suspended brass orrery against a curved dark panel.
    block((-.76, .94, 1.3), (10, .12, 4.5), enamel)
    for radius in (1.02, 1.1, 1.67, 2.45):
        for i in range(54):
            angle = math.pi * i / 53
            x = -.76 + radius * math.cos(angle)
            z = .43 + radius * math.sin(angle)
            piece = block((x, .77, z), (.061*radius, .05, .026), gold)
            piece.rotation_euler.y = math.pi/2 - angle
            if i % 6 == 0:
                sphere((x, .72, z), .028, warm)
    for i in range(21):
        x = -.76 + (i-10)*.34
        block((x, .80, 1.28), (.009,.02,3.4), violet)
        sphere((x,.71,1.76+.31*math.sin(i*8)), .018, aqua)

    # Rounded pressure helmet. Keep the original animated face clear of its shell.
    accused.head.scale = (.89,1,1.02)
    accused.body.scale.x = .9
    shell = sphere((0,.09,.035), .65, copper, accused.head)
    shell.scale = (1,.83,1)
    for side in (-1,1):
        sphere((side*.57,-.04,.04), .125, gold, accused.head)
        sphere((side*.65,-.08,.04), .063, warm, accused.head)
    block((0,0,.76),(.68,.48,.105), gold, .04, accused.body)

    # The witness is a low, broad optical scanner with a narrow horizontal visor.
    witness.head.scale = (1.11,1,.69)
    witness.body.scale = (1.19,1,1.07)
    block((0,.01,.42),(1.04,.66,.095),enamel,.046,witness.head)
    block((0,-.34,.41),(.93,.032,.035),aqua,.014,witness.head)
    for side in (-1,1):
        block((side*.46,0,.53),(.24,.56,.3),enamel,.08,witness.body)

    # The challenger has a narrow frame, high collar and swept-back fins.
    speaker.head.scale = (.78,1,1.07)
    speaker.body.scale.x = .81
    for side in (-1,1):
        fin = block((side*.46,.06,.31),(.15,.46,.62),violet,.07,speaker.head)
        fin.rotation_euler.x = -1.2 if encore else -.52
        if encore:
            fin.location.z = .06
        block((side*.39,0,.65),(.2,.53,.47),gold,.055,speaker.body).rotation_euler.y=side*.32
    block((0,-.32,.36),(1.13,.22,.045),gold,.018,speaker.head)

def build_mug(rig):
    """The mug visualizes the public joke. No hidden role information is displayed."""
    block, surface, pivot = rig["block"], rig["surface"], rig["pivot"]
    root = pivot((0,0,0))
    ivory = surface("Porcelain", (.99,.84,.51), .12)
    honey = surface("Honey glaze", (.98,.34,.025), .39)
    block((0,0,.24),(.36,.36,.44),honey,.072,root)
    block((0,0,.455),(.38,.38,.082),ivory,.04,root)
    block((0,0,.047),(.38,.38,.05),rig["brass"],.023,root)
    for z in (.15,.37):
        block((-.245,0,z),(.19,.067,.064),ivory,.028,root)
    block((-.324,0,.26),(.062,.067,.255),ivory,.028,root)
    for x in (-.09,0,.09):
        block((x,-.178,.23),(.029,.017,.25),ivory,.008,root)
    return root
