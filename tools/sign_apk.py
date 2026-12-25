"""Create Tallypot's signing key, sign an APK (signature schemes v2 and v3) and check a signed one.

    python tools/sign_apk.py newkey KEY_FOLDER
    python tools/sign_apk.py sign KEY_FOLDER unsigned.apk signed.apk
    python tools/sign_apk.py verify signed.apk

Needs only Python and the openssl program. Format: https://source.android.com/docs/security/features/apksigning/v2 (and v3).
Every update must be signed with the same key, or phones refuse it. Keep the key folder private and backed up.
"""
import argparse, base64, hashlib, os, shutil, struct, subprocess, sys, tempfile
from pathlib import Path

MAGIC = b"APK Sig Block 42"
V2, V3, PADDING = 0x7109871A, 0xF05368C0, 0x42726577
STRIPPING_PROTECTION = 0xBEEFF00D   # v2 attribute: "this file was also signed with v3", so v3 can't be silently removed
RSA_SHA256 = 0x0103                 # RSASSA-PKCS1-v1_5 with SHA-256 over 1 MB chunks
V3_MIN_SDK, V3_MAX_SDK = 28, 0x7FFFFFFF
CHUNK, PAGE = 1 << 20, 4096
PROJECT = Path(__file__).resolve().parent.parent


class ApkError(Exception):
    pass


# ---- openssl ----
def openssl(*args, data=None):
    exe = shutil.which("openssl") or next((p for p in (
        r"C:\Program Files\Git\mingw64\bin\openssl.exe", r"C:\Program Files\Git\usr\bin\openssl.exe") if os.path.exists(p)), None)
    if not exe:
        raise ApkError("The openssl program was not found. It comes with Git for Windows.")
    r = subprocess.run([exe, *map(str, args)], input=data, capture_output=True)
    if r.returncode:
        raise ApkError(f"openssl {args[0]} failed: {r.stderr.decode(errors='replace').strip()[:400]}")
    return r.stdout


def pem_to_der(pem):
    lines = pem.decode("ascii").split("-----")
    return base64.b64decode("".join(lines[2].split()), validate=True)


def cert_public_key(der):
    pem = b"-----BEGIN CERTIFICATE-----\n" + base64.encodebytes(der) + b"-----END CERTIFICATE-----\n"
    return pem_to_der(openssl("x509", "-pubkey", "-noout", data=pem))


def new_key(folder, bits=4096):
    folder = Path(folder).resolve()
    if folder == PROJECT or PROJECT in folder.parents:
        raise ApkError("Keep the key outside the project folder, so it can never be uploaded by mistake.")
    key, cert = folder / "key.pem", folder / "cert.pem"
    if key.exists() or cert.exists():
        raise ApkError("There is already a key in that folder. It was left alone.")
    folder.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=folder) as t:
        t = Path(t)
        (t / "req.cnf").write_text("[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN=Tallypot\n", encoding="ascii")
        openssl("req", "-config", t / "req.cnf", "-x509", "-newkey", f"rsa:{bits}", "-sha256", "-days", 10958, "-nodes",
                "-keyout", t / "key.pem", "-out", t / "cert.pem")
        os.chmod(t / "key.pem", 0o600)
        os.rename(t / "key.pem", key)
        os.rename(t / "cert.pem", cert)
    return cert


# ---- zip layout ----
def u32(b, at):
    return struct.unpack_from("<I", b, at)[0]


def split_zip(b):
    """-> (offset of the central directory, offset of the end record)"""
    for at in range(len(b) - 22, max(-1, len(b) - 22 - 0xFFFF - 1), -1):
        if b[at:at + 4] == b"PK\5\6" and at + 22 + struct.unpack_from("<H", b, at + 20)[0] == len(b):
            break
    else:
        raise ApkError("This is not a ZIP or APK file.")
    if b[at - 20:at - 16] == b"PK\6\7":
        raise ApkError("ZIP64 files can't be signed as APKs.")
    size, cd = struct.unpack_from("<II", b, at + 12)
    if cd + size != at:
        raise ApkError("The ZIP's central directory is not where it should be.")
    return cd, at


