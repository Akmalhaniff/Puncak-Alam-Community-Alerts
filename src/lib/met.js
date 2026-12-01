// Official MET Malaysia weather warnings (free, from data.gov.my), filtered to the ones that cover Puncak Alam.
// Puncak Alam is in the Kuala Selangor district, so a warning counts when it names Selangor as a whole
// ("Selangor" with no district list) or lists Kuala Selangor among Selangor's districts.

export const MET_API = 'https://api.data.gov.my/weather/warning/?limit=50';
export const MET_PAGE = 'https://www.met.gov.my/en/forecast/warning/';

// MET times have no time zone; they are Malaysian time (UTC+8).
const myt = s => (s ? new Date(`${s}+08:00`) : null);

// Warnings about the sea or tropical cyclones, or the "no advisory" placeholder, are not about Puncak Alam's streets.
const NOT_LAND = /laut|seas|siklon|cyclone|tiada nasihat|no advisory/i;

export function coversPuncakAlam(text) {
  const s = String(text || '');
  for (const m of s.matchAll(/Selangor\b(\s*\(([^)]*)\))?/gi)) {
    if (!m[1]) return true;                        // whole state
    if (/Kuala Selangor/i.test(m[2])) return true; // district list includes Kuala Selangor
  }
  return false;
}

// list: the API's JSON array. Returns current warnings that cover Puncak Alam, newest first.
export function relevantWarnings(list, now = new Date()) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const w of list) {
    const issue = w?.warning_issue || {};
    const titleMs = String(issue.title_bm || '').trim(), titleEn = String(issue.title_en || '').trim();
    if (!titleMs && !titleEn) continue;
    if (NOT_LAND.test(`${titleMs} ${titleEn} ${w.heading_en || ''}`)) continue;
    const to = myt(w.valid_to), from = myt(w.valid_from);
    if (!to || Number.isNaN(to.getTime()) || to <= now) continue;
    if (!coversPuncakAlam(w.text_bm) && !coversPuncakAlam(w.text_en)) continue;
    out.push({
      title: { ms: titleMs || titleEn, en: titleEn || titleMs },
      text: { ms: String(w.text_bm || '').slice(0, 600), en: String(w.text_en || '').slice(0, 600) },
      from: from && !Number.isNaN(from.getTime()) ? from.toISOString() : null,
      to: to.toISOString(),
      issued: myt(issue.issued)?.toISOString() ?? null,
    });
  }
  return out.sort((a, b) => String(b.issued).localeCompare(String(a.issued)));
}
