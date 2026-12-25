"""Signer tests: python tests/test_sign_apk.py"""
import hashlib, io, random, struct, subprocess, sys, tempfile, unittest, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import sign_apk as S


def make_zip(big=0, comment=b"", align=True):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        for name, data, method in (("AndroidManifest.xml", b"manifest" * 50, 8), ("resources.arsc", b"table" * 99, 0),
                                   ("assets/www/big.bin", random.Random(1).randbytes(big), 0)):
            i = zipfile.ZipInfo(name, (2020, 1, 1, 0, 0, 0))
            i.compress_type = method
            pad = -(out.tell() + 30 + len(name)) % 4
            i.extra = bytes(pad if align else pad + 1)
            z.writestr(i, data)
        z.comment = comment
    return out.getvalue()


class SignTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.dir = Path(cls.tmp.name)
        S.new_key(cls.dir / "a", 3072)
        S.new_key(cls.dir / "b", 3072)
        cls.signed = cls.sign(make_zip(3_500_000))

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    @classmethod
    def sign(cls, b, who="a"):
        return S.sign_bytes(b, cls.dir / who / "key.pem", cls.dir / who / "cert.pem")

    def bad(self, b, text=""):
        with self.assertRaises(S.ApkError) as e:
            S.verify_bytes(bytes(b))
        self.assertIn(text, str(e.exception))

    def test_round_trip(self):
        cert = hashlib.sha256(S.pem_to_der((self.dir / "a/cert.pem").read_bytes())).hexdigest()
        for z in (make_zip(), make_zip(S.CHUNK), make_zip(2 * S.CHUNK + 1, b"a comment")):
            s = self.sign(z)
            self.assertEqual(S.verify_bytes(s), cert)
            a, b = zipfile.ZipFile(io.BytesIO(z)), zipfile.ZipFile(io.BytesIO(s))
            self.assertIsNone(b.testzip())
            self.assertEqual({n: a.read(n) for n in a.namelist()}, {n: b.read(n) for n in b.namelist()})
        self.assertEqual(S.verify_bytes(self.signed), cert)

    def test_layout(self):
        b = self.signed
        cd, _ = S.split_zip(b)
        start, pairs = S.signing_block(b, cd)
        self.assertEqual((start % 4096, (cd - start) % 4096), (0, 0))
        self.assertEqual(list(pairs), [0x7109871A, 0xF05368C0, 0x42726577])
        self.assertIn(struct.pack("<III", 8, 0xBEEFF00D, 3), pairs[S.V2])

    def test_digest_by_the_book(self):
        """The same digest worked out a second way, straight from the AOSP description."""
        b, chunks = self.signed, []
        cd, end = S.split_zip(b)
        start, pairs = S.signing_block(b, cd)
        tail = bytearray(b[end:])
        tail[16:20] = start.to_bytes(4, "little")
        for part in (b[:start], b[cd:end], bytes(tail)):
            while part:
                c, part = part[:1048576], part[1048576:]
                chunks.append(hashlib.sha256(b"\xa5" + len(c).to_bytes(4, "little") + c).digest())
        want = hashlib.sha256(b"\x5a" + len(chunks).to_bytes(4, "little") + b"".join(chunks)).digest()
        self.assertGreater(len(chunks), 5)
        for v in (S.V2, S.V3):      # signers, signer, signed data, digests, digest, algorithm, digest
            n = struct.unpack_from("<7I", pairs[v])
            self.assertEqual((n[4], n[5], n[6]), (40, 0x103, 32))
            self.assertEqual(pairs[v][28:60], want)

    def test_tampering(self):
        cd, end = S.split_zip(self.signed)
        start, _ = S.signing_block(self.signed, cd)
        for at in (200, S.CHUNK + 5, start - 1):
            b = bytearray(self.signed); b[at] ^= 1
            self.bad(b, "changed after")
        b = bytearray(self.signed); b[cd + 12] ^= 1      # a date in the central directory
        self.bad(b, "changed after")
        for v in (S.V2, S.V3):
            at = self.signed.index(struct.pack("<I", v), start) + 4 + 40    # inside the signed digest
            b = bytearray(self.signed); b[at] ^= 1
            self.bad(b, "signature does not match")
        z = self.sign(make_zip(10, b"hello"))
        self.bad(z[:-1] + b"!", "changed after")
        self.bad(self.signed[:-1]); self.bad(self.signed + b"x"); self.bad(b""); self.bad(make_zip(), "not signed")

    def test_v3_removed(self):
        self.bad(self.signed.replace(struct.pack("<I", S.V3), struct.pack("<I", 0x12345678)), "missing")

    def test_other_signer_mixed_in(self):
        z = make_zip(100)
        a, b = self.sign(z), self.sign(z, "b")
        cd, _ = S.split_zip(a)
        pa, pb = S.signing_block(a, cd)[1], S.signing_block(b, S.split_zip(b)[0])[1]
        self.assertEqual(len(pa[S.V3]), len(pb[S.V3]))
        self.bad(a.replace(pa[S.V3], pb[S.V3]), "different certificates")

    def test_sign_again(self):
        z = make_zip(5000)
        again = self.sign(self.sign(z, "b"))
        self.assertEqual(S.verify_bytes(again), S.verify_bytes(self.signed))
        self.assertEqual(len(again), len(self.sign(z)))

    def test_refusals(self):
        with self.assertRaisesRegex(S.ApkError, "not aligned"):
            self.sign(make_zip(align=False))
        key = (self.dir / "a/key.pem").read_bytes()
        with self.assertRaisesRegex(S.ApkError, "already a key"):
            S.new_key(self.dir / "a")
        self.assertEqual(key, (self.dir / "a/key.pem").read_bytes())
        with self.assertRaisesRegex(S.ApkError, "outside the project"):
            S.new_key(ROOT / "tools" / "key")
        self.assertFalse((ROOT / "tools" / "key").exists())
        with self.assertRaisesRegex(S.ApkError, "belong together"):
            S.sign_bytes(make_zip(), self.dir / "a/key.pem", self.dir / "b/cert.pem")

    def test_command_line_and_certificate(self):
        run = lambda *a: subprocess.run([sys.executable, str(ROOT / "tools/sign_apk.py"), *map(str, a)], capture_output=True, text=True)
        k, u, s = self.dir / "cli key", self.dir / "u.apk", self.dir / "s.apk"
        u.write_bytes(make_zip(9))
        for a in (("newkey", k), ("sign", k, u, s), ("verify", s)):
            r = run(*a)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertNotIn("PRIVATE", r.stdout + r.stderr)
        self.assertEqual(run("verify", u).returncode, 1)
        self.assertEqual(run("newkey", k).returncode, 1)
        text = S.openssl("x509", "-in", k / "cert.pem", "-noout", "-text", "-nameopt", "RFC2253").decode()
        self.assertIn("Subject: CN=Tallypot\n", text.replace("\r", ""))
        self.assertIn("4096 bit", text); self.assertIn("sha256WithRSAEncryption", text)
        S.openssl("x509", "-in", k / "cert.pem", "-noout", "-checkend", 30 * 365 * 86400)
        self.assertEqual(sorted(p.name for p in k.iterdir()), ["cert.pem", "key.pem"])


if __name__ == "__main__":
    unittest.main()
