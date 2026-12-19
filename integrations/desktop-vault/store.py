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
        home = Path(home).resolve()
        self.profile = home
        identity = home / "desktop-vault-id"
        self.owner = ""
        if identity.is_file():
            self.owner = identity.read_text().strip()
            if len(self.owner) != 48 or len(bytes.fromhex(self.owner)) != 24:
                raise ValueError("Invalid vault profile")
            if home.parent.name == "profiles" and not (home / "desktop-vault/.env").exists():
                home = home.parent.parent
        self.folder = home / "desktop-vault"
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

    def server_key(self):
        """Return None only for a pre-existing, password-protected v1 vault."""
        with _exclusive(self.folder):
            entries = self._read() if self.path.exists() else None
            if entries is not None and "SALT" in entries:
                return None
            key_dir = Path.home() / ".config" / "hermes-desktop-vault"
            if entries is None:
                key_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
                key_id = secrets.token_hex(16)
                key = AESGCM.generate_key(bit_length=256)
                path = key_dir / key_id
                with os.fdopen(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb") as out:
                    out.write(key)
                    out.flush()
                    os.fsync(out.fileno())
                self._write({"SERVER_KEY": key_id, "CHECK": _seal(key, "CHECK", "desktop-vault-v2")})
                return key
            key_id = entries["SERVER_KEY"]
            if len(key_id) != 32 or bytes.fromhex(key_id).hex() != key_id:
                raise ValueError("Invalid key reference")
            path = key_dir / key_id
            if path.is_symlink() or (os.name == "posix" and path.stat().st_mode & 0o077):
                raise ValueError("Unsafe server key")
            key = path.read_bytes()
            if _open(key, "CHECK", entries["CHECK"]) != "desktop-vault-v2":
                raise ValueError("Invalid vault")
            return key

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
            record = _open(key, name, entries[name])
            if isinstance(record, list):  # legacy profile, never give it to a sibling
                if self.owner and self.folder.parent != self.profile:
                    return None
                return record
            return record.get(self.owner)
        return None

    def save(self, key, origin, login, replace, *, expected=None):
        name = self._index(origin)
        with _exclusive(self.folder):
            entries = self._read()
            _open(key, "CHECK", entries["CHECK"])
            record = _open(key, name, entries[name]) if name in entries else {}
            if isinstance(record, list):
                owner = self.folder.parent / "desktop-vault-id"
                record = {owner.read_text().strip() if owner.exists() else "": record}
            if (self.owner in record) != replace:
                return False
            if expected is not None and record.get(self.owner) != expected:
                return False  # account changed while the card was open
            # Grants are specific to the exact origin and the profile incarnation.
            record[self.owner] = login
            entries[name] = _seal(key, name, record)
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
