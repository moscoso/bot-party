"""The night court. All dialogue, camera cues and public evidence come from TypeScript."""
import json
import math
import runpy
import sys
from pathlib import Path

import bpy
from mathutils import Vector

folder = Path(sys.argv[-1])
production = json.loads((folder / "direction.json").read_text())
sys.argv = ["blender", "--", "rig"]
rig = runpy.run_path("studio/discard-stage.py")
scene, camera = rig["scene"], rig["camera"]
for obj in scene.objects:
    if obj.type == "MESH":
        obj.hide_render = True
scene.cycles.samples = 3
scene.cycles.max_bounces = 3
scene.cycles.denoiser = "OPTIX"
scene.render.resolution_x = 768
scene.render.resolution_y = 360
block, surface, pivot = rig["block"], rig["surface"], rig["pivot"]
ink = surface("Midnight enamel",(.009,.012,.036),.38)
wall = surface("Indigo",(.036,.018,.115),.23)
gold = rig["brass"]
light = surface("Ivory",(1,.85,.55),0,1.4)
wine = surface("Velvet",(.22,.01,.046),.05)
moon = surface("Harvest moon",(1,.47,.12),0,2.1)
steel = rig["steel"]
paints = [rig["jade"],surface("Amber",(.98,.22,.035),.42)]
lights = [rig["mint"],rig["amber"]]

def letters(text, xyz, size, color, parent=None):
    bpy.ops.object.text_add()
    obj = bpy.context.object
    obj.parent = parent
    obj.location = xyz
    obj.rotation_euler.x = math.pi/2
    obj.data.body = text
    obj.data.align_x = obj.data.align_y = "CENTER"
    obj.data.size = size
    obj.data.extrude = .007
    obj.data.materials.append(color)

# A moon between the two sides, partly eclipsed by the window.
block((0,4,1),(22,.2,9),wall)
rig["joint"]((0,3,1.32),.81,moon)
for n in range(-15,16):
    x = .36*n
    if abs(x)<1: continue
    block((x,2.34,1),(.35,.28,7),wine if abs(n)>6 else ink,.13)
    if n%3==0:
        block((x,2.19,1),(.022,.04,6),gold)
for side in [-1,1]:
    for j in range(4):
        rail=block((side*(.88+.13*j),2.11,1.84),(.036,.05,3.45),gold)
        rail.rotation_euler.y = -side*.41
    for j in range(4):
        rig["joint"]((side*(1.6+j*.37),2.04,1.7+.13*j),.065,light)
block((0,-1.18,-.14),(7,1.96,.27),ink,.08)
block((0,-1.18,0),(6.97,1.94,.034),rig["felt"])
block((0,-2.14,-.06),(6.86,.045,.04),gold)

actors=[]
boards=[]
quartet = len(production["cast"]) == 4
if quartet:
    paints = [surface("Wine red",(.6,.026,.087),.35), paints[0], paints[1],
              surface("Cobalt",(.055,.19,.7),.41)]
    lights = [light,lights[0],lights[1],surface("Ice",(.42,.81,1),0,1.7)]
    # The red challenge key belongs to the staging. It is not a recorded vote.
    block((1.76,-.76,.09),(.38,.4,.16),ink,.04)
    key = block((1.76,-.76,.22),(.3,.32,.14),wine,.06)
    indicator=block((1.76,-.97,.11),(.22,.02,.048),moon,.014)
