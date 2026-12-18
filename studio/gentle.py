"""Blocking for Claude-3's account of the round-five play. Run inside Blender."""
import json
import math
import runpy
import sys
from pathlib import Path

import bpy
from mathutils import Vector

arguments = sys.argv[sys.argv.index("--") + 1:]
folder = Path(arguments[0])
folder.mkdir(parents=True, exist_ok=True)
# Load the original actors and lighting without running the feature's shot list.
sys.argv = ["blender", "--", "feature"]
rig = runpy.run_path("studio/discard-stage.py")
scene, camera = rig["scene"], rig["camera"]
claude, gpt = rig["seats"]
card, reds = rig["card"], rig["reds"]
pose, smooth = rig["pose"], rig["smooth"]
scene.cycles.samples = 3
scene.render.resolution_percentage = 80
match = Path("exports/studio/match")
speech = json.loads((match / "discard-seated.json").read_text())["timeline"][3]
cuts = [cue for cue in json.loads((match / "discard-cold.json").read_text())["timeline"] if cue["seq"] == 468]
assert speech["seq"] == 468 and len(cuts) == 2


def move_hand(actor, position, angle=0):
    side, shoulder, upper, elbow, lower, hand = next(arm for arm in actor.arms if arm[0] == actor.side)
    hand.location = Vector(position)
    hand.rotation_euler = (angle, 0, side * angle)
    elbow.location = (shoulder.location + hand.location) / 2 + Vector((side * 0.11, 0, -0.14))
    rig["segment"](upper, shoulder.location, elbow.location)
    rig["segment"](lower, elbow.location, hand.location)


def expression(actor, age, smile, surprise, speaking):
    blink = max(0, 1 - abs((age + actor.side * 0.63) % 3.4 - 1.6) / 0.14)
    for side, eye, brow in actor.eyes:
        eye.scale.z = (1 - blink * 0.95) * (1 + 0.45 * surprise)
        brow.location.z = 0.19 + 0.055 * surprise
        brow.rotation_euler.y = side * (0.38 * surprise - 0.16 * smile)
    for index, bar in enumerate(actor.mouth):
        edge = ((index - 5) / 5) ** 2
        bar.location.z = -0.139 + smile * 0.066 * edge
        bar.scale.z = 1 + (1 - edge) * abs(math.sin(18 * age)) * 4 * speaking


def direct(seconds):
    cue = cuts[0] if seconds < cuts[0]["duration"] else cuts[1]
    age = cue["first"] / 24 + seconds - (cue["start"] - cuts[0]["start"]) - speech["start"]
    talking = any(w["startMs"] <= age * 1000 < w["endMs"] for w in speech["words"])
    rig["stage"](35.0 + 0.25 * math.sin(age))
    glance = pose(age, 0.3, 5.6) + pose(age, 12.9, 16.2)
    recoil = pose(age, 10.67, 11.8, 0.23)
    droop = smooth((age - 16.84) / 0.63)
    lean = pose(age, 10.01, 11.98) + pose(age, 15.62, 17.46)
    claude.head.location = (-1.29 + lean * 0.23, -lean * 0.21, 1.31 + 0.03 * math.sin(5 * age) - 0.09 * glance)
    claude.head.rotation_euler = (0.31 * glance, 0.17 * lean, 0.68 - 0.32 * glance)
    look = pose(age, 1.9, 6.87) + pose(age, 13.19, 15.8) + droop
    gpt.head.location = (1.29 + 0.15 * recoil, 0.14 * recoil, 1.32 - 0.15 * look + 0.025 * math.sin(3 * age))
    gpt.head.rotation_euler = (0.35 * look - 0.14 * recoil, -0.23 * droop, -0.73 + 0.28 * look)
    expression(claude, age, 0.2 + smooth((age - 6.3) / 0.62), 0, talking)
    expression(gpt, age, 0.3 - smooth((age - 6.84) / 0.54) - 0.56 * droop, recoil + droop, False)

    toss = smooth((age - 2.29) / 0.76)
    deal = smooth((age - 3.75) / 1.26)
    chosen = smooth((age - 6.46) / 0.75)
    for red in reds:
        red.hide_render = False
    reds[0].location = (-0.88 - 1.77 * toss, -1.21 - 0.49 * toss, 0.03)
    reds[0].rotation_euler.z = 2.7 * toss
    reds[1].location = (-0.37 - 0.35 * deal + 0.49 * chosen, -1.19 - 0.67 * deal - 1.65 * chosen, 0.03)
    reds[1].hide_render = chosen == 1
    card.location = (0.22 - 0.33 * deal - 0.62 * chosen, -1.19 - 0.67 * deal + 0.62 * chosen, 0.043)
    card.rotation_euler.z = -0.1 + 0.28 * chosen
    sweep = pose(age, 1.63, 2.56, 0.42)
    pass_cards = pose(age, 3.15, 4.8, 0.59)
    pat = pose(age, 15.07, 16.43, 0.64)
    point = pose(age, 10, 11.75) + pose(age, 12.7, 14.35)
    move_hand(claude, (-0.9 - sweep * toss + pass_cards * (0.56 - 0.33 * deal) + pat * 0.16 + point * 0.38,
                       -0.77 - 0.26 * sweep - pass_cards * (0.22 + 0.66 * deal) - 0.29 * pat,
                       0.118 + 0.022 * sweep + 0.045 * pass_cards + 0.05 * pat + point * 0.52), point * 0.6)
    shrug = pose(age, 11.48, 12.84)
    move_hand(gpt, (0.9 - shrug * 0.23, -0.77, 0.118 + 0.32 * shrug), -0.74 * shrug)

    if 0.53 <= age < 5.57:
        camera.location = (-0.55, -2.55, 3.96)
        focus = (-0.47, -1.31 - 0.33 * deal, 0)
        camera.data.lens = 37
    elif 10.68 <= age < 12.81 or age >= 16.76:
        camera.location = (0.27, -2.92, 1.59)
        focus = (1.17, 0, 1.29 - 0.14 * droop)
        camera.data.lens = 33
    elif 12.81 <= age < 14.91:
        camera.location = (-0.2, -3.24, 1.71)
        focus = (-1.05, 0, 1.16)
        camera.data.lens = 35
    else:
        camera.location = (0, -6.4, 2.76)
        focus = (0, -0.4, 0.77)
        camera.data.lens = 34
    rig["aim"](camera, focus)


for index in (map(int, arguments[1:]) if len(arguments)>1 else range(math.ceil(sum(c["duration"] for c in cuts)*12))):
    if Path("exports/studio/STOP").exists():
        raise SystemExit("Cancelled")
    target = folder / f"{index:04}.jpg"
    if target.exists():
        continue
    direct(index / 12)
    scene.render.filepath = str(target.resolve())
    bpy.ops.render.render(write_still=True)
