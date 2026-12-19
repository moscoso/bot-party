"""Local Blender set for the public word match. Poses and cues come from TypeScript."""
import json
import math
import runpy
import sys
from pathlib import Path

import bpy

folder = Path(sys.argv[-1])
timeline = json.loads((folder / "frames.json").read_text())
sys.argv = [sys.argv[0], "--", "rig"]
rig = runpy.run_path("studio/discard-stage.py")
acting = runpy.run_path("studio/echo-stage.py", init_globals={
    "shared_rig": rig, "first_pose": {"blue": {}}
})
scene, camera = rig["scene"], rig["camera"]
for obj in list(scene.objects):
    if obj.type in ("MESH","FONT","CURVE"):
        obj.hide_render = True
scene.render.resolution_x = 720
scene.render.resolution_y = 400
scene.cycles.samples = 2
block, joint, surface = rig["block"], rig["joint"], rig["surface"]
midnight = surface("Indigo", (.013,.016,.064), .42)
brass = surface("Brass", (.96,.45,.06), .73)
white = surface("Studio light", (1,.83,.52), 0, 2)
lights = [surface("Ice", (.04,.55,1), .12, 1.4),surface("Coral", (1,.07,.12),.12,1.4)]
block((0,4,2),(25,.2,12),midnight)
for sign in (-1,1):
    lamp = lights[int(sign>0)]
    center = sign*1.91
    # Concentric illuminated proscenium and paired desks.
    for radius in (1.95,2.12,2.3):
        bpy.ops.mesh.primitive_torus_add(major_radius=radius,minor_radius=.027,
            major_segments=56,minor_segments=6,location=(center,2.2,.36),rotation=(math.pi/2,0,0))
        bpy.context.object.data.materials.append(lamp)
    for i in range(12):
        block((sign*(.25+i*.48),3.4,1.65),(.11,.13,3.5),brass,.04)
    block((sign*1.81,-.76,-.36),(3.58,1.63,.72),midnight,.12)
    for z in (-.14,-.26):
        block((sign*1.81,-1.575,z),(3.31,.035,.045),lamp,.015)
    for i in range(5):
        joint((sign*.22,1.45,.5+i*.42),.042,white)

seats = []
buttons = []
for index, spec in enumerate(timeline["seats"]):
    x = spec["x"]
    paint = surface(spec["name"],spec["color"],.36)
    team = lights[index//2]
    seat = rig["Seat"](x,paint,team)
    seat.head.scale = spec["scale"]
    if index in (0,3):
        # The clue givers wear a gold headset and a boom microphone.
        side = 1 if index==0 else -1
        for ear in (-1,1):
            block((ear*.56,0,0),(.16,.39,.52),brass,.07,seat.head)
        block((side*.52,-.27,-.12),(.045,.61,.05),brass,.018,seat.head)
        joint((side*.48,-.56,-.12),.075,white,seat.head)
    elif index==1:
        block((0,-.1,.43),(1.13,1.1,.105),paint,.045,seat.head)
        block((0,-.65,.43),(1,.04,.045),team,.015,seat.head)
    else:
        for side in (-1,1):
            block((side*.32,0,.5),(.18,.26,.35),brass,.05,seat.head).rotation_euler.y = side*.42
            joint((side*.39,0,.68),.067,team,seat.head)
    seats.append(seat)
    if index in (1,2):
        block((x,-.95,.07),(.68,.61,.13),brass,.06)
        buttons.append(block((x,-.95,.18),(.52,.46,.15),team,.07))

for frame in timeline["frames"]:
    if Path("exports/studio/STOP").exists():
        raise SystemExit("Cancelled")
    path = folder / ("%05d.jpg" % frame["index"])
    if path.exists():
        continue
    for index,(seat,pose) in enumerate(zip(seats,frame["actors"])):
        acting["act"](seat,frame["time"],pose)
        seat.head.rotation_euler.z = pose["yaw"]
        seat.head.rotation_euler.x += pose["nod"]
        seat.body.rotation_euler.z = pose["yaw"]*.4
        if index not in (1,2):
            continue
        button = buttons[index-1]
        button.location.z = .18-.075*pose["press"]
        button.data.materials[0] = white if pose["press"]>.45 else lights[index//2]
        for side,shoulder,upper,elbow,lower,hand in seat.arms:
            if side != (1 if index==1 else -1):
                continue
            offset = .148 if folder.name == "word-contact" else .18
            target = rig["Vector"]((seat.x,-.95,button.location.z+offset))
            hand.location = hand.location.lerp(target,pose["reach"])
            elbow.location = (shoulder.location+hand.location)/2+rig["Vector"]((side*.23,0,-.12))
            rig["segment"](upper,shoulder.location,elbow.location)
            rig["segment"](lower,elbow.location,hand.location)
    camera.location = frame["eye"]
    camera.data.lens = 40
    rig["aim"](camera,frame["aim"])
    scene.render.filepath = str(path.resolve())
    bpy.ops.render.render(write_still=True)
