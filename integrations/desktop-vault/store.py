"""Private profile storage. Never source the vault as an environment file."""
import base64
import hashlib
import json
import os
import secrets
import tempfile
from contextlib import contextmanager
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.scrypt import Scrypt


def _seal(key, label, value):
    nonce = secrets.token_bytes(12)
    raw = json.dumps(value, ensure_ascii=False).encode()
    encrypted = AESGCM(key).encrypt(nonce, raw, label.encode())
    return base64.b64encode(nonce + encrypted).decode("ascii")


def _open(key, label, value):
    data = base64.b64decode(value, validate=True)
    return json.loads(AESGCM(key).decrypt(data[:12], data[12:], label.encode()))


@contextmanager
def _exclusive(folder):
    # Multiple Hermes workers may write different sites at the same time.
    with (folder / "writer.lock").open("a+b") as lock:
        if os.name == "nt":
            import msvcrt
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl
            fcntl.flock(lock, fcntl.LOCK_EX)
        yield  # closing the file also releases the lock


class Store:
    def __init__(self, home):
        self.folder = Path(home) / "desktop-vault"
        self.folder.mkdir(mode=0o700, exist_ok=True)
        self.path = self.folder / ".env"

    def _read(self):
        rows = self.path.read_text(encoding="ascii").splitlines()
        entries = dict(row.split("=", 1) for row in rows)
        if len(entries) != len(rows):
            raise ValueError("Duplicate vault key")
        return entries

    def _write(self, entries):
        tmp = tempfile.NamedTemporaryFile(dir=self.folder, mode="w", encoding="ascii", delete=False)
        path = Path(tmp.name)
        try:
            with tmp:
                for name, value in entries.items():
                    tmp.write(f"{name}={value}\n")
                tmp.flush()
                os.fsync(tmp.fileno())
            os.replace(path, self.path)
        finally:
            path.unlink(missing_ok=True)

    def unlock(self, password, creating):
        with _exclusive(self.folder):
            if creating != (not self.path.exists()):
                raise ValueError("Vault changed")
            entries = {"SALT": secrets.token_hex(16)} if creating else self._read()
            key = Scrypt(salt=bytes.fromhex(entries["SALT"]), length=32,
                         n=2**17, r=8, p=1).derive(password.encode())
            if creating:
                entries["CHECK"] = _seal(key, "CHECK", "desktop-vault-v1")
                self._write(entries)
            elif _open(key, "CHECK", entries["CHECK"]) != "desktop-vault-v1":
                raise ValueError("Invalid vault")
            return key

    @staticmethod
    def _index(origin):
        return "LOGIN_" + hashlib.sha256(origin.encode()).hexdigest().upper()

    def lookup(self, key, origin):
        name = self._index(origin)
        entries = self._read()
        _open(key, "CHECK", entries["CHECK"])
        if name in entries:
            return _open(key, name, entries[name])
        return None

    def save(self, key, origin, login, replace):
        name = self._index(origin)
        with _exclusive(self.folder):
            entries = self._read()
            _open(key, "CHECK", entries["CHECK"])
            if name in entries and not replace:
                return False
            entries[name] = _seal(key, name, login)
            self._write(entries)
            return True

    @contextmanager
    def one_time(self, origin, code):
        # Only this invocation has the key. Even a crash leaves no reusable OTP.
        key = AESGCM.generate_key(bit_length=256)
        with tempfile.NamedTemporaryFile(dir=self.folder, prefix="otp-", suffix=".env",
                                         mode="w+", encoding="ascii") as tmp:
            tmp.write("CODE=" + _seal(key, origin, code) + "\n")
            tmp.seek(0)
            yield _open(key, origin, tmp.read().strip().split("=", 1)[1])
