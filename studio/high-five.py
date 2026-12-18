"""Three seats in a five-player game. Render shared shots once."""
import array
import json
import math
import os
import runpy
import sys
import wave
from pathlib import Path
from mathutils import Vector

root = Path("exports/studio")
folder = root / "high-five"
gag = "--gag" in sys.argv
sys.argv = [sys.argv[0], "--", "--rig", "--wide"]
court = runpy.run_path("studio/loyalty.py")
rig = court["rig"]
scene, camera = rig["scene"], rig["camera"]
smooth, pose = rig["smooth"], rig["pose"]
block, pivot, segment = rig["block"], rig["pivot"], rig["segment"]
middle, right = rig["seats"]
left = rig["Seat"](-2.82, rig["brass"], rig["amber"])
seats = [left, middle, right]
for obj in list(scene.objects):
    parent = obj
    while parent.parent:
        parent = parent.parent
    if abs(parent.location.y + 1.04) < .001:
        obj.hide_render = True

for sign in (-1, 1):
    block((sign*.36, 0, .41), (.15, .33, .21), court["stage"]["gold"], .06, left.head)
boards = []
for index, name in enumerate(["CLAUDE-2", "GPT-1", "CLAUDE-1"]):
    x = -2.82 + 1.88*index
    mount = pivot((x, -1.04, .16))
    block((0, 0, 0), (1.42, .105, .29), court["stage"]["navy"], .035, mount)
    court["lettering"](mount, name, 0, .207)
    board = pivot((x, -1.04, .51))
    boards.append(board)
    for back in (False, True):
        face = pivot((0, 0, 0))
        face.parent = board
        face.rotation_euler.z = math.pi if back else 0
        color = (rig["blue"] if index else rig["red"]) if back else court["stage"]["navy"]
        block((0, -.026, 0), (1.42, .051, .34), color, .02, face)
        words = ["WEREWOLF", "VILLAGER", "SEER"] if back else ["DRUNK?", "?", "?"]
        court["lettering"](face, words[index], 0, .20)

fps = 8
clock = .2
cues = []
for take in json.loads((folder/"takes.json").read_text())["takes"]:
    with wave.open(str(folder/take["file"])) as source:
        assert source.getsampwidth() == 2 and source.getnchannels() == 1
        samples = array.array("h", source.readframes(source.getnframes()))
        rate = source.getframerate()
    cues.append((clock, samples, rate))
    clock += take["duration"] + take["gap"]
reveal = cues[5][0]
wolf = cues[6][0] + 1.0

def animate(t):
    line = max([n for n, cue in enumerate(cues) if cue[0] <= t], default=0)
    start, samples, rate = cues[line]
    offset = max(0, round((t-start)*rate))
    volume = min(1, max(map(abs, samples[offset:offset+rate//fps]), default=0)/12500)
    first = pose(t, 6.65, 8.18, .46)
    hit = pose(t, wolf+.13, wolf+.67, .33)
    for i, seat in enumerate(seats):
        x = -2.82 + 1.88*i
        turn = smooth((t-[wolf-.28, reveal+.77, reveal-.12][i])/.35)
        boards[i].rotation_euler.z = math.pi*turn
        look = (1 if i == 1 else -1) if first or t > reveal else -1
        if not i:
            look = 1
        speaking = (not i and line == 0) or (i == 2 and line in (1, 3))
        shock = turn if not i else first*.6
        lean = .09*math.sin(5*t)*volume if speaking else .03*math.sin(3*t+i)
        yaw = look*(.31+.13*first-.19*turn)
        seat.body.location = (x, -lean, .01*math.sin(4*t+i))
        seat.body.rotation_euler.z = yaw*.48
        seat.head.location = (x+look*.065, -lean, 1.35+lean-.12*shock+.07*hit*bool(i))
        seat.head.rotation_euler = (.23*shock, look*(.12*math.sin(t*2+i)+.09*first), yaw)
        blink = pose((t+i*.41)%3.65, 1.1, 1.21, .09)
        for sign, eye, brow in seat.eyes:
            eye.location = (sign*.18+look*.055, -.46, .05-.065*shock)
            eye.scale.z = (1-.95*blink)*(1+.45*shock)
            brow.location = (eye.location.x, -.46, .18+.065*shock+.04*sign*volume*speaking)
            brow.rotation_euler.y = sign*(.1+.36*shock-.45*speaking)
        smile = (.8-2*turn if not i else -.55+1.65*turn)
        for n, bar in enumerate(seat.mouth):
            edge = ((n-5)/5)**2
            bar.location.z = -.17+.066*smile*edge
            bar.scale.z = 1+volume*5*speaking*(1-edge)
        for side, shoulder, upper, elbow, lower, hand in seat.arms:
            lift = 0
            if speaking and side == (1 if not i else -1):
                lift = .66*(pose(t, 1, 2.41, .37)+pose(t, 5.9, 7.09, .4)+pose(t, 9.12, 10.2, .4)+pose(t, 16, 17.86, .34))
            slap = gag and (i, side) in [(1, 1), (2, -1)]
            if slap:
                lift += .61*first+hit
            shoulder.location = seat.body.location+Vector((side*.43, 0, .55))
            hand.location = (x+side*(.43+.44*lift), -.63-.13*lift, .15+1.18*lift)
            hand.rotation_euler = (-1.57*lift, side*1.57*lift, 0)
            if slap and lift:
                upright = min(1, lift*2)
                hand.rotation_euler = (-1.57*upright, 0, side*1.57*upright)
            elbow.location = (shoulder.location+hand.location)/2+Vector((side*.07, 0, -.16))
            segment(upper, shoulder.location, elbow.location)
            segment(lower, elbow.location, hand.location)
    close = pose(t, 0, 2.4, .8)
    reply = pose(t, 9.65, 11.6, .77)+pose(t, 16.5, 20.4, .95)
    target = -.94-1.88*close+1.88*reply
    camera.location = (target, -7.5+2.4*(close+reply), 1.68)
    camera.data.lens = 37+8*(close+reply)
    rig["aim"](camera, (target, 0, .86+.19*(close+reply)))

lock = root/"worker.lock"
with lock.open("x") as handle:
    handle.write(str(os.getpid()))
try:
    for frame in range(math.ceil(clock*fps)):
        t = frame/fps
        if gag and not (6 <= t <= 9 or t >= wolf-.5):
            continue
        if (root/"STOP").exists():
            raise SystemExit("Cancelled")
        path = folder / (("palm" if gag else "base")+f"{frame:04d}.jpg")
        if path.exists():
            continue
        animate(t)
        scene.render.filepath = str(path.resolve())
        rig["bpy"].ops.render.render(write_still=True)
finally:
    lock.unlink()
