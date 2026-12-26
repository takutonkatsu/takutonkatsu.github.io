const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const page = readFileSync('cookride/friend/index.html', 'utf8');
const script = page.match(/<script>([\s\S]+?)<\/script>/)[1];
const validHash = '#t=0123456789abcdef0123456789abcdef';

test('only a valid fragment is passed to the app and changing it clears the link', () => {
  const open = { removeAttribute(name) { delete this[name]; } };
  const elements = { 'open-app': open, invitation: {}, 'missing-invitation': {} };
  const location = { hash: validHash };
  let onHashChange;
  runInNewContext(script, {
    location,
    document: { getElementById: id => elements[id] },
    window: { addEventListener: (name, fn) => { assert.equal(name, 'hashchange'); onHashChange = fn; } }
  });
  assert.equal(open.href, 'cookride://friend/' + validHash);
  assert.equal(elements.invitation.hidden, false);
  assert.equal(elements['missing-invitation'].hidden, true);

  for (const bad of ['', validHash.toUpperCase(), validHash + '\n', validHash + '&other=1', validHash.replace('012', '%30')]) {
    location.hash = bad;
    onHashChange();
    assert.equal(open.href, undefined);
    assert.equal(elements.invitation.hidden, true);
    assert.equal(elements['missing-invitation'].hidden, false);
  }
});

test('the page links to the store, keeps fragments private and claims the correct associated paths', () => {
  assert.match(page, /href="https:\/\/apps\.apple\.com\/jp\/app\/id6836638893"/);
  assert.match(page, /name="referrer" content="no-referrer"/);
  const digest = createHash('sha256').update(script).digest('base64');
  assert.ok(page.includes("default-src 'none'"));
  assert.ok(page.includes("script-src 'sha256-" + digest + "'"));
  const domains = JSON.parse(readFileSync('.well-known/apple-app-site-association', 'utf8'));
  for (const bundle of ['.com.takutonkatsu.cookride', '.com.cookedout.development.devicetest']) {
    const app = domains.applinks.details.find(entry => entry.appID.endsWith(bundle));
    assert.ok(app.paths.includes('/cookride/friend'));
    assert.ok(app.paths.includes('/cookride/friend/'));
    assert.ok(app.paths.includes('/cookride/friend/*'));
  }
});
