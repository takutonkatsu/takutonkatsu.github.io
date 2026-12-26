const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const page = readFileSync('cookride/layout/index.html', 'utf8');
const script = page.match(/<script>([\s\S]+?)<\/script>/)[1];
// バージョン2の配置。1マス目の作業台1台と CRC-16 を含む。
const layoutHash = '#layout=AgIAxJ4';

function openPage(hash) {
  const makeElement = () => ({
    style: {}, hidden: true, appendChild() {},
    setAttribute(name, value) { this[name] = value; },
    addEventListener(event, listener) { this[event] = listener; }
  });
  const elements = Object.fromEntries(['open', 'hint', 'board', 'list'].map(id => [id, makeElement()]));
  const body = makeElement();
  runInNewContext(script, {
    atob,
    location: { hash },
    window: { addEventListener() {} },
    document: { body, getElementById: id => elements[id], createElement: makeElement }
  });
  return { body, open: elements.open, hint: elements.hint };
}

test('アプリで開くリンクに元の配置を渡す', () => {
  assert.match(page, /<a class="open" id="open" /);
  const { body, open, hint } = openPage(layoutHash);
  assert.equal(body['data-state'], 'ok');
  assert.equal(open.href, 'cookride://layout/' + layoutHash);
  assert.equal(hint.hidden, true);
  open.click();
  assert.equal(hint.hidden, false);
});

test('配置が無いか壊れていたらリンクを付けない', () => {
  for (const hash of ['', layoutHash.slice(0, -2) + 'AA', '#invite=invalid']) {
    const { body, open } = openPage(hash);
    assert.notEqual(body['data-state'], 'ok');
    assert.equal(open.href, undefined);
  }
});

test('スクリプトのハッシュと公開アプリの関連付けが一致する', () => {
  const digest = createHash('sha256').update(script).digest('base64');
  assert.ok(page.includes("script-src 'sha256-" + digest + "'"));
  const aasa = JSON.parse(readFileSync('.well-known/apple-app-site-association', 'utf8'));
  const entries = aasa.applinks.details;
  const [app, prototype, deviceTest] = ['com.takutonkatsu.cookride', 'com.cookedout.prototype',
    'com.cookedout.development.devicetest'].map(bundle => entries.find(entry => entry.appID === 'VDL978W2MR.' + bundle));
  assert.ok(entries.indexOf(app) < entries.indexOf(prototype));
  assert.ok(entries.indexOf(app) < entries.indexOf(deviceTest));
  for (const build of [app, deviceTest]) {
    for (const prefix of ['/cookride', '/CookedOut']) {
      for (const route of ['invite', 'layout']) {
        if (prefix === '/cookride') assert.ok(build.paths.includes(prefix + '/' + route));
        assert.ok(build.paths.includes(prefix + '/' + route + '/'));
        assert.ok(build.paths.includes(prefix + '/' + route + '/*'));
      }
    }
  }
});
