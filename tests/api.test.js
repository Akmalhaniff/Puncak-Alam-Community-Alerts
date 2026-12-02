// API tests: the real server against an in-memory Postgres. No network or accounts needed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as webpush from 'web-push';
import http from 'node:http';
import { startApp, spawnServer } from './helpers.js';

const vapid = webpush.generateVAPIDKeys();
let app;

// A stand-in for Telegram and data.gov.my, so the tests need no network or accounts.
const telegramSent = [];
const metFeed = [
  { warning_issue: { issued: '2026-12-01T15:00:00', title_bm: 'Amaran Ribut Petir', title_en: 'Thunderstorms Warning' }, valid_from: '2026-12-01T15:00:00', valid_to: '2099-12-01T20:00:00', heading_en: 'THUNDERSTORMS WARNING', text_bm: 'Ribut petir dijangka di negeri Selangor (Petaling, Kuala Selangor dan Klang).', text_en: 'Thunderstorms are expected over Selangor (Petaling, Kuala Selangor and Klang).' },
  { warning_issue: { issued: '2026-12-01T16:30:00', title_bm: 'Amaran Angin Kencang dan Laut Bergelora', title_en: 'Strong Winds and Rough Seas Warning' }, valid_from: '2026-12-01T00:00:00', valid_to: '2099-12-03T23:59:59', heading_en: 'STRONG WINDS AND ROUGH SEAS', text_bm: 'Perairan Selangor', text_en: 'Waters of Selangor' },
];
const fakeUpstream = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (req.url.startsWith('/met')) return res.end(JSON.stringify(metFeed));
    if (req.url.startsWith('/river/')) {
      const id = Number(req.url.slice('/river/'.length));
      if (id === 1173) { res.statusCode = 500; return res.end('{}'); } // one gauge down
      const nowMyt = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 19);
      return res.end(JSON.stringify({ waterLevel1: id === 160 ? 7.1 : 3.8, wL1SPNormal: 3.7, wL1SPAlert: 4.7, wL1SPWarning: 7, wL1SPDanger: 7.5, lastUpdate: nowMyt }));
    }
    telegramSent.push({ url: req.url, ...JSON.parse(body || '{}') });
    res.end('{"ok":true}');
  });
});

before(async () => {
  await new Promise(r => fakeUpstream.listen(0, '127.0.0.1', r));
  const upstream = `http://127.0.0.1:${fakeUpstream.address().port}`;
  app = await startApp({
    VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey,
    TELEGRAM_API: upstream, TELEGRAM_BOT_TOKEN: 'test-token', TELEGRAM_CHANNEL_ID: '@test_channel',
    MET_API_URL: `${upstream}/met`,
    RIVER_API_URL: `${upstream}/river/`,
  });
});
after(async () => { await app?.stop(); fakeUpstream.close(); });

