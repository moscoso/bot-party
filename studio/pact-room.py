"""Stage both sides of a public promise against the same table and lights."""
import json
import os
import runpy
import sys
from pathlib import Path

root = Path("exports/studio")
assert (root / "worker.lock").read_text().strip() == os.environ["BOT_PARTY_WORKER_PID"]
folder = Path(sys.argv[-1])
frames = json.loads((folder / "acting.json").read_text())
sys.argv = [sys.argv[0], "--", "rig"]
rig = runpy.run_path("studio/discard-stage.py")
scene, camera = rig["scene"], rig["camera"]
block, surface = rig["block"], rig["surface"]
for obj in scene.objects:
    if obj.type == "MESH":
        obj.hide_render = True


def pair(key):
    return runpy.run_path("studio/echo-stage.py", init_globals={
        "shared_rig": rig, "first_pose": frames[0][key]
    })


rivals = pair("rivals")
voters = pair("voters")
race = "spectrum" in frames[0]
if race:
    celebrate = runpy.run_path("studio/spectrum.py")["prepare"](rig, rivals, voters, "offer" in frames[0]["spectrum"])
else:
    rivals["blue"].x = -2.31
    rivals["red"].x = 2.31
scene.render.resolution_x = 960
scene.render.resolution_y = 320
scene.cycles.samples = 4

# Warm trim and three stepped tiers behind the seats give the wide shot depth.
oak = surface("Oiled walnut", (.17, .053, .026), .18)
baize = surface("Blue baize", (.012, .065, .102), .12)
navy = voters["navy"]
block((0, -.94, -.1), (8.7, 2.54, .16), oak, .07)
block((0, -.97, -.027), (8.53, 2.38, .064), baize, .026)
for x in (-3.12, -1.55, 0, 1.55, 3.12):
    block((x, -1, .007), (.013, 2.15, .006), rig["brass"], .002)
for tier in range(3):
    z = .27 + tier * .71
    y = 1.25 + tier * .83
    block((0, y, z), (13, .57, .69), navy, .075)
    block((0, y-.3, z+.24), (13, .05, .024), rig["amber"], .01)
    for i in range(-10, 11):
        back = block((i*.59 + (tier%2)*.29, y+.28, z+.54),
                     (.52, .38, .69), oak if tier%2 else baize, .12)
        back.rotation_euler.x = -.12
block((0, 4.3, 2.7), (16, .36, 6), navy, .08)
for i in range(-9, 10):
    block((i*.71, 4, 2.6), (.064, .12, 4.5), rig["steel"], .025)

for index, frame in enumerate(frames):
    if (root / "STOP").exists():
        raise SystemExit("Cancelled")
    path = folder / f"{index:04d}.jpg"
    if path.exists():
        continue
    rivals["pose_pair"](frame["rivals"])
    voters["pose_pair"](frame["voters"])
    if race:
        celebrate(frame["spectrum"])
    camera.location = frame["camera"]
    camera.data.lens = 43
    rig["aim"](camera, frame["target"])
    temporary = path.with_suffix(".part.jpg")
    scene.render.filepath = str(temporary.resolve())
    rig["bpy"].ops.render.render(write_still=True)
    temporary.replace(path)
