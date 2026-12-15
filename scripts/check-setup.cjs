// 检查打包版界面的 setup 面板状态
const http = require('http');

const PORT = process.argv[2] || '9531';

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

  const expression = `JSON.stringify({
    setupHidden: document.getElementById('setupPanel').hidden,
    buildDisabled: document.getElementById('build').disabled,
    stageText: document.getElementById('stage').textContent
  })`;

  const r = await send('Runtime.evaluate', { expression, returnByValue: true });
  console.log(r.result.result.value);

  ws.close();
  process.exit(0);
})().catch((e) => {
  console.error('ERR', e.message);
  process.exit(1);
});
