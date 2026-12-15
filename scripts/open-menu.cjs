// 打开菜单并截图，确认下拉样式
const http = require('http');

const PORT = process.argv[2] || '9561';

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

  const expression = `(() => {
    const root = document.querySelector('.menu-bar-item[data-menu="file"]');
    root.classList.add('active');
    return JSON.stringify({
      menus: [...document.querySelectorAll('.menu-bar-item[data-menu]')].map(m => ({
        key: m.dataset.menu,
        text: m.textContent.trim().split('\\n')[0],
        hasDropdown: !!m.querySelector('.menu-dropdown')
      })),
      fileItems: [...root.querySelectorAll('.menu-dropdown-item')].map(i => i.textContent.trim())
    }, null, 2);
  })()`;

  const res = await send('Runtime.evaluate', { expression, returnByValue: true });
  console.log(res.result.result.value);

  ws.close();
  process.exit(0);
})().catch((e) => {
  console.error('ERR', e.message);
  process.exit(1);
});
