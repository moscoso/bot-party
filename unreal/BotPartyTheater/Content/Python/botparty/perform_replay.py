"""
Perform a Bot Party replay in the Theater with MetaHumans.

  prepare  import every voiced line's audio; for player lines, run MetaHuman's audio-driven face solve in the
           line's mood and export a face AnimSequence (skips lines already done)
  stage    rebuild the Theater with one seat per player, add a close-up camera per seat, and build a Level
           Sequence: each line's audio, the speaker's face animation, and a camera cut to the speaker
           (narrator lines play over the wide shot)
  render   render the sequence to an MP4 with sound (Movie Render Queue, in the editor)

  "$PY" unreal/tools/ue.py --file unreal/BotPartyTheater/Content/Python/botparty/perform_replay.py -- \
      --phase prepare|stage|render|all [--export DIR] [--metahuman /Game/MetaHumans/<Name>/BP_<Name>]

Details of each run go to Saved/BotParty/<replay>.json; the printed output is a short summary.
"""
import argparse
import importlib
import json
import math
import os
import sys
import time

import unreal

import botparty.build_theater as theater

FACE_SKELETON = "/Game/MetaHumans/Common/Face/Face_Archetype_Skeleton.Face_Archetype_Skeleton"
FPS = 30
LEAD_IN = 0.6   # seconds of wide shot before the first line
GAP = 0.45      # pause between lines
TAIL = 1.0
CLOSE_UP = 115  # cm from the speaker's face

assets = unreal.EditorAssetLibrary
tools = unreal.AssetToolsHelpers.get_asset_tools()
actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)


# ---------------------------------------------------------------- inputs

def newest_export():
    exports = os.path.normpath(os.path.join(unreal.Paths.project_dir(), "..", "..", "exports"))
    def has_audio(folder):
        audio = os.path.join(folder, "audio")
        return os.path.isfile(os.path.join(folder, "replay.json")) and os.path.isdir(audio) and len(os.listdir(audio)) > 0
    voiced = [os.path.join(exports, d) for d in os.listdir(exports) if has_audio(os.path.join(exports, d))]
    if not voiced:
        raise RuntimeError(f"No voiced export in {exports}; run: npm run export -- <replayId> --voice")
    return max(voiced, key=os.path.getmtime)


def load_replay(export_dir):
    replay = json.load(open(os.path.join(export_dir, "replay.json"), encoding="utf-8"))
    # "onuw-9389e4f8-df67-..." -> "onuw_9389e4f8": game plus the first block of the replay ID
    name = "_".join(os.path.basename(os.path.normpath(export_dir)).split("-")[:2])
    lines = [l for l in replay["spokenLines"] if l.get("clip")]
    return replay, name, lines


def mood_member(entry):
    """unreal.AudioDrivenAnimationMood member for an enum entry name such as 'Playfulness'"""
    if not isinstance(entry, str):
        entry = entry["mood"]  # exports before Oct 2026 used {mood, variant}
    python_name = "".join("_" + c if c.isupper() and i else c for i, c in enumerate(entry)).upper()
    return getattr(unreal.AudioDrivenAnimationMood, python_name)


# ---------------------------------------------------------------- prepare

def import_sound(export_dir, line, folder):
    name = f"Line_{line['seq']:03d}"
    path = f"{folder}/{name}"
    if assets.does_asset_exist(path):
        return unreal.load_asset(path)
    task = unreal.AssetImportTask()
    task.filename = os.path.join(export_dir, "audio", line["clip"]["clipId"] + ".mp3")
    task.destination_path = folder
    task.destination_name = name
    task.automated = True
    task.replace_existing = True
    task.save = True
    tools.import_asset_tasks([task])
    if not task.imported_object_paths:
        raise RuntimeError(f"Could not import {task.filename}")
    return unreal.load_asset(task.imported_object_paths[0])


