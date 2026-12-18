"""Endgame-only props. Never attach these to an unrevealed game state."""
import bpy
import math


def build_verdict(rig, claude):
    surface, block = rig["surface"], rig["block"]
    white = surface("Lettering", (1, .95, .8), 0, 1.7)
    red = surface("Lost seat", (1, .075, .02), 0, 2)
    brass = surface("Trim", (.9, .58, .14), .63)

    def letters(parent, value, location, size, material):
        font = bpy.data.curves.new(value, "FONT")
        font.body = value
        font.align_x = "CENTER"
        font.align_y = "CENTER"
        font.size = size
        font.extrude = .002
        obj = bpy.data.objects.new(value, font)
        bpy.context.scene.collection.objects.link(obj)
        obj.parent = parent
        obj.location = location
        obj.rotation_euler.x = math.pi/2
        font.materials.append(material)
        return obj

    signs = []
    for side, title, color in [(-1, "LIBERAL", (.01, .11, .48)), (1, "FASCIST", (.51, .015, .02))]:
        base = rig["pivot"]((side*.79, -1.18, .06))
        block((0,0,.165), (1.07,.058,.33), brass, .028, base)
        block((0,-.032,.165), (1.02,.028,.284), surface(title, color), .014, base)
        letters(base, title, (0,-.049,.165), .193, white)
        signs.append(base)
    message = letters(claude.head, "OUT", (0,-.476,0), .30, red)
    features = list(claude.mouth)
    for _, eye, brow in claude.eyes:
        features.extend([eye, brow])

    # The right arm of the left player is on the viewer's left.
    wrist = next(arm[-1] for arm in claude.arms if arm[0] == -1)
    fingers = sorted((part for part in wrist.children if part.location.y < -.1),
                     key=lambda part: part.location.x)
    assert len(fingers) == 4

    def update(frame):
        for sign, amount in zip(signs, frame["signs"]):
            if "objection" in frame:
                # Retract into the desktop. Letters only clear the slot on the rise.
                sign.location.z = .06 - .36 * (1-amount)
            else:
                sign.rotation_euler.x = -1.57 * (1-amount)
        if "objection" in frame:
            amount = frame["objection"]
            wrist.rotation_euler.x = -1.49 * amount
            wrist.rotation_euler.z = -.24 * amount
            for i, finger in enumerate(fingers):
                if i == 3:
                    finger.scale.y = 1 + .88 * amount
                    finger.location.y = -.15 - .065 * amount
                else:
                    finger.rotation_euler.x = 1.31 * amount
                    finger.location.y = -.15 + .035 * amount
                    finger.location.z = -.031 - .028 * amount
        for part in features:
            part.hide_render = frame["out"]
        message.hide_render = not frame["out"]
    return update
