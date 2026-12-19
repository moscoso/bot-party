"""Render the two guessers from public cues supplied by the TypeScript editor."""
import json
import math
import runpy
import shutil
import sys
from pathlib import Path

from mathutils import Vector

embedded = "shared_rig" in globals()
folder = Path(sys.argv[-1])
frames = [first_pose] if embedded else json.loads((folder / "acting.json").read_text())
debate = frames[0].get("stage") == "debate"
sys.argv = [sys.argv[0], "--", "rig"]
rig = shared_rig if embedded else runpy.run_path("studio/discard-stage.py")
scene, camera = rig["scene"], rig["camera"]
block, surface, aim = rig["block"], rig["surface"], rig["aim"]
segment = rig["segment"]
for obj in list(scene.objects):
    if not embedded and obj.type == "MESH":
        obj.hide_render = True
scene.render.resolution_x = 450
scene.render.resolution_y = 216
if debate:
    scene.render.resolution_x = 600
    scene.render.resolution_y = 300
scene.cycles.samples = 3
scene.cycles.max_bounces = 3
scene.cycles.denoiser = "OPTIX"
navy = surface("Midnight", (0.012, 0.02, 0.063))
coral = surface("Coral", (0.33, 0.11, 0.72) if debate else (0.95, 0.086, 0.094), 0.35)
ice = surface("Ice", (0.25, 0.77, 1), 0, 2.8)
interview = "microphone" in frames[0]
challengers = frames[0].get("challengers",False)
claims = "paddle" in frames[0]["blue"]
jury = "press" in frames[0]
if claims:
    coral = surface("Minion gold", (0.97,0.45,0.055),0.55)
if challengers:
    coral = surface("Jade", (0.015,0.68,0.46),0.38)
left_paint = surface("Tangerine", (0.99,0.28,0.035),0.45) if interview else rig["blue"]
if frames[0].get("voters"):
    left_paint = surface("Turquoise", (.01,.53,.4),.45)
if jury:
    left_paint = surface("Jade enamel",(.015,.59,.42),.46)
    coral = surface("Vermilion",(.87,.05,.075),.44)
discard_round = frames[0].get("discard_round")
if discard_round:
    coral = surface("Cobalt", (.03,.21,.81),.38)
    if discard_round == "partners":
        left_paint = surface("Vermilion",(.87,.05,.075),.44)
    if discard_round == 8:
        left_paint = surface("Pearl",(.88,.79,.63),.45)
model_ballot = frames[0].get("model_ballot")
if model_ballot:
    left_paint = surface("Pearl",(.88,.79,.63),.45)
kitchen = frames[0].get("kitchen")
if kitchen:
    left_paint = surface("Clementine", (.97,.29,.035), .32)
    coral = surface("Lagoon", (.014,.48,.64), .37)
ballot = "ballot" in frames[0]
if ballot:
    before_blue = set(scene.objects)
blue = rig["Seat"](-0.76, left_paint, ice)
if ballot:
    for obj in set(scene.objects) - before_blue:
        obj.hide_render = True
red = rig["Seat"](0.76, coral, rig["amber"])
single_button = frames[0].get("single_button", False)
if jury:
    buttons = {}
    president = blue if discard_round == 8 else red
    seats = (president,) if single_button else (blue,red)
    for seat in (() if discard_round == 4 else seats):
        x = seat.x+seat.side*.31
        block((x,-.86,.086),(.61,.45,.17),navy,.05)
        block((x,-.86,.18),(.55,.4,.046),rig["steel"],.022)
        buttons[seat.side] = block((x,-.86,.24),(.39,.32,.13),rig["amber"],.058)
    for side in (-1,1):
        # Headphone band and ear cups distinguish the village voter.
        block((side*.56,0,0),(.17,.56,.45),left_paint,.08,blue.head)
        block((side*.49,0,.29),(.09,.19,.48),rig["steel"],.04,blue.head)
    block((0,0,.5),(1.04,.19,.085),left_paint,.04,blue.head)
