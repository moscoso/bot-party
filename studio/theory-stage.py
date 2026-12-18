"""Blender props for Claude-2's hypothetical draw. No hidden card faces."""
import math
import bpy


def build_theory(block, surface, navy):
    ink = surface("Ivory lettering", (1, .93, .72), 0, 1.6)
    ember = surface("Wolf glass", (.72, .025, .03), .26, .45)
    bright = surface("Highlighted wolf", (1, .055, .018), .22, 1.45)
    gold = surface("Third option", (.85, .32, .045), .38, .25)

    def caption(text, x, y, z, height, width):
        curve = bpy.data.curves.new(text, "FONT")
        curve.body = text
        curve.align_x = "CENTER"
        curve.align_y = "CENTER"
        curve.size = height
        curve.extrude = .003
        obj = bpy.data.objects.new(text, curve)
        bpy.context.scene.collection.objects.link(obj)
        obj.location = (x, y, z)
        obj.rotation_euler.x = math.pi / 2
        curve.materials.append(ink)
        bpy.context.view_layer.update()
        obj.scale.x = min(1, width / obj.dimensions.x)

    block((-.76,-1.18,.105),(2.48,.22,.21),navy,.035)
    caption("CLAUDE-2'S THEORY",-.76,-1.30,.108,.131,2.18)
    faces = []
    for x, title in zip((-1.56,-.76,.04), ("WOLF","WOLF","TROUBLEMAKER")):
        wolf = title == "WOLF"
        faces.append(block((x,-1.18,.39),(.76,.08,.36),ember if wolf else gold,.043))
        caption(title,x,-1.227,.39,.165 if wolf else .116,.7)

    def animate(cue):
        for face, lit in zip(faces, cue["lit"]):
            face.data.materials[0] = bright if lit else ember
    return animate
