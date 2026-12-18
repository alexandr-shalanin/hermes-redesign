"""Run with the Hermes Agent interpreter and its source directory on PYTHONPATH."""
import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

LOGIN = "fixture-user@example.test"
PASSWORD = "fixture=!secret#123"
CODE = "004321"
MASTER = "fixture master phrase"
SITE = "https://accounts.example.test"


class TestPage:
    name = "test-page"

    def __init__(self, home):
        self.home = home
        self.url = SITE + "/login"
        self.last_write = None
        self.otp = self.fail = False

    def evaluate(self, task_id, expression, *, secret):
        if expression == "window.location.href":
            return self.url
        if not secret:
            controls = [("text", "one-time-code")] if self.otp else [
                ("email", "email"), ("password", "current-password")]
            return json.dumps([dict(index=i, formIndex=0, type=kind, autocomplete=name, name=name)
                               for i, (kind, name) in enumerate(controls)])
        if self.otp:
            paths = list(self.home.glob("otp-*.env"))
            try:
                protected = CODE not in paths[0].read_text()
            except PermissionError:
                protected = os.name == "nt"  # Windows denies reopening delete-on-close files.
            self.last_write = (CODE in expression, len(paths), protected)
        else:
            self.last_write = (LOGIN in expression, PASSWORD in expression, SITE in expression)
        if self.fail:
            raise RuntimeError("Simulated browser error " + PASSWORD + CODE)
        return json.dumps({"filled": 1 if self.otp else 2, "landed": 2, "reverted": 0})


class DesktopVaultTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        cls.addClassCleanup(temp.cleanup)
        home = Path(temp.name)
        os.environ.update(HERMES_HOME=str(home), HERMES_DISABLE_LAZY_INSTALLS="1")
        shutil.copytree(Path(__file__).resolve().parents[1] / "integrations/desktop-vault",
                        home / "plugins/desktop-vault")
        (home / "config.yaml").write_text("plugins:\n  enabled: [desktop-vault]\n")
        from hermes_constants import get_hermes_home
        assert get_hermes_home().resolve() == home.resolve()
        from run_agent import AIAgent
        from hermes_cli.plugins import discover_plugins, render_system_prompt_sections
        discover_plugins()
        from tools.toolsets import _get_platform_tools
        cls.defaults = _get_platform_tools({}, "cli")
        cls.rules = render_system_prompt_sections({})
        cls.store = home / "desktop-vault"
        cls.agent = AIAgent(model="fixture", provider="custom", api_key="fixture",
                            base_url="http://127.0.0.1:1/v1", session_id="vault-test",
                            enabled_toolsets=["desktop_vault"], quiet_mode=True,
                            skip_context_files=True, skip_memory=True, skip_background_review=True)

    def setUp(self):
        from gateway.session_vault_prompt import vault_prompt_scope
        from agent.vault_backends import unlock
        unlock.lock_all_profiles()
        self.page = TestPage(self.store)
        self.enterContext(patch("tools.browser_vault_tool._page_backend", return_value=self.page))
        self.enterContext(patch("gateway.run_turn_progress.local_viewer_turn", return_value=True))
        self.answers = {
            "vault.unlock_prompt": MASTER,
            "vault.save_login": json.dumps({"identifier": LOGIN, "password": PASSWORD}),
            "vault.code": CODE,
        }
        self.prompts = []
        from gateway.session_server_requests import resolve

        def answer(frame):
            method = frame["method"]
            params = dict(frame["params"])
            self.assertEqual(params.pop("session_id"), "vault-test")
            self.prompts.append((method, params))
            response = {"jsonrpc": "2.0", "id": frame["id"], "result": {"value": self.answers[method]}}
            self.assertTrue(resolve(response))
            self.assertFalse(resolve(response))

        self.events = []
        fanout = SimpleNamespace(transports=lambda: ["fixture"], write=answer)
        events = SimpleNamespace(fanout=fanout, publish=lambda *args, **kw: self.events.append((args, kw)))
        authority = SimpleNamespace(sessions={"vault-test": SimpleNamespace(event_stream=events)})
        turn = SimpleNamespace(_approval_owner=(authority, "vault-test", 1))
        self.enterContext(vault_prompt_scope(turn, self.agent))
        self.messages = []

    def call(self, action, expected):
        # Exercise the installed agent's tool executor. Only model decisions,
        # the viewer and the browser page are fixtures. No remote model call.
        fn = SimpleNamespace(name="desktop_vault", arguments=json.dumps({"action": action}))
        call = SimpleNamespace(id=f"call-{len(self.messages)}", function=fn, type="function")
        self.agent._execute_tool_calls(SimpleNamespace(tool_calls=[call], content=""), self.messages, "vault-test")
        raw = self.messages[-1]["content"]
        for value in (LOGIN, PASSWORD, MASTER, CODE):
            self.assertNotIn(value, str((self.messages, self.events, self.prompts)))
        self.assertEqual(json.loads(raw), {"status": expected})
        self.assertFalse(list(self.store.glob("otp-*.env")))

    def test_default_tool_and_prompt(self):
        self.assertIn("desktop_vault", self.defaults)
        self.assertTrue(any("desktop_vault" in section.content for section in self.rules))

    def test_login(self):
        from agent.redact_vault_values import redact_registered_vault_values
        self.call("login", "saved")
        self.assertEqual(self.prompts, [
            ("vault.unlock_prompt", {"backend": "desktop-vault-create", "display_name": SITE}),
            ("vault.save_login", {"origin": SITE, "site": "desktop-vault/login"})])
        raw = (self.store / ".env").read_text()
        self.assertIn("LOGIN_", raw)
        for value in (LOGIN, PASSWORD, MASTER):
            self.assertNotIn(value, raw)
        self.call("login", "filled")
        self.assertEqual(self.page.last_write, (True, True, True))
        self.assertEqual(len(self.prompts), 2)
        for value in (LOGIN, PASSWORD):
            self.assertNotIn(value, redact_registered_vault_values(value))
        from agent.vault_backends import unlock
        unlock.set_current_session_id("second-session")
        self.answers["vault.unlock_prompt"] = ""
        self.call("login", "cancelled")
        unlock.set_current_session_id("vault-test")
        self.call("login", "filled")
        self.call("lock", "locked")
        self.answers["vault.unlock_prompt"] = "wrong password"
        self.call("login", "vault_unavailable")
        self.answers["vault.unlock_prompt"] = MASTER
        self.call("login", "filled")
        self.answers["vault.save_login"] = ""
        self.call("replace", "cancelled")
        self.page.url = "https://other.example.test"
        self.call("login", "cancelled")
        self.assertEqual(self.prompts[-1][1]["origin"], self.page.url)
        self.assertEqual(raw, (self.store / ".env").read_text())
        self.page.url = SITE
        self.answers["vault.save_login"] = json.dumps({"identifier": LOGIN, "password": PASSWORD})
        self.call("replace", "saved")
        self.assertEqual(self.prompts[-1][1]["site"], "desktop-vault/replace")
        self.assertNotEqual(raw, (self.store / ".env").read_text())
        self.call("login", "filled")
        self.page.fail = True
        self.call("login", "form_unavailable")
        self.assertTrue(self.events)

    def test_code(self):
        self.page.otp = True
        self.call("code", "filled")
        self.assertEqual(self.page.last_write, (True, 1, True))
        self.assertEqual(self.prompts, [("vault.code", {"site": "accounts.example.test", "hint": "desktop-vault"})])
        self.page.fail = True
        self.call("code", "form_unavailable")
        self.answers["vault.code"] = ""
        self.call("code", "cancelled")

    def test_no_desktop(self):
        from agent.vault_backends import unlock
        unlock.set_current_session_id(None)
        self.call("login", "desktop_required")
        self.call("code", "desktop_required")
        self.assertFalse(self.prompts)

    def test_unsafe_site(self):
        self.page.url = "http://example.test"
        self.call("login", "https_page_required")
        self.call("code", "https_page_required")
        self.assertEqual(self.prompts, [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