if discard_round:
    for side in (-1,1):
        block((side*.49,.02,.28),(.085,.28,.39),rig["brass"],.04,red.head)
    if discard_round == "partners":
        block((0,-.28,.34),(1.07,.48,.075),left_paint,.035,blue.head)
        block((0,-.52,.34),(.79,.018,.019),rig["amber"],.008,blue.head)
        for side in (-1,1):
            block((side*.51,0,0),(.12,.33,.34),left_paint,.05,blue.head)
    elif discard_round == 8:
        block((0,-.31,.34),(1.1,.47,.085),left_paint,.035,blue.head)
    else:
        card = block((0,0,0),(.34,.045,.48),surface("Liberal blue",(.005,.14,.97),.15),.02)
        for z in (-.19,.19):
            block((0,-.024,z),(.27,.008,.018),ice,.003,card)
if model_ballot:
    for side in (-1,1):
        block((side*.56,0,0),(.17,.56,.45),left_paint,.08,blue.head)
        block((side*.49,0,.29),(.09,.19,.48),rig["steel"],.04,blue.head)
    block((0,0,.5),(1.04,.19,.085),left_paint,.04,blue.head)
    block((0,-.31,.34),(1.1,.47,.085),left_paint,.035,blue.head)
if claims:
    # Props express public claims, never a second physical role card.
    paddles = {}
    for seat in (blue, red):
        pivot = rig["pivot"]((0,0,0))
        paddles[seat.side] = pivot
        block((0,0,.19),(.055,.06,.52),rig["steel"],.025,pivot)
        block((0,0,.42),(.54,.08,.25),ice,.04,pivot)
        block((0,-.044,.42),(.51,.026,.215),navy,.012,pivot)
        bpy = rig["bpy"]
        letters = bpy.data.curves.new("Claim", "FONT")
        letters.body = model_ballot["left" if seat is blue else "right"] if model_ballot else "SEER"
        letters.size = .163
        letters.align_x = "CENTER"
        letters.align_y = "CENTER"
        letters.materials.append(ice)
        label = bpy.data.objects.new("Claim label",letters)
        scene.collection.objects.link(label)
        label.parent = pivot
        label.location = (0,-.062,.42)
        label.rotation_euler.x = math.pi/2
        if seat.side == -1 and "spin" in frames[0]["red"]:
            reverse = label.copy()
            reverse.data = letters.copy()
            reverse.data.body = "MINION"
            reverse.data.size = .126
            reverse.data.materials[0] = rig["amber"]
            scene.collection.objects.link(reverse)
            reverse.location.y = .064
            reverse.rotation_euler.z = math.pi
            block((0,.044,.42),(.51,.026,.215),navy,.012,pivot)
if challengers:
    for n in range(-2,3):
        block((n*.108,0,.41),(.075,.52,.22-abs(n)*.05),rig["blue"],.03,blue.head)
    for sign in (-1,1):
        block((sign*.5,0,0),(.18,.28,.52),coral,.08,red.head)
if interview:
    # Both the stand and hand use the same hinge transform.
    stand = rig["pivot"]((0,-0.83,0.22))
    block((0,-0.83,0.08),(.56,.36,.12),navy,.055)
    rig["joint"]((0,-.83,.22),.13,rig["steel"])
    block((0,0,.32),(.055,.055,.65),rig["steel"],.02,stand)
    block((0,0,.6),(.105,.11,.26),navy,.04,stand)
    block((0,0,.724),(.14,.15,.035),rig["amber"],.01,stand)
    block((0,0,.855),(.204,.215,.25),rig["black"],.09,stand)
    for row in range(5):
        block((0,-.109,.79+.031*row),(.135,.012,.009),rig["steel"],.004,stand)
if kitchen:
    plate = runpy.run_path("studio/kitchen.py")["build"](rig,blue,red)
elif not embedded:
    block((0, -1.6, 0), (9, 4, 0.04), navy)
    for x in range(-5, 6):
        block((x*0.52, 1.27, 1.0), (0.50, 0.3, 4), navy, 0.1)
        if x:
            block((x*0.52, 1.10, 1.0), (0.028, 0.04, 4), rig["blue"] if x<0 else coral)