def solve_face(sound, mood, folder, seq_number):
    """Audio-driven face solve for one line, exported as an AnimSequence on the MetaHuman face skeleton"""
    anim_path = f"{folder}/Face_{seq_number:03d}"
    if assets.does_asset_exist(anim_path):
        return unreal.load_asset(anim_path)
    perf_path = f"{folder}/Perf_{seq_number:03d}"
    if assets.does_asset_exist(perf_path):
        assets.delete_asset(perf_path)
    performance = tools.create_asset(asset_name=f"Perf_{seq_number:03d}", package_path=folder,
                                     asset_class=unreal.MetaHumanPerformance, factory=unreal.MetaHumanPerformanceFactoryNew())
    performance.set_editor_property("input_type", unreal.DataInputType.AUDIO)
    performance.set_editor_property("audio", sound)
    overrides = unreal.AudioDrivenAnimationSolveOverrides()
    overrides.mood = mood
    overrides.mood_intensity = 1.0
    performance.set_editor_property("audio_driven_animation_solve_overrides", overrides)
    performance.set_editor_property("audio_driven_animation_output_controls", unreal.AudioDrivenAnimationOutputControls.FULL_FACE)
    # No head movement: the face is driven directly (see stage), so a moving head would pull its neck out of the
    # body's collar. Head motion can come back once the face follows the body pose.
    performance.set_editor_property("head_movement_mode", unreal.PerformanceHeadMovementMode.DISABLED)
    performance.set_blocking_processing(True)
    error = performance.start_pipeline()
    if error != unreal.StartPipelineErrorType.NONE:
        raise RuntimeError(f"Face solve failed to start: {error}")

    settings = unreal.MetaHumanPerformanceExportAnimationSettings()
    settings.show_export_dialog = False
    settings.package_path = folder
    settings.asset_name = f"Face_{seq_number:03d}"
    settings.target_skeleton_or_skeletal_mesh = unreal.load_asset(FACE_SKELETON)
    settings.enable_head_movement = False
    settings.export_range = unreal.PerformanceExportRange.PROCESSING_RANGE
    anim = unreal.MetaHumanPerformanceExportUtils.export_animation_sequence(performance, settings)
    if not anim:
        raise RuntimeError("Face animation export failed")
    return anim


def prepare(export_dir, report):
    replay, name, lines = load_replay(export_dir)
    root = f"/Game/BotParty/Replays/{name}"
    report.update({"replay": name, "export": export_dir, "lines": []})
    started = time.time()
    for line in lines:
        entry = {"seq": line["seq"], "speaker": line.get("speakerId"), "tone": line.get("tone"), "durationMs": line["clip"]["durationMs"]}
        try:
            sound = import_sound(export_dir, line, f"{root}/Audio")
            entry["audio"] = sound.get_path_name()
            if line.get("speakerId"):
                mood_name = replay["toneToMetaHumanMood"].get(line.get("tone") or "neutral", "Neutral")
                entry["mood"] = mood_name if isinstance(mood_name, str) else mood_name["mood"]
                anim = solve_face(sound, mood_member(mood_name), f"{root}/Faces", line["seq"])
                entry["face"] = anim.get_path_name()
        except Exception as err:
            entry["error"] = f"{type(err).__name__}: {err}"
        report["lines"].append(entry)
    assets.save_directory(root)
    faces = sum(1 for l in report["lines"] if l.get("face"))
    errors = [l for l in report["lines"] if l.get("error")]
    print(f"prepare: {len(lines)} lines, {faces} face solves, {len(errors)} errors, {time.time() - started:.0f}s")
    for e in errors:
        print(f"  line {e['seq']}: {e['error']}")


# ---------------------------------------------------------------- stage

def forward_of(actor):
    """MetaHuman blueprints face their actor's +Y"""
    yaw = math.radians(actor.get_actor_rotation().yaw + 90)
    return unreal.Vector(math.cos(yaw), math.sin(yaw), 0)


def focus(camera, distance, aperture=4.0):
    cine = camera.get_cine_camera_component()
    settings = cine.get_editor_property("focus_settings")
    settings.set_editor_property("focus_method", unreal.CameraFocusMethod.MANUAL)
    settings.set_editor_property("manual_focus_distance", distance)
    cine.set_editor_property("focus_settings", settings)
    cine.set_editor_property("current_aperture", aperture)


