"""Silent reaction to the host. No lip movement or new player speech."""
import math
import os
import runpy
import sys
from pathlib import Path
from mathutils import Vector

root = Path("exports/studio")
contact = "--contact" in sys.argv
folder = root / "two-seats" / ("contact" if contact else "portrait")
folder.mkdir(parents=True, exist_ok=True)
sys.argv = [sys.argv[0], "--", "portrait"]
stage = runpy.run_path("studio/outfit-stage.py")
rig = stage["rig"]
scene, camera, actor = stage["scene"], stage["camera"], stage["right"]
smooth, pose, segment = rig["smooth"], rig["pose"], rig["segment"]
stage["perform"](stage["left"], 11, 0)
for obj in scene.objects:
    if obj == stage["ballot"] or obj.parent == stage["ballot"]:
        obj.hide_render = True
scene.render.resolution_x = 440
scene.render.resolution_y = 480
scene.render.resolution_percentage = 100
scene.cycles.samples = 5

def act(t):
    # Eyes find the host before the torso follows. On "trust", a late
    # double take, a hand on the chest, then an unconvincing smile.
    look = smooth((t-.46)/.19)
    turn = smooth((t-.6)/.46)
    proud = pose(t, 1.12, 2.79, .42)
    glance = pose(t, 2.84, 3.31, .15)
    shock = pose(t, 3.04, 3.68, .24)
    reach = pose(t, 3.39, 5.55 if contact else 4.74, .39)
    sell = smooth((t-4.13)/.43)
    blink = pose(t, .54, .64, .09) + pose(t, 3.9, 4, .09)
    x = .97
    actor.body.location = (x, .105*shock-.06*sell, .07*proud+.03*reach)
    actor.body.rotation_euler.z = -.24*(1-turn)
    actor.head.location = (x-.07*(1-turn)+.085*shock, .16*shock-.13*sell,
                           1.31+.065*proud+.065*shock+.019*math.sin(4*t))
    actor.head.rotation_euler = (-.1*proud+.15*reach-.11*shock, -.19*shock+.14*sell,
                                 -.42*(1-turn)-.21*glance)
    for sign, eye, brow in actor.eyes:
        eye.location = (sign*.18-.062*(1-look)-.09*glance, -.46, .04+.015*shock)
        eye.scale.z = (1-.95*blink)*(1+.39*shock-.28*sell)
        brow.location = (eye.location.x,-.46,.176+.076*shock+.035*reach+.042*sign*sell)
        brow.rotation_euler.y = sign*(.17-.51*reach)+.22*sell
    for i, bar in enumerate(actor.mouth):
        bar.location.z = -.17+(.032+.05*proud-.073*shock-.06*reach+.073*sell)*((i-5)/5)**2
        bar.location.z += .023*sell*(i-5)/5
        bar.scale.z = 1+shock*(1-((i-5)/5)**2)*3
    for sign, shoulder, upper, elbow, lower, hand in actor.arms:
        lift = reach if sign < 0 else 0
        shoulder.location = actor.body.location+Vector((sign*.43,0,.55+.11*lift))
        hand.location = (x+sign*(.38-.28*lift),-.55,.14+.46*lift)
        hand.rotation_euler = (-2.1*lift,0,-.47*lift)
        if contact and sign < 0:
            # Rotate before landing the palm. Follow the chest on the lean.
            touch = smooth((t-3.65)/.24)
            hand.location.y += (.185+actor.body.location.y)*touch
            hand.location.z -= .095*touch
            hand.rotation_euler = (-1.57*lift,-.27*lift,0)
        elbow.location = (shoulder.location+hand.location)/2+Vector((sign*(.16+.12*lift),0,-.14))
        segment(upper,shoulder.location,elbow.location)
        segment(lower,elbow.location,hand.location)
    camera.location = (x,-3.8+.36*sell,1.49)
    camera.data.lens = 59
    stage["aim"](camera,(x,0,1.01+.035*sell))
    if contact:
        camera.data.lens = 55
        stage["aim"](camera,(x,0,.89+.055*sell))

lock = root / "worker.lock"
with lock.open("x") as handle:
    handle.write(str(os.getpid()))
try:
    for index in range(66):
        if (root/"STOP").exists():
            raise SystemExit("Cancelled")
        target = folder / f"{index:04d}.jpg"
        if target.exists():
            continue
        act(index/12)
        temp = target.with_suffix(".part.jpg")
        scene.render.filepath = str(temp.resolve())
        rig["bpy"].ops.render.render(write_still=True)
        temp.replace(target)
finally:
    lock.unlink()
