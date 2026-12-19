"""The farm is a staged visual joke about a public claim, never a role marker."""
import math
import bpy


def dress(rig, seats, gold, glow, dark, wolf):
    block, pivot, surface = rig["block"], rig["pivot"], rig["surface"]
    timber = surface("Chestnut", (.22, .073, .026))
    red = surface("Barn red", (.45, .032, .026))
    straw = surface("Straw", (.95, .56, .14))
    denim = surface("Denim", (.028, .13, .46))
    for i in range(-10, 11):
        block((i*.71, 1.38, .46), (.12, .12, 1.33), timber)
        if i % 2 == 0:
            rig["joint"]((i*.71, 1.38, 1.16), .055, glow)
    for z in (.48, .94):
        block((0, 1.42, z), (15, .08, .095), timber)
    # Windmill and warm windows behind the two central rivals.
    block((0, 2.53, .96), (1.26, .65, 2.65), red)
    for x in (-.36, .36):
        block((x, 2.14, 1.45), (.28, .04, .43), glow)
        block((x, 2.10, 1.45), (.04, .04, .43), timber)
        block((x, 2.10, 1.45), (.29, .04, .04), timber)
        block((x, 2.53, 2.43), (.99, .99, .1), dark).rotation_euler.y = math.copysign(.6, x)
    rotor = pivot((0, 2.03, 2.1))
    for i in range(4):
        spoke = pivot((0, 0, 0))
        spoke.parent = rotor
        spoke.rotation_euler.y = i*math.pi/2
        block((0, 0, .49), (.048, .05, .98), gold, .012, spoke)
        block((.076, 0, .73), (.16, .055, .51), straw, .014, spoke)
    rig["joint"]((0, 1.96, 2.1), .11, gold)
    gemini = seats[2][0]
    hat = pivot((0, 0, .4))
    hat.parent = gemini.head
    for radius, depth, z, mat in [(.73,.055,0,straw),(.43,.25,.13,straw),(.44,.08,.085,red)]:
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=radius, depth=depth)
        piece = bpy.context.object
        piece.parent = hat
        piece.location = (0, 0, z)
        piece.data.materials.append(mat)
    for x in (-.23, .23):
        block((x,-.29,.49),(.103,.052,.51),denim,.02,gemini.body)
        rig["joint"]((x,-.33,.45),.043,gold,gemini.body)
    block((0,-.29,.25),(.61,.071,.35),denim,.035,gemini.body)
    # Give each outside player a different profile in the wide shots.
    for side in (-1,1):
        block((side*.57,0,.04),(.14,.41,.47),gold,.067,seats[0][0].head)
    block((.32,0,.57),(.04,.04,.31),gold,.01,seats[3][0].head)
    rig["joint"]((.32,0,.73),.079,glow,seats[3][0].head)

    def animate(frame):
        rotor.rotation_euler.y = .14*frame["time"]
        hat.rotation_euler.z = frame["hat"]*.38
        hat.rotation_euler.y = .09 + frame["hat"]*.31
        hat.location.z = .42 + frame["hat"]*.23
        for index, (_, card, _) in enumerate(seats):
            pose = frame["cards"][index]
            card.location = pose["position"]
            if pose["face"]:
                card.data.materials[0] = wolf if pose["face"] == "wolf" else glow
    return animate
