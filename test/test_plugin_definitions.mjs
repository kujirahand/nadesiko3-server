import test from 'node:test';
import assert from 'node:assert';
import PluginExpress from '../nadesiko3-server.mjs';

// サーバを起動しないテスト用のモックsys
function createMockSys () {
  return {
    vars: {},
    __setSysVar (name, val) {
      this.vars[name] = val;
    },
    __getSysVar (name) {
      return this.vars[name];
    },
    __server: null,
    __webapp: null
  };
}

test('meta: プラグイン名・説明・バージョン・対象ランタイムが定義されている', () => {
  const meta = PluginExpress['meta'];
  assert.strictEqual(meta.type, 'const');
  assert.strictEqual(meta.value.pluginName, 'nadesiko3-server');
  assert.ok(meta.value.description, 'description が空でないこと');
  assert.ok(meta.value.pluginVersion, 'pluginVersion が空でないこと');
  assert.ok(meta.value.nakoRuntime.includes('cnako'), 'nakoRuntime に cnako を含むこと');
  assert.ok(meta.value.nakoVersion, 'nakoVersion が空でないこと');
});

test('定数 GETデータ: type が const で初期値が空文字', () => {
  assert.strictEqual(PluginExpress['GETデータ'].type, 'const');
  assert.strictEqual(PluginExpress['GETデータ'].value, '');
});

test('定数 POSTデータ: type が const で初期値が空文字', () => {
  assert.strictEqual(PluginExpress['POSTデータ'].type, 'const');
  assert.strictEqual(PluginExpress['POSTデータ'].value, '');
});

test('全命令が type=func で fn が関数として定義されている', () => {
  const names = [
    '初期化',
    'WEBサーバ名前設定',
    'WEBサーバ起動',
    'WEBサーバ起動時',
    'WEBサーバ起動成功時',
    'WEBサーバ起動失敗時',
    'WEBサーバ静的パス指定',
    'WEBサーバGET時',
    'WEBサーバPOST時',
    'WEBサーバPUT時',
    'WEBサーバDELETE時',
    'WEBサーバヘッダ出力',
    'WEBサーバステータス出力',
    'WEBサーバ出力',
    'WEBサーバリダイレクト'
  ];
  for (const name of names) {
    assert.ok(PluginExpress[name], `${name} が定義されていること`);
    assert.strictEqual(PluginExpress[name].type, 'func', `${name} の type が func であること`);
    assert.strictEqual(typeof PluginExpress[name].fn, 'function', `${name} の fn が関数であること`);
  }
});

test('初期化: sysの各変数が初期状態に設定される', () => {
  const sys = createMockSys();
  PluginExpress['初期化'].fn(sys);
  assert.strictEqual(sys.vars['WEBサーバ:ONSUCCESS'], null);
  assert.strictEqual(sys.vars['WEBサーバ:ONERROR'], null);
  assert.strictEqual(sys.vars['WEBサーバ:要求'], null);
  assert.strictEqual(sys.vars['WEBサーバ:応答'], null);
  assert.deepStrictEqual(sys.vars['WEBサーバクエリ'], {});
  assert.strictEqual(sys.__server, null);
  assert.strictEqual(sys.__webapp, null);
});

test('初期化: 事前に入っていたダミー値が上書きされる', () => {
  const sys = createMockSys();
  sys.vars['WEBサーバ:ONSUCCESS'] = () => {};
  sys.vars['WEBサーバ:ONERROR'] = () => {};
  sys.vars['WEBサーバ:要求'] = { dummy: 'req' };
  sys.vars['WEBサーバ:応答'] = { dummy: 'res' };
  sys.vars['WEBサーバクエリ'] = { a: '1' };
  sys.__server = { dummy: 'server' };
  sys.__webapp = { dummy: 'app' };

  PluginExpress['初期化'].fn(sys);

  assert.strictEqual(sys.vars['WEBサーバ:ONSUCCESS'], null);
  assert.strictEqual(sys.vars['WEBサーバ:ONERROR'], null);
  assert.strictEqual(sys.vars['WEBサーバ:要求'], null);
  assert.strictEqual(sys.vars['WEBサーバ:応答'], null);
  assert.deepStrictEqual(sys.vars['WEBサーバクエリ'], {});
  assert.strictEqual(sys.__server, null);
  assert.strictEqual(sys.__webapp, null);
});

test('WEBサーバ起動成功時: コールバックが WEBサーバ:ONSUCCESS に登録される', () => {
  const sys = createMockSys();
  const callback = () => {};
  PluginExpress['WEBサーバ起動成功時'].fn(callback, sys);
  assert.strictEqual(sys.vars['WEBサーバ:ONSUCCESS'], callback);
  assert.strictEqual(sys.__server, null, 'サーバは起動されないこと');
});

test('WEBサーバ起動失敗時: コールバックが WEBサーバ:ONERROR に登録される', () => {
  const sys = createMockSys();
  const callback = () => {};
  PluginExpress['WEBサーバ起動失敗時'].fn(callback, sys);
  assert.strictEqual(sys.vars['WEBサーバ:ONERROR'], callback);
  assert.strictEqual(sys.__server, null, 'サーバは起動されないこと');
});

test('WEBサーバ静的パス指定: 未初期化の状態で呼ぶとエラーになる', () => {
  const sys = createMockSys();
  PluginExpress['初期化'].fn(sys);
  assert.throws(
    () => PluginExpress['WEBサーバ静的パス指定'].fn('/static', '/tmp', sys),
    (err) => {
      assert.ok(err instanceof Error);
      assert.strictEqual(err.message, '先に『WEBサーバ起動』命令を実行してください。');
      return true;
    }
  );
});