def signing_block(b, cd):
    """-> (offset, {id: value}) of the signing block just before the central directory, or None"""
    if cd < 32 or b[cd - 16:cd] != MAGIC:
        return None
    size = struct.unpack_from("<Q", b, cd - 24)[0]
    start = cd - size - 8
    if size < 24 or start < 0 or struct.unpack_from("<Q", b, start)[0] != size:
        raise ApkError("The signing block is damaged.")
    pairs, at, end = {}, start + 8, cd - 24
    while at < end:
        if end - at < 12:
            raise ApkError("The signing block is damaged.")
        n = struct.unpack_from("<Q", b, at)[0]
        if n < 4 or n > end - at - 8:
            raise ApkError("The signing block is damaged.")
        k = u32(b, at + 8)
        if k in pairs:
            raise ApkError("The signing block has a repeated part.")
        pairs[k] = bytes(b[at + 12:at + 8 + n])
        at += 8 + n
    return start, pairs


def check_alignment(b, cd, end):
    """Uncompressed entries must start on a 4-byte boundary (Android 11+ refuses a misaligned resources.arsc)."""
    at = cd
    while at < end:
        if b[at:at + 4] != b"PK\1\2":
            raise ApkError("The ZIP's central directory is damaged.")
        method = struct.unpack_from("<H", b, at + 10)[0]
        n, x, c = struct.unpack_from("<HHH", b, at + 28)
        local = u32(b, at + 42)
        if b[local:local + 4] != b"PK\3\4":
            raise ApkError("The ZIP points to a file that isn't there.")
        ln, lx = struct.unpack_from("<HH", b, local + 26)
        if method == 0 and (local + 30 + ln + lx) % 4:
            raise ApkError(f"{b[at + 46:at + 46 + n].decode(errors='replace')} is not aligned. Run zipalign before signing.")
        at += 46 + n + x + c


def content_digest(entries, directory, end_record, entries_end):
    """Chunked SHA-256; the end record is hashed as if the central directory began where the signing block does."""
    end_record = end_record[:16] + struct.pack("<I", entries_end) + end_record[20:]
    sums = []
    for part in (entries, directory, end_record):
        part = memoryview(part)
        for i in range(0, len(part), CHUNK):
            c = part[i:i + CHUNK]
            h = hashlib.sha256(b"\xa5" + struct.pack("<I", len(c)))
            h.update(c)
            sums.append(h.digest())
    return hashlib.sha256(b"\x5a" + struct.pack("<I", len(sums)) + b"".join(sums)).digest()


# ---- signing ----
def lp(*parts):
    body = b"".join(parts)
    return struct.pack("<I", len(body)) + body


def signer_block(version, digest, cert, pub, sign):
    sdks = struct.pack("<II", V3_MIN_SDK, V3_MAX_SDK) if version == 3 else b""
    attrs = lp(lp(struct.pack("<II", STRIPPING_PROTECTION, 3))) if version == 2 else lp()
    signed = lp(lp(struct.pack("<I", RSA_SHA256), lp(digest))) + lp(lp(cert)) + sdks + attrs
    signature = lp(lp(struct.pack("<I", RSA_SHA256), lp(sign(signed))))
    return lp(lp(lp(signed), sdks, signature, lp(pub)))


def sign_bytes(b, key, cert):
    cd, end = split_zip(b)
    check_alignment(b, cd, end)
    old = signing_block(b, cd)
    entries, directory, end_record = b[:old[0] if old else cd], b[cd:end], b[end:]
    entries += bytes(-len(entries) % PAGE)
    der = pem_to_der(Path(cert).read_bytes())
    pub = cert_public_key(der)
    if pub != pem_to_der(openssl("pkey", "-in", key, "-pubout")):
        raise ApkError("The key and the certificate don't belong together.")
    digest = content_digest(entries, directory, end_record, len(entries))
    sign = lambda data: openssl("dgst", "-sha256", "-sign", key, "-binary", data=data)
    pair = lambda k, v: struct.pack("<QI", len(v) + 4, k) + v
    pairs = b"".join(pair(k, signer_block(v, digest, der, pub, sign)) for k, v in ((V2, 2), (V3, 3)))
    pad = -(len(pairs) + 32) % PAGE     # the whole block fills complete pages
    if pad:
        pairs += pair(PADDING, bytes((pad if pad >= 12 else pad + PAGE) - 12))
    size = struct.pack("<Q", len(pairs) + 24)
    block = size + pairs + size + MAGIC
    return entries + block + directory + end_record[:16] + struct.pack("<I", len(entries) + len(block)) + end_record[20:]


