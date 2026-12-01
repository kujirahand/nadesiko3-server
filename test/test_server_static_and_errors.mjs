import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import PluginExpress from '../nadesiko3-server.mjs';

// モックsysを作成
function createMockSys () {
  const sys = {
    vars: {},
    __setSysVar (name, val) {
      this.vars[name] = val;
    },
    __getSysVar (name) {
      return this.vars[name];
    },
    __server: null,
    __webapp: null,
    __exec (name, args) {
      return PluginExpress[name].fn(...args);
    }
  };
  PluginExpress['初期化'].fn(sys);
  return sys;
}

// ポート0でサーバを起動し、実際のポートを解決する (起動できない場合はタイムアウトで落とす)
async function startServer (sys) {
  let timer = null;
  const started = new Promise((resolve) => {
    sys.__setSysVar('WEBサーバ:ONSUCCESS', (pno) => resolve(pno));
  });
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('サーバ起動がタイムアウトしました')), 5000);
  });
  const server = PluginExpress['WEBサーバ起動'].fn(0, sys);
  try {
    const port = await Promise.race([started, timeout]);
    return { server, port };
  } catch (e) {
    await closeServer(server).catch(() => {});
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// サーバを終了する
function closeServer (server) {
  return new Promise((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  });
}

test('静的配信: サブディレクトリ内のファイルが取得できる', async () => {
  const sys = createMockSys();
  const { server, port } = await startServer(sys);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nako3-server-static-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'sub'));
    fs.writeFileSync(path.join(tmpDir, 'sub', 'nested.txt'), 'nested content');

    PluginExpress['WEBサーバ静的パス指定'].fn('/static', tmpDir, sys);

    const res = await fetch(`http://localhost:${port}/static/sub/nested.txt`);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(await res.text(), 'nested content');
  } finally {
    await closeServer(server);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('静的配信: 存在しないファイルは 404 になる', async () => {
  const sys = createMockSys();
  const { server, port } = await startServer(sys);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nako3-server-static-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'exists.txt'), 'here');

    PluginExpress['WEBサーバ静的パス指定'].fn('/static', tmpDir, sys);

    const res = await fetch(`http://localhost:${port}/static/missing.txt`);
    assert.strictEqual(res.status, 404);
  } finally {
    await closeServer(server);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('WEBサーバ起動: 使用中ポートで起動すると失敗コールバックが EADDRINUSE を受け取る', async () => {
  const sysA = createMockSys();
  const { server: serverA, port } = await startServer(sysA);
  const sysB = createMockSys();
  let serverB = null;
  let timer = null;
  try {
    let successCalled = false;
    PluginExpress['WEBサーバ起動成功時'].fn(() => { successCalled = true; }, sysB);

    const failed = new Promise((resolve) => {
      PluginExpress['WEBサーバ起動失敗時'].fn((err) => resolve(err), sysB);
    });
    const timeout = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('起動失敗コールバックが呼ばれませんでした (timeout)')), 5000);
    });

    serverB = PluginExpress['WEBサーバ起動'].fn(port, sysB);
    const err = await Promise.race([failed, timeout]);

    assert.ok(err instanceof Error);
    assert.strictEqual(err.code, 'EADDRINUSE');
    assert.strictEqual(successCalled, false, '成功コールバックは呼ばれないこと');
  } finally {
    clearTimeout(timer);
    if (serverB && serverB.listening) { await closeServer(serverB); }
    await closeServer(serverA);
  }
});

// 注意: WEBサーバ名前設定 はモジュール全局の debug を false にするため、最後に置く
test('WEBサーバ名前設定: 名前設定後でもサーバが起動しGETに応答できる', async () => {
  const sys = createMockSys();
  assert.strictEqual(PluginExpress['WEBサーバ名前設定'].fn('テストサーバ', sys), undefined);

  // 名前設定の効果は、起動時のデバッグ表示が抑制されることで観測する
  // (名前設定が効いていないと、起動時に "* [名前] (debug)" のバナーが console.log に出る)
  const logs = [];
  const origLog = console.log;
  console.log = (...args) => { logs.push(args.join(' ')); };
  let server = null;
  try {
    const started = await startServer(sys);
    server = started.server;
    const port = started.port;
    assert.ok(
      logs.every((line) => !line.includes('(debug)') && !line.includes('[URL]')),
      `名前設定後はデバッグ表示が出ないこと: ${JSON.stringify(logs)}`
    );

    PluginExpress['WEBサーバGET時'].fn(() => {
      PluginExpress['WEBサーバ出力'].fn('named ok', sys);
    }, '/named', sys);

    const res = await fetch(`http://localhost:${port}/named`);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(await res.text(), 'named ok');
  } finally {
    console.log = origLog;
    if (server) { await closeServer(server); }
  }
});