def close_up_camera(player, index):
    face = next(c for c in player.get_components_by_class(unreal.SkeletalMeshComponent) if c.get_name() == "Face")
    head = face.get_socket_location("head")
    forward = forward_of(player)
    # Slightly off-axis and a touch above eye level, like a talk-show close-up
    side = unreal.Vector(-forward.y, forward.x, 0)
    eye = head + forward * CLOSE_UP + side * 25 + unreal.Vector(0, 0, 4)
    camera = actors.spawn_actor_from_class(unreal.CineCameraActor, eye, theater.look_at(eye, head + unreal.Vector(0, 0, 2)))
    focus(camera, CLOSE_UP)
    return theater.tag(camera, f"Camera_Seat{index + 1}")


def binding_id(sequence, binding):
    if hasattr(sequence, "get_portable_binding_id"):
        return sequence.get_portable_binding_id(sequence, binding)
    return sequence.make_binding_id(binding, unreal.MovieSceneObjectBindingSpace.LOCAL)


def stage(export_dir, metahuman, report):
    importlib.reload(theater)
    replay, name, lines = load_replay(export_dir)
    root = f"/Game/BotParty/Replays/{name}"
    seats = [s["id"] for s in replay["seats"]]
    built = theater.build(len(seats), metahuman)
    players = dict(zip(seats, built["players"]))
    wide = built["wide"]
    focus(wide, 450, aperture=8.0)
    cameras = {seat: close_up_camera(player, i) for i, (seat, player) in enumerate(players.items())}

    # Timeline: lines back to back with short pauses
    timeline, t = [], LEAD_IN
    for line in lines:
        duration = line["clip"]["durationMs"] / 1000
        timeline.append((line, t, duration))
        t += duration + GAP
    total = t - GAP + TAIL

    # Reuse the sequence and clear it rather than delete it: an open Sequencer keeps a deleted sequence alive in
    # memory, which blocks creating a new one with the same name
    sequencer = unreal.LevelSequenceEditorBlueprintLibrary
    sequencer.close_level_sequence()
    sequence_path = f"{root}/{name}_Sequence"
    sequence = unreal.load_asset(sequence_path) if assets.does_asset_exist(sequence_path) else None
    if sequence:
        for binding in list(sequence.get_bindings()):
            binding.remove()
        for track in list(sequence.get_tracks()):
            sequence.remove_track(track)
    else:
        sequence = tools.create_asset(asset_name=f"{name}_Sequence", package_path=root,
                                      asset_class=unreal.LevelSequence, factory=unreal.LevelSequenceFactoryNew())
    if not sequence:
        raise RuntimeError(f"Could not create {sequence_path}")
    sequence.set_display_rate(unreal.FrameRate(FPS, 1))
    sequence.set_playback_start_seconds(0)
    sequence.set_playback_end_seconds(total)

    face_tracks = {}
    for seat, player in players.items():
        sequence.add_possessable(player)
        face = next(c for c in player.get_components_by_class(unreal.SkeletalMeshComponent) if c.get_name() == "Face")
        face_tracks[seat] = sequence.add_possessable(face).add_track(unreal.MovieSceneSkeletalAnimationTrack)
    audio_track = sequence.add_track(unreal.MovieSceneAudioTrack)
    cut_track = sequence.add_track(unreal.MovieSceneCameraCutTrack)
    for old in list(cut_track.get_sections()):  # a sequence has one camera cut track; it may survive the clear
        cut_track.remove_section(old)
    camera_ids = {key: binding_id(sequence, sequence.add_possessable(cam)) for key, cam in [*cameras.items(), (None, wide)]}

    def cut(camera_key, start, end):
        section = cut_track.add_section()
        section.set_range_seconds(start, end)
        section.set_camera_binding_id(camera_ids[camera_key])

    cut(None, 0, timeline[0][1] if timeline else total)
    entries = {e["seq"]: e for e in report.get("lines", [])}
    for i, (line, start, duration) in enumerate(timeline):
        sound = unreal.load_asset(f"{root}/Audio/Line_{line['seq']:03d}")
        audio = audio_track.add_section()
        audio.set_sound(sound)
        audio.set_range_seconds(start, start + duration)

        speaker = line.get("speakerId")
        face_path = f"{root}/Faces/Face_{line['seq']:03d}"
        if speaker in face_tracks and assets.does_asset_exist(face_path):
            section = face_tracks[speaker].add_section()
            section.set_range_seconds(start, start + duration)
            params = section.get_editor_property("params")
            params.set_editor_property("animation", unreal.load_asset(face_path))
            # The MetaHuman face blueprint has no slot for Sequencer animation; drive the face mesh directly.
            # Its post-process blueprint (rig logic) still turns the curves into facial motion.
            params.set_editor_property("force_custom_mode", True)
            section.set_editor_property("params", params)

        end = timeline[i + 1][1] if i + 1 < len(timeline) else total
        cut(speaker if speaker in cameras else None, start, end)
        entries.setdefault(line["seq"], {"seq": line["seq"]}).update({"start": round(start, 2), "speaker": speaker})

    assets.save_loaded_asset(sequence)
    unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).save_current_level()
    # Leave it open in Sequencer, looking through the shot cameras, ready to press play
    sequencer.open_level_sequence(sequence)
    sequencer.set_lock_camera_cut_to_viewport(True)
    report.update({"sequence": sequence.get_path_name(), "seconds": round(total, 1), "seats": seats,
                   "lines": sorted(entries.values(), key=lambda e: e["seq"])})
    print(f"stage: {sequence.get_path_name()} - {len(timeline)} lines, {total:.1f}s, seats {', '.join(seats)}")


