# Spyfall preview. Same recorded turn, staged gestures and a visible routing signal.
import bpy
import json
import math
import runpy
import sys
from pathlib import Path
from mathutils import Vector

theatre = "--dimmer" in sys.argv
folder = Path("exports/studio/dimmer" if theatre else "exports/studio/orbit-full" if "--full" in sys.argv else "exports/studio/orbit-table")
frames = json.loads((folder / "poses.json").read_text())
sys.argv = ["blender", "--", "rig"]
rig = runpy.run_path("studio/discard-stage.py")
scene, camera = rig["scene"], rig["camera"]
for obj in scene.objects:
    if obj.type == "MESH":
        obj.hide_render = True
scene.cycles.samples = 3
scene.cycles.max_bounces = 3
scene.cycles.denoiser = "OPTIX"
scene.render.resolution_x = 800
scene.render.resolution_y = 450
block, surface = rig["block"], rig["surface"]
navy = surface("Ink", (.012, .023, .057), .32)
wood = surface("Walnut", (.23, .069, .035), .25)
gold = rig["brass"]
cream = surface("Letters", (1, .86, .56), 0, 1.3)
paints = [rig["jade"], surface("Copper", (.95,.21,.026),.47), surface("Iris", (.29,.14,.88),.5)]
lights = [rig["mint"], rig["amber"], surface("Ice", (.54,.75,1),0,2)]
block((0,3,1), (20,.2,9), navy)
for n in range(-10,11):
    block((n*.52,2.77,1),(.42,.27,7),wood if abs(n)>5 else navy,.1)
    if abs(n)%3 == 0:
        block((n*.52,2.61,1),(.035,.03,6),cream)
for radius, material in [(1.75,gold),(1.69,navy),(1.53,gold),(1.49,navy)]:
    bpy.ops.mesh.primitive_cylinder_add(vertices=96,radius=radius,depth=.055,location=(0,2+radius*.32,1.1),rotation=(math.pi/2,0,0))
    bpy.context.object.data.materials.append(material)

def lettering(text, location, size, material):
    bpy.ops.object.text_add(location=location,rotation=(math.pi/2,0,0))
    obj = bpy.context.object
    obj.data.body = text
    obj.data.align_x = "CENTER"
    obj.data.align_y = "CENTER"
    obj.data.size = size
    obj.data.extrude = .005
    obj.data.materials.append(material)

lettering("S P Y F A L L",(0,2.41,2.25),.24,cream)
block((0,-1.35,-.19),(7,2.26,.36),wood,.1)
block((0,-1.35,-.02),(6.9,2.2,.04),rig["felt"])
actors = []
for i,name in enumerate(["GEMINI","CLAUDE","GPT"]):
    x = (i-1)*1.73
    actor = rig["Seat"](x,paints[i],lights[i])
    actors.append(actor)
    block((x,-1.04,.16),(1.23,.16,.32),gold,.04)
    block((x,-1.13,.16),(1.18,.03,.279),navy,.02)
    lettering(name,(x,-1.16,.16),.195,lights[i])
    if i==0:
        for side in [-1,1]:
            block((.55*side,0,.08),(.18,.52,.52),paints[i],.085,actor.head)
            block((.44*side,0,.34),(.11,.14,.35),gold,.05,actor.head)
        block((0,0,.5),(.96,.15,.09),paints[i],.04,actor.head)
    if i==1:
        for side in [-1,1]:
            block((.19*side,0,.49),(.035,.035,.26),gold,.01,actor.head).rotation_euler.y = side*.42
            rig["joint"]((.24*side,0,.61),.047,lights[i],actor.head)
    if i==2:
        block((0,0,.42),(.19,.58,.14),gold,.045,actor.head)

# Pay off the wandering snack only after the location becomes public.
if folder.name == "orbit-full":
    snack = rig["pivot"]((0,0,0))
    icing = surface("Berry", (.93,.048,.2), .1)
    dough = surface("Dough", (.85,.34,.064))
    for z, material, radius in [(0,dough,.078),(.038,icing,.069)]:
        bpy.ops.mesh.primitive_torus_add(major_radius=.135,minor_radius=radius)
        ring = bpy.context.object
        ring.parent = snack
        ring.location.z = z
        ring.data.materials.append(material)
        bpy.ops.object.shade_smooth()
    for j in range(18):
        theta = j*math.pi/9
        radius = .135+.026*math.cos(j*7)
        sprinkle = block((radius*math.cos(theta),radius*math.sin(theta),.105),
                         (.045,.013,.013),[cream,lights[0],gold][j%3],.005,snack)
        sprinkle.rotation_euler.z = theta*5

