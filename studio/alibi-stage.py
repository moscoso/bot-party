"""Second-game Blender test. The stage is a reconstruction of three public positions."""
import json
import math
import runpy
import shutil
import sys
from pathlib import Path

import bpy
from mathutils import Vector

options = sys.argv[sys.argv.index("--")+1:]
sys.argv = [sys.argv[0], "--", "rig"]
rig = runpy.run_path("studio/discard-stage.py")
scene, camera = rig["scene"], rig["camera"]
block, joint, surface = rig["block"], rig["joint"], rig["surface"]
pose, smooth, segment, aim = [rig[key] for key in ("pose","smooth","segment","aim")]
gold, amber, mint = rig["brass"], rig["amber"], rig["mint"]
root = Path("exports/studio")
film = json.loads((root/"match/alibi-trap.json").read_text())
ending = options == ["ending"]
output = root/("match/alibi-ending" if ending else "match/alibi-night")
evidence = options == ["evidence"]
if evidence:
    output = root/"match/alibi-evidence"
output.mkdir(exist_ok=True)
scene.cycles.samples = 3
scene.cycles.denoiser = "OPTIX"
scene.cycles.max_bounces = 3
scene.render.resolution_percentage = 80
purple = surface("Iris", (0.38,0.15,0.86), 0.48)
violet = surface("Lilac", (0.6,0.39,1), 0, 2)
copper = surface("Coin", (0.92,0.48,0.12), 0.76)
ink = surface("Slate", (0.015,0.015,0.055))
moon = surface("Moonlight", (0.9,0.81,0.54),0,1.5)
left,right = rig["seats"]
middle = rig["Seat"](0,rig["jade"],mint)
# The two Claude seats share a family but have different shapes and finishes.
for obj in list(scene.objects):
    if obj.parent == rig["card"] or obj in rig["reds"]:
        obj.hide_render=True
    if obj.parent == right.head or obj.parent == right.body or obj.parent in [arm[-1] for arm in right.arms]:
        if obj.active_material == rig["jade"]:
            obj.active_material=purple
        if obj.active_material == mint:
            obj.active_material=violet
    if obj in [arm[-2] for arm in right.arms]:
        obj.active_material=purple

for sign in (-1,1):
    for i in range(3):
        fin=block((sign*(0.55+0.075*i),0.07,0.16-i*0.05),(0.11,0.21,0.52-i*0.095),copper,0.047,left.head)
        fin.rotation_euler.y=sign*0.38
    block((sign*0.51,0.01,0.08),(0.13,0.45,0.55),purple,0.055,right.head)
    block((sign*0.52,-0.208,0.12),(0.055,0.04,0.31),violet,0.015,right.head)
    block((sign*0.54,0.03,0.11),(0.16,0.31,0.31),rig["black"],0.07,middle.head)
block((0,-0.27,0.33),(0.9,0.36,0.08),rig["white"],0.04,middle.head)
block((0,-1.85,0.005),(9.8,3.5,0.018),ink)
# Moonlit mountain silhouettes behind the hearing.
for i in range(-12,13):
    height=1.1+0.6*math.sin(i*2.63)
    bpy.ops.mesh.primitive_cone_add(vertices=5,radius1=0.73,depth=height,location=(i*0.49,2.05,0.42+height/2))
    bpy.context.object.data.materials.append(ink)
for i in range(35):
    joint((((i*17)%37-18)*0.25,2.2,1.1+(i*29%41)*0.052),0.011 if i%3 else 0.019,moon)
joint((-1.06,2.02,1.94),0.32,moon)
card_faces = []
lit_card = surface("Claim", (1,0.45,0.035), 0.24, 1.3)
for i in [-1,0,1]:
    block((0.57*i,-1.28,0.042),(0.5,0.68,0.037),copper,0.018)
    card_faces.append(block((0.57*i,-1.28,0.062),(0.46,0.64,0.016),purple,0.008))
    for k in range(4):
        edge=block((0.57*i+0.095*math.sin(k*math.pi/2),-1.28+0.095*math.cos(k*math.pi/2),0.075),
                   (0.19,0.016,0.009),moon,0.004)
        edge.rotation_euler.z=-k*math.pi/2

