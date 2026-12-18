"""The candidate's reversible coat. No role cues before the public reveal."""
import json
import math
import runpy
import sys
from pathlib import Path

from mathutils import Vector

tailored = sys.argv[-1] == "tailored"
sys.argv = [sys.argv[0], "--", "rig"]
rig = runpy.run_path("studio/discard-stage.py")
scene, camera = rig["scene"], rig["camera"]
block, surface, aim = rig["block"], rig["surface"], rig["aim"]
pose, smooth, segment = rig["pose"], rig["smooth"], rig["segment"]
root = Path("exports/studio")
folder = root / ("match/outfit-tailored" if tailored else "match/outfit-lining")
levels = json.loads((folder / "levels.json").read_text())
scene.cycles.samples = 4
scene.cycles.max_bounces = 3
scene.cycles.denoiser = "OPTIX"
scene.render.resolution_percentage = 80
for obj in list(scene.objects):
    if obj.type == "MESH":
        obj.hide_render = True

navy = surface("Midnight", (0.009, 0.018, 0.045))
gold = surface("Gold piping", (0.99, 0.57, 0.11), 0.72)
cream = surface("Ivory enamel", (0.96, 0.83, 0.64), 0.33)
scarlet = surface("Lining", (0.94, 0.018, 0.01), 0.28, 0.46)
for n in range(-12,13):
    block((n*0.39,1.58,1.3),(0.38,0.24,5),navy,0.09)
    block((n*0.39,1.45,1.3),(0.012,0.02,5),gold)
block((0,-1.6,0),(10,4,0.03),navy)
candidate = rig["Seat"](-1,cream,rig["amber"])
block((0,-0.26,0.38),(0.79,0.18,0.70),cream,0.07,candidate.body)
block((0,-0.36,0.40),(0.105,0.05,0.54),navy,0.018,candidate.body)
block((0,-0.36,0.66),(0.15,0.09,0.15),gold,0.04,candidate.body)
panels = []
for sign in (-1,1):
    # Two physical surfaces rotate together around the jacket's vertical seams.
    hinge = rig["pivot"]((sign*0.269,-0.41,0.393))
    hinge.parent = candidate.body
    panels.append((sign,hinge))
    for side,cloth in [(-1,rig["blue"]),(1,scarlet)]:
        block((0,side*0.021,0),(0.37,0.042,0.68),cloth,0.021,hinge)
        stripe = block((-sign*0.085,side*0.046,0.16),(0.026,0.012,0.34),gold,0.005,hinge)
        stripe.rotation_euler.y = -sign*0.34
        for z in (-0.055,-0.171):
            rig["joint"]((-sign*0.096,side*0.048,z),0.024,gold,hinge)
    block((sign*0.51,0,0),(0.13,0.42,0.39),gold,0.055,candidate.head)
block((0,-0.015,0.414),(1.13,0.9,0.082),navy,0.041,candidate.head)
block((0,0.035,0.49),(0.76,0.65,0.15),gold,0.055,candidate.head)


def act(t, volume):
    adjust = pose(t,1.18,2.13)+pose(t,33.17,34.63)
    turn = smooth((t-35.95)/0.56)
    show = pose(t,35.62,37.32,0.55)
    bow = pose(t,38.68,39.52,0.38)
    lift = 0.035*math.sin(4.3*t)+0.12*show-0.09*bow
    candidate.body.location = (0,0,0.04+lift)
    candidate.head.location = (0,-0.09*adjust-0.15*bow,1.34+lift)
    candidate.head.rotation_euler = (0.23*adjust+0.32*bow,-0.16*show,0.23*math.sin(t*2.1))
    for sign,hinge in panels:
        hinge.rotation_euler.z = sign*math.pi*turn
        if tailored:
            # Clear the torso while the long edge swings past it.
            hinge.location.y = -0.41-0.16*math.sin(math.pi*turn)
    for sign,eye,brow in candidate.eyes:
        if tailored:
            eye.location.x = sign*0.18+0.035*math.sin(t*2.1+0.55)
            brow.location.x = eye.location.x
        blink = pose(t,2.33,2.44,0.09) if sign>0 else pose(t,38.25,38.36,0.08)
        eye.location.z = 0.044-0.045*adjust
        eye.scale.z = (1-0.92*blink)*(1-0.33*turn)
        brow.location.z = 0.19+0.032*show
        brow.rotation_euler.y = sign*(0.14-0.46*turn)
    for index,bar in enumerate(candidate.mouth):
        edge = ((index-5)/5)**2
        bar.location.z = -0.17+(0.029+0.055*turn)*edge
        bar.scale.z = 1+4*volume*(1-edge)
    for sign,shoulder,upper,elbow,lower,hand in candidate.arms:
        shoulder.location = candidate.body.location+Vector((sign*0.47,0,0.55))
        hand.location = (sign*(0.57-0.23*adjust+0.35*show),-0.59,0.16+lift+0.41*adjust+0.53*show)
        hand.rotation_euler = (0.55*adjust,sign*0.3*show,-sign*0.84*adjust)
        elbow.location = (shoulder.location+hand.location)/2+Vector((sign*0.22,0,-0.12))
        segment(upper,shoulder.location,elbow.location)
        segment(lower,elbow.location,hand.location)
    camera.location = (0.24*math.sin(t*1.8),-5.3+0.24*show,1.35)
    camera.data.lens = 29 if tailored else 32
    aim(camera,(0,0,1.02))


for index, volume in enumerate(levels):
    if (root/"STOP").exists():
        raise SystemExit("Cancelled")
    opening = index < 35
    act(index/12 if opening else 31.5+(index-35)/12,volume if opening else 0)
    if tailored:
        positions = [eye.location.x for _, eye, _ in candidate.eyes]
        if max(positions)-min(positions) < 0.25:
            raise ValueError("Candidate eye positions overlap")
    scene.render.filepath = str((folder/f"{index:04d}.jpg").resolve())
    rig["bpy"].ops.render.render(write_still=True)