if theatre:
    # The fader is a sight gag, separate from the vote indicators.
    block((2.41,-.71,.084),(.48,.65,.168),navy,.04)
    block((2.41,-.71,.17),(.07,.53,.02),gold)
    slider = block((2.41,-.7,.22),(.28,.12,.09),lights[2],.02)
    house = [obj for obj in scene.objects if obj.type == "LIGHT"]
    original_power = [obj.data.energy for obj in house]
    for x in (-2.54,2.54):
        bpy.ops.object.light_add(type="AREA",location=(x,-1,2.73))
        lamp = bpy.context.object
        lamp.data.size = 1.8
        rig["aim"](lamp,(0,0,.84))
        house.append(lamp)
    markers = []
    red = surface("Votes", (1,.08,.025),0,1.9)
    for x in (1.73,-.16,.16):
        markers.append(rig["joint"]((x,-1.06,.44),.114,red))

for index, frame in enumerate(frames):
    if Path("exports/studio/STOP").exists():
        raise SystemExit("Cancelled")
    path = folder / f"{index:04d}.jpg"
    if path.exists():
        continue
    if folder.name == "orbit-full":
        time = index/12 - 48.67
        snack.location = (-3.55+1.62*time,-1.05,.62+.19*time+.14*math.sin(time*2))
        snack.rotation_euler = (1.17+.51*math.sin(time*3),.5*time,2*time)
    if theatre:
        slider.location.y = frame["slider"]
        for j,power in enumerate(original_power):
            house[j].data.energy = power*(1-.86*frame["mood"])
        for lamp,color in zip(house[-2:],[(.07,.19,1),(1,.025,.29)]):
            lamp.data.color = color
            lamp.data.energy = 610*frame["mood"]
        for marker,amount in zip(markers,frame["counts"]):
            marker.scale = (amount,)*3
            marker.location.z = .44 + .58*(1-amount)
            marker.hide_render = amount < .01
    for actor, pose in zip(actors,frame["actors"]):
        x = actor.x
        lean, yaw, lift = pose["lean"], pose["yaw"], pose["lift"]
        actor.body.location = (x,-lean*.48,pose["bob"])
        actor.body.rotation_euler.z = yaw*.53
        actor.head.location = (x+pose["shift"],-lean,1.27+pose["bob"])
        actor.head.rotation_euler = (pose["pitch"],pose["roll"],yaw)
        for side,eye,brow in actor.eyes:
            eye.location = (side*.175+pose["look"],-.46,.04)
            eye.scale.z = pose["eyes"]
            brow.location = (eye.location.x,-.46,.2+pose["raise"])
            brow.rotation_euler.y = side*pose["angle"]
        for j,bar in enumerate(actor.mouth):
            bar.scale.z = 1+pose["speech"]*4*(1-((j-5)/5)**2)
            bar.location.z = -.16+pose["smile"]*((j-5)/5)**2
        for side,shoulder,upper,elbow,lower,hand in actor.arms:
            h = lift if side==pose["side"] else pose["other"]
            shoulder.location = (x+side*.43,-.08-lean*.48,.6+pose["bob"])
            hand.location = (x+side*(.44+.16*h),-.74-.13*h,.09+.69*h)
            hand.rotation_euler = (-1.28*h,side*.4*h,side*.19)
            if theatre and actor == actors[2] and side == 1:
                hand.location = hand.location.lerp(Vector((2.41,frame["slider"]+.11,.33)),frame["contact"])
            elbow.location = (hand.location+shoulder.location)/2 + Vector((side*.135,0,-.21))
            rig["segment"](upper,shoulder.location,elbow.location)
            rig["segment"](lower,elbow.location,hand.location)
    camera.location = frame["camera"]
    camera.data.lens = 44
    rig["aim"](camera,frame["aim"])
    scene.render.filepath = str(path.resolve())
    bpy.ops.render.render(write_still=True)