const flood = (extra = {}) => ({ type: 'flood', status: 'danger', area: 'TEST Depan Proton', details: 'Air naik', lat: 3.2409, lng: 101.4414, ...extra });
const tinyJpeg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x0c, ...Buffer.from('Exif\0\0GPS!'), 0xff, 0xda, 0x00, 0x04, 1, 2, 3, 0xff, 0xd9]).toString('base64');
let ipCounter = 1;
const freshIp = () => `10.1.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

test('serves only the public files, never the code', async () => {
  for (const p of ['/', '/admin', '/manifest.webmanifest', '/sw.js', '/icons/icon-192.png', '/icons/og-image.png']) {
    assert.equal((await app.api('GET', p)).status, 200, p);
  }
  for (const p of ['/server.js', '/package.json', '/src/db/schema.ts', '/.env.local']) {
    const r = await app.api('GET', p);
    assert.ok(typeof r.data === 'string' && r.data.includes('<!doctype html>'), `${p} should fall back to the page`);
    assert.ok(!r.data.includes('import express'), `${p} must not leak code`);
  }
});

test('home page has link-preview tags', async () => {
  const { data } = await app.api('GET', '/');
  assert.match(data, /<meta property="og:title" content="Jiran Puncak Alam" \/>/);
  assert.match(data, /og-image\.png/);
  assert.ok(!data.includes('<!--OG-->'));
});

test('donate button is rendered by the server when the QR image exists', async () => {
  const { data } = await app.api('GET', '/');
  assert.match(data, /<button type="button" class="donate-btn" id="donateBtn" data-t="donate_btn">/);
  assert.ok(!data.includes('<!--DONATE-->'));
  assert.equal((await fetch(app.base + '/icons/duitnow-qr.jpg')).headers.get('content-type'), 'image/jpeg');
});

test('starting hotspots are added once', async () => {
  const { status, data } = await app.api('GET', '/api/hotspots');
  assert.equal(status, 200);
  assert.ok(data.length >= 17);
  assert.ok(data.some(h => h.name.ms === 'Depan Zombie Seafood'));
});

test('creates a report with water level and a photo (EXIF removed)', async () => {
  const ip = freshIp();
  const { status, data } = await app.api('POST', '/api/reports', { ip, body: flood({ waterLevel: 'knee', photo: { thumb: tinyJpeg, full: tinyJpeg } }) });
  assert.equal(status, 201);
  assert.equal(data.waterLevel, 'knee');
  assert.equal(data.hasPhoto, true);
  const photo = await fetch(`${app.base}/api/reports/${data.id}/photo?size=full`);
  assert.equal(photo.status, 200);
  const bytes = Buffer.from(await photo.arrayBuffer());
  assert.ok(!bytes.includes(Buffer.from('GPS!')), 'GPS data must be stripped');
});

test('rejects bad reports with clear messages', async () => {
  const ip = freshIp();
  assert.equal((await app.api('POST', '/api/reports', { ip, body: flood({ waterLevel: 'ocean' }) })).data.error, 'Invalid water level.');
  assert.equal((await app.api('POST', '/api/reports', { ip, body: flood({ lat: 1, lng: 1 }) })).data.error, 'Map point must be in the Puncak Alam area.');
  assert.equal((await app.api('POST', '/api/reports', { ip, body: flood({ photo: { thumb: 'data:image/png;base64,AA', full: tinyJpeg } }) })).status, 400);
});

test('limits each connection to 5 posts per 10 minutes', async () => {
  const ip = freshIp();
  for (let i = 0; i < 5; i++) assert.equal((await app.api('POST', '/api/reports', { ip, body: flood() })).status, 201);
  assert.equal((await app.api('POST', '/api/reports', { ip, body: flood() })).status, 429);
});

test('"I see it too" counts one vote per person', async () => {
  const { data: r } = await app.api('POST', '/api/reports', { ip: freshIp(), body: flood() });
  const a = freshIp(), b = freshIp();
  assert.equal((await app.api('POST', `/api/reports/${r.id}/confirm`, { ip: a })).data.confirmCount, 1);
  assert.equal((await app.api('POST', `/api/reports/${r.id}/confirm`, { ip: a })).data.confirmCount, 1);
  assert.equal((await app.api('POST', `/api/reports/${r.id}/confirm`, { ip: b })).data.confirmCount, 2);
});

test('"Dah surut" needs 3 different people before a flood is marked clear', async () => {
  const { data: r } = await app.api('POST', '/api/reports', { ip: freshIp(), body: flood({ area: 'TEST surut spot' }) });
  const vote = ip => app.api('POST', `/api/reports/${r.id}/clear`, { ip, body: {} });
  const a = freshIp(), b = freshIp(), c = freshIp();
  let res = await vote(a);
  assert.deepEqual([res.status, res.data.cleared, res.data.votes, res.data.needed], [200, false, 1, 3]);
  res = await vote(a); // same person again: still 1
  assert.equal(res.data.votes, 1);
  res = await vote(b);
  assert.deepEqual([res.data.cleared, res.data.votes], [false, 2]);
  const listed = (await app.api('GET', '/api/reports')).data.find(x => x.id === r.id);
  assert.equal(listed.clearVotes, 2, 'vote count is shown on the report');
  res = await vote(c);
  assert.equal(res.status, 201);
  assert.equal(res.data.cleared, true);
  assert.equal(res.data.report.status, 'clear');
  assert.equal(res.data.report.area, 'TEST surut spot');
  assert.equal(res.data.report.lat, r.lat);
  const after = (await app.api('GET', '/api/reports')).data;
  assert.ok(after.some(x => x.id === res.data.report.id && x.status === 'clear'));
  assert.equal(after.find(x => x.id === r.id).clearVotes, 0, 'votes are used up once cleared');
});

test('flagging needs a Google sign-in; 3 signed-in accounts hide a report and its photo', async () => {
  const { data: r } = await app.api('POST', '/api/reports', { ip: freshIp(), body: flood({ area: 'TEST flag me', photo: { thumb: tinyJpeg, full: tinyJpeg } }) });
  const visible = async () => (await app.api('GET', '/api/reports')).data.some(x => x.id === r.id);
  const touch = () => app.api('POST', `/api/reports/${r.id}/confirm`, { ip: freshIp() }); // any write refreshes the cache

  // Not signed in (or a fake token): refused.
  assert.equal((await app.api('POST', `/api/reports/${r.id}/flag`, { ip: freshIp() })).status, 401);
  assert.equal((await app.api('POST', `/api/reports/${r.id}/flag`, { ip: freshIp(), headers: { authorization: 'Bearer fake' } })).status, 401);

  // Old anonymous flags (from before sign-in was required) don't count.
  for (let i = 0; i < 5; i++) await app.sql("insert into report_flags(report_id, voter_key) values($1, $2)", [r.id, `ip:old${i}`]);
  await touch();
  assert.ok(await visible(), 'anonymous flags must be ignored');

  // Signed-in flags are stored as 'u:<google uid>' (real Google sign-ins can't be made in tests, so add them directly).
  await app.sql("insert into report_flags(report_id, voter_key) values($1, 'u:alice'), ($1, 'u:bob')", [r.id]);
  await touch();
  assert.ok(await visible(), 'two accounts are not enough');
  await app.sql("insert into report_flags(report_id, voter_key) values($1, 'u:carol')", [r.id]);
  await touch();
  assert.ok(!(await visible()), 'hidden after 3 signed-in accounts flag it');
  assert.equal((await fetch(`${app.base}/api/reports/${r.id}/photo`)).status, 404);

  // The admin "keeps" it: flags cleared and it never auto-hides again.
  await app.sql('update reports set reviewed = true where id = $1', [r.id]);
  await app.sql('delete from report_flags where report_id = $1', [r.id]);
  await touch();
  assert.ok(await visible());
});

test('a shared report link has its own preview', async () => {
  const { data: r } = await app.api('POST', '/api/reports', { ip: freshIp(), body: flood({ area: 'TEST preview spot', waterLevel: 'waist' }) });
  const { data } = await app.api('GET', `/?r=${r.id}`);
  assert.match(data, /og:title" content="Banjir · [^"]+: TEST preview spot · paras pinggang"/);
  assert.match(data, new RegExp(`og:url" content="http://127.0.0.1:\\d+/\\?r=${r.id}"`));
});

