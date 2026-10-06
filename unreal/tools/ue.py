"""
Run Python inside the open Unreal Editor (Bot Party Theater) and print what it printed.

Uses Epic's Python remote execution, which only listens on this machine. Turn it on once in the editor:
Edit > Project Settings > Plugins > Python > Enable Remote Execution.

Runs with the Python that ships with Unreal, so nothing else needs installing:
  PY="C:/Program Files/Epic Games/UE_5.8/Engine/Binaries/ThirdParty/Python3/Win64/python.exe"
  "$PY" unreal/tools/ue.py "print(unreal.SystemLibrary.get_engine_version())"
  "$PY" unreal/tools/ue.py --file unreal/BotPartyTheater/Content/Python/botparty/probe.py -- --export exports/onuw-...
Exits with 1 when no editor answers or the code raised.
"""
import argparse
import os
import sys
import time

ENGINE = os.environ.get("UE_ENGINE_DIR", "C:/Program Files/Epic Games/UE_5.8/Engine")
sys.path.insert(0, os.path.join(ENGINE, "Plugins", "Experimental", "PythonScriptPlugin", "Content", "Python"))
import remote_execution  # Epic's client for the editor's remote execution protocol


def find_editor(session, project, wait_seconds):
    """The first open editor (for this project) that answers discovery pings"""
    deadline = time.time() + wait_seconds
    while time.time() < deadline:
        nodes = [n for n in session.remote_nodes if not project or n.get("project_name") == project]
        if nodes:
            return nodes[0]
        time.sleep(0.2)
    return None


def main():
    parser = argparse.ArgumentParser(description="Run Python in the open Unreal Editor")
    parser.add_argument("code", nargs="?", help="Python to run; the unreal module is already imported")
    parser.add_argument("--file", help="Run this .py file instead (arguments after -- are passed to it)")
    parser.add_argument("--project", default="BotPartyTheater", help="Only talk to an editor with this project open ('' for any)")
    parser.add_argument("--wait", type=float, default=5, help="Seconds to look for an editor")
    # Everything after "--" belongs to the --file script (split first, so the optional `code` can't swallow it)
    argv = sys.argv[1:]
    script_args = argv[argv.index("--") + 1:] if "--" in argv else []
    args = parser.parse_args(argv[:argv.index("--")] if "--" in argv else argv)
    if args.file:
        file_args = " ".join(f'"{a}"' for a in script_args)
        command = f'"{os.path.abspath(args.file)}" {file_args}'.strip()
    elif args.code:
        command = "import unreal\n" + args.code
    else:
        parser.error("give some code or --file")

    session = remote_execution.RemoteExecution()
    session.start()
    try:
        editor = find_editor(session, args.project, args.wait)
        if not editor:
            print(f"No open Unreal Editor{f' with {args.project}' if args.project else ''} answered. Is it running, "
                  "with Edit > Project Settings > Plugins > Python > Enable Remote Execution ticked?", file=sys.stderr)
            return 1
        session.open_command_connection(editor["node_id"])
        result = session.run_command(command, unattended=True, exec_mode=remote_execution.MODE_EXEC_FILE)
        for entry in result.get("output", []):
            text = entry.get("output", "").rstrip()
            if text:
                print(text, file=sys.stderr if entry.get("type") == "Error" else sys.stdout)
        if not result.get("success"):
            print(result.get("result", "The command failed"), file=sys.stderr)
            return 1
        return 0
    finally:
        session.stop()


if __name__ == "__main__":
    sys.exit(main())
