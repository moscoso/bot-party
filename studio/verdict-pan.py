"""Travel from the accuser to the objecting witness, then to the investigator."""
import json
import math
import os
import runpy
import sys
from pathlib import Path
from mathutils import Vector

root=Path("exports/studio")
folder=root/"verdict-pan"
sys.argv=[sys.argv[0],"--","--rig","--wide"]
court=runpy.run_path("studio/loyalty.py")
rig=court["rig"]
block, pivot, segment=rig["block"],rig["pivot"],rig["segment"]
pose, smooth=rig["pose"],rig["smooth"]
scene, camera=rig["scene"],rig["camera"]
witness, accused=rig["seats"]
accuser=rig["Seat"](-2.82,rig["brass"],rig["amber"])
for sign in (-1,1):
    block((sign*.35,0,.39),(.16,.34,.21),court["stage"]["gold"],.06,accuser.head)
name=pivot((-2.82,-1.04,.17))
block((0,0,0),(1.42,.105,.29),court["stage"]["navy"],.035,name)
court["lettering"](name,"CLAUDE-1",0,.191)
for x in [-3.09,-2.55]:
    card=pivot((x,-1.03,.581))
    block((0,0,0),(.41,.10,.52),rig["red"],.022,card)
    court["lettering"](card,"F",0,.31)
levels=json.loads((folder/"levels.json").read_text())

def animate(t,volume):
    court["act"](0,False,0)
    jab=pose(t,.55,1.94,.31)+.47*pose(t,2.32,2.77,.22)
    swivel=pose(t,2.71,3.96,.34)
    objecting=pose(t,2.9,4.46,.27)
    for seat,x in [(accuser,-2.82),(witness,-.94),(accused,.94)]:
        speaker=seat==accuser and t<3 or seat==witness and t>=3
        if seat==accuser:
            yaw=.44+.19*jab-.18*swivel
            lean=.18*jab-.08*swivel
            tilt=.13-.26*swivel
            smile=-.96+.52*swivel
            gaze=.075-.034*swivel
        elif seat==witness:
            yaw=.35-.85*swivel-.26*smooth((t-4.38)/.5)
            lean=-.06*jab+.135*objecting
            tilt=-.18*swivel
            smile=.65-.74*jab-.89*objecting
            gaze=.061-.144*pose(t,2.53,3.89,.16)
        else:
            yaw=-.42+.33*smooth((t-4.42)/.48)
            lean=-.13*jab
            tilt=-.13*jab
            smile=.58-1.27*pose(t,.63,3.5,.27)
            gaze=-.07
        seat.body.location=(x,-.46*lean,.017*math.cos(4*t+x))
        seat.body.rotation_euler.z=yaw*.53
        seat.head.location=(x+lean,-lean,1.35+.02*math.sin(4*t+x))
        seat.head.rotation_euler=(.05*jab,tilt,yaw)
        blink=pose(t,2.32+x*.24,2.43+x*.24,.1)
        for sign,eye,brow in seat.eyes:
            eye.location=(sign*.18+gaze,-.46,.04)
            eye.scale.z=(1-.95*blink)*(1+.42*objecting if seat==witness else 1)
            brow.location=(eye.location.x,-.46,.18+(.041*sign*objecting if seat==witness else 0))
            brow.rotation_euler.y=sign*(-.48 if seat==accuser else .14)
        for n,bar in enumerate(seat.mouth):
            edge=((n-5)/5)**2
            bar.location.z=-.17+.065*smile*edge
            bar.scale.z=1+(volume*5 if speaker else 0)*(1-edge)
        for sign,shoulder,upper,elbow,lower,hand in seat.arms:
            lift=0
            if seat==accuser and sign==1:
                lift=jab
            if seat==witness and sign==-1:
                lift=objecting
            shoulder.location=seat.body.location+Vector((sign*.43,0,.55))
            hand.location=(x+sign*(.44+.52*lift),-.61-.16*lift,.14+.76*lift)
            hand.rotation_euler=(-.98*lift,0,sign*1.25*lift)
            elbow.location=(shoulder.location+hand.location)/2+Vector((sign*.13,0,-.16))
            segment(upper,shoulder.location,elbow.location)
            segment(lower,elbow.location,hand.location)
    pull=smooth((t-.19)/1.14)
    track=smooth((t-3.62)/1.29)
    target=-2.82+1.88*pull+.94*track
    camera.location=(target,-4.64-2.95*pull+.79*track,1.52+.31*pull-.25*track)
    camera.data.lens=49-13*pull+8*track
    rig["aim"](camera,(target,0,1.25-.39*pull-.015*track))

lock=root/"worker.lock"
with lock.open("x") as f:
    f.write(str(os.getpid()))
try:
    for i,volume in enumerate(levels):
        if (root/"STOP").exists():
            raise SystemExit("Cancelled")
        dest=folder/f"{i:04d}.jpg"
        if dest.exists():
            continue
        animate(i/12,volume)
        temp=dest.with_suffix(".part.jpg")
        scene.render.filepath=str(temp.resolve())
        rig["bpy"].ops.render.render(write_still=True)
        temp.replace(dest)
finally:
    lock.unlink()
