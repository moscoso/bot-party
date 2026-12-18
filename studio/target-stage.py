"""Art deco hearing room. Props and performances are staged, roles stay hidden."""
import json
import math
import runpy
import sys
from pathlib import Path

import bpy
from mathutils import Vector

folder = Path(sys.argv[-1])
frames = json.loads((folder / "acting.json").read_text())
sys.argv = [sys.argv[0], "--", "rig"]
rig = runpy.run_path("studio/discard-stage.py")
scene, camera = rig["scene"], rig["camera"]
block, surface = rig["block"], rig["surface"]
for obj in list(scene.objects):
    if obj.type == "MESH":
        obj.hide_render = True

brass = surface("Brushed brass", (.81, .42, .12), .74)
walnut = surface("Walnut", (.18, .05, .024), .18)
jade = surface("Jade enamel", (.013, .115, .12), .32)
wine = surface("Sealing wax", (.61, .026, .025), .24)
light = surface("Opal", (1, .68, .31), .05, 3)
ink = surface("Ink", (.013, .017, .018))
paper = surface("Parchment", (.96, .83, .62))
rig["blue"] = surface("Saffron", (.98, .31, .055), .38)
actors = runpy.run_path("studio/echo-stage.py", init_globals={"shared_rig": rig, "first_pose": frames[0]})
claude, gpt = actors["blue"], actors["red"]
claude.head.scale = (.89, 1, 1.03)
gpt.head.scale = (1.05, 1, .89)
gpt.body.scale.x = 1.14
for n in range(-2, 3):
    block((n*.1, 0, .41), (.064, .51, .21-.048*abs(n)), brass, .025, claude.head)
for side in [-1, 1]:
    block((side*.16, -.316, .69), (.27, .05, .055), brass, .016, gpt.body)
    for i in range(6):
        x = side*(.37+i*.61)
        block((x, 1.51, 1.3), (.60, .24, 4), walnut, .04)
        block((x, 1.35, 1.3), (.53, .12, 4), jade, .03)
        block((x+.274*side, 1.27, 1.3), (.024, .04, 4), brass)
        if i in [0, 2]:
            block((x+.25*side, 1.23, 1.46), (.046, .05, 1.13), light)
block((0, 1.5, 1.2), (.6, .25, 4), walnut)
for i in range(3):
    trim = block((0, 1.27, 1.56), (.6-i*.16, .06, .6-i*.16), [brass, jade, brass][i], .015)
    trim.rotation_euler.y = math.pi/4
    trim.location.y -= i*.046
block((0, -1.2, -.09), (8, 3.6, .21), walnut)
block((0, -.53, .02), (3.7, 1.72, .034), brass)
block((0, -.53, .04), (3.64, 1.67, .02), jade)
block((0, -.9, .06), (.66, .69, .02), paper)
stamp = rig["pivot"]((0, 0, 0))
block((0, 0, .067), (.49, .29, .134), wine, .025, stamp)
block((0, 0, .15), (.52, .31, .05), brass, .015, stamp)
block((0, 0, .255), (.10, .11, .19), walnut, .03, stamp)
block((0, 0, .35), (.25, .18, .075), brass, .03, stamp)
pointer = block((0, 0, 0), (.32, .074, .073), rig["steel"], .03)
mark = block((0, -.9, .072), (.46, .23, .006), wine, .002)

def place_hand(seat, position, amount):
    for side, shoulder, upper, elbow, lower, hand in seat.arms:
        if side != seat.side:
            continue
        hand.location = hand.location.lerp(Vector(position), amount)
        hand.rotation_euler = (0, 0, 0)
        elbow.location = (shoulder.location+hand.location)/2+Vector((side*.10, 0, -.12))
        rig["segment"](upper, shoulder.location, elbow.location)
        rig["segment"](lower, elbow.location, hand.location)
        return hand

verdict = None
if "signs" in frames[0]:
    verdict = runpy.run_path("studio/target-verdict.py")["build_verdict"](rig, claude)

for frame in frames:
    if Path("exports/studio/STOP").exists():
        raise SystemExit("Cancelled")
    actors["pose_pair"](frame)
    stamp.location = frame["stamp"]
    mark.hide_render = not frame["marked"]
    place_hand(gpt, stamp.location+Vector((0, .04, .456)), frame["grip"])
    amount = frame["point"]
    hand = place_hand(claude, (-.31, -.72, .93), amount)
    pointer.hide_render = amount < .05
    pointer.scale.x = max(.01, amount)
    pointer.location = hand.location+Vector((.09+.15*amount, -.06, 0))
    if verdict:
        verdict(frame)
    camera.location = frame["camera"]
    rig["aim"](camera, frame["aim"])
    camera.data.lens = 42
    scene.render.filepath = str((folder/f"{frame['index']:04d}.jpg").resolve())
    bpy.ops.render.render(write_still=True)