def perform(seat, name, t, cue):
    position={"Claude-3":-1.68,"GPT-4":0,"Claude-1":1.68}[name]
    center=name=="GPT-4"
    direction=1 if position<0 else -1
    age=t-cue["start"]
    speaking=name==cue["speaker"] and 0<=age<cue["duration"]
    defending = pose(t,7.35,12.12)+pose(t,15.62,19.54)+pose(t,33.37,36.64)
    bluff = pose(t,0.22,1.84)+pose(t,4.84,6.6)+pose(t,23.9,26.06)+pose(t,31.28,33.11)
    listening=defending if position<0 else bluff
    claim=bluff if position<0 else defending
    down=pose(t,2.16,5.48)+pose(t,13.21,15.88)+pose(t,29.6,31.45)
    if center:
        claim=pose(t,20.23,22.16)+pose(t,38.0,40.22)
        listening=pose(t,5.39,7.36)+pose(t,24.11,26.72)+pose(t,32.4,34.17)
        down+=pose(t,36.5,37.98)
    realization = smooth((t-film["reveal"]-4.26)/0.58)
    triumph = smooth((t-film["reveal"]-7.95)/0.38) if position<0 else 0
    if ending:
        down = realization if center else 0.86*realization if position>0 else 0
        listening = realization if position>=0 else 0
    lean=0.19*claim-0.105*listening
    base=Vector((position,0.39 if center else 0.045,0.02*math.sin(3.2*t+position)))
    base.z += 0.12*triumph - 0.09*down*int(ending)
    yaw=direction*(0.59+0.14*claim-0.15*down)
    if center:
        # Eyes move to the next speaker before the head follows.
        yaw=-0.47+0.94*(pose(t,7.11,19.9)+pose(t,33.15,36.8))+0.48*(pose(t,20.04,23.55)+pose(t,37.36,45))
        if ending:
            yaw = 0.54-1.03*smooth((t-51.8)/0.53)
    seat.body.location=base+Vector((0,-lean*0.42,0))
    seat.body.rotation_euler.z=yaw*0.52
    seat.head.location=base+Vector((0 if center else lean*direction,-lean,1.32-0.1*down))
    seat.head.rotation_euler=(down*0.34,0.045*math.sin(4*t+position)+0.14*direction*listening,yaw)
    glance=direction*0.06 if not center else 0.066*math.sin(2.8*yaw)
    blink=max(0,1-abs((t+2.11*position)%3.92-0.18)/0.14)
    for sign,eye,brow in seat.eyes:
        eye.location=(sign*0.18+glance,-0.46,0.045-down*0.075)
        eye.scale.z=(1-blink*0.94)*(1+0.32*listening-0.28*claim)
        brow.location=(eye.location.x,-0.46,0.186-0.037*down)
        brow.rotation_euler.y=sign*0.38*(listening-claim)
    talking=speaking and any(w["startMs"]<=age*1000<w["endMs"] for w in cue["words"])
    smile=(0.86 if position<0 else -0.22)-listening*0.72
    if ending and position<0:
        smile=0.10+1.12*triumph
    for i,bar in enumerate(seat.mouth):
        fraction=(i-5)/5
        bar.location.z=-0.17+smile*0.044*fraction*fraction
        bar.scale.z=1+4*abs(math.sin(t*19))*(1-fraction*fraction)*talking
    for sign,shoulder,upper,elbow,lower,hand in seat.arms:
        lift=claim*(1 if direction==sign else 0.26)
        lift+=triumph*(1.42+0.28*math.sin(t*8.6))
        point=down if sign==direction and not center and speaking and not evidence else 0
        shoulder.location=seat.body.location+Vector((sign*0.44,0,0.56))
        hand.location=Vector((position+sign*(0.37+lift*0.17+point*0.43),-0.64-lift*0.18-point*0.29,0.127+lift*0.5+point*0.05))
        hand.rotation_euler=(lift*0.48,sign*lift*0.27,sign*(lift*0.76+point*0.67))
        elbow.location=(shoulder.location+hand.location)/2+Vector((sign*0.18,0,-0.14))
        segment(upper,shoulder.location,elbow.location)
        segment(lower,elbow.location,hand.location)

def overhead(t):
    return 2.16<=t<5.33 or 29.54<=t<31.31


def frame_at(t):
    cue=next((c for c in reversed(film["timeline"]) if c["start"]<=t),film["timeline"][0])
    for seat,name in [(left,"Claude-3"),(middle,"GPT-4"),(right,"Claude-1")]:
        perform(seat,name,t,cue)
    if overhead(t):
        if evidence:
            # Illuminate the claimed pair as each number is spoken. Never turn a card over.
            for face, start in zip(card_faces[1:], (3.80, 4.21)):
                face.active_material = lit_card if t >= start else purple
        camera.location=(0,-3.0,3.92)
        target=(0,-1.22,0)
        lens=42
    elif 7.34<=t<11.92 or 33.38<=t<36.66:
        camera.location=(0.34,-3.86,1.48)
        target=(1.54,-0.09,1.20)
        lens=45
    elif 14.07<=t<16.68 or 23.8<=t<27.04:
        camera.location=(-0.36,-3.8,1.58)
        target=(-1.49,-0.12,1.19)
        lens=45
    elif 20.14<=t<23.8 or 36.66<=t<film["reveal"]:
        camera.location=(0,-4.26,1.49)
        target=(0,0.21,1.16)
        lens=45+smooth((t-38)/5)*7
    else:
        camera.location=(0,-7.34,2.56)
        target=(0,-0.21,0.87)
        lens=39
    camera.data.lens=lens
    aim(camera,target)

if ending:
    frames=range(math.floor(film["reveal"]*12),math.ceil(film["clock"]*12))
else:
    frames=range(math.floor(film["reveal"]*12)) if options==["all"] or evidence else map(int,options)
for number in frames:
    if (root/"STOP").exists():
        raise SystemExit("Cancelled")
    target=output/f"{number:04d}.jpg"
    if evidence and not overhead(number/12):
        shutil.copyfile(root/"match/alibi-night"/target.name, target)
        continue
    if options==["all"] and target.exists():
        continue
    frame_at(number/12)
    scene.render.filepath=str(target.resolve())
    bpy.ops.render.render(write_still=True)
