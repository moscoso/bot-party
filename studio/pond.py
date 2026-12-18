from mathutils import Vector
import math
import os
import runpy
import sys
from pathlib import Path

root = Path("exports/studio")
lease = (root / "worker.lock").read_text().strip()
assert lease and lease == os.environ.get("BOT_PARTY_WORKER_PID")
folder = root / "pond"
folder.mkdir(exist_ok=True, parents=True)
sys.argv = [sys.argv[0], "--", "--rig", "--wide"]
court = runpy.run_path("studio/loyalty.py")
rig = court["rig"]
scene, camera = rig["scene"], rig["camera"]
scene.render.resolution_x = 310
scene.render.resolution_y = 366
scene.render.resolution_percentage = 100

x = -2.82
seat = rig["Seat"](x, rig["brass"], rig["amber"])
smooth, pose = rig["smooth"], rig["pose"]
for side in (-1, 1):
    rig["block"]((side*.35, 0, .39), (.16, .34, .21), court["stage"]["gold"], .06, seat.head)


def listen(t):
    court["act"](0, False, 0)
    for board in court["boards"]:
        board.location.z = -3

    # The guess is public at 33.365. Anticipation must carry through impact.
    hope = smooth((t-2.2)/2.4)
    track = smooth((t-4.78)/.56)
    recoil = pose(t, 5.37, 5.68, .22)
    miss = smooth((t-5.37)/.22)
    slump = smooth((t-5.8)/.65)
    glance = smooth((t-6.49)/.39)
    blink = pose(t, 1.8, 1.93, .1) + pose(t, 6.21, 6.33, .1)
    yaw = -.28 - .17*track + .64*glance
    lean = .14*hope - .23*recoil - .12*slump
    seat.body.location = (x, -.45*lean, .06*hope-.14*slump)
    seat.body.rotation_euler.z = yaw*.45
    height = 1.32 + .09*hope + .1*recoil - .23*slump + .016*math.sin(3*t)
    seat.head.location = (x-.06*hope+.11*glance, -lean, height)
    seat.head.rotation_euler = (.1*track-.19*recoil+.16*slump-.23*glance, .12-.31*slump, yaw)
    for side, eye, brow in seat.eyes:
        eye.location = (side*.18-.067+.13*glance, -.46, .05-.05*track+.06*glance)
        eye.scale.z = (1-.97*blink)*(.88+.67*miss-.84*slump)
        brow.location = (eye.location.x, -.46, .17+.08*miss-.08*slump+.045*side*glance)
        brow.rotation_euler.y = side*(.2-.59*miss)
    for n, bar in enumerate(seat.mouth):
        edge = ((n-5)/5)**2
        bar.location.z = -.17 + (.025+.055*hope-.128*miss)*edge
        bar.scale.z = 1+3*recoil*(1-edge)
    for side, shoulder, upper, elbow, lower, hand in seat.arms:
        lift = .42 + .47*hope + .14*recoil - .83*smooth((t-5.76-side*.08)/.47)
        shoulder.location = seat.body.location + Vector((side*.43, 0, .55))
        hand.location = (x+side*(.51-.24*lift+.19*recoil), -.66, .19+.78*lift)
        hand.rotation_euler = (-lift, 0, side*lift)
        elbow.location = (shoulder.location+hand.location)/2 + Vector((side*.14, 0, -.17))
        rig["segment"](upper, shoulder.location, elbow.location)
        rig["segment"](lower, elbow.location, hand.location)
    camera.location = (x, -3.22+.23*hope, 1.44)
    camera.data.lens = 46
    rig["aim"](camera, (x-.05, 0, 1.16))


for frame in range(96):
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
