import importlib.util
import tempfile
from pathlib import Path
import unittest

script = Path(__file__).resolve().parents[1] / "integrations/hermes-scoped-memory/tune_desktop_agents.py"
spec = importlib.util.spec_from_file_location("tuning", script)
tuning = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tuning)


class TuningTest(unittest.TestCase):
    def test_tuning_preserves_model_and_restores_medium_only_from_low(self):
        old = 'model:\n  default: "chosen-model"\nagent:\n  reasoning_effort: "low"\n  max_turns: 500\ncompression:\n  enabled: true\n  idle_compact_after_seconds: 900\n  threshold: 0.50\nmemory:\n  provider: scoped-memory\n'
        new = tuning.tune_config(old, restore_medium=True)
        self.assertIn('default: "chosen-model"', new)
        self.assertIn('max_turns: 500', new)
        self.assertIn('reasoning_effort: "medium"', new)
        self.assertIn('idle_compact_after_seconds: 0', new)
        self.assertIn('proactive_prune_tokens: 32000', new)
        self.assertIn('threshold: 0.50', new)
        self.assertEqual(tuning.tune_config(new, restore_medium=True), new)
        deep = new.replace('reasoning_effort: "medium"', 'reasoning_effort: "high"')
        self.assertEqual(tuning.tune_config(deep, restore_medium=True), deep)

    def test_template_does_not_inherit_shared_memory_paths(self):
        with tempfile.TemporaryDirectory() as root:
            home = Path(root)
            (home / "scoped-memory.json").write_text('{"db_path":"/shared/db","vault_path":"/shared/vault","agent_key":"default","extract_every_turns":5}')
            text = tuning.template_memory(home)
            self.assertNotIn('/shared/', text)
            self.assertIn('"agent_key": ""', text)
            self.assertIn('"extract_every_turns": 5', text)


if __name__ == "__main__":
    unittest.main()
