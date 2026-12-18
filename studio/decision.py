"""President GPT-4 must choose a target. Props illustrate public action 767."""
import json
import math
import os
import runpy
import sys
from pathlib import Path
from mathutils import Vector

root = Path("exports/studio")
clean = "--coverage" in sys.argv
folder = root / ("decision-coverage" if clean else "decision")
folder.mkdir(exist_ok=True)
sys.argv = [sys.argv[0], "--", "--wide", "--rig"]
table = runpy.run_path("studio/loyalty.py")
rig = table["rig"]
scene, camera = table["scene"], table["camera"]
block, pivot, lettering = table["block"], table["pivot"], table["lettering"]
pose, smooth, segment = rig["pose"], rig["smooth"], rig["segment"]
witness, accused = rig["seats"]
ivory = rig["surface"]("Enamel", (.88,.82,.65), .32)
president = rig["Seat"](2.86, ivory, rig["mint"])
navy = table["stage"]["navy"]
gold = table["stage"]["gold"]
for side in (-1,1):
    block((side*.52,0,0),(.15,.53,.51),gold,.065,president.head)
    block((side*.29,-.255,.56),(.11,.065,.42),navy,.022,president.body).rotation_euler.y=side*.43
block((0,.02,.39),(.67,.67,.15),navy,.06,president.head)
name = pivot((3.07,-1.04,.17))
block((0,0,0),(1.18,.105,.29),navy,.035,name)
lettering(name,"GPT-4",0,.22)
console = pivot((2.02,-.92,.16))
block((0,0,0),(.71,.53,.29),navy,.04,console)
block((0,-.235,0),(.7,.065,.265),navy,.02,console)
label = pivot((2.02,-1.136,.16))
lettering(label,"GPT-2",0,.16)
key = block((2.02,-.92,.39),(.60,.42,.18),rig["red"],.045)
rim = block((2.02,-.92,.30),(.67,.5,.05),gold,.02)
light = rig["surface"]("Locked", (1,.042,.01),0,3.4)
levels = json.loads((root/"decision/levels.json").read_text())

def direct(t, voice):
    # Preserve the two original seats. Shift attention back to the first
    # claim when GPT-4 says "investigation", then down to the key.
    table["act"](t+3,False,0)
    examine = pose(t,2.42,4.18,.43)
    sorry = pose(t,5.54,6.94,.38)
    lower = pose(t,6.92,8.75,.38)
    press = smooth((t-8.76)/.16)
    lift = smooth((t-6.33)/.69)
    commit = smooth((t-8.45)/.34)
    alarm = smooth((t-.61)/.46)
    for seat, follow in [(accused,alarm),(witness,smooth((t-1.07)/.43))]:
        target = seat == accused
        glance = pose(t,2.77,4.21,.27) if target else 0
        down = smooth((t-7.1)/.37)
        seat.head.rotation_euler.z = .44*follow-.94*glance
        seat.head.rotation_euler.x = .22*glance+.35*down
        seat.head.location.z -= .07*down
        seat.body.rotation_euler.z = .17*follow
        for sign, eye, brow in seat.eyes:
            eye.location.x = sign*.18+.068*follow-.14*glance
            eye.location.z -= .053*down
            eye.scale.z *= 1+.33*down
            brow.location.x = eye.location.x
            brow.rotation_euler.y = sign*(.16+.29*follow)
        for n, bar in enumerate(seat.mouth):
            bar.location.z = -.17+(.056-.086*follow-.04*down)*((n-5)/5)**2
    x = 2.86
    president.body.location = (x-.08*lift,-.09*lift,.023*math.sin(t*3))
    president.body.rotation_euler.z = -.25
    president.head.location = (x-.12*examine-.09*lift,-.12*lift,1.34-.115*sorry-.047*lower+.02*math.sin(t*5))
    president.head.rotation_euler = (.24*sorry+.39*lower,-.17*sorry-.08*examine,-.44-.28*examine+.2*lower)
    blink = pose(t,1.55,1.66,.08)+pose(t,5.87,6.04,.09)
    for sign, eye, brow in president.eyes:
        eye.location = (sign*.18-.056-.024*examine,-.46,.033-.069*lower)
        eye.scale.z = (1-.96*blink)*(1-.21*examine)
        brow.location = (eye.location.x,-.46,.19+.025*sorry)
        brow.rotation_euler.y = sign*(.45*sorry-.26*examine+.13)
    for n, bar in enumerate(president.mouth):
        edge=((n-5)/5)**2
        bar.location.z=-.158-.036*edge
        bar.scale.z=1+voice*6*(1-edge)
    key.location.z=.39-.087*press
    key.data.materials[0]=light if press>.8 else rig["red"]
    for sign, shoulder, upper, elbow, lower_arm, hand in president.arms:
        shoulder.location=president.body.location+Vector((sign*.43,0,.55))
        hand.location=(x+sign*.42,-.56,.135)
        if sign<0:
            hand.location=(2.44-.42*lift,-.56-.27*lift,.135+.68*lift-.265*commit-.087*press)
            hand.rotation_euler.x=-.17*lift*(1-commit)
        elbow.location=(shoulder.location+hand.location)/2+Vector((sign*.14,0,-.136))
        segment(upper,shoulder.location,elbow.location)
        segment(lower_arm,elbow.location,hand.location)
    camera.location=(1.91,-6.8,1.57)
    camera.data.lens=44
    focus=(1.91,0,.84)
    if (2.52<=t<4.37) or (clean and (t<4.37 or 6.75<=t<7.75)):
        camera.location=(.85,-7.56,1.86)
        camera.data.lens=36
        focus=(.94,0,.86)
    elif 4.37<=t<6.75:
        camera.location=(1.18,-4.18,1.68)
        camera.data.lens=53
        focus=(2.52,0,1.24)
        if clean:
            camera.location=(2.25,-4.55,1.62)
            camera.data.lens=49
            focus=(2.92,0,1.27)
    elif t>=7.75:
        camera.location=(1.48,-3.5,1.75)
        camera.data.lens=48
        focus=(2.02,-.9,.44)
        if clean:
            camera.location=(1.96,-3.74,1.81)
            camera.data.lens=45
            focus=(2.02,-.91,.36)
    rig["aim"](camera,focus)

lock=root/"worker.lock"
with lock.open("x") as f:
    f.write(str(os.getpid()))
try:
    for i,volume in enumerate(levels):
        if (root/"STOP").exists():
            raise SystemExit("Cancelled")
        target=folder/f"{i:04d}.jpg"
        if target.exists():
            continue
        direct(i/12,volume)
        temp=target.with_suffix(".part.jpg")
        scene.render.filepath=str(temp.resolve())
        rig["bpy"].ops.render.render(write_still=True)
        temp.replace(target)
finally:
    lock.unlink()