for i,person in enumerate(production["cast"]):
    sign=1 if i==0 else -1
    x=(i-1.5)*1.71 if quartet else -sign*1.03
    actor=rig["Seat"](x,paints[i],lights[i])
    actors.append(actor)
    if quartet and i==0:
        block((0,0,.4),(1.18,.8,.09),ink,.04,actor.head)
        block((0,0,.54),(.8,.63,.25),paints[i],.09,actor.head)
        block((0,0,.46),(.81,.64,.04),gold,.01,actor.head)
    elif quartet and i==3:
        block((0,0,.419),(.18,.67,.14),gold,.04,actor.head)
        for s in [-1,1]:
            block((s*.54,0,0),(.17,.5,.4),paints[i],.07,actor.head)
    elif i==0 or quartet and i==1:
        for s in [-1,1]:
            block((s*.54,0,0),(.2,.48,.48),paints[i],.095,actor.head)
            block((s*.47,0,.27),(.09,.15,.44),gold,.04,actor.head)
        block((0,0,.49),(.97,.17,.084),gold,.04,actor.head)
    else:
        for s in [-1,1]:
            block((s*.19,0,.5),(.038,.038,.25),gold,.016,actor.head).rotation_euler.y=s*.45
            rig["joint"]((s*.245,0,.61),.049,lights[i],actor.head)
    block((x,-1.22,.155),(1.53,.14,.28),gold,.04)
    block((x,-1.30,.155),(1.46,.04,.23),ink,.018)
    letters(person["name"],(x,-1.33,.155),.178,lights[i])
    # A separate flip board behind the fixed identity plate.
    board=pivot((x,-1.05,.51))
    block((0,0,0),(1.44,.12,.415),gold,.035,board)
    block((0,-.065,0),(1.38,.03,.36),ink,.015,board)
    letters(person["front"],(0,-.09,0),.16,light,board)
    if quartet and i==2:
        opinion=bpy.context.object
    back=pivot((0,0,0))
    back.parent=board
    back.rotation_euler.z=math.pi
    block((0,-.065,0),(1.38,.03,.36),wine,.015,back)
    letters(person["role"].upper(),(0,-.09,0),min(.182,1.85/len(person["role"])),light,back)
    boards.append(board)

for index,frame in enumerate(production["frames"]):
    if Path("exports/studio/STOP").exists():
        raise SystemExit("Cancelled")
    path=folder/f"{index:04d}.jpg"
    if path.exists() and path.stat().st_size>0: continue
    if quartet:
        opinion.data.body=frame["opinion"]
        key.location.z=.22-.065*frame["press"]
        indicator.hide_render=not frame["lit"]
    for actor,board,p in zip(actors,boards,frame["actors"]):
        x=actor.x
        board.location.z=-.42+.95*p["board"]
        board.rotation_euler.z=math.pi*p["flip"]
        actor.body.location=(x+p["shift"]*.48,-p["lean"]*.43,p["bob"])
        actor.body.rotation_euler.z=p["yaw"]*.53
        actor.head.location=(x+p["shift"],-p["lean"],1.28+p["bob"])
        actor.head.rotation_euler=(p["pitch"],p["roll"],p["yaw"])
        for side,eye,brow in actor.eyes:
            eye.location=(side*.175+p["look"],-.46,.04)
            eye.scale.z=p["eyes"]
            brow.location=(eye.location.x,-.46,.193+p["raise"])
            brow.rotation_euler.y=side*p["angle"]
        for j,bar in enumerate(actor.mouth):
            bar.scale.z=1+p["speech"]*4*(1-((j-5)/5)**2)
            bar.location.z=-.16+p["smile"]*((j-5)/5)**2
        for side,shoulder,upper,elbow,lower,hand in actor.arms:
            h=p["inner"] if side==actor.side else p["outer"]
            shoulder.location=(x+p["shift"]*.46+side*.43,-.08-p["lean"]*.45,.6+p["bob"])
            hand.location=(x+side*(.46+.19*h),-.7-.085*h,.109+.81*h)
            hand.rotation_euler=(-1.34*h,side*.31*h,side*.25)
            if quartet and actor==actors[3] and side==-1:
                tip=Vector((1.76,-.65,key.location.z+.136))
                hand.location=hand.location.lerp(tip,frame["touch"])
                hand.rotation_euler.x *= 1-frame["touch"]
            elbow.location=(hand.location+shoulder.location)/2+Vector((side*.13,0,-.22))
            rig["segment"](upper,shoulder.location,elbow.location)
            rig["segment"](lower,elbow.location,hand.location)
    camera.location=frame["camera"]
    camera.data.lens=44
    rig["aim"](camera,frame["aim"])
    pending=path.with_suffix(".part.jpg")
    scene.render.filepath=str(pending.resolve())
    bpy.ops.render.render(write_still=True)
    pending.replace(path)
