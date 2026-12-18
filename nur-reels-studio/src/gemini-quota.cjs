function parseDuration(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return 0;
  if (/^\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
  const compact = /^(\d+(?:\.\d+)?)(ms|s|m|h)$/.exec(raw);
  if (compact) return Number(compact[1]) * ({ ms: .001, s: 1, m: 60, h: 3600 }[compact[2]]);
  const parts = [...raw.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h)/g)];
  return parts.reduce((sum, part) => sum + Number(part[1]) * ({ ms: .001, s: 1, m: 60, h: 3600 }[part[2]]), 0);
}
function walk(value, visit) {
  if (!value || typeof value !== 'object') return;
  visit(value);
  if (Array.isArray(value)) value.forEach(item => walk(item, visit));
  else Object.values(value).forEach(item => walk(item, visit));
}
function readQuotaDetails(body = {}, retryAfterHeader = '') {
  const metrics = new Map(); let retryDelaySeconds = parseDuration(retryAfterHeader);
  walk(body, node => {
    for (const [key, value] of Object.entries(node)) {
      if (/quotaMetric|quotaId|metricName|quotaName|limitName/i.test(key) && typeof value === 'string') metrics.set(value, key);
      if (/retryDelay/i.test(key) && typeof value === 'string') retryDelaySeconds = Math.max(retryDelaySeconds, parseDuration(value));
    }
  });
  const ordered = [...metrics].sort((a, b) => (/quotaMetric/i.test(a[1]) ? 0 : /metric/i.test(a[1]) ? 1 : 2) - (/quotaMetric/i.test(b[1]) ? 0 : /metric/i.test(b[1]) ? 1 : 2));
  const metric = ordered[0]?.[0] || '';
  const classification = [...metrics.keys()].join(' ').toLowerCase();
  const daily = /(per[_ .-]?day|daily|requests[_ .-]?per[_ .-]?day|perday|day[_ .-]?quota|daily[_ .-]?limit)/i.test(classification);
  return { metric, daily, retryDelaySeconds };
}
function sanitizeLabel(value, apiKey = '') {
  let label = String(value || '').trim().replace(/[\r\n\t]/g, ' ').slice(0, 100);
  if (apiKey) {
    for (const fragment of [apiKey, apiKey.slice(0, 8), apiKey.slice(-6)]) if (fragment.length >= 4) label = label.split(fragment).join('[gizli]');
  }
  return label || 'belirtilen';
}
function quotaMessage({ model, details, apiKey = '' }) {
  const safeModel = sanitizeLabel(model, apiKey);
  const safeMetric = sanitizeLabel(details.metric, apiKey);
  if (details.daily) return `Günlük kota doldu; ${safeModel} modelinde ${safeMetric} sınırı aşıldı. Yarın tekrar dene veya başka model/anahtar kullan.`;
  const wait = Math.max(1, Math.ceil(details.retryDelaySeconds || 15));
  const minutes = Math.floor(wait / 60); const seconds = wait % 60;
  const estimate = minutes ? `${minutes} dk ${seconds} sn` : `${seconds} sn`;
  return `${safeModel} modelinde ${safeMetric} isteği/dakika sınırı aşıldı. Tahmini bekleme: ${estimate}; otomatik yeniden denenecek.`;
}
async function countdown(waitSeconds, { wait = ms => new Promise(resolve => setTimeout(resolve, ms)), onProgress = () => {}, message = '' } = {}) {
  let remaining = Math.max(0, Math.ceil(Number(waitSeconds) || 0));
  while (remaining > 0) {
    onProgress(`${message} Yeniden denemeye ${remaining} sn kaldı.`);
    const span = Math.min(1000, remaining * 1000);
    await wait(span);
    remaining -= span / 1000;
  }
}
module.exports = { parseDuration, readQuotaDetails, sanitizeLabel, quotaMessage, countdown };