# ---------------------------------------------------------------- render

def render(export_dir, report):
    _, name, _ = load_replay(export_dir)
    sequence_path = f"/Game/BotParty/Replays/{name}/{name}_Sequence"
    out_dir = os.path.join(unreal.Paths.project_saved_dir(), "MovieRenders")
    queue_subsystem = unreal.get_editor_subsystem(unreal.MoviePipelineQueueSubsystem)
    queue = queue_subsystem.get_queue()
    queue.delete_all_jobs()
    job = queue.allocate_new_job(unreal.MoviePipelineExecutorJob)
    job.job_name = name
    job.sequence = unreal.SoftObjectPath(sequence_path)
    job.map = unreal.SoftObjectPath(theater.MAP + "." + theater.MAP.split("/")[-1])
    config = job.get_configuration()
    output = config.find_or_add_setting_by_class(unreal.MoviePipelineOutputSetting)
    output.output_directory = unreal.DirectoryPath(out_dir)
    output.output_resolution = unreal.IntPoint(1280, 720)
    output.file_name_format = name  # a plain name: format tokens came out empty for the MP4 encoder
    config.find_or_add_setting_by_class(unreal.MoviePipelineDeferredPassBase)
    mp4 = config.find_or_add_setting_by_class(unreal.MoviePipelineMP4EncoderOutput)
    mp4.include_audio = True
    queue_subsystem.render_queue_with_executor(unreal.MoviePipelinePIEExecutor)
    report["render"] = {"outputDir": out_dir, "file": f"{name}.mp4", "startedAt": time.time()}
    print(f"render: started {name} at 1280x720 -> {out_dir}")


# ---------------------------------------------------------------- main

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--phase", default="all", choices=["prepare", "stage", "render", "all"])
    parser.add_argument("--export", help="Bot Party export folder (default: the newest voiced one in repo/exports)")
    parser.add_argument("--metahuman", default="/Game/MetaHumans/Gemini/BP_Gemini")
    parser.add_argument("--fresh", action="store_true", help="Delete this replay's imported audio, face solves and sequence first")
    args, _ = parser.parse_known_args(sys.argv[1:])
    export_dir = os.path.abspath(args.export) if args.export else newest_export()

    _, name, _ = load_replay(export_dir)
    if args.fresh:
        unreal.LevelSequenceEditorBlueprintLibrary.close_level_sequence()
        root = f"/Game/BotParty/Replays/{name}"
        if assets.does_directory_exist(root):
            assets.delete_directory(root)
        unreal.SystemLibrary.collect_garbage()
    report_path = os.path.join(unreal.Paths.project_saved_dir(), "BotParty", f"{name}.json")
    os.makedirs(os.path.dirname(report_path), exist_ok=True)
    report = json.load(open(report_path)) if os.path.exists(report_path) else {}
    try:
        if args.phase in ("prepare", "all"):
            prepare(export_dir, report)
        if args.phase in ("stage", "all"):
            stage(export_dir, args.metahuman, report)
        if args.phase in ("render", "all"):
            render(export_dir, report)
    finally:
        with open(report_path, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=2)


if __name__ == "__main__":
    main()
