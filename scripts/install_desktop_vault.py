"""Install the Desktop vault plugin for the default and existing named Hermes profiles."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess


SOURCE = Path(__file__).resolve().parents[1] / "integrations/desktop-vault"


def install(home, apply):
    root = home.expanduser().resolve(strict=True)
    if not (root / "config.yaml").is_file():
        raise SystemExit("Pass the default Hermes data directory containing config.yaml.")
    profiles = [root, *sorted(p.parent for p in (root / "profiles").glob("*/config.yaml")
                               if not p.parent.name.startswith("."))]
    for profile in profiles:
        target = profile / "plugins/desktop-vault"
        if not profile.resolve().is_relative_to(root) or not target.resolve().is_relative_to(profile.resolve()):
            raise SystemExit(f"Unexpected profile or plugin path: {target}")
        print("Installing" if apply else "Would install", target, flush=True)
        if not apply:
            continue
        target.mkdir(parents=True, exist_ok=True)
        for name in ("plugin.yaml", "__init__.py", "store.py", "controls.js"):
            if (target / name).is_symlink():
                raise SystemExit(f"Unexpected linked plugin file: {target / name}")
            shutil.copyfile(SOURCE / name, target / name)
        name = "default" if profile == root else profile.name
        subprocess.run(["hermes", "-p", name, "plugins", "enable", "desktop-vault",
                        "--no-allow-tool-override"], env={**os.environ, "HERMES_HOME": str(root)}, check=True)
    if apply:
        print("Restart hermes serve and open new conversations.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--home", required=True, type=Path)
    parser.add_argument("--apply", action="store_true", help="Copy files and enable the plugin")
    args = parser.parse_args()
    install(args.home, args.apply)
