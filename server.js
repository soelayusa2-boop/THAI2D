const http = require('http');
const { Server } = require('socket.io');
const { io } = require('socket.io-client');

const UPSTREAM = process.env.UPSTREAM_URL || 'http://139.59.103.80:3330';
const PORT = Number(process.env.PORT || 3000);
let latestLivePrice = null;

const routes = {
  '/api/history': { url: UPSTREAM + '/get_history', label: '2D history' },
  '/api/thai3d': { url: UPSTREAM + '/get_thai3d_data?rowsPerPage=1000&page=0', label: 'Thai 3D' },
  '/api/ttdlive': { url: UPSTREAM + '/get_ttdlive_id', label: '3D live ID' },
  '/api/history3d': { url: (process.env.HISTORY3D_URL || 'http://167.99.75.224:3000') + '/get_history_3d', label: '3D history' },
  '/api/holidays': { url: (process.env.HOLIDAYS_URL || 'http://139.59.103.80:3070') + '/get_holidays', label: 'Holidays' }
};

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  const path = new URL(req.url, 'http://localhost').pathname;
  if (req.method === 'GET' && path === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ status: 'Worker online', service: 'THAI2D', liveConnected: upstream.connected }));
  }
  const route = routes[path];
  if (req.method !== 'GET' || !route) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Not found' }));
  }
  try {
    const response = await fetch(route.url, { signal: AbortSignal.timeout(12000) });
    const body = await response.text();
    res.writeHead(response.status, {
      'Content-Type': response.headers.get('content-type') || 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    res.end(body);
  } catch (error) {
    console.error(route.label + ' request failed:', error.message);
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: route.label + ' upstream unavailable', detail: error.message }));
  }
});

const ioServer = new Server(server, { cors: { origin: '*' } });
const upstream = io(UPSTREAM, {
  transports: ['websocket', 'polling'],
  reconnection: true,
  timeout: 15000
});

upstream.on('connect', () => console.log('Connected to original live server'));
upstream.on('disconnect', reason => console.log('Original server disconnected:', reason));
upstream.on('connect_error', error => console.log('Upstream connection error:', error.message));
upstream.on('live_price', data => {
  latestLivePrice = data;
  ioServer.emit('live_price', data);
  console.log('Live price received and relayed');
});

ioServer.on('connection', client => {
  console.log('Website connected:', client.id);
  client.emit('upstream_status', { connected: upstream.connected });
  if (latestLivePrice) client.emit('live_price', latestLivePrice);
});

server.listen(PORT, '0.0.0.0', () => console.log('THAI2D relay listening on port ' + PORT));
