import test from 'node:test';
import assert from 'node:assert';
import PluginExpress from '../nadesiko3-server.mjs';

// モックsysを作成 (__exec はプラグインの関数を直接呼ぶ)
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

// サーバを終了する (keep-alive接続が残っていても閉じる)
function closeServer (server) {
  return new Promise((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  });
}

test('WEBサーバ起動時: コールバックが実際のポート番号(>0)を受け取って呼ばれる', async () => {
  const sys = createMockSys();
  let server = null;
  let timer = null;
  try {
    const started = new Promise((resolve) => {
      server = PluginExpress['WEBサーバ起動時'].fn((pno) => resolve(pno), 0, sys);
    });
    const timeout = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('WEBサーバ起動時 のコールバックがタイムアウトしました')), 5000);
    });
    const port = await Promise.race([started, timeout]);
    assert.ok(port > 0, `ポートは0より大きいこと: ${port}`);
    assert.strictEqual(sys.__server, server);
  } finally {
    clearTimeout(timer);
    if (server) { await closeServer(server); }
  }
});

test('WEBサーバPUT時: JSONボディが POSTデータ に入り、WEBサーバ出力がレスポンスになる', async () => {
  const sys = createMockSys();
  const { server, port } = await startServer(sys);
  try {
    let called = false;
    let received = null;
    PluginExpress['WEBサーバPUT時'].fn(() => {
      called = true;
      received = sys.__getSysVar('POSTデータ');
      PluginExpress['WEBサーバ出力'].fn('put ok', sys);
    }, '/put-test', sys);

    const res = await fetch(`http://localhost:${port}/put-test`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'nako', value: 42 })
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(await res.text(), 'put ok');
    assert.ok(called, 'PUT コールバックが呼ばれること');
    assert.deepStrictEqual(received, { name: 'nako', value: 42 });
  } finally {
    await closeServer(server);
  }
});

test('WEBサーバDELETE時: DELETEでコールバックが呼ばれ、出力が返る', async () => {
  const sys = createMockSys();
  const { server, port } = await startServer(sys);
  try {
    let called = false;
    PluginExpress['WEBサーバDELETE時'].fn(() => {
      called = true;
      PluginExpress['WEBサーバ出力'].fn('deleted', sys);
    }, '/delete-test', sys);

    const res = await fetch(`http://localhost:${port}/delete-test`, { method: 'DELETE' });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(await res.text(), 'deleted');
    assert.ok(called, 'DELETE コールバックが呼ばれること');
  } finally {
    await closeServer(server);
  }
});

test('WEBサーバPOST時: text/plain の文字列が POSTデータ にそのまま入る', async () => {
  const sys = createMockSys();
  const { server, port } = await startServer(sys);
  try {
    let received = null;
    PluginExpress['WEBサーバPOST時'].fn(() => {
      received = sys.__getSysVar('POSTデータ');
      PluginExpress['WEBサーバ出力'].fn('text ok', sys);
    }, '/post-text', sys);

    const res = await fetch(`http://localhost:${port}/post-text`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'こんにちは plain text'
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(received, 'こんにちは plain text');
  } finally {
    await closeServer(server);
  }
});

test('WEBサーバPOST時: urlencoded が POSTデータ にオブジェクト(値は文字列)で入る', async () => {
  const sys = createMockSys();
  const { server, port } = await startServer(sys);
  try {
    let received = null;
    PluginExpress['WEBサーバPOST時'].fn(() => {
      received = sys.__getSysVar('POSTデータ');
      PluginExpress['WEBサーバ出力'].fn('form ok', sys);
    }, '/post-form', sys);

    const res = await fetch(`http://localhost:${port}/post-form`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'a=1&b=hello'
    });
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual({ ...received }, { a: '1', b: 'hello' });
    assert.strictEqual(typeof received.a, 'string');
  } finally {
    await closeServer(server);
  }
});

