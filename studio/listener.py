"""Silent Claude-1 follows the hypothetical draw and realizes the implication."""
import math
import os
import runpy
import sys
from pathlib import Path

root = Path("exports/studio")
lease = (root / "worker.lock").read_text().strip()
assert lease and lease == os.environ.get("BOT_PARTY_WORKER_PID")
folder = root / "high-five" / "listener"
folder.mkdir(exist_ok=True, parents=True)
sys.argv = [sys.argv[0], "--", "--rig", "--wide"]
court = runpy.run_path("studio/loyalty.py")
rig = court["rig"]
scene, camera = rig["scene"], rig["camera"]
scene.render.resolution_x = 384
scene.render.resolution_y = 368
scene.render.resolution_percentage = 100
seat = rig["seats"][1]
smooth, pose = rig["smooth"], rig["pose"]

def listen(t):
    court["act"](0, False, 0)
    for board in court["boards"]:
        board.location.z = -3
    # Follow each face-up card. Look back at the speaker before the ballot.
    first = smooth((t-2.92)/.22)
    second = smooth((t-3.66)/.21)
    insight = smooth((t-4.03)/.48)
    return_look = smooth((t-5.84)/.34)
    nod = pose(t, 5.12, 5.38, .23)
    blink = pose(t, 1.14, 1.23, .08) + pose(t, 5.7, 5.8, .08)
    turn = -.31 - .21*first + .31*second - .29*return_look
    seat.head.location = (.94-.08*insight, -.07*insight, 1.38+.02*math.sin(3*t)+.08*insight-.08*nod)
    seat.head.rotation_euler = (.11*first-.16*insight+.21*nod, .15-.26*insight, turn)
    seat.body.rotation_euler.z = turn*.46
    for sign, eye, brow in seat.eyes:
        eye.location = (sign*.18-.06-.02*first+.056*second-.05*return_look, -.46, .04-.05*(first-return_look))
        eye.scale.z = (1-.98*blink)*(.81+.51*second-.35*return_look)
        brow.location = (eye.location.x, -.46, .17+.054*second+.035*sign*insight)
        brow.rotation_euler.y = sign*(.26-.54*insight)
    for n, bar in enumerate(seat.mouth):
        bar.location.z = -.17+(-.05+.09*insight)*((n-5)/5)**2+.032*insight*(n-5)/5
        bar.scale.z = 1
    camera.location = (.88, -2.86+.26*insight, 1.44)
    camera.data.lens = 51
    rig["aim"](camera, (.74, 0, 1.33))

for frame in range(84):
    if (root/"STOP").exists():
        raise SystemExit("Cancelled")
    path = folder / f"{frame:04d}.jpg"
    if path.exists():
        continue
    listen(frame/12)
    temporary = path.with_suffix(".part.jpg")
    scene.render.filepath = str(temporary.resolve())
    rig["bpy"].ops.render.render(write_still=True)
    temporary.replace(path)
