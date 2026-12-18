"""A staged reconstruction of the two public hand claims, events 360 and 366."""
import json
import math
import os
import runpy
import sys
from pathlib import Path
from mathutils import Vector

root = Path("exports/studio")
insert = "--insert" in sys.argv
finish = "--finish" in sys.argv or insert
tray = "--tray" in sys.argv or finish
folder = root / ("policy-finish" if finish else "policy-tray" if tray else "policy-slot")
if insert:
    folder = root / "policy-insert"
folder.mkdir(exist_ok=True)
sys.argv = [sys.argv[0], "--", "portrait"]
stage = runpy.run_path("studio/outfit-stage.py")
rig = stage["rig"]
bpy, scene, camera = rig["bpy"], rig["scene"], rig["camera"]
block, pivot, segment = rig["block"], rig["pivot"], rig["segment"]
smooth, pose = rig["smooth"], rig["pose"]
claude, gpt = rig["seats"]
for obj in scene.objects:
    if obj == stage["ballot"] or obj.parent == stage["ballot"] or abs(obj.location.y+.99)<.001:
        obj.hide_render = True
scene.cycles.samples = 4
font = bpy.data.fonts.load("C:/Windows/Fonts/arialbd.ttf")
cream = rig["surface"]("Warm ivory",(1,.94,.84),0,1.4)

def text(parent, words, size, depth):
    bpy.ops.object.text_add()
    obj = bpy.context.object
    obj.parent = parent
    obj.location = (0,-depth,0)
    obj.rotation_euler.x = math.pi/2
    obj.data.font = font
    obj.data.body = words
    obj.data.align_x = obj.data.align_y = "CENTER"
    obj.data.size = size
    obj.data.materials.append(cream)

for x,name in [(-1.02,"CLAUDE-1"),(1.02,"GPT-2")]:
    mount = pivot((x,-1.33,.15))
    block((0,0,0),(1.36,.10,.26),stage["navy"],.028,mount)
    text(mount,name,.183,.053)
cards=[]
for i, letter in enumerate("LFF"):
    card = pivot((0,0,0))
    block((0,0,0),(.41,.048,.52),rig["blue" if i==0 else "red"],.026,card)
    text(card,letter,.364,.026)
    if insert:
        title = pivot((0,0,-.184))
        title.parent = card
        text(title,"LIBERAL" if i==0 else "FASCIST",.069,.026)
    cards.append(card)
# The card falls between the two rails, behind the front of the box.
bin_front = pivot((0,-1.08,.22))
block((0,0,0),(.57,.12,.43),stage["navy"],.024,bin_front)
if finish:
    badge = pivot((0,-1.305,.128))
    block((0,0,0),(.48,.064,.162),stage["navy"],.018,badge)
    text(badge,"BIN",.141,.035)
else:
    text(bin_front,"BIN",.154,.064)
block((0,-.82,.22),(.57,.12,.43),stage["navy"],.022)
for y in [-1.08,-.82]:
    block((0,y,.45),(.61,.13,.045),stage["gold"],.012)

if tray:
    block((0,-1.214,.24),(3.35,.092,.055),stage["gold"],.012)
    block((.51,-.95,.17),(.348,.15,.33),stage["navy"],.02)
    block((.51,-.95,.33),(.39,.17,.048),stage["gold"],.009)
    carriage=pivot((1.215,-1.205,.287))
    block((0,0,0),(1.01,.135,.08),stage["navy"],.016,carriage)
    block((0,-.06,.046),(1.01,.032,.052),stage["gold"],.009,carriage)

