"""Blender-only scene for the public exchange in Nobody Bins Blue."""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

root = Path("exports/studio")
film = json.loads((root / "match/discard-cover.json").read_text())
folder = root / "match/discard-stage"
folder.mkdir(exist_ok=True)
scene = bpy.context.scene
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "OPTIX"
prefs.refresh_devices()
for device in prefs.devices:
    device.use = device.type == "OPTIX"
assert any(device.use for device in prefs.devices)
scene.cycles.device = "GPU"
scene.cycles.samples = 5
scene.cycles.use_denoising = True
scene.render.use_persistent_data = True
scene.render.resolution_x = 960
scene.render.resolution_y = 400
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "JPEG"
scene.render.image_settings.quality = 96
scene.world = bpy.data.worlds.new("Midnight")
scene.world.color = (0.04, 0.055, 0.09)
scene.view_settings.look = "AgX - Medium High Contrast"


def surface(name, color, metal=0, glow=0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = 0.29
    if glow:
        shader.inputs["Emission Color"].default_value = (*color, 1)
        shader.inputs["Emission Strength"].default_value = glow
    return material


steel = surface("Chrome", (0.34, 0.42, 0.48), 0.89)
black = surface("Graphite", (0.012, 0.024, 0.042), 0.55)
glass = surface("Screen", (0.002, 0.005, 0.011), 0.12)
felt = surface("Felt", (0.013, 0.096, 0.081))
blue = surface("Blue", (0.014, 0.14, 0.92), 0.25, 0.38)
red = surface("Red", (0.76, 0.027, 0.018), 0.15)
white = surface("Porcelain", (0.89, 0.89, 0.8), 0.27)
brass = surface("Amber", (0.95, 0.29, 0.072), 0.6)
jade = surface("Jade", (0.045, 0.59, 0.45), 0.55)
amber = surface("Warm light", (1, 0.48, 0.12), 0, 2.7)
mint = surface("Cool light", (0.09, 1, 0.78), 0, 2.4)


def block(position, size, material, bevel=0.03, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1)
    obj = bpy.context.object
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.parent = parent
    obj.location = position
    obj.data.materials.append(material)
    if bevel:
        edge = obj.modifiers.new("Bevel", "BEVEL")
        edge.width = bevel
        edge.segments = 5
        obj.modifiers.new("Normals", "WEIGHTED_NORMAL")
    return obj


def joint(position, radius, material, parent=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=radius)
    obj = bpy.context.object
    obj.parent = parent
    obj.location = position
    obj.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return obj


def pivot(position):
    obj = bpy.data.objects.new("Rig", None)
    scene.collection.objects.link(obj)
    obj.location = position
    return obj


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


for pos, power, color, size in [
    ((-3, -3, 5), 480, (1, 0.74, 0.53), 4),
    ((4, -1, 4), 390, (0.72, 0.85, 1), 3),
    ((0, 2, 3), 620, (0.34, 0.7, 1), 3),
]:
    bpy.ops.object.light_add(type="AREA", location=pos)
    lamp = bpy.context.object
    lamp.data.energy = power
    lamp.data.color = color
    lamp.data.size = size
    aim(lamp, (0, 0, 0.7))

bpy.ops.object.camera_add()
scene.camera = camera = bpy.context.object
block((0, -1.85, -0.14), (10, 3.55, 0.28), felt, 0.1)
block((0, -0.15, 0), (10, 0.045, 0.035), brass)
block((0, 3, 1), (24, 0.4, 9), black)
for i in range(-12, 13):
    block((i*0.83, 2.65, 1.1), (0.72, 0.4, 6), black, 0.08)
    if i % 3 == 0:
        block((i*0.83, 2.43, 1.7), (0.018, 0.02, 3.4), mint if i>0 else amber)
for height in [0.28, 2.53]:
    block((0, 2.33, height), (24, 0.03, 0.019), mint)
for x, angle in [(-1.19, 0.14), (-0.75, -0.12)]:
    block((x, -1.08, 0.025), (0.42, 0.64, 0.035), red).rotation_euler.z = angle
card = pivot((0, 0, 0))
block((0,0,0), (0.56,0.81,0.04), white, 0.02, card)
block((0,0,0.022), (0.51,0.76,0.01), blue, 0.01, card)
block((-0.09,0.02,0.031), (0.055,0.31,0.009), white, 0, card)
block((0,-0.11,0.031), (0.22,0.055,0.009), white, 0, card)


def smooth(value):
    return 0.5 - 0.5 * math.cos(math.pi * min(1, max(0, value)))


def pose(t, start, end, speed=0.32):
    return smooth((t-start)/speed) - smooth((t-end)/speed)


def segment(obj, base, tip):
    obj.location = (base + tip) / 2
    obj.scale.z = (tip-base).length
    aim(obj, tip)


class Seat:
    def __init__(self, x, paint, light):
        self.x = x
        self.side = 1 if x<0 else -1
        self.body = pivot((x,0,0))
        self.head = pivot((x,0,1.4))
        block((0,0,0.31), (0.86,0.5,0.85), paint, 0.19, self.body)
        block((0,-0.238,0.41), (0.57,0.07,0.38), black, 0.04, self.body)
        block((0,-0.278,0.44), (0.4,0.02,0.029), light, 0.01, self.body)
        block((0,0,0.84), (0.29,0.27,0.45), steel, 0.08, self.body)
        block((0,0,0), (1.04,0.79,0.86), paint, 0.22 if x<0 else 0.32, self.head)
        block((0,-0.29,0), (0.96,0.33,0.68), glass, 0.16, self.head)
        self.eyes = []
        for side in (-1,1):
            joint((side*0.51,0,0),0.14,steel,self.head)
            joint((side*0.58,0,0),0.085,light,self.head)
            eye = block((0,-0.46,0), (0.063,0.032,0.15),light,0.015,self.head)
            brow = block((0,-0.46,0), (0.18,0.03,0.025),light,0.012,self.head)
            self.eyes.append((side,eye,brow))
        self.mouth = [block((n*0.032,-0.46,-0.15),(0.027,0.018,0.02),light,0.008,self.head) for n in range(-5,6)]
        self.arms = []
        for side in (-1,1):
            hand = pivot((0,0,0))
            block((0,0,0), (0.24,0.26,0.14),paint,0.05,hand)
            for digit in range(-1,3):
                block((digit*0.056-0.028,-0.15,-0.031),(0.048,0.15,0.065),steel,0.022,hand)
            self.arms.append((side,joint((0,0,0),0.177,black),block((0,0,0),(0.215,0.22,1),steel,0.08),
                              joint((0,0,0),0.14,black),block((0,0,0),(0.205,0.21,1),paint,0.07),hand))


    def act(self,t):
        facing = self.side
        claude = facing == 1
        charge = pose(t,13.77,15.96) + pose(t,16.54,18.41) + pose(t,21.91,23.75)
        startled = pose(t,17.38,19.01,0.24)
        glance = pose(t,11.23,13.63) if claude else pose(t,16.8,18.94)
        lean = 0.23*charge if claude else -0.25*startled + 0.12*pose(t,8,10.36)
        bob = 0.022*math.sin(3*t+facing)
        self.body.location = (self.x+facing*lean*0.35,-0.35*lean,bob)
        self.body.rotation_euler.z = facing*0.43
        self.head.location = (self.x+facing*lean,-lean,1.31+bob-0.105*glance)
        self.head.rotation_euler = (-0.25*glance,0.09*math.sin(3.7*t)+facing*0.15*lean,
                                    facing*(0.56+0.25*lean-0.21*glance))
        blink = max(0,1-abs((t+facing*0.82)%3.1-1.5)/0.129)
        for sign,eye,brow in self.eyes:
            eye.location=(sign*0.18+facing*0.064,-0.46,0.047-glance*0.054)
            eye.scale.z=(1-0.91*blink)*(1+0.42*startled if not claude else 1-0.34*charge)
            brow.location=(eye.location.x,-0.46,0.191-glance*0.02)
            brow.rotation_euler.y=sign*(-0.36*charge if claude else 0.45*startled)
        speech=film["timeline"][1 if claude else 0]
        age=(t-speech["start"])*1000
        talking=any(word["startMs"]<=age<=word["endMs"] for word in speech["words"])
        smile=0 if claude else 0.9-pose(t,10.21,25)*1.3-startled*0.6
        for index,bar in enumerate(self.mouth):
            distance=(index-5)/5
            bar.location.z=-0.139+smile*0.057*distance**2
            bar.scale.z=1+(1-distance**2)*abs(math.sin(18*t))*4*talking
        for side,shoulder,upper,elbow,lower,hand in self.arms:
            inside = side==facing
            lift = (charge if claude else pose(t,8.07,10.27)) if inside else 0
            shoulder.location=self.body.location+Vector((side*0.438,0,0.56))
            wrist=Vector((self.x+side*(0.39+0.29*lift),-0.77-0.18*lift,0.118+lift*0.41))
            if claude and inside:
                push=pose(t,15.9,17.62,0.53)
                wrist.x+=push*0.38
                wrist.z-=push*0.29*lift
            hand.location=wrist
            hand.rotation_euler=(0.33*lift,side*0.25*lift,side*0.64*lift)
            elbow.location=(shoulder.location+wrist)/2+Vector((side*0.14,-0.04,-0.18))
            segment(upper,shoulder.location,elbow.location)
            segment(lower,elbow.location,wrist)


seats=[Seat(-1.29,brass,amber),Seat(1.29,jade,mint)]


def stage(time):
    for seat in seats:
        seat.act(time)
    slide=smooth((time-16.51)/1.07)
    card.location=(-0.18+1.04*slide,-0.99,0.043)
    card.rotation_euler=(0,0,0.12-0.37*slide)
    if time<13.8:
        camera.location=(0,-6.52,2.58)
        focus=(0,-0.24,0.85)
        camera.data.lens=37
    elif time<16.48:
        camera.location=(1.4,-3.56,1.66)
        focus=(-0.89,-0.12,1.20)
        camera.data.lens=45+1.8*(time-13.8)
    elif time<19.7:
        rise=smooth((time-17.57)/0.98)
        camera.location=(-1.93+1.38*rise,-1.95-0.42*rise,1.98-0.51*rise)
        focus=(0.05+0.60*slide+0.64*rise,-0.92+0.94*rise,0.16+1.11*rise)
        camera.data.lens=28+16*rise
    else:
        camera.location=(0,-6.4,2.37)
        focus=(0,-0.2,0.88)
        camera.data.lens=36+0.50*(time-19.7)
    aim(camera,focus)


frames=sys.argv[sys.argv.index("--")+1:]
for frame in (range(120,298) if frames==["all"] else map(int,frames)):
    if (root/"STOP").exists():
        raise SystemExit("Cancelled")
    target=folder/f"{frame:04d}.jpg"
    if frames==["all"] and target.exists():
        continue
    stage(frame/12)
    scene.render.filepath=str(target.resolve())
    bpy.ops.render.render(write_still=True)

