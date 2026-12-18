"""Seven fixed seats for the split ballot. Public results drive every lamp."""
import json
import math
import os
import runpy
import sys
from pathlib import Path

from mathutils import Vector

root = Path("exports/studio")
assert (root / "worker.lock").read_text().strip() == os.environ["BOT_PARTY_WORKER_PID"]
folder = Path(sys.argv[-1])
plan = json.loads((folder / "acting.json").read_text())
sys.argv = ["blender", "--", "rig"]
rig = runpy.run_path("studio/discard-stage.py")
scene, camera = rig["scene"], rig["camera"]
for obj in scene.objects:
    if obj.type == "MESH":
        obj.hide_render = True
block, surface = rig["block"], rig["surface"]
scene.render.resolution_x = 960
scene.render.resolution_y = 362
scene.cycles.samples = 3
scene.cycles.max_bounces = 3
scene.cycles.denoiser = "OPTIX"
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 11.9
camera.location = (0, -12, 3.35)
rig["aim"](camera, (0, 0, 0.78))
navy = surface("Gallery", (.009, .021, .054), .35)
gold = surface("Winner", (1, .57, .06), .15, 2.2)
stop = surface("No ballot", (1, .065, .02), .1, 1.9)
block((0, -.9, -.18), (13, 2.25, .36), navy, .09)
block((0, 1.9, 1), (14, .4, 6), navy)
for i in range(8):
    x = (i - 3.5) * 1.66
    block((x, 1.4, 1), (.07, .12, 4.2), rig["steel"])
    block((x, 1.3, 1), (.015, .04, 4.2), rig["amber"] if i > 4 else rig["mint"])
actors = []
for index, seat in enumerate(plan["seats"]):
    x = (index - 3) * 1.66
    is_gpt = seat.startswith("GPT")
    light = rig["mint" if is_gpt else "amber"]
    color = surface(seat, plan["colors"][index], .49)
    actor = rig["Seat"](x, color, light)
    if is_gpt:
        block((0, 0, .44), (.92, .52, .095), color, .04, actor.head)
    else:
        for sign in [-1, 1]:
            fin = block((sign * .48, .07, .29), (.13, .34, .44), color, .055, actor.head)
            fin.rotation_euler.y = sign * .38
    block((x, -.97, .035), (1.48, .66, .06), rig["black"])
    lamp = block((x, -1.27, .071), (1.32, .065, .052), rig["steel"])
    actors.append((actor, lamp))


if "button" in plan["frames"][0][3]:
    block((-.4, -1.07, .105), (.42, .36, .07), rig["steel"])
    key = block((-.4, -1.07, .18), (.32, .29, .11), gold)

def act(index, pose):
    actor, lamp = actors[index]
    lamp.active_material = {"yes": rig["mint"], "no": stop, "winner": gold, "off": rig["steel"]}[pose["lamp"]]
    x, lift = actor.x, pose["lift"]
    if pose["bounce"] < -2:
        # The seat is empty after the round-seven elimination.
        actor.head.location.z = actor.body.location.z = -5
        for _, shoulder, upper, elbow, lower, hand in actor.arms:
            for part in (shoulder, upper, elbow, lower, hand):
                part.location.z = -5
        return
    actor.head.location = (x + pose["lean"], 0, 1.31 + pose["bounce"])
    actor.head.rotation_euler = (pose["pitch"], pose["tilt"], pose["turn"])
    actor.body.location.z = pose["bounce"] * .44
    for side, eye, brow in actor.eyes:
        eye.location = (side*.18 + pose["gaze"], -.46, .05)
        eye.scale.z = pose["open"]
        brow.location = (eye.location.x, -.46, .20)
        brow.rotation_euler.y = -side * pose["smile"] * .22
    for i, bar in enumerate(actor.mouth):
        edge = ((i-5)/5)**2
        bar.location.z = -.15 + .065 * pose["smile"] * edge
        bar.scale.z = 1 + (1-edge) * 4 * pose.get("voice", 0)
    for side, shoulder, upper, elbow, lower, hand in actor.arms:
        height = lift if side == actor.side or pose["both"] else 0
        shoulder.location = (x + side*.43, 0, .56 + pose["bounce"]*.44)
        hand.location = (x + side*(.41 + .24*height), -.92+.43*height, .143 + 1.26*height)
        hand.rotation_euler = (-1.58*height, side*.22*height, 0)
        if side == -1 and "button" in pose:
            # Match the fingertips to the descending key throughout contact.
            key.location.z = .18 - .058 * pose["button"]
            key.active_material = stop if pose["button"] > .7 else gold
            hand.location = (-.41, -.92, key.location.z + .122 + pose["hover"])
            hand.rotation_euler = (0, 0, 0)
        elbow.location = (shoulder.location + hand.location)/2 + Vector((side*.17, 0, -.18))
        rig["segment"](upper, shoulder.location, elbow.location)
        rig["segment"](lower, elbow.location, hand.location)


for i, poses in enumerate(plan["frames"]):
    if (root / "STOP").exists():
        raise SystemExit("Cancelled")
    path = folder / f"{i:04d}.jpg"
    if path.exists():
        continue
    if "camera" in poses[0]:
        center, scale = poses[0]["camera"]
        camera.location.x = center
        camera.data.ortho_scale = scale
    for index, pose in enumerate(poses):
        act(index, pose)
    temporary = path.with_suffix(".part.jpg")
    scene.render.filepath = str(temporary.resolve())
    rig["bpy"].ops.render.render(write_still=True)
    temporary.replace(path)
