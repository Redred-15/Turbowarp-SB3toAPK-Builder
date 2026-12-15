// 用自定义图标跑一次真实构建，验证图标是否落进 apk
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.argv[2] || '9541';

const get = (u) => new Promise((res, rej) => {
  http.get(u, (r) => {
    let s = '';
    r.on('data', (c) => s += c);
    r.on('end', () => res(JSON.parse(s)));
  }).on('error', rej);
});

(async () => {
  const list = await get(`http://127.0.0.1:${PORT}/json/list`);
  const target = list.find((x) => x.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));

  let nextId = 1;
  const send = (method, params) => new Promise((resolve) => {
    const id = nextId++;
    const handler = (e) => {
      const m = JSON.parse(e.data);
      if (m.id === id) {
        ws.removeEventListener('message', handler);
        resolve(m);
      }
    };
    ws.addEventListener('message', handler);
    ws.send(JSON.stringify({ id, method, params }));
  });

  const options = {
    sb3Path: 'D:\\extensions-tw\\samples\\AR cube.sb3',
    appName: 'Icon Test',
    iconPath: 'D:\\Turbowarp\\resources\\icon.png',
    outputDir: 'D:\\',
    stageSize: { width: 480, height: 360 },
    addons: []
  };

  const expression = `(async () => {
    return JSON.stringify(await window.api.build(${JSON.stringify(options)}));
  })()`;

  const result = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true
  });

  if (result.result && result.result.exceptionDetails) {
    console.log('EXC', JSON.stringify(result.result.exceptionDetails));
  } else {
    console.log(result.result.result.value);
  }

  ws.close();
  process.exit(0);
})().catch((e) => {
  console.error('ERR', e.message);
  process.exit(1);
});