def direct(t, volume):
    carry = smooth((t-1.6)/.79)
    drop = min(1,max(0,(t-2.53)/.47))
    raised = .53*math.sin(math.pi*carry)+.29*carry
    if tray:
        raised = .245*math.sin(math.pi*carry)+.31*carry
    cards[0].location=(.48*(1-carry),-.95,.596+raised-1.25*drop*drop)
    cards[0].rotation_euler.y=-.12*math.sin(math.pi*carry)
    for i in [1,2]:
        send = smooth((t-3.02-.075*i)/.7)
        cards[i].location=(.48+.49*i-2.19*send,-1.205,.574+.036*math.sin(math.pi*send))
        if tray:
            carriage.location.x=1.215-2.19*smooth((t-3.04)/.78)
            cards[i].location=(carriage.location.x+(i-1.5)*.49,-1.205,.586)
    for actor, side in [(claude,1),(gpt,-1)]:
        speaking = (t<3.91)==(actor==gpt)
        x=-side*.98
        shock = pose(t,2.58,3.94,.23) if actor==claude else 0
        jab = pose(t,4.57,5.61,.26)+.6*pose(t,6.05,6.67,.28) if actor==claude else 0
        flinch = pose(t,4.77,5.4,.23) if actor==gpt else 0
        glare = smooth((t-3.8)/.34) if actor==claude else 0
        down = pose(t,1.21 if actor==gpt else 1.65,3.6,.45)
        turn = smooth((t-3.66)/.4)
        lean = .16*jab-.15*shock-.16*flinch
        actor.body.location=(x,-lean,.018*math.cos(t*4+x))
        actor.body.rotation_euler.z=side*(.07+.22*turn)
        actor.head.location=(x+side*lean,-lean,1.355+.08*shock-.08*down+.018*math.sin(4*t))
        actor.head.rotation_euler=(.29*down-.15*shock,side*(.14*glare-.15*flinch),side*(.12+.32*turn+.23*down))
        blink=pose(t,1.32+side*.24,1.41+side*.24,.09)+pose(t,5.7+side*.18,5.8+side*.18,.09)
        for sign,eye,brow in actor.eyes:
            eye.location=(sign*.18+side*(.056+.034*jab),-.46,.036-.081*down)
            eye.scale.z=(1-.94*blink)*(1+.49*shock+.35*flinch-.17*glare)
            brow.location=(eye.location.x,-.46,.184+.063*shock+.041*flinch)
            brow.rotation_euler.y=sign*(.13-.59*glare+.29*flinch)
        for i,bar in enumerate(actor.mouth):
            edge=((i-5)/5)**2
            bar.location.z=-.17+edge*(.04-.12*glare-.055*shock-.03*flinch)
            bar.scale.z=1+(volume*5*speaking+shock*3)*(1-edge)
        for sign,shoulder,upper,elbow,lower,hand in actor.arms:
            shoulder.location=actor.body.location+Vector((sign*.43,0,.55))
            hand.location=(x+sign*.45,-.6,.14)
            hand.rotation_euler=(0,0,0)
            if actor==gpt and sign==-1:
                grip=pose(t,.85,2.62,.49)
                hand.location=(.53+grip*(cards[0].location.x-.53),-.6-.27*grip,.14+grip*(.67+raised))
                hand.rotation_euler.x=-.56*grip
                if tray:
                    # Reach over the upper edge before curling the fingers.
                    lift=pose(t,.69,2.88,.47)
                    hand.location.y=-.53-.256*grip
                    hand.location.z=.14+lift*(.798+raised)
                    hand.rotation_euler.x=.27*grip
            if actor==claude and sign==1:
                hand.location=(x+.43+.72*jab,-.62-.14*jab,.14+.8*jab)
                hand.rotation_euler=(-.61*jab,0,1.35*jab)
            elbow.location=(shoulder.location+hand.location)/2+Vector((sign*.15,0,-.14))
            segment(upper,shoulder.location,elbow.location)
            segment(lower,elbow.location,hand.location)
    camera.location=(0,-7.13,1.58)
    camera.data.lens=44
    focus=(0,0,.87)
    if 1.74<t<3.07:
        camera.location=(.28,-4.3,1.78)
        camera.data.lens=39
        focus=(.39,-.97,.76)
        if tray:
            camera.data.lens=32
            focus=(.39,-.97,.81)
        if insert:
            camera.location=(.15,-5.3,1.61)
            camera.data.lens=33
            focus=(.05,-.95,.822)
    elif 5.78<t:
        camera.location=(.74,-4.2,1.52)
        camera.data.lens=46
        focus=(-.76,0,1.23)
        if tray:
            camera.location=(-.63,-4.24,1.53)
            focus=(-1.1,0,1.28)
        if finish:
            camera.location=(-1.05,-4.42,1.51)
            focus=(-.96,0,1.25)
            camera.data.lens=49
        if insert:
            camera.location=(-1.55,-4.38,1.47)
            focus=(-1.23,0,1.25)
    rig["aim"](camera,focus)

levels=json.loads((root/"policy-slot/levels.json").read_text())
lock=root/"worker.lock"
with lock.open("x") as f:
    f.write(str(os.getpid()))
try:
    for i,level in enumerate(levels):
        if (root/"STOP").exists():
            raise SystemExit("Cancelled")
        target=folder/f"{i:04d}.jpg"
        if target.exists():
            continue
        direct(i/12,level)
        temp=target.with_suffix(".part.jpg")
        scene.render.filepath=str(temp.resolve())
        bpy.ops.render.render(write_still=True)
        temp.replace(target)
finally:
    lock.unlink()
