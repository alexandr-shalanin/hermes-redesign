"""Management half of the scoped-memory integration.

The memory provider itself is loaded lazily when an agent session starts. Project
creation and deletion need memory cleanup before any session exists, so this
small plugin is loaded at gateway startup and exposes the cleanup RPCs plus the
``on_session_delete`` retention hook. The storage helpers live next to the
provider; this module loads them from the sibling plugin directory.
"""

from __future__ import annotations

import importlib.util
import json
import logging
import sys
from pathlib import Path
from typing import Any

LOG = logging.getLogger("plugins.scoped_memory_admin")


def _load_core() -> Any:
    sibling = Path(__file__).resolve().parent.parent / "scoped-memory" / "__init__.py"
    if not sibling.is_file():
        raise FileNotFoundError(f"scoped-memory provider not found at {sibling}")
    name = "scoped_memory_admin_core"
    module = sys.modules.get(name)
    if module is not None:
        return module
    spec = importlib.util.spec_from_file_location(name, sibling)
    if spec is None or spec.loader is None:
        raise ImportError(f"Could not load {sibling}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


def _rpc(name: str):
    def handler(params: dict[str, Any] | None = None, **kwargs: Any) -> dict[str, Any]:
        core = _load_core()
        fn = getattr(core, f"_rpc_{name}", None)
        if fn is None:
            return {"ok": False, "error": "unavailable", "message": f"{name} is not available"}
        return fn(params or {}, **kwargs)

    return handler


def _on_session_delete(**kwargs: Any) -> None:
    try:
        _load_core()._on_session_delete(**kwargs)
    except Exception:
        LOG.warning("scoped-memory delete hook failed", exc_info=True)


def _cli_setup(parser) -> None:
    subs = parser.add_subparsers(dest="scoped_memory_command", required=True)
    chat = subs.add_parser("delete-chat", help="Delete chat-scoped memory for one or more session ids")
    chat.add_argument("session_id", nargs="+")
    project = subs.add_parser("delete-project", help="Delete project-scoped memory for one or more workspace paths")
    project.add_argument("path", nargs="+")
    agent = subs.add_parser("delete-agent", help="Delete agent-scoped memory for a Hermes profile")
    agent.add_argument("name")
    cleanup = subs.add_parser("cleanup", help="Wipe all scoped memory")
    cleanup.add_argument("--all", action="store_true", help="Remove every scope, counter and mirror")
    parser.set_defaults(func=_cli_dispatch)


def _cli_dispatch(args) -> int:
    core = _load_core()
    command = getattr(args, "scoped_memory_command", None)
    if command == "delete-chat":
        home = core._current_home()
        _cfg, db_path, vault = core._paths_for_home(home)
        result = core._delete_chat_memory(db_path, vault, args.session_id)
    elif command == "delete-project":
        home = core._current_home()
        _cfg, db_path, vault = core._paths_for_home(home)
        result = core._delete_project_memory(db_path, vault, args.path)
    elif command == "delete-agent":
        result = core._rpc_delete_agent_memory({"name": args.name})
    elif command == "cleanup":
        result = core._rpc_cleanup({"mode": "all" if args.all else "all"})
    else:
        result = {"ok": False, "error": f"unknown command {command}"}
    print(json.dumps(result, ensure_ascii=False))
    return 0 if result.get("ok") else 1


def register(ctx) -> None:
    register_hook = getattr(ctx, "register_hook", None)
    if callable(register_hook):
        register_hook("on_session_delete", _on_session_delete)
    register_cli_command = getattr(ctx, "register_cli_command", None)
    if callable(register_cli_command):
        register_cli_command(
            "scoped-memory",
            "Manage chat, project and agent scoped memory",
            setup_fn=_cli_setup,
            handler_fn=_cli_dispatch,
        )
    register_rpc = getattr(ctx, "register_rpc", None)
    if not callable(register_rpc):
        return
    for name in (
        "delete_project_memory",
        "delete_chat_memory",
        "delete_agent_memory",
        "cleanup",
    ):
        register_rpc(name, _rpc(name))
