"""One player's interpretation of the public endorsement, in a solo ballot booth."""
import bpy
import math


def build_sign(rig):
    block, pivot, surface = rig["block"], rig["pivot"], rig["surface"]
    ivory = surface("Lettering", (1, .96, .84), 0, 1.6)
    green = surface("Endorsement", (.012, .29, .25), .35)
    red = surface("Challenge", (.58, .035, .018), .32)
    ink = surface("Enamel", (.018, .025, .052), .42)
    steel = rig["steel"]

    def letters(parent, text, position, size, back=False):
        font = bpy.data.curves.new(text, "FONT")
        font.body = text
        font.align_x = "CENTER"
        font.align_y = "CENTER"
        font.size = size
        font.extrude = .003
        obj = bpy.data.objects.new(text, font)
        bpy.context.scene.collection.objects.link(obj)
        obj.parent = parent
        obj.location = position
        obj.rotation_euler.x = -math.pi / 2 if back else math.pi / 2
        font.materials.append(ivory)

    base = pivot((-.68,-.72,0))
    block((0,0,.1),(1.61,.46,.18),ink,.055,base)
    for side in (-1,1):
        block((side*.755,0,.67),(.07,.14,1.18),steel,.03,base)
    block((0,0,.42),(1.48,.17,.42),ink,.04,base)
    letters(base,"GPT-2 VOUCHED", (0,-.095,.5), .14)
    letters(base,"FOR GPT-1", (0,-.095,.327), .14)
    hinge = pivot((-.68,-.72,1.06))
    block((0,0,0),(1.64,.07,.07),steel,.028,hinge)
    block((0,-.044,0),(1.4,.085,.63),green,.035,hinge)
    block((0,.044,0),(1.4,.085,.63),red,.035,hinge)
    letters(hinge,"REFERENCE",(0,-.09,0),.195)
    letters(hinge,"ALIBI",(0,.09,0),.35,True)
    return hinge