for side in (-1, 1):
    if not ballot:
        block((side*0.51,0,0), (0.14,0.47,0.55), navy, 0.06, blue.head)
    if not ballot:
        block((side*0.52,-0.24,0.01), (0.055,0.026,0.32), ice, 0.02, blue.head)
    fin = block((side*0.38,0,0.40), (0.17,0.32,0.28), coral, 0.08, red.head)
    fin.rotation_euler.y = side*0.36
    if debate:
        fin.hide_render = True
        block((side*0.51,0,0), (0.12,0.33,0.34), coral, 0.05, red.head)
if debate:
    # A visor distinguishes the listener without giving away the role.
    block((0,-0.28,0.34), (1.07,0.48,0.075), coral, 0.035, red.head)
    block((0,-0.52,0.34), (0.79,0.018,0.019), rig["amber"], 0.008, red.head)
if not ballot:
    block((0,-0.24,0.35), (0.94,0.33,0.082), navy, 0.03, blue.head)

if frames[0].get("voters"):
    for side in (-1, 1):
        block((side*.54,0,.03),(.18,.51,.49),left_paint,.075,blue.head)
        block((side*.36,0,.42),(.14,.32,.25),coral,.05,red.head)
    blue.head.scale = (.9,1,1.04)
    red.body.scale.x = .86

if "point" in frames[0]["blue"] and "claude" not in frames[0]:
    pointer = block((0,0,0), (.32,.072,.075), rig["steel"], .03)

if "claude" in frames[0]:
    copper = surface("Burnished copper", (0.95,0.26,0.04), 0.52)
    claude = rig["Seat"](-2.28, copper, rig["amber"])
    for sign in (-1,1):
        block((sign*0.5,0,0), (0.18,0.28,0.52), copper, 0.08, claude.head)
    # A low crest keeps Claude distinct from both flat visors.
    for n in range(-2,3):
        block((n*0.108,0,0.41), (0.075,0.52,0.22-abs(n)*0.05), copper, 0.03, claude.head)
    for n in range(6,10):
        block((-n*0.52,1.27,1.0), (0.50,0.3,4), navy, 0.1)
        block((-n*0.52,1.10,1.0), (0.028,0.04,4), copper)
    pointer = block((0,0,0), (0.32,0.072,0.075), rig["steel"], 0.03)

if frames[0].get("unmask") is not None:
    bpy = rig["bpy"]
    ruby = surface("Role light", (1, 0.013, 0.028), 0, 3.2)
    for seat in (blue, red):
        seat.ears = []
        for sign in (-1, 1):
            # A hinged triangular insert above the original helmet.
            mesh = bpy.data.meshes.new("Ear")
            points = [(x,y,z) for y in (-0.07,0.07)
                      for x,z in ((-0.17,0),(0.17,0),(sign*0.15,0.36))]
            mesh.from_pydata(points, [], [(0,1,2),(5,4,3),(0,3,4,1),(1,4,5,2),(2,5,3,0)])
            ear = bpy.data.objects.new("Role indicator",mesh)
            scene.collection.objects.link(ear)
            ear.parent = seat.head
            ear.location = (sign*0.31,-0.1,0.36)
            ear.data.materials.append(ruby)
            seat.ears.append(ear)

def unmask(seat, amount):
    for ear in seat.ears:
        ear.hide_render = amount <= 0
        ear.rotation_euler.x = -1.48*(1-amount)
        ear.scale.z = max(0.01,amount)
    if amount == 0 and hasattr(seat, "original_lights"):
        for (_, eye, brow), (eye_mat, brow_mat) in zip(seat.eyes, seat.original_lights):
            eye.data.materials[0] = eye_mat
            brow.data.materials[0] = brow_mat
    if amount > 0:
        if not hasattr(seat, "original_lights"):
            seat.original_lights = [(eye.data.materials[0], brow.data.materials[0]) for _, eye, brow in seat.eyes]
        for sign,eye,brow in seat.eyes:
            eye.data.materials[0] = ruby
            brow.data.materials[0] = ruby
            brow.rotation_euler.y = -sign*0.46


