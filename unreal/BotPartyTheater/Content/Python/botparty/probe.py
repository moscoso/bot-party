"""
Probe: can this machine turn one Bot Party voice clip and its tone into MetaHuman face animation?

Takes the first voiced player line from a Bot Party export (npm run export -- <id> --voice), imports its
audio, runs MetaHuman's audio-driven animation solve with the line's mood, and exports a face AnimSequence.
No MetaHuman character is needed: the animation targets the MetaHuman face archetype skeleton.

Headless:
  UnrealEditor-Cmd.exe BotPartyTheater.uproject -run=pythonscript -script="botparty/probe.py [--export DIR]"
Results go to Saved/BotParty/probe.json (one entry per step, so a failure says where it stopped).
"""
import argparse
import json
import os
import re
import sys
import time
import traceback

import unreal

PROBE_PATH = "/Game/BotParty/Probe"
FACE_SKELETON = "/MetaHumanCharacter/Face/Face_Archetype_Skeleton.Face_Archetype_Skeleton"
RESULTS = {"steps": []}


def step(name, fn):
    """Run one step, record its result or error, and stop the probe on failure"""
    started = time.time()
    try:
        value = fn()
        RESULTS["steps"].append({"step": name, "ok": True, "seconds": round(time.time() - started, 2), "result": value})
        return value
    except Exception as err:
        RESULTS["steps"].append({
            "step": name, "ok": False, "seconds": round(time.time() - started, 2),
            "error": f"{type(err).__name__}: {err}", "trace": traceback.format_exc()[-2000:],
        })
        raise


def newest_export():
    """The most recent export folder that has voiced lines (repo/exports, next to this project)"""
    exports = os.path.normpath(os.path.join(unreal.Paths.project_dir(), "..", "..", "exports"))
    folders = [os.path.join(exports, d) for d in os.listdir(exports) if os.path.isfile(os.path.join(exports, d, "replay.json"))]
    voiced = [f for f in folders if os.path.isdir(os.path.join(f, "audio")) and os.listdir(os.path.join(f, "audio"))]
    if not voiced:
        raise RuntimeError(f"No voiced export in {exports}; run: npm run export -- <replayId> --voice")
    return max(voiced, key=os.path.getmtime)


def upper_snake(name):
    return re.sub(r"(?<!^)(?=[A-Z])", "_", name).upper()


def resolve_mood(entry_name):
    """unreal.AudioDrivenAnimationMood member for an enum entry name such as 'Playfulness'"""
    candidates = [upper_snake(entry_name), entry_name.upper()]
    for candidate in candidates:
        member = getattr(unreal.AudioDrivenAnimationMood, candidate, None)
        if member is not None:
            return candidate, member
    raise RuntimeError(f"No AudioDrivenAnimationMood member for {entry_name} (tried {candidates})")


