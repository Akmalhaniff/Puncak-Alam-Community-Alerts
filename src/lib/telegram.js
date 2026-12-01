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
  const token = env.TELEGRAM_BOT_TOKEN;
  const api = (env.TELEGRAM_API || 'https://api.telegram.org').replace(/\/+$/, '');
  const channel = env.TELEGRAM_CHANNEL_ID || '';
  const admin = env.TELEGRAM_ADMIN_CHAT_ID || '';
  async function send(chatId, text) {
    if (!token || !chatId) return false;
    try {
      const res = await doFetch(`${api}/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) console.warn('Telegram send failed: HTTP', res.status);
      return res.ok;
    } catch (err) {
      console.warn('Telegram send failed:', err.message);
      return false;
    }
  }
  return {
    channelEnabled: !!(token && channel),
    adminEnabled: !!(token && admin),
    toChannel: text => send(channel, text),
    toAdmin: text => send(admin, text),
  };
}