def act(seat, t, cue, press=0):
    x, direction = seat.x, seat.side
    pride, shock, slump = cue["pride"], cue["shock"], cue["slump"]
    lean = cue["lean"]*0.13-shock*0.18
    height = 0.095*pride-0.16*slump+0.014*math.sin(3*t+x)
    yaw = -0.27+cue["turn"]*(direction*0.60+0.27)
    seat.body.location = (x,-lean*0.52,height)
    seat.body.rotation_euler.z = yaw*0.4
    seat.head.location = (x+direction*0.06*cue["turn"],-lean,1.28+height+0.07*shock)
    seat.head.rotation_euler = (0.25*slump-0.11*pride,direction*(0.18*shock-0.11*pride),yaw)
    for sign,eye,brow in seat.eyes:
        eye.location = (sign*0.18+0.053*cue["look"],-0.46,0.036-0.057*slump)
        eye.scale.z = (1-0.91*cue["blink"])*(1+0.51*shock-0.26*pride)
        brow.location = (eye.location.x,-0.46,0.18+0.055*shock-0.04*slump)
        brow.rotation_euler.y = sign*(0.44*slump-0.36*pride)
    for n,bar in enumerate(seat.mouth):
        edge = ((n-5)/5)**2
        bar.location.z = -0.16+edge*(0.023+0.055*pride-0.09*slump-0.045*shock)
        bar.scale.z = 1+(4*cue["voice"]+2*shock)*(1-edge)
    for sign,shoulder,upper,elbow,lower,hand in seat.arms:
        lift = cue["lift"]*(1 if sign != direction else 0.68)
        shoulder.location = seat.body.location+Vector((sign*0.42,0,0.57))
        hand.location = (x+sign*(0.4+0.17*lift),-0.58-0.12*lift,0.14+lift)
        hand.rotation_euler = (0.56*lift,sign*0.3*lift,sign*0.46*lift)
        if debate and sign == direction:
            emphasis = cue["emphasis"]
            hand.location = hand.location.lerp(Vector((x+sign*0.13,-0.64,0.63)),emphasis)
            hand.rotation_euler.z += sign*emphasis*0.57
            if jury and direction in buttons:
                # The press and fingertip share one height at contact.
                button = buttons[direction]
                button.location.z = .24-.065*press
                x_hand = button.location.x + direction*.11*(1-cue["contact"])
                hand.location = (x_hand,-.79,button.location.z+.135+cue["hover"])
                hand.rotation_euler = (0,0,0)
            if "point" in cue:
                point = cue["point"]
                hand.location = hand.location.lerp(Vector((x+0.75,-0.64,0.89)),point)
                pointer.hide_render = point < .1
                pointer.scale.x = max(.01,point)
                pointer.location = hand.location+Vector((.09+.15*point,-.08,.02))
        if claims and sign == direction:
            paddle = paddles[direction]
            amount = cue["paddle"]
            rise = .32 if "spin" in cue else .49
            hand.location = (x+direction*.43,-.78,.13+rise*amount)
            angle = 1.51*(1-amount)
            if cue.get("low_grip"):
                # The claim must clear the speaking face even during a second upward jab.
                # Stop the wrist at vertical and carry the emphasis in the elbow.
                angle = 1.51 * (1 - min(1, amount))
                hand.location.y = -.91
                hand.location.z = .14 + .24 * amount
            paddle.location = hand.location
            paddle.rotation_euler = (angle,cue["tilt"],math.pi*cue.get("spin",0))
            hand.rotation_euler = (paddle.rotation_euler.x,paddle.rotation_euler.y,0)
        if interview and sign == direction and cue.get("grip",0):
            grip = cue["grip"]
            contact = stand.location + stand.rotation_euler.to_matrix() @ Vector((.10,0,.48))
            hand.location = hand.location.lerp(contact,grip)
            hand.rotation_euler.y = stand.rotation_euler.y*grip
        if sign == direction and cue.get("reach", 0):
            # Hand blocks are 0.24 wide. Bring their inner edges to the centre line.
            amount = cue["reach"]
            hand.location = hand.location.lerp(Vector((-direction*0.12,-0.75,0.88)),amount)
            hand.rotation_euler = tuple(angle*(1-amount) for angle in hand.rotation_euler)
        if sign == direction and "indicate" in cue:
            # Keep the pointer attached as the hand travels from the board to the accused.
            amount = cue["indicate"]
            hand.location = hand.location.lerp(Vector(cue["destination"]), amount)
            hand.rotation_euler = (0,0,0)
            extension = cue.get("extend", 0) * 1.13
            pointer.scale.x = max(.01, amount) + extension/.32
            pointer.rotation_euler.y = -cue["angle"]
            pointer.location = hand.location + pointer.rotation_euler.to_matrix() @ Vector((-.12-.15*amount-extension/2,-.06,0))
        if sign == direction and "grip_sign" in cue:
            # Wrist follows the axle through a half turn.
            hand.location = hand.location.lerp(Vector((.22,-.72,1.06)),cue["grip_sign"])
            hand.rotation_euler = (0,cue["grip_sign"]*.15,cue["grip_sign"]*.12)
            hand.rotation_euler.x = cue["twist"]
        elbow.location = (shoulder.location+hand.location)/2+Vector((sign*0.16,0,-0.1))
        segment(upper,shoulder.location,elbow.location)
        segment(lower,elbow.location,hand.location)