def run(export_dir):
    RESULTS["export"] = export_dir

    step("engine", lambda: unreal.SystemLibrary.get_engine_version())
    step("mood enum", lambda: sorted(m for m in dir(unreal.AudioDrivenAnimationMood) if m.isupper()))

    replay = json.load(open(os.path.join(export_dir, "replay.json"), encoding="utf-8"))

    def pick_line():
        for line in replay["spokenLines"]:
            if line.get("speakerId") and line.get("tone") and line.get("clip"):
                return line
        raise RuntimeError("No voiced player line with a tone in this export")
    line = step("pick line", pick_line)
    state = {}

    def mood_for_line():
        entry = replay["toneToMetaHumanMood"][line["tone"]]
        entry = entry if isinstance(entry, str) else entry["mood"]  # exports before Oct 2026 used {mood, variant}
        python_name, state["mood"] = resolve_mood(entry)
        return {"tone": line["tone"], "entry": entry, "python": python_name}
    step("resolve mood", mood_for_line)
    mood = state["mood"]

    if unreal.EditorAssetLibrary.does_directory_exist(PROBE_PATH):
        unreal.EditorAssetLibrary.delete_directory(PROBE_PATH)

    def import_audio():
        task = unreal.AssetImportTask()
        task.filename = os.path.join(export_dir, "audio", line["clip"]["clipId"] + ".mp3")
        task.destination_path = PROBE_PATH
        task.destination_name = "Line_" + line["clip"]["clipId"]
        task.automated = True
        task.replace_existing = True
        task.save = True
        unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
        if not task.imported_object_paths:
            raise RuntimeError(f"Import failed for {task.filename}")
        sound = unreal.load_asset(task.imported_object_paths[0])
        return {"asset": task.imported_object_paths[0], "seconds": round(sound.get_editor_property("duration"), 3), "clipMs": line["clip"]["durationMs"]}
    audio = step("import audio", import_audio)
    sound = unreal.load_asset(audio["asset"])

    def create_performance():
        tools = unreal.AssetToolsHelpers.get_asset_tools()
        performance = tools.create_asset(asset_name="Line_Performance", package_path=PROBE_PATH,
                                         asset_class=unreal.MetaHumanPerformance, factory=unreal.MetaHumanPerformanceFactoryNew())
        performance.set_editor_property("input_type", unreal.DataInputType.AUDIO)
        performance.set_editor_property("audio", sound)
        overrides = unreal.AudioDrivenAnimationSolveOverrides()
        overrides.mood = mood
        overrides.mood_intensity = 1.0
        performance.set_editor_property("audio_driven_animation_solve_overrides", overrides)
        performance.set_editor_property("audio_driven_animation_output_controls", unreal.AudioDrivenAnimationOutputControls.FULL_FACE)
        performance.set_editor_property("head_movement_mode", unreal.PerformanceHeadMovementMode.CONTROL_RIG)
        state["performance"] = performance
        return performance.get_path_name()
    step("create performance", create_performance)
    performance = state["performance"]

    def solve():
        performance.set_blocking_processing(True)
        error = performance.start_pipeline()
        if error != unreal.StartPipelineErrorType.NONE:
            raise RuntimeError(f"start_pipeline returned {error}")
        return str(error)
    step("audio-to-face solve", solve)

    def export_animation():
        settings = unreal.MetaHumanPerformanceExportAnimationSettings()
        settings.show_export_dialog = False
        settings.package_path = PROBE_PATH
        settings.asset_name = "Line_FaceAnim"
        settings.target_skeleton_or_skeletal_mesh = unreal.load_asset(FACE_SKELETON)
        settings.enable_head_movement = True
        settings.export_range = unreal.PerformanceExportRange.PROCESSING_RANGE
        anim = unreal.MetaHumanPerformanceExportUtils.export_animation_sequence(performance, settings)
        if not anim:
            raise RuntimeError("export_animation_sequence returned nothing")
        curves = unreal.AnimationLibrary.get_animation_curve_names(anim, unreal.RawCurveTrackTypes.RCT_FLOAT)
        return {"asset": anim.get_path_name(), "seconds": round(anim.get_play_length(), 3), "curves": len(curves), "sampleCurves": [str(c) for c in curves[:8]]}
    step("export face animation", export_animation)

    unreal.EditorAssetLibrary.save_directory(PROBE_PATH)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--export", help="Bot Party export folder (default: the newest voiced one in repo/exports)")
    args, _ = parser.parse_known_args(sys.argv[1:])
    out = os.path.join(unreal.Paths.project_saved_dir(), "BotParty", "probe.json")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    try:
        run(args.export or newest_export())
        RESULTS["ok"] = True
    except Exception as err:
        RESULTS["ok"] = False
        RESULTS.setdefault("error", f"{type(err).__name__}: {err}")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(RESULTS, f, indent=2)
    unreal.log(f"BOTPARTY_PROBE {'OK' if RESULTS['ok'] else 'FAILED'} -> {out}")


main()
