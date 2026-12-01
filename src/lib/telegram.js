// Telegram: new posts go to a public channel, and the admin gets a private message when a post is hidden by flags.
// Set TELEGRAM_BOT_TOKEN plus TELEGRAM_CHANNEL_ID (e.g. @JiranPuncakAlam) and/or TELEGRAM_ADMIN_CHAT_ID.
// Without them nothing is sent. Messages are plain text (no parse mode), so user text can't inject formatting.

const TYPE_LABEL = {
  flood: '🌊 Banjir', road: '🚧 Jalan', weather: '🌧️ Cuaca', utilities: '⚡ Utiliti', safety: '⚠️ Keselamatan',
  community: '📢 Makluman', event: '📅 Acara', lost_found: '🔎 Hilang / jumpa', help: '🤝 Bantuan jiran', give_away: '🎁 Barang percuma',
};
const LEVEL = { ankle: 'paras buku lali', knee: 'paras lutut', waist: 'paras pinggang', car: 'kereta tenggelam' };

export function channelText(report, origin) {
  const label = TYPE_LABEL[report.type] || '📢 Makluman';
  const level = report.type === 'flood' && LEVEL[report.waterLevel] ? ` · ${LEVEL[report.waterLevel]}` : '';
  const details = String(report.details || '').trim();
  return [
    `${label}: ${report.area}${level}`,
    details.length > 500 ? `${details.slice(0, 500)}…` : details,
    '',
    `${origin}/?r=${report.id}`,
  ].join('\n').replace(/\n{3,}/g, '\n\n');
}

export function flaggedAdminText(report, origin, flags) {
  return [
    `🚩 Post disembunyikan selepas ${flags} laporan masalah`,
    `${TYPE_LABEL[report.type] || report.type}: ${report.area}`,
    '',
    `Semak di ${origin}/admin`,
  ].join('\n');
}

export function makeTelegram(env = process.env, doFetch = fetch) {
  // Trim: values pasted into a dashboard often carry a stray space or newline.
  const token = (env.TELEGRAM_BOT_TOKEN || '').trim();
  const api = (env.TELEGRAM_API || 'https://api.telegram.org').trim().replace(/\/+$/, '');
  const channel = (env.TELEGRAM_CHANNEL_ID || '').trim();
  const admin = (env.TELEGRAM_ADMIN_CHAT_ID || '').trim();
  async function attempt(chatId, text) {
    const res = await doFetch(`${api}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) return true;
    // Telegram explains refusals, e.g. "Bad Request: chat not found". The token is never logged.
    let why = '';
    try { why = (await res.json())?.description || ''; } catch { /* not JSON */ }
    console.warn(`Telegram send failed: HTTP ${res.status} ${why}`.trim());
    return false;
  }
  async function send(chatId, text) {
    if (!token || !chatId) return false;
    for (let tries = 1; ; tries++) {
      try {
        return await attempt(chatId, text);
      } catch (err) {
        // Network-level failure: say why (DNS, timeout, connection refused), then retry once.
        const cause = err.cause?.code || err.cause?.message || err.name;
        const line = `Telegram send failed: ${err.message}${cause ? ` (${cause})` : ''}${tries === 1 ? ', retrying' : ''}`;
        console.warn(line.split(token).join('<token>')); // a bad URL error would otherwise print the token

        if (tries >= 2) return false;
        await new Promise(r => setTimeout(r, 1500));
      }
    }
  }
  return {
    channelEnabled: !!(token && channel),
    adminEnabled: !!(token && admin),
    toChannel: text => send(channel, text),
    toAdmin: text => send(admin, text),
  };
}
