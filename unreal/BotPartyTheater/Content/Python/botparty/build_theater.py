"""
Build (or rebuild) the Theater level: a round table, MetaHumans standing around its far side so the camera
sees every face, a key light, and a wide camera. Re-running replaces everything it built before (actors
tagged "BotParty"), so it's safe to tweak and run again.

In the open editor (see unreal/README.md):
  "$PY" unreal/tools/ue.py --file unreal/BotPartyTheater/Content/Python/botparty/build_theater.py -- --seats 4
Options: --seats N, --metahuman /Game/MetaHumans/<Name>/BP_<Name> (one MetaHuman reused for every seat for now)
"""
import argparse
import math
import sys

import unreal

MAP = "/Game/BotParty/Maps/Theater"
TEMPLATE = "/Engine/Maps/Templates/Template_Default"
TAG = "BotParty"
TABLE_RADIUS = 110   # cm
TABLE_HEIGHT = 75
SEAT_DISTANCE = 155  # table center to each character's feet
SEAT_SPACING = 50    # degrees between neighbours on the arc
EYE_HEIGHT = 160

actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
levels = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)


def open_theater():
    if unreal.EditorAssetLibrary.does_asset_exist(MAP):
        levels.load_level(MAP)
    elif not levels.new_level_from_template(MAP, TEMPLATE):
        raise RuntimeError(f"Could not create {MAP} from {TEMPLATE}")


def clear_previous():
    for actor in actors.get_all_level_actors():
        if TAG in [str(t) for t in actor.tags]:
            actors.destroy_actor(actor)


def tag(actor, label):
    actor.set_actor_label(label)
    actor.tags = [TAG]
    return actor


def shape(path, label, location, scale):
    actor = actors.spawn_actor_from_object(unreal.load_asset(path), location, unreal.Rotator(0, 0, 0))
    actor.set_actor_scale3d(scale)
    return tag(actor, label)


def seat_angles(count):
    """Spread seats on an arc around the table's far side (+X), facing the camera on the near side"""
    arc = min(360 - 360 / count, SEAT_SPACING * (count - 1))
    return [-arc / 2 + i * arc / max(1, count - 1) for i in range(count)]


def look_at(source, target):
    """Rotator that points from source towards target"""
    d = target - source
    yaw = math.degrees(math.atan2(d.y, d.x))
    pitch = math.degrees(math.atan2(d.z, math.hypot(d.x, d.y)))
    return unreal.Rotator(roll=0, pitch=pitch, yaw=yaw)


def build(seats, metahuman):
    open_theater()
    clear_previous()

    # Table: a thin round top on a pedestal (engine basic shapes are 100 cm, pivot in the middle)
    shape("/Engine/BasicShapes/Cylinder", "Table_Top", unreal.Vector(0, 0, TABLE_HEIGHT - 2.5),
          unreal.Vector(TABLE_RADIUS / 50, TABLE_RADIUS / 50, 0.05))
    shape("/Engine/BasicShapes/Cylinder", "Table_Leg", unreal.Vector(0, 0, (TABLE_HEIGHT - 5) / 2),
          unreal.Vector(0.25, 0.25, (TABLE_HEIGHT - 5) / 100))

    # Players: the same MetaHuman in every seat for now, each turned to face the table's center
    character = unreal.EditorAssetLibrary.load_blueprint_class(metahuman)
    if not character:
        raise RuntimeError(f"No MetaHuman blueprint at {metahuman}")
    placed = []
    for i, angle in enumerate(seat_angles(seats)):
        theta = math.radians(angle)
        location = unreal.Vector(SEAT_DISTANCE * math.cos(theta), SEAT_DISTANCE * math.sin(theta), 0)
        # MetaHuman blueprints face their actor's +Y, so turn a quarter less than "face the center" (angle + 180)
        player = actors.spawn_actor_from_class(character, location, unreal.Rotator(0, 0, angle + 90))
        placed.append(tag(player, f"Seat{i + 1}"))

    # Soft key light from the camera side so faces aren't lit only by the sky
    key = actors.spawn_actor_from_class(unreal.RectLight, unreal.Vector(-200, 0, 260), unreal.Rotator(0, -30, 0))
    key.light_component.set_intensity(40)
    key.light_component.set_editor_property("source_width", 200)
    key.light_component.set_editor_property("source_height", 120)
    tag(key, "Light_Key")

    # Wide shot of the whole table; the editor viewport jumps there too so a screenshot shows it
    eye = unreal.Vector(-420, 0, 230)
    view = look_at(eye, unreal.Vector(SEAT_DISTANCE * 0.4, 0, EYE_HEIGHT - 20))
    camera = actors.spawn_actor_from_class(unreal.CineCameraActor, eye, view)
    tag(camera, "Camera_Wide")
    unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).set_level_viewport_camera_info(eye, view)

    levels.save_current_level()
    print(f"Theater built: {seats} seats with {metahuman.split('/')[-1]}, saved to {MAP}")
    for p in placed:
        loc = p.get_actor_location()
        print(f"  {p.get_actor_label()}: ({loc.x:.0f}, {loc.y:.0f}) yaw {p.get_actor_rotation().yaw:.0f}")
    return {"players": placed, "wide": camera}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seats", type=int, default=4)
    parser.add_argument("--metahuman", default="/Game/MetaHumans/Gemini/BP_Gemini")
    args, _ = parser.parse_known_args(sys.argv[1:])
    build(args.seats, args.metahuman)


if __name__ == "__main__":
    main()