test('link previews use the public address, never an internal one', async () => {
  // Behind a proxy that forwards the public host.
  const fwd = await app.api('GET', '/', { headers: { 'x-forwarded-host': 'banjir.example', 'x-forwarded-proto': 'https' } });
  assert.match(fwd.data, /og:image" content="https:\/\/banjir\.example\/icons\/og-image\.png"/);
  // Behind a proxy that hides it (like AI Studio): falls back to PUBLIC_URL.
  const hidden = await spawnServer(app.dbUrl, { PUBLIC_URL: 'https://public.example/' });
  try {
    const html = await (await fetch(hidden.base + '/')).text();
    assert.match(html, /og:image" content="https:\/\/public\.example\/icons\/og-image\.png"/);
    assert.ok(!html.includes('127.0.0.1'));
  } finally {
    hidden.stop();
  }
});

test('report list is cached for 30 seconds and refreshed after changes', async () => {
  const before = (await app.api('GET', '/api/reports')).data.length;
  await app.sql("insert into reports(type,status,area,details,who) values('flood','danger','TEST direct','x','x')");
  assert.equal((await app.api('GET', '/api/reports')).data.length, before, 'served from cache');
  await app.api('POST', '/api/reports', { ip: freshIp(), body: flood() }); // a write clears the cache
  assert.equal((await app.api('GET', '/api/reports')).data.length, before + 2);
});

test('admin endpoints need the admin sign-in', async () => {
  for (const [m, p] of [['GET', '/api/admin/health'], ['GET', '/api/admin/reports'], ['GET', '/api/admin/hotspots'], ['POST', '/api/admin/hotspots'], ['POST', '/api/admin/reports/1/keep']]) {
    assert.equal((await app.api(m, p, { body: m === 'POST' ? {} : undefined })).status, 401, `${m} ${p}`);
  }
  assert.equal((await app.api('GET', '/api/admin/health', { headers: { authorization: 'Bearer fake' } })).status, 401);
});

test('flood alert sign-up checks its input', async () => {
  assert.equal((await app.api('GET', '/api/push/key')).data.publicKey, vapid.publicKey);
  const sub = { endpoint: 'https://push.example/abc', keys: { p256dh: 'x'.repeat(20), auth: 'y'.repeat(10) } };
  assert.equal((await app.api('POST', '/api/push/subscribe', { ip: freshIp(), body: { subscription: sub, lat: 3.2, lng: 101.43, radiusKm: 5 } })).status, 201);
  assert.equal((await app.api('POST', '/api/push/subscribe', { ip: freshIp(), body: { subscription: sub, lat: 3.2, lng: 101.43, radiusKm: 7 } })).status, 400);
  assert.equal((await app.api('POST', '/api/push/subscribe', { ip: freshIp(), body: { subscription: { endpoint: 'http://insecure' }, lat: 3.2, lng: 101.43, radiusKm: 5 } })).status, 400);
  assert.equal((await app.api('POST', '/api/push/unsubscribe', { body: { endpoint: sub.endpoint } })).status, 200);
});

test('reports (and their photos) older than 7 days are deleted automatically', async () => {
  const old = await app.sql("insert into reports(type,status,area,details,who,time) values('flood','danger','TEST 8 days','x','x', now() - interval '8 days') returning id");
  await app.sql("insert into report_photos(report_id,mime,thumb,full_image,bytes) values($1,'image/jpeg',$2,$2,2)", [old.rows[0].id, Buffer.from([0xff, 0xd8])]);
  await app.sql("insert into reports(type,status,area,details,who,time) values('flood','danger','TEST 6 days','x','x', now() - interval '6 days')");
  // The clean-up runs when a server starts (and hourly after that): start a second server on the same database.
  const second = await spawnServer(app.dbUrl);
  try {
    const areas = (await app.sql("select area from reports where area like 'TEST % days'")).rows.map(r => r.area);
    assert.deepEqual(areas, ['TEST 6 days']);
    assert.equal((await app.sql('select count(*)::int n from report_photos where report_id = $1', [old.rows[0].id])).rows[0].n, 0);
    assert.match(second.log(), /Auto-clear: deleted 1 report/);
  } finally {
    second.stop();
  }
});

test('a new post is sent to the Telegram channel as plain text with its link', async () => {
  const { data: r } = await app.api('POST', '/api/reports', { ip: freshIp(), body: flood({ area: 'TEST telegram <b>spot</b>', waterLevel: 'knee' }) });
  let msg;
  for (let i = 0; i < 50 && !msg; i++) { msg = telegramSent.find(m => m.text?.includes('TEST telegram')); if (!msg) await new Promise(r => setTimeout(r, 50)); }
  assert.ok(msg, 'channel message sent');
  assert.equal(msg.url, '/bottest-token/sendMessage');
  assert.equal(msg.chat_id, '@test_channel');
  assert.equal(msg.parse_mode, undefined);
  assert.match(msg.text, /^🌊 Banjir: TEST telegram <b>spot<\/b> · paras lutut/);
  assert.ok(msg.text.endsWith(`/?r=${r.id}`));
});

test('MET warnings: only land warnings that cover Puncak Alam reach the page', async () => {
  const { status, data } = await app.api('GET', '/api/met-warnings');
  assert.equal(status, 200);
  assert.equal(data.warnings.length, 1);
  assert.equal(data.warnings[0].title.ms, 'Amaran Ribut Petir');
  assert.match(data.source, /^https:\/\/www\.met\.gov\.my\//);
});

test('river levels: nearby JPS gauges with a status; a failing gauge is left out', async () => {
  const { status, data } = await app.api('GET', '/api/river-levels');
  assert.equal(status, 200);
  assert.deepEqual(data.stations.map(s => [s.id, s.status, s.stale]), [[1160, 'normal', false], [160, 'warning', false]]);
  assert.match(data.source, /^https:\/\/publicinfobanjir\.water\.gov\.my\//);
});

test('the page has the MET banner slot and no analytics tag unless configured', async () => {
  const { data } = await app.api('GET', '/');
  assert.ok(data.includes('id="metAlert"'));
  assert.ok(!data.includes('<!--ANALYTICS-->'));
  assert.ok(!data.includes('cloudflareinsights'));
});