def pose_pair(frame):
    act(blue, frame["time"], frame["blue"], frame.get("press",0))
    act(red, frame["time"], frame["red"], frame.get("press",0))
    if "unmask" in frame:
        unmask(blue,0 if interview or jury or frame.get("single_wolf") else frame["unmask"])
        unmask(red,frame["unmask"])


if ballot:
    sign_hinge = runpy.run_path("studio/ballot-stage.py")["build_sign"](rig)
if "theory" in frames[0]:
    if "mug" in frames[0]:
        mug = runpy.run_path("studio/observatory.py")["build_mug"](rig)
    else:
        light_theory = runpy.run_path("studio/theory-stage.py")["build_theory"](block, surface, navy)
    red.head.scale = (1.04,1,.91)
    blue.head.scale = (.89,1,1.07)
    blue.body.scale.x = .84
    if frames[0].get("observatory"):
        runpy.run_path("studio/observatory.py")["dress"](rig, claude, blue, red, frames[0].get("encore", False))

for index, frame in enumerate([] if embedded else frames):
    if Path("exports/studio/STOP").exists():
        raise SystemExit("Cancelled")
    if frame.get("reuse"):
        original = folder.with_name(folder.name.removesuffix("-bump")+"-seats")
        shutil.copyfile(original/f"{index:04d}.jpg",folder/f"{index:04d}.jpg")
        continue
    if interview:
        stand.rotation_euler.y = frame["microphone"]
    pose_pair(frame)
    if single_button:
        # A confirmation light follows the president's physical button press.
        buttons[president.side].data.materials[0] = ice if frame["press"] > .7 else rig["amber"]
    if "claude" in frame:
        act(claude, frame["time"], frame["claude"])
    camera.location = (0,-4.6,1.48)
    if debate:
        camera.location = (frame["track"],-4.65+frame["push"],1.32)
    camera.data.lens = 42
    aim(camera,(frame.get("center",0),0,1.09+frame.get("headroom",0)))
    if "theory" in frame:
        cue = frame["theory"]
        if "mug" in frame:
            mug.location = frame["mug"]
            pointer.hide_render = True
            # The witness has just taken the mug. Keep the palm on the lip
            # through the pull, then move back to the recorded gesture.
            _, shoulder, upper, elbow, lower, hand = blue.arms[0]
            contact = Vector(mug.location) + Vector((0,.15,.53))
            hand.location = hand.location.lerp(contact, frame["grip"])
            elbow.location = (hand.location+shoulder.location)/2 + Vector((-.14,0,-.14))
            segment(upper,shoulder.location,elbow.location)
            segment(lower,elbow.location,hand.location)
        else:
            light_theory(cue)
        camera.location = cue["eye"]
        aim(camera, cue["aim"])
    if discard_round == 4:
        card.location = frame["card"]
        card.rotation_euler.x = frame["tilt"]
    if kitchen:
        plate(frame["produce"])
    if "bench" in frame:
        camera.location = frame["bench"]["eye"]
        aim(camera, frame["bench"]["aim"])
    if ballot:
        sign_hinge.rotation_euler.x = frame["ballot"]["angle"]
    scene.render.filepath = str((folder/f"{index:04d}.jpg").resolve())
    rig["bpy"].ops.render.render(write_still=True)
