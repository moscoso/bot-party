"""Fixed seats for the public Werewolf performances directed in TypeScript."""
import json
import math
import random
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
    if obj.type in ("MESH", "FONT", "CURVE"):
        obj.hide_render = True
scene.render.resolution_x = 640
scene.render.resolution_y = 294
scene.cycles.samples = 2
block, surface, joint = rig["block"], rig["surface"], rig["joint"]
gold = surface("Champagne", (.94, .47, .09), .67)
glow = surface("Candle", (1, .56, .16), 0, 2)
sky = surface("Dusk", (.025, .046, .17), 0, .45)
dark = surface("Pines", (.006, .015, .042))
block((0, 5, 2), (32, .15, 13), sky)
joint((0, 4.3, 2.63), .72, glow)
rng = random.Random(75581)
for _ in range(58):
    joint((rng.uniform(-8, 8), 4.6, rng.uniform(1, 5)), .016, glow)
for i in range(-17, 18):
    height = rng.uniform(1.5, 3.4) if abs(i) > 2 else 1.6
    for layer in range(3):
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=.55-.1*layer, depth=height*.65,
                                       location=(i*.45, 3, height*(.16+.22*layer)-.36))
        bpy.context.object.data.materials.append(dark)
for z, depth, material in [(-.25,.42,dark),(-.09,.05,gold),(-.035,.07,rig["felt"])]:
    block((0,-1.14,z), (9,2.24,depth), material,.04)
back = surface("Card back", (.23,.04,.39),.4)
outer_cards = []
for x in (-.55, .55):
    parent = rig["pivot"]((x,-1.74,0))
    outer_cards.append(parent)
    block((0,0,.024),(.46,.65,.044),gold,.03,parent)
    block((0,0,.05),(.42,.61,.025),back,.03,parent)
    block((0,0,.07),(.15,.15,.02),glow,.03,parent).rotation_euler.z = .785

center_card = block((0,-1.74,.04),(.47,.62,.05),back)
wolf = surface("Wolf", (.98,.012,.036), .12, .8)
seats = []
for index, spec in enumerate(timeline["seats"]):
    paint = surface(spec["name"], spec["color"], .41)
    seat = rig["Seat"](spec["x"], paint, glow if spec["name"].startswith("Claude") else acting["ice"])
    seat.head.scale = spec["scale"]
    if index in (0, 3):
        block((0,0,.43),(1.12,.83,.09),paint,.04,seat.head)
    elif index == 1:
        for n in range(-2, 3):
            block((n*.11,0,.43),(.07,.25,.15-.025*abs(n)),gold,.025,seat.head)
    elif index == 4:
        block((.3,0,.53),(.04,.04,.3),gold,.01,seat.head)
        joint((.3,0,.69),.069,acting["ice"],seat.head)
    card = block((spec["x"],-1.02,.04),(.47,.62,.05),back)
    seats.append((seat,card,paint))

farm = timeline.get("set") == "farm"
court = timeline.get("set") == "court"
if court:
    wood = surface("Walnut", (.16,.045,.019),.25)
    for x in (-4.6,-3.32,-1.63,0,1.63,3.32,4.6):
        block((x,2.2,1.45),(.21,.24,3.7),wood)
        for z in (.64,2.44):
            block((x,2.2,z),(.33,.31,.12),gold)
        block((x,2.03,1.88),(.075,.08,.52),glow)
    block((0,2,.64),(12,.15,.15),gold)
    block((0,2,.26),(12,.16,.67),wood)
    # Different silhouettes even when two copies of a model face each other.
    for side in (-1,1):
        block((side*.57,0,.04),(.14,.41,.47),gold,.067,seats[0][0].head)
        block((side*.32,0,.46),(.15,.22,.28),gold,.04,seats[2][0].head).rotation_euler.y = side*.44
    block((.32,0,.57),(.04,.04,.31),gold,.01,seats[3][0].head)
    joint((.32,0,.73),.079,glow,seats[3][0].head)
if farm:
    barn = runpy.run_path("studio/overalls-set.py")["dress"](rig, seats, gold, glow, dark, wolf)
