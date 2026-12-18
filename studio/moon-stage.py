"""Wide camera on the same two pairs of rigs as the close-ups."""
import json
import math
import random
import runpy
import sys
from pathlib import Path

import bpy

folder = Path(sys.argv[-1])
frames = json.loads((folder / "acting.json").read_text())
sys.argv = [sys.argv[0], "--", "rig"]
rig = runpy.run_path("studio/discard-stage.py")
scene, camera = rig["scene"], rig["camera"]
block, surface = rig["block"], rig["surface"]
for obj in list(scene.objects):
    if obj.type == "MESH":
        obj.hide_render = True


def build_pair(pair, side):
    previous = set(scene.objects)
    actors = runpy.run_path("studio/echo-stage.py", init_globals={
        "shared_rig": rig, "first_pose": frames[0][pair]
    })
    # Parent only root objects. Hand, face and prop cues stay in pair-local space.
    roots = [obj for obj in scene.objects if obj not in previous and not obj.parent]
    base = rig["pivot"]((side*1.63, 0, 0))
    base.rotation_euler.z = -side*.34
    for obj in roots:
        obj.parent = base
    return actors["pose_pair"]


claims = build_pair("claims", -1)
voters = build_pair("voters", 1)
scene.render.resolution_x = 768
scene.render.resolution_y = 300
night = surface("Twilight", (.021, .024, .14), 0, .42)
moon = surface("Moon", (1, .75, .32), 0, 2.1)
brass = surface("Brass", (.97, .56, .16), .74)
pine = surface("Pine", (.006, .02, .052))
trim = surface("Edge", (.06, .85, .85), .25, 1.2)
indigo = surface("Card", (.14, .05, .41), .32)
block((0, 4.4, 1.5), (19, .2, 8), night)
rig["joint"]((0, 3.9, 1.56), .87, moon)
rng = random.Random(304)
for _ in range(55):
    rig["joint"]((rng.uniform(-6, 6), 4.2, rng.uniform(.9, 4.3)), rng.uniform(.007, .019), moon)
for i in range(-13, 14):
    height = rng.uniform(1.1, 2.9) if abs(i)>2 else rng.uniform(.75, 1.3)
    for layer in range(3):
        bpy.ops.mesh.primitive_cone_add(vertices=9, radius1=.57-.11*layer, depth=height*.65,
                                       location=(i*.44, 2.9+.12*(i%2), height*(.19+.2*layer)-.32))
        bpy.context.object.data.materials.append(pine)

# The two desk wings leave an open strip for the three unclaimed center cards.
for side in (-1, 1):
    for z, depth, material in [(-.23, .42, pine), (-.115, .035, brass), (-.026, .067, rig["felt"])]:
        wing = block((side*1.84, -1.44, z), (3.7, 2.26, depth), material, .055)
        wing.rotation_euler.z = -side*.34
    for i in range(4):
        x = side*(3.64+i*.31)
        block((x, 1.2, 1), (.26, .3, 5), pine)
        block((x, 1.02, 1), (.035, .03, 5), trim)
block((0, -1.28, -.06), (2.76, 2.75, .138), pine, .06)
for i in (-1, 0, 1):
    block((i*.46, -1.23, .025), (.405,.62,.03), brass,.014)
    block((i*.46, -1.23, .043), (.36,.565,.014), indigo,.006)
    emblem = block((i*.46, -1.23,.052), (.15,.15,.008),moon,.004)
    emblem.rotation_euler.z = math.pi/4

for index, frame in enumerate(frames):
    if Path("exports/studio/STOP").exists():
        raise SystemExit("Cancelled")
    claims(frame["claims"])
    voters(frame["voters"])
    camera.location = frame["camera"]
    camera.data.lens = 40
    rig["aim"](camera, frame["aim"])
    scene.render.filepath = str((folder/f"{index:04d}.jpg").resolve())
    bpy.ops.render.render(write_still=True)
