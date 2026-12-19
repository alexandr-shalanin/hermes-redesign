"""Deployment helpers for the Hermes 1.0.2 desktop service. No network installer."""
import os
import secrets
import tempfile
from pathlib import Path


def put(path, data):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    if path.is_symlink() or path.parent.is_symlink():
        raise ValueError(f"Unexpected link at {path}")
    if path.is_file() and path.read_bytes() == data:
        return
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
        out.write(data)
    os.replace(out.name, path)


def configure(home, bundle, browser, *, new=False):
    from hermes_cli.config import read_user_config_raw, atomic_config_replace
    home, bundle = Path(home), Path(bundle)
    config = home / "config.yaml"
    if home.is_symlink() or config.is_symlink() or (home / "plugins").is_symlink():
        raise ValueError("Unexpected linked profile")
    cfg = read_user_config_raw(config)
    plugins = cfg.setdefault("plugins", {})
    enabled = plugins.setdefault("enabled", [])
    if "desktop-vault" not in enabled:
        enabled.append("desktop-vault")
    if "desktop-vault" in (plugins.get("disabled") or []):
        raise ValueError("Plugin explicitly disabled")
    plugins.setdefault("entries", {}).setdefault("desktop-vault", {})["allow_tool_override"] = False
    cli = cfg.setdefault("platform_toolsets", {}).setdefault("cli", ["hermes-cli"])
    for tool in ("desktop_vault", "browser"):
        if tool not in cli:
            cli.append(tool)
    if browser:
        settings = cfg.setdefault("browser", {})
        if not settings.get("executable_path"):
            settings["executable_path"] = browser
    target = home / "plugins" / "desktop-vault"
    for name in ("plugin.yaml", "__init__.py", "store.py", "controls.js"):
        put(target / name, (bundle / name).read_bytes())
    # A recreated profile must never inherit a prior agent's grants.
    identity = home / "desktop-vault-id"
    if new or not identity.exists():
        put(identity, secrets.token_hex(24).encode())
    if (bundle / "messenger.md").is_file():
        soul = home / "SOUL.md"
        text = soul.read_text() if soul.is_file() else ""
        style = (bundle / "messenger.md").read_text().strip()
        if style and style not in text:
            put(soul, (text.rstrip() + "\n\n" + style + "\n").lstrip().encode())
    atomic_config_replace(config, cfg)


# Keep the managed Hermes checkout pristine. Only the selected units see these
# files through systemd read-only bind mounts. Fail on different source anchors.
def overlays(workspace, bundle, browser):
    def edit(module, before, after):
        path = workspace / module
        source = path.read_text()
        if source.count(before) != 1:
            raise RuntimeError(f"Unsupported Hermes version: {module}")
        result = source.replace(before, after)
        compile(result, str(path), "exec")
        return path, result

    # Desktop waits for the profile POST before opening its first session.
    # Only the optional catalog installer has a background continuation in
    # Hermes. Keep credential setup and the selected model synchronous.
    anchor = "            timeout = default_plugins.PROFILE_CREATE_ENSURE_TIMEOUT"
    yield edit("hermes_cli/profile_provision.py", anchor, anchor + """
            if request.name.startswith("agent-"):
                timeout = min(timeout, 2.0)""")
    anchor = "        publish_staging(staging, profile_dir, lambda: _profile_exists_error(canon))"
    yield edit("hermes_cli/profiles.py", anchor, f"""        import runpy
        runpy.run_path({str(bundle / 'desktop_service.py')!r})['configure'](
            staging, {str(bundle)!r}, {browser!r}, new=True)
""" + anchor)
    anchor = "    if key == 'reasoning' or (key == 'yolo' and 'scope' in params):"
    yield edit("gateway/session_tui_config.py", anchor, """    # Legacy clients save the default before opening their first chat.
    if (key == 'reasoning' and not ref.session_id and params.get('scope') == 'global'
            and set(params) == {'key', 'scope', 'value', 'profile'}
            and params.get('profile') and params.get('value') in ('low', 'medium', 'high')):
        _authorize_write(connection, ref, params)
        def edit(cfg):
            cfg.setdefault('agent', {})['reasoning_effort'] = params['value']
            return {'key': key, 'value': params['value'], 'scope': 'global'}, {'agent.reasoning_effort'}
        return await asyncio.to_thread(_write_profile_config, connection, edit)
""" + anchor)


def install(root, browser, unit, apply):
    import gateway
    import re
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", unit):
        raise ValueError("Invalid unit name")
    root = root.resolve(strict=True)
    if not (root / "config.yaml").is_file():
        raise ValueError("Expected Hermes home")
    if browser and not os.access(browser, os.X_OK):
        raise ValueError("Expected a browser executable")
    workspace = Path(gateway.__file__).resolve().parents[1]
    bundle = root / "desktop-integration"
    modules = list(overlays(workspace, bundle, browser))
    homes = [root, *(p.parent for p in (root / "profiles").glob("*/config.yaml")
                     if not p.parent.name.startswith("."))]
    print("Profiles:", len(homes), "Runtime:", workspace)
    if not apply:
        return
    for name in ("desktop_service.py", "plugin.yaml", "__init__.py", "store.py", "controls.js", "messenger.md"):
        src = Path(__file__).with_name(name)
        if src.is_file():
            put(bundle / name, src.read_bytes())
    for home in homes:
        configure(home, bundle, browser)
    service = ["[Service]"]
    for path, source in modules:
        replacement = bundle / "overlay" / path.name
        put(replacement, source.encode())
        if any(c in str(replacement) + str(path) for c in " :%\\\n\t"):
            raise ValueError("Unsupported systemd mount path")
        service.append(f"BindReadOnlyPaths={replacement}:{path}")
    drop = Path.home() / ".config/systemd/user" / (unit + ".service.d/desktop-vault.conf")
    put(drop, ("\n".join(service) + "\n").encode())
    gateway_drop = drop.parent.parent / "hermes-gateway.service.d" / drop.name
    put(gateway_drop, drop.read_bytes())
    print("Run systemctl --user daemon-reload, reload hermes-gateway and restart", unit)


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--home", required=True, type=Path)
    parser.add_argument("--browser", default="")
    parser.add_argument("--unit", default="hermes-desktop")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    install(args.home, args.browser, args.unit, args.apply)
