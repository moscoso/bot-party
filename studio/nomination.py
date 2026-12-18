"""Staged nomination. Both hands follow the same brass marker during the handoff."""
import math
import os
import runpy
import sys
from pathlib import Path
from mathutils import Vector

root = Path("exports/studio")
lease = (root / "worker.lock").read_text().strip()
assert lease and lease == os.environ.get("BOT_PARTY_WORKER_PID")
wide = "--names" in sys.argv
folder = root / ("nomination-names" if wide else "nomination")
sys.argv = [sys.argv[0], "--", "--rig", "--wide"]
court = runpy.run_path("studio/loyalty.py")
rig = court["rig"]
scene, camera = rig["scene"], rig["camera"]
smooth, pose = rig["smooth"], rig["pose"]
left, right = rig["seats"]
marker = rig["pivot"]((0, 0, 0))
rig["block"]((0, 0, 0), (.77, .11, .38), court["stage"]["gold"], .05, marker)
court["lettering"](marker, "PICK", 0, .22)
for obj in scene.objects:
    if obj.parent == marker and obj.type == 'FONT':
        obj.data.materials[0] = court["stage"]["navy"]

def animate(t, volume):
    court["act"](0, False, 0)
    for board in court["boards"]:
        board.location.z = -3
    give = smooth((t-.48)/.87)
    take = smooth((t-1.69)/.83)
    rise = pose(t,.18,2.24,.45)
    marker.location = (-.78+.78*give+.78*take, -.79, .54+.33*rise)
    marker.rotation_euler.y = -.13*math.sin(math.pi*give)+.13*math.sin(math.pi*take)
    for i, seat in enumerate((left, right)):
        side = 1 if not i else -1
        x = -.94*side
        glance = pose(t,.16+i*.55,1.04+i*1.33,.25)
        nod = pose(t,2.61,2.83,.23) if i else pose(t,3.19,3.4,.2)
        delight = smooth((t-1.35)/.45) if i else .55
        seat.head.rotation_euler = (.22*glance+.23*nod,side*(.10-.18*delight),side*(.42-.18*glance))
        seat.head.location = (x+side*.07*rise,-.08*rise,1.4-.075*nod+.02*math.sin(t*4+i))
        seat.body.rotation_euler.z = side*.18
        blink = pose(t, 2.4+i*.4, 2.5+i*.4, .09)
        for sign, eye, brow in seat.eyes:
            eye.location = (sign*.18+side*.066, -.46, .04-.08*glance)
            eye.scale.z = (1-.95*blink)*(1+.33*delight)
            brow.location = (eye.location.x,-.46,.18+.03*sign*delight)
        for n, bar in enumerate(seat.mouth):
            edge = ((n-5)/5)**2
            bar.location.z = -.17+.075*delight*edge
            bar.scale.z = 1+volume*6*(1-edge) if not i else 1
        for sign, shoulder, upper, elbow, lower, hand in seat.arms:
            if sign != side:
                continue
            grip = smooth((t-1.03)/.48) if i else 1-smooth((t-1.53)/.32)
            target = marker.matrix_basis @ Vector((-side*.4,0,0))
            rest = Vector((x+side*.44,-.61,.16))
            hand.location = rest.lerp(target,grip)
            hand.rotation_euler = (-.64*grip,0,side*1.28*grip)
            elbow.location = (shoulder.location+hand.location)/2+Vector((-side*.15,0,-.17))
            rig["segment"](upper,shoulder.location,elbow.location)
            rig["segment"](lower,elbow.location,hand.location)
    camera.location = (-.3+.52*give,-6.36,1.56)
    camera.data.lens = 38-1.5*rise if wide else 47-4*rise
    rig["aim"](camera,(0,0,.89 if wide else .95))

for frame, level in enumerate((folder/"levels.bin").read_bytes()):
    if (root/"STOP").exists():
        raise SystemExit("Cancelled")
    path = folder / f"{frame:04d}.jpg"
    if path.exists():
        continue
    animate(frame/12,level/255)
    temp = path.with_suffix(".part.jpg")
    scene.render.filepath = str(temp.resolve())
    rig["bpy"].ops.render.render(write_still=True)
    temp.replace(path)