ballots = []
if "votes" in timeline:
    font = bpy.data.fonts.load("C:/Windows/Fonts/arialbd.ttf")
    lettering = surface("Ballot ink", (1, .97, .86), 0, 1.6)
    for spec in timeline["seats"]:
        choice = timeline["votes"][spec["name"]]
        rim = next(paint for seat, _, paint in seats if seat.x == choice["x"])
        board = rig["pivot"]((spec["x"], -.8, .2))
        # Every back and edge must match until the simultaneous reveal.
        block((0,0,0), (1.12,.074,.44),dark,.032,board)
        border = block((0,-.037,0), (1.11,.014,.42),rim,.006,board)
        block((0,-.045,0), (1.02,.014,.326),dark,.006,board)
        bpy.ops.object.text_add()
        text = bpy.context.object
        text.parent = board
        text.location = (0,-.057,0)
        text.rotation_euler.x = math.pi/2
        text.data.body = choice["name"].upper()
        text.data.font = font
        text.data.align_x = "CENTER"
        text.data.align_y = "CENTER"
        text.data.size = .227
        text.data.materials.append(lettering)
        ballots.append((board, border, text))

for frame in timeline["frames"]:
    if Path("exports/studio/STOP").exists():
        raise SystemExit("Cancelled")
    target = folder / ("%05d.jpg" % frame["index"])
    if target.exists():
        continue
    for (seat,card,paint), cue in zip(seats, frame["actors"]):
        acting["act"](seat,frame["time"],cue)
        seat.head.rotation_euler.z = cue["yaw"]
        seat.body.rotation_euler.z = cue["yaw"]*.42
        card.data.materials[0] = glow if cue["active"] else back
        if "nod" in cue and "deal" not in frame:
            seat.head.rotation_euler.x += cue["nod"]
        if "gesture" in cue:
            for side, shoulder, upper, elbow, lower, hand in seat.arms:
                gesture = cue["gesture"]
                if side != gesture["side"]:
                    continue
                hand.location = hand.location.lerp(rig["Vector"](gesture["to"]), gesture["weight"])
                hand.rotation_euler.x += gesture["weight"] * gesture["roll"]
                elbow.location = (shoulder.location + hand.location)/2 + rig["Vector"]((side*.16,0,-.14))
                rig["segment"](upper, shoulder.location, elbow.location)
                rig["segment"](lower, elbow.location, hand.location)
    # Show the reconstruction only after the vote. The original Drunk moves
    # to GPT-3 while the Robber travels via Claude-2 into the center.
    first, second = frame["swaps"]
    drunk, robber = seats[1][1], seats[2][1]
    drunk.location = (-1.5+1.5*first,-1.02,.04+.46*math.sin(math.pi*first))
    robber.location = (-1.5*first+1.5*second,-1.02-.72*second,.04)
    center_card.location = (-1.5*second,-1.74+.72*second,.04+.54*math.sin(math.pi*second))
    center_card.data.materials[0] = wolf if second > .98 else back
    if first > 0:
        drunk.data.materials[0] = acting["ice"]
        robber.data.materials[0] = glow
    if "deal" in frame:
        cards = [item[1] for item in seats] + [outer_cards[0], center_card, outer_cards[1]]
        for card, pose in zip(cards, frame["deal"]):
            card.location = pose["position"]
            card.rotation_euler = pose["rotation"]
        for (seat, _, _), cue in zip(seats, frame["actors"]):
            seat.head.rotation_euler.x += cue["nod"]
    if farm:
        barn(frame)
    if court:
        for index, (_, card, _) in enumerate(seats):
            card.location = frame["cards"][index]["position"]
            if frame["cards"][0]["face"]:
                card.data.materials[0] = wolf if index == 1 else acting["ice"]
    for (board, border, text), (seat, _, _), cue in zip(ballots, seats, frame["actors"]):
        if (farm or court) and not frame["voting"]:
            board.location.z = -10
            continue
        border.hide_render = text.hide_render = cue["pitch"] > 1.23
        board.location = (seat.x, -.76, cue["height"])
        board.rotation_euler = (cue["pitch"], cue["tilt"], 0)
        # Pin each hand to its edge of the board, then solve the arms again.
        for side, shoulder, upper, elbow, lower, hand in seat.arms:
            offset = rig["Vector"]((side*.55,.035,-.035))
            hand.location = board.location + board.rotation_euler.to_matrix() @ offset
            hand.rotation_euler = (0, cue["tilt"], side*.16)
            elbow.location = (shoulder.location + hand.location)/2 + rig["Vector"]((side*.09,0,-.13))
            rig["segment"](upper, shoulder.location, elbow.location)
            rig["segment"](lower, elbow.location, hand.location)
    camera.location = frame["eye"]
    camera.data.lens = 40
    rig["aim"](camera,frame["aim"])
    scene.render.filepath = str(target.resolve())
    bpy.ops.render.render(write_still=True)
