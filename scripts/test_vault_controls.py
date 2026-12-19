"""Run directly with the Hermes interpreter, FIXTURE_CHROMIUM and openssl."""
import os, ssl, threading, time, tempfile, subprocess, base64, hashlib, json, unittest
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import sys
sys.path.insert(0, str(Path('scripts').resolve()))
import test_desktop_vault as fixtures
HTML = b'<!doctype html><meta charset="utf-8"><title>Vault test</title>\n<form><input name="username" type="email" autocomplete="username"><input name="password" type="password" autocomplete="current-password"></form>'
OTP = b'<!doctype html><meta charset="utf-8"><title>OTP test</title><form><input type="text" name="otp" autocomplete="one-time-code"></form>'

class Form(BaseHTTPRequestHandler):

    def do_GET(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.end_headers()
        self.wfile.write(OTP if self.path == '/otp' else HTML)

    def log_message(self, *a):
        pass

@unittest.skipUnless(__name__ == '__main__', 'Run directly with FIXTURE_CHROMIUM')
class BrowserTest(fixtures.DesktopVaultTest):
    test_use_once = test_shared_vault_isolates_agents_and_recreated_profiles = test_default_tool_and_prompt = test_code = test_no_desktop = test_unsafe_site = test_login = None

    def setUp(self):
        super().setUp()
        from tools import browser_vault_tool as browser
        from browser.launcher import launch_chromium, stop_browser
        from browser.supervisor import SUPERVISOR_REGISTRY
        from unittest.mock import patch
        self.enterContext(patch.object(browser, '_page_backend', return_value=None))
        name = 'vault-test'
        page, err = launch_chromium(name, headed=False, executable=exe, extra_args=['--ignore-certificate-errors-spki-list=' + pin])
        assert page, err
        self.addCleanup(stop_browser, name)
        self.assertTrue(page.owned and page.ephemeral)
        self.sup = SUPERVISOR_REGISTRY.get_or_start(name, page.cdp_url)
        self.addCleanup(SUPERVISOR_REGISTRY.stop, name)

    def visit(self, path):
        url = site + path
        self.sup.evaluate_runtime('location.href=' + json.dumps(url))
        for _ in range(60):
            if self.sup.evaluate_runtime('location.href===' + json.dumps(url) + " && !!document.querySelector('input')").get('result') is True:
                return
            time.sleep(0.15)
        raise AssertionError('Local TLS page did not load')

    def test_multistep_from_empty(self):
        # Independent loopback origin without an existing login.
        server2 = ThreadingHTTPServer(('127.0.0.1', 0), Form)
        self.addCleanup(server2.server_close)
        server2.socket = context.wrap_socket(server2.socket, server_side=True)
        threading.Thread(target=server2.serve_forever, daemon=True).start()
        self.addCleanup(server2.shutdown)
        from unittest.mock import patch
        self.enterContext(patch(__name__ + '.site', 'https://127.0.0.1:' + str(server2.server_port)))
        self.visit('/login')
        def page(html):
            self.sup.evaluate_runtime("document.body.innerHTML=" + json.dumps(html))

        phone = '<div class="page-sign"><div class="input-field input-field-phone"><div contenteditable="true" inputmode="decimal"></div><label>Phone Number</label></div></div>'
        page('<canvas class="qr-code"></canvas>')
        self.call('login', 'form_unavailable')
        self.assertFalse(self.prompts)
        page(phone)
        self.answers['vault.save_login'] = json.dumps({'field':'phone', 'password':'+12025550123', 'once':False})
        self.call('login', 'saved')
        self.assertEqual(self.prompts[-1], ('vault.save_login', {'origin': site, 'site': 'desktop-vault/phone'}))
        self.call('login', 'filled')
        self.assertTrue(self.sup.evaluate_runtime("document.querySelector('[contenteditable]').textContent==='+12025550123'").get('result'))
        page('<div class="page-authCode"><div class="input-field"><input inputmode="numeric"><label>Code</label></div></div>')
        self.call('login', 'code_required')
        self.assertEqual(len(self.prompts), 1)
        self.call('code', 'filled')
        self.assertEqual(self.prompts[-1][0], 'vault.code')
        self.assertTrue(self.sup.evaluate_runtime("document.querySelector('input').value==='004321'").get('result'))
        page('<input type=password aria-hidden=true><input type="password" autocomplete="current-password">')
        self.answers['vault.save_login'] = json.dumps({'field':'password', 'password':fixtures.PASSWORD, 'once':False})
        self.call('login', 'saved')
        self.assertEqual(self.prompts[-1][1]['site'], 'desktop-vault/password')
        self.call('login', 'filled')
        self.assertTrue(self.sup.evaluate_runtime("!document.querySelector('[aria-hidden]').value && !!document.querySelector('[autocomplete]').value").get('result'))
        page(phone)
        self.call('login', 'filled')
        self.assertEqual(len(self.prompts), 3)
        self.answers['vault.save_login'] = json.dumps({'field':'phone','password':'+12025550124','once':False})
        self.call('replace','saved')
        page('<input type=password>')
        self.answers['vault.save_login'] = ''
        self.call('login','cancelled')
        self.assertEqual(self.prompts[-1][1]['site'],'desktop-vault/password')
        self.assertTrue(self.sup.evaluate_runtime("!document.querySelector('input').value").get('result'))
        for value in ('+12025550123', '+12025550124', fixtures.CODE, fixtures.PASSWORD):
            self.assertNotIn(value, str((self.messages, self.events, self.prompts, (self.store / '.env').read_text())))

    def test_live_chromium(self):
        self.visit('/login')
        saved = self.answers['vault.save_login']
        self.answers['vault.save_login'] = json.dumps({'onceIdentifier': fixtures.LOGIN, 'password': fixtures.PASSWORD})
        self.call('login', 'filled')
        self.assertTrue(self.sup.evaluate_runtime("document.querySelector('[name=password]').value.length>0").get('result'))
        self.answers['vault.save_login'] = saved
        self.visit('/again')
        self.call('login', 'saved')
        self.call('login', 'filled')
        self.assertTrue(self.sup.evaluate_runtime("document.querySelector('[name=username]').value.length>0 && document.querySelector('[name=password]').value.length>0").get('result'))
        self.visit('/otp')
        self.call('code', 'filled')
        self.assertTrue(self.sup.evaluate_runtime("document.querySelector('[name=otp]').value.length===6").get('result'))
        self.assertEqual(len(self.prompts), 3)
        self.assertEqual(self.prompts[0][1]['origin'], site)
        self.assertFalse(list(self.store.glob('otp-*.env')))

        def check(html, action, expected, condition):
            self.sup.evaluate_runtime('document.body.innerHTML=' + json.dumps(html))
            self.call(action, expected)
            self.assertTrue(self.sup.evaluate_runtime(condition).get('result'), condition)
        check('<form><textarea aria-label="Email"></textarea><input type=password></form>', 'login', 'filled', "document.querySelector('textarea').value.includes('@') && !!document.querySelector('input').value")
        check('<form><input type=email><input type=password autocomplete=new-password><input type=password autocomplete=new-password></form>', 'signup', 'filled', "[...document.querySelectorAll('input')].every(e=>e.value.length>0)")
        check('<div role=textbox contenteditable=plaintext-only aria-label="Verification code"></div>', 'code', 'filled', "document.querySelector('div').textContent.length===6")
        check('<fieldset><legend>Verification code</legend>' + '<input maxlength=1>' * 6 + '</fieldset>', 'code', 'filled', "[...document.querySelectorAll('input')].every(e=>e.value.length===1)")
        # Replace on an actual login form, not the preceding OTP screen.
        self.visit('/pair')
        self.answers['vault.save_login'] = json.dumps({'identifier': '+12025550123', 'password': fixtures.PASSWORD})
        self.sup.evaluate_runtime("document.querySelector('[name=username]').type='text'")
        self.call('replace', 'saved')
        phone = '<div class=input-field><div class=input-field-input contenteditable=true inputmode=decimal></div><label>Номер телефона</label></div>'
        check('<input type=search><div contenteditable=true aria-label=Message></div>' + phone, 'login', 'filled', "!document.querySelector('input').value && !document.querySelector('div').textContent && document.querySelector('.input-field-input').textContent==='+12025550123'")
        self.sup.evaluate_runtime("document.body.innerHTML='<section></section>'; document.querySelector('section').attachShadow({mode:'open'}).innerHTML=" + json.dumps(phone))
        self.call('login', 'filled')
        self.assertTrue(self.sup.evaluate_runtime("document.querySelector('section').shadowRoot.querySelector('[contenteditable]').textContent.length===12").get('result'))
        check(phone * 2, 'login', 'form_unavailable', "[...document.querySelectorAll('[contenteditable]')].every(e=>!e.textContent)")
        self.visit('/otp')

        class Swap(dict):

            def __getitem__(inner, key):
                if key == 'vault.code':
                    self.sup.evaluate_runtime("const old=document.querySelector('input');old.replaceWith(old.cloneNode(true))")
                return super().__getitem__(key)
        self.answers = Swap(self.answers)
        self.call('code', 'form_unavailable')
        self.assertTrue(self.sup.evaluate_runtime("!document.querySelector('input').value").get('result'))
        check('<input type=password>', 'login', 'filled', "!!document.querySelector('input').value")
        check('<div hidden>' + phone + '</div><textarea aria-label="Search phone"></textarea>', 'login', 'form_unavailable', "!document.querySelector('textarea').value")
        check('<div contenteditable=true aria-label=phone oninput="queueMicrotask(()=>this.textContent=\'\')"></div>', 'login', 'form_unavailable', "!document.querySelector('div').textContent")
        self.assertNotIn('+12025550123', str((self.messages, self.events, self.prompts)))
if __name__ == '__main__':
    exe = os.environ['FIXTURE_CHROMIUM']
    with tempfile.TemporaryDirectory() as td:
        cert = td + '/cert.pem'
        key = td + '/key.pem'
        subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-keyout', key, '-out', cert, '-subj', '/CN=localhost', '-addext', 'subjectAltName=IP:127.0.0.1'], check=True, stderr=subprocess.DEVNULL)
        pub = subprocess.check_output(['openssl', 'x509', '-in', cert, '-pubkey', '-noout'])
        der = subprocess.check_output(['openssl', 'pkey', '-pubin', '-outform', 'der'], input=pub)
        pin = base64.b64encode(hashlib.sha256(der).digest()).decode()
        server = ThreadingHTTPServer(('127.0.0.1', 0), Form)
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(cert, key)
        server.socket = context.wrap_socket(server.socket, server_side=True)
        site = 'https://127.0.0.1:' + str(server.server_port)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(BrowserTest))
        finally:
            server.shutdown()
            server.server_close()
        sys.exit(not result.wasSuccessful())
