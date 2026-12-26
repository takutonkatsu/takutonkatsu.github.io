const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { existsSync, readFileSync } = require('node:fs');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const file = 'cookride/invite/index.html';
const page = readFileSync(file, 'utf8');
const script = page.match(/<script>([\s\S]+?)<\/script>/)[1];
const roomId = '01234567-89ab-4def-8abc-0123456789ab';

function fragment(payload) {
  return '#invite=' + Buffer.from(payload).toString('base64url');
}

function openPage(initialHash) {
  const elements = Object.fromEntries(Array.from(page.matchAll(/\bid="([^"]+)"/g), ([, id]) =>
    [id, { removeAttribute(name) { delete this[name]; } }]
  ));
  const location = { hash: initialHash };
  let hashChanged;
  runInNewContext(script, {
    atob, btoa, location,
    document: { getElementById: id => elements[id] },
    window: { addEventListener: (event, callback) => {
      assert.equal(event, 'hashchange');
      hashChanged = callback;
    } }
  });
  return {
    elements,
    navigate(hash) {
      location.hash = hash;
      hashChanged();
    }
  };
}

test('the page shows the numeric code and passes the original fragment to the app', () => {
  const hash = fragment('invite-v2|' + roomId + '|001234');
  const { elements, navigate } = openPage(hash);
  assert.equal(elements['room-code'].textContent, '001234');
  assert.equal(elements['open-app'].href, 'cookride://invite/' + hash);
  assert.equal(elements.invitation.hidden, false);
  assert.equal(elements['missing-invitation'].hidden, true);

  navigate('#invite=broken');
  assert.equal(elements['open-app'].href, undefined);
  assert.equal(elements.invitation.hidden, true);
  assert.equal(elements['missing-invitation'].hidden, false);
  assert.equal(elements['room-code'].textContent, '');
});

test('missing, tampered and non-numeric invitations have no app button', () => {
  const hash = fragment('invite-v2|' + roomId + '|001234');
  const last = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const aliasWithNonzeroPadding = hash.slice(0, -1) + last[last.indexOf(hash.at(-1)) + 1];
  for (const invalid of ['', hash + '=', aliasWithNonzeroPadding,
    fragment('invite-v1|' + roomId + '|123456'),
    fragment('invite-v2|' + roomId + '|12A456'),
    fragment('invite-v2|00000000-0000-0000-0000-000000000000|123456')]) {
    const { elements } = openPage(invalid);
    assert.equal(elements.invitation.hidden, true);
    assert.equal(elements['missing-invitation'].hidden, false);
    assert.equal(elements['open-app'].href, undefined);
  }
});

test('without the app, the installation guide is a plain link and shares no room code', () => {
  const install = page.match(/<a class="action install-link" href="([^"]+)">([^<]+)<\/a>/);
  const [, href, label] = install;
  if (href === '/cookride/beta/') {
    assert.equal(label, 'βテストの案内を見る');
    assert.ok(existsSync('cookride/beta/index.html'));
  } else {
    const store = new URL(href);
    assert.equal(store.origin, 'https://apps.apple.com');
    assert.match(store.pathname, /^\/(?:[a-z]{2}\/)?app\/(?:[^/]+\/)?id[0-9]+$/);
    assert.equal(store.search + store.hash + store.username + store.password, '');
    assert.equal(label, 'App Store で入手');
  }
  assert.match(page, /name="referrer" content="no-referrer"/);
  assert.ok(existsSync('cookride/layout/img/logo.webp'));
});

test('the script hash matches its CSP and the production app claims the invitation URL', () => {
  const digest = createHash('sha256').update(script).digest('base64');
  assert.ok(page.includes("script-src 'sha256-" + digest + "'"));
  const domains = JSON.parse(readFileSync('.well-known/apple-app-site-association', 'utf8'));
  const app = domains.applinks.details.find(entry => entry.appID.endsWith('.com.takutonkatsu.cookride'));
  assert.ok(app.paths.includes('/cookride/invite'));
  assert.ok(app.paths.includes('/cookride/invite/'));
});
