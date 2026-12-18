"""Two GPT seats. The same physical placard carries the claim and final role."""
import json
import math
import os
import runpy
import sys
from pathlib import Path
from mathutils import Vector

root = Path("exports/studio")
carry = "--carry" in sys.argv
wide = "--wide" in sys.argv or carry
rig_only = "--rig" in sys.argv
folder = root / ("loyalty-wide" if wide else "loyalty")
if carry:
    folder = root / "decision-carry"
folder.mkdir(exist_ok=True)
sys.argv = [sys.argv[0], "--", "portrait"]
stage = runpy.run_path("studio/outfit-stage.py")
rig = stage["rig"]
bpy, scene, camera = rig["bpy"], rig["scene"], rig["camera"]
block, pivot = rig["block"], rig["pivot"]
smooth, pose, segment = rig["smooth"], rig["pose"], rig["segment"]
left, right = rig["seats"]
for obj in scene.objects:
    if obj == stage["ballot"] or obj.parent == stage["ballot"] or abs(obj.location.y+.99)<.001:
        obj.hide_render = True
scene.render.resolution_percentage = 80
scene.cycles.samples = 4
# GPT-1 wears a wider, brushed pewter shell. Reserve amber for Claude.
pewter = rig["surface"]("Pewter", (.24,.36,.48), .65)
for obj in scene.objects:
    if obj.parent == left.head and obj.location.z > .38:
        obj.hide_render = True
    if obj.parent and obj.active_material == rig["brass"]:
        obj.active_material = pewter
block((0,0,.37),(1.14,.72,.18),pewter,.07,left.head)
for side in (-1,1):
    block((side*.55,0,.03),(.17,.44,.62),pewter,.07,left.head)
font = bpy.data.fonts.load("C:/Windows/Fonts/arialbd.ttf")
ink = rig["surface"]("Type", (1,.95,.8),0,1.2)

def lettering(parent, text, z, size):
    bpy.ops.object.text_add()
    obj = bpy.context.object
    obj.parent = parent
    obj.location = (0,-.061,z)
    obj.rotation_euler.x = math.pi/2
    obj.data.font = font
    obj.data.body = text
    obj.data.align_x = obj.data.align_y = "CENTER"
    obj.data.size = size
    obj.data.materials.append(ink)

boards=[]
for i, x in enumerate((-.94,.94)):
    mount=pivot((x,-1.04,.17))
    block((0,0,0),(1.41,.105,.29),stage["navy"],.035,mount)
    lettering(mount,"GPT-"+str(i+1),0,.226)
    board=pivot((x,-1.04,.52))
    boards.append(board)
    for back in (False,True):
        face=pivot((0,0,0))
        face.parent=board
        face.rotation_euler.z=math.pi if back else 0
        color=rig["red"] if back else (stage["navy"] if i else rig["blue"])
        block((0,-.026,0),(1.4,.051,.335),color,.022,face)
        words=("FASCIST","HITLER") if back else ("LIBERAL?","CLAIM")
        lettering(face,words[i],0,.228)

def act(t, reveal, volume):
    point=0 if reveal else pose(t,.42,2.35,.44)
    for i, seat in enumerate((left,right)):
        direction=1 if not i else -1
        x=-direction*.94
        if reveal:
            turn=smooth((t-(5.26 if not i else .85))/.48)
            follow=pose(t,1.15,3.55,.33) if not i else pose(t,3.32,5.65,.49)
            glance=pose(t,4.44,5.67,.25) if not i else pose(t,.48,1.64,.19)
            worry=turn if i else .48*follow+turn
            yaw=direction*(.52*follow+.09)
            if carry:
                # Continue the look toward the button, then settle into the
                # original poses before the second player's reaction.
                remaining = 1-smooth((t-.74)/.78)
                worry = max(worry, (.82 if i else .48)*remaining)
                yaw += (.44-yaw)*(1-smooth(t/.57))
                glance = max(glance, .8*(1-smooth(t/.52)))
            boards[i].rotation_euler.z=math.pi*turn
        else:
            follow=pose(t,.26 if i else .49,1.63,.32)
            glance=pose(t,1.18,1.88,.18) if not i else 0
            worry=0
            yaw=direction*(.09+.44*follow)
            boards[i].rotation_euler.z=0
            if not i:
                boards[i].location.z=.52-.95*(1-smooth((t-.60)/.42))
        blink=pose(t,1.82+i*.55,1.92+i*.55,.095)
        seat.body.location=(x,.09*worry,.016*math.cos(t*3+x)-.055*worry)
        seat.body.rotation_euler.z=yaw*.43
        seat.head.location=(x+direction*.082*follow,.11*worry,1.37-.11*worry-.065*glance+.025*math.sin(4*t+x))
        seat.head.rotation_euler=(.37*glance+.13*worry,direction*(.13*follow-.12*worry),yaw)
        for sign, eye, brow in seat.eyes:
            eye.location=(sign*.18+direction*.07*follow,-.46,.045-.077*glance)
            eye.scale.z=(1-.94*blink)*(1+.31*worry-.23*glance)
            brow.location=(eye.location.x,-.46,.18+.048*worry+.022*sign*follow)
            brow.rotation_euler.y=sign*(.14+.35*worry)
        for n, bar in enumerate(seat.mouth):
            edge=((n-5)/5)**2
            bar.location.z=-.17+(.055-.13*worry)*edge
            bar.scale.z=1+volume*6*(1-edge) if i and not reveal else 1
        for side, shoulder, upper, elbow, lower, hand in seat.arms:
            lift=point if i and side==-1 else 0
            shoulder.location=seat.body.location+Vector((side*.43,0,.55))
            hand.location=(x+side*(.47+.69*lift),-.6-.15*lift,.14+.72*lift)
            hand.rotation_euler=(-1.1*lift,0,-1.15*lift)
            if wide and lift:
                hand.location.x += .24*lift
                hand.location.z -= .12*lift
                hand.rotation_euler.x = -.31*lift
            elbow.location=(shoulder.location+hand.location)/2+Vector((side*.12,0,-.18))
            segment(upper,shoulder.location,elbow.location)
            segment(lower,elbow.location,hand.location)
    camera.location=(.04,-6.8,1.58)
    camera.data.lens=44 if wide else 50
    rig["aim"](camera,(0,0,.845 if wide else .91))

def render_frames():
    levels=json.loads((root/"loyalty/levels.json").read_text())
    for frame in (range(20) if carry else range(124)):
        if (root/"STOP").exists():
            raise SystemExit("Cancelled")
        target=folder/f"{frame:04d}.jpg"
        if target.exists():
            continue
        if carry:
            act(frame/12,True,0)
        else:
            act((frame-36 if frame>=36 else frame)/12,frame>=36,levels[frame] if frame<36 else 0)
        temp=target.with_suffix(".part.jpg")
        scene.render.filepath=str(temp.resolve())
        bpy.ops.render.render(write_still=True)
        temp.replace(target)

if not rig_only:
    lock=root/"worker.lock"
    with lock.open("x") as f:
        f.write(str(os.getpid()))
    try:
        render_frames()
    finally:
        lock.unlink()