# ---- checking ----
class Reader:
    def __init__(self, b):
        self.b, self.at = b, 0

    def take(self, n):
        if n > len(self.b) - self.at:
            raise ApkError("The signature is cut short.")
        self.at += n
        return self.b[self.at - n:self.at]

    def u32(self):
        return u32(self.take(4), 0)

    def lp(self):
        return self.take(self.u32())

    def items(self):
        r, out = Reader(self.lp()), []
        while r.at < len(r.b):
            out.append(r.lp())
        return out

    def done(self):
        if self.at != len(self.b):
            raise ApkError("The signature has unexpected extra data.")


def only(items, what):
    if len(items) != 1:
        raise ApkError(f"Expected one {what}, found {len(items)}.")
    return items[0]


def tagged(item):
    r = Reader(item)
    k, v = r.u32(), r.lp()
    r.done()
    if k != RSA_SHA256:
        raise ApkError(f"Unexpected signature algorithm 0x{k:04x}.")
    return v


def check_signer(value, version, digest):
    r = Reader(value)
    s = Reader(only(r.items(), "signer"))
    r.done()
    signed = s.lp()
    outer = (s.u32(), s.u32()) if version == 3 else None
    signature, pub = tagged(only(s.items(), "signature")), s.lp()
    s.done()
    with tempfile.TemporaryDirectory() as t:
        t = Path(t)
        (t / "pub").write_bytes(b"-----BEGIN PUBLIC KEY-----\n" + base64.encodebytes(pub) + b"-----END PUBLIC KEY-----\n")
        (t / "sig").write_bytes(signature)
        try:
            openssl("dgst", "-sha256", "-verify", t / "pub", "-signature", t / "sig", data=signed)
        except ApkError:
            raise ApkError(f"The v{version} signature does not match.") from None
    d = Reader(signed)
    found, cert = tagged(only(d.items(), "digest")), only(d.items(), "certificate")
    if version == 3 and ((d.u32(), d.u32()) != outer or outer != (V3_MIN_SDK, V3_MAX_SDK)):
        raise ApkError("The v3 Android version range is wrong.")
    attrs = d.items()
    d.done()
    if attrs != ([struct.pack("<II", STRIPPING_PROTECTION, 3)] if version == 2 else []):
        raise ApkError(f"The v{version} attributes are not as expected.")
    if cert_public_key(cert) != pub:
        raise ApkError("The certificate has a different key.")
    if found != digest:
        raise ApkError("The file was changed after it was signed.")
    return cert


def verify_bytes(b):
    """-> SHA-256 of the signing certificate, or ApkError"""
    cd, end = split_zip(b)
    found = signing_block(b, cd)
    if not found:
        raise ApkError("This file is not signed.")
    start, pairs = found
    if V2 not in pairs or V3 not in pairs:
        raise ApkError("A v2 or v3 signature is missing.")
    if set(pairs) - {V2, V3, PADDING}:
        raise ApkError("The signing block has an unknown part.")
    check_alignment(b, cd, end)
    digest = content_digest(b[:start], b[cd:end], b[end:], start)
    c2, c3 = check_signer(pairs[V2], 2, digest), check_signer(pairs[V3], 3, digest)
    if c2 != c3:
        raise ApkError("The v2 and v3 signatures use different certificates.")
    return hashlib.sha256(c2).hexdigest()


def main(argv=None):
    p = argparse.ArgumentParser(description="Create a signing key, sign an APK or check one.")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("newkey").add_argument("folder")
    s = sub.add_parser("sign")
    for a in ("folder", "unsigned", "signed"):
        s.add_argument(a)
    sub.add_parser("verify").add_argument("apk")
    a = p.parse_args(argv)
    try:
        if a.cmd == "newkey":
            cert = new_key(a.folder)
            print("Key created. Certificate SHA-256:", hashlib.sha256(pem_to_der(cert.read_bytes())).hexdigest())
        elif a.cmd == "sign":
            folder, out = Path(a.folder), Path(a.signed)
            signed = sign_bytes(Path(a.unsigned).read_bytes(), folder / "key.pem", folder / "cert.pem")
            sha = verify_bytes(signed)
            part = out.with_name(out.name + ".part")
            part.write_bytes(signed)
            os.replace(part, out)
            print("Signed (v2 + v3). Certificate SHA-256:", sha)
        else:
            print("Verified (v2 + v3). Certificate SHA-256:", verify_bytes(Path(a.apk).read_bytes()))
    except (ApkError, OSError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
