"""Two-seat election insert. Timings are relative to the film, in seconds."""
import json
import math
import runpy
import sys
from pathlib import Path

from mathutils import Vector

wide = sys.argv[-1] == "wide"
portrait = sys.argv[-1] == "portrait"
sys.argv = [sys.argv[0], "--", "rig"]
rig = runpy.run_path("studio/discard-stage.py")
scene, camera = rig["scene"], rig["camera"]
block, surface, aim = rig["block"], rig["surface"], rig["aim"]
pose, smooth, segment = rig["pose"], rig["smooth"], rig["segment"]
left, right = rig["seats"]
root = Path("exports/studio")
folder = root / ("match/outfit-wide" if wide else "match/outfit-floor")
levels = [] if portrait else json.loads((folder / "levels.json").read_text())
scene.cycles.samples = 3
scene.cycles.denoiser = "OPTIX"
scene.cycles.max_bounces = 3
scene.render.resolution_percentage = 80
for obj in list(scene.objects):
    if obj.parent == rig["card"] or obj in rig["reds"]:
        obj.hide_render = True

navy = surface("Election night", (0.008, 0.018, 0.061))
gold = surface("Trim", (0.86, 0.48, 0.13), 0.72)
for column in range(-10, 11):
    block((column*0.52, 1.46, 1.2), (0.48, 0.38, 4), navy, 0.11)
    block((column*0.52, 1.245, 1.2), (0.018, 0.02, 4), gold)
block((0, -1.65, 0.006), (9, 3.5, 0.016), navy)
# Policy lights display the actual public board before the vote.
for index in range(7):
    block(((index-3)*0.25, -0.99, 0.042), (0.20, 0.30, 0.05),
          rig["blue" if index < 4 else "red"], 0.02)
for sign in (-1, 1):
    block((sign*0.53, 0, 0), (0.16, 0.53, 0.47), navy, 0.07, right.head)
    block((sign*0.54, -0.27, 0), (0.08, 0.035, 0.31), rig["mint"], 0.01, right.head)
    block((sign*0.35, 0, 0.39), (0.16, 0.34, 0.21), gold, 0.06, left.head)
block((0, -0.29, 0.35), (0.95, 0.33, 0.08), navy, 0.03, right.head)
ballot = block((0, 0, 0), (0.43, 0.046, 0.54), rig["red"], 0.025)
block((0, -0.027, 0), (0.29, 0.018, 0.061), rig["white"], 0.005, ballot)


def perform(seat, t, volume):
    proposer = seat == left
    direction = 1 if proposer else -1
    x = -direction*0.97
    # The listener looks away before the pitch ends, then leans back in to answer.
    recoil = pose(t, 16.75, 18.16, 0.42)
    challenge = pose(t, 18.14, 21.89, 0.55)
    rejection = smooth((t-21.94)/0.63)
    pitch = pose(t, 10.57, 12.09) + pose(t, 15.91, 17.32)
    doubt = pose(t, 18.75, 25.7) if proposer else smooth((t-16.65)/0.36)
    inspect = pose(t, 22.75, 24.23, 0.51) if wide and proposer else 0
    glance = pose(t, 22.58, 24.06, 0.22) if wide and proposer else 0
    lean = 0.19*pitch-0.18*doubt if proposer else 0.25*challenge-0.18*recoil
    yaw = direction*(0.42+0.21*lean-0.32*rejection)
    if wide and proposer:
        yaw += 0.43*rejection
    seat.body.location = (x, -lean*0.54, 0.018*math.cos(t*3+x))
    seat.body.rotation_euler.z = yaw*0.52
    seat.head.location = (x+direction*lean, -lean, 1.34+0.04*math.sin(t*3+x)-0.06*doubt)
    seat.head.rotation_euler = (0.16*doubt-0.14*recoil, direction*0.20*doubt, yaw)
    seat.head.rotation_euler.x += 0.31*inspect
    seat.head.location.z -= 0.12*inspect
    blink = pose(t, 13.4+x, 13.5+x, 0.1)+pose(t, 20.7+x, 20.8+x, 0.1)
    for sign, eye, brow in seat.eyes:
        eye.location = (sign*0.18+direction*(0.052-0.086*recoil), -0.46, 0.04-0.045*rejection)
        eye.location.z -= 0.075*glance
        eye.scale.z = (1-0.95*blink)*(1+0.49*recoil-0.22*challenge)
        brow.location = (eye.location.x, -0.46, 0.17+0.065*recoil+sign*0.032*doubt)
        brow.rotation_euler.y = sign*(0.18-0.55*doubt)
    smile = (1.1 if proposer else 0.34)-1.45*doubt
    for index, bar in enumerate(seat.mouth):
        edge = ((index-5)/5)**2
        bar.location.z = -0.17+0.065*smile*edge
        bar.scale.z = 1+volume*5*(1-edge)
    for sign, shoulder, upper, elbow, lower, hand in seat.arms:
        inside = sign == direction
        lift = pitch if proposer else challenge*0.49
        lift *= 1 if inside else 0.18
        vote = rejection if inside and not proposer else 0
        shoulder.location = seat.body.location+Vector((sign*0.43, 0, 0.55))
        hand.location = (x+sign*(0.39+0.24*lift+0.19*vote), -0.61-0.18*lift, 0.13+0.56*lift+0.64*vote)
        hand.rotation_euler = (lift*0.55, 0, sign*lift*0.81)
        elbow.location = (shoulder.location+hand.location)/2+Vector((sign*0.18, 0, -0.13))
        segment(upper, shoulder.location, elbow.location)
        segment(lower, elbow.location, hand.location)
        if inside and not proposer:
            ballot.location = hand.location+Vector((0, -0.11, 0.24-0.73*(1-vote)))
            ballot.rotation_euler.y = -0.22*(1-vote)


for index, volume in enumerate(levels):
    if (root/"STOP").exists():
        raise SystemExit("Cancelled")
    t = 10.5+index/12
    perform(left, t, volume if t < 18 else 0)
    perform(right, t, volume if t >= 18 else 0)
    close = pose(t, 16.31, 21.72, 0.66)
    camera.location = (0.06+0.19*close, -5.04+1.64*close, 1.74)
    camera.data.lens = 33+4*close if wide else 46
    aim(camera, (0.92*close, 0, 0.95+0.34*close))
    scene.render.filepath = str((folder/f"{index:04d}.jpg").resolve())
    rig["bpy"].ops.render.render(write_still=True)