test('WEBサーバGET時: クエリ文字列が GETデータ にオブジェクト(値は文字列)で入る', async () => {
  const sys = createMockSys();
  const { server, port } = await startServer(sys);
  try {
    let received = null;
    PluginExpress['WEBサーバGET時'].fn(() => {
      received = sys.__getSysVar('GETデータ');
      PluginExpress['WEBサーバ出力'].fn('query ok', sys);
    }, '/path', sys);

    const res = await fetch(`http://localhost:${port}/path?name=taro&n=3`);
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual({ ...received }, { name: 'taro', n: '3' });
    assert.strictEqual(typeof received.n, 'string');
  } finally {
    await closeServer(server);
  }
});

test('ルートコールバック: 引数と sys の 要求/応答 変数にリクエスト・レスポンスが入る', async () => {
  const sys = createMockSys();
  const { server, port } = await startServer(sys);
  try {
    let argReq = null;
    let argRes = null;
    let sysReq = null;
    let sysRes = null;
    PluginExpress['WEBサーバGET時'].fn((req, res) => {
      argReq = req;
      argRes = res;
      sysReq = sys.__getSysVar('WEBサーバ:要求');
      sysRes = sys.__getSysVar('WEBサーバ:応答');
      PluginExpress['WEBサーバ出力'].fn('ok', sys);
    }, '/vars-test', sys);

    const res = await fetch(`http://localhost:${port}/vars-test`);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(sysReq, argReq);
    assert.strictEqual(sysRes, argRes);
    assert.strictEqual(sysReq.method, 'GET');
    assert.strictEqual(sysReq.url, '/vars-test');
    assert.strictEqual(typeof sysRes.send, 'function');
    assert.strictEqual(typeof sysRes.set, 'function');
  } finally {
    await closeServer(server);
  }
});

test('WEBサーバヘッダ出力: ヘッダオブジェクトがレスポンスヘッダに反映される', async () => {
  const sys = createMockSys();
  const { server, port } = await startServer(sys);
  try {
    PluginExpress['WEBサーバGET時'].fn(() => {
      PluginExpress['WEBサーバヘッダ出力'].fn({
        'X-Test-Header': 'abc',
        'Content-Language': 'ja'
      }, sys);
      PluginExpress['WEBサーバ出力'].fn('header ok', sys);
    }, '/header-test', sys);

    const res = await fetch(`http://localhost:${port}/header-test`);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers.get('x-test-header'), 'abc');
    assert.strictEqual(res.headers.get('content-language'), 'ja');
    assert.strictEqual(await res.text(), 'header ok');
  } finally {
    await closeServer(server);
  }
});

test('WEBサーバステータス出力: 201 を出力するとステータスが 201 になる', async () => {
  const sys = createMockSys();
  const { server, port } = await startServer(sys);
  try {
    PluginExpress['WEBサーバGET時'].fn(() => {
      PluginExpress['WEBサーバステータス出力'].fn(201, sys);
    }, '/status-test', sys);

    const res = await fetch(`http://localhost:${port}/status-test`);
    assert.strictEqual(res.status, 201);
    assert.strictEqual(await res.text(), 'Created');
  } finally {
    await closeServer(server);
  }
});

test('WEBサーバ出力: 数値を出力すると文字列化されてボディになる', async () => {
  const sys = createMockSys();
  const { server, port } = await startServer(sys);
  try {
    PluginExpress['WEBサーバGET時'].fn(() => {
      PluginExpress['WEBサーバ出力'].fn(12345, sys);
    }, '/number-test', sys);

    const res = await fetch(`http://localhost:${port}/number-test`);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(await res.text(), '12345');
  } finally {
    await closeServer(server);
  }
});

test('404: 未登録パスへのGETは 404 になる', async () => {
  const sys = createMockSys();
  const { server, port } = await startServer(sys);
  try {
    PluginExpress['WEBサーバGET時'].fn(() => {
      PluginExpress['WEBサーバ出力'].fn('exists', sys);
    }, '/exists', sys);

    const res = await fetch(`http://localhost:${port}/not-registered`);
    assert.strictEqual(res.status, 404);
  } finally {
    await closeServer(server);
  }
});
