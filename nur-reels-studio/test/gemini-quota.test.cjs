const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDuration, readQuotaDetails, quotaMessage } = require('../src/gemini-quota.cjs');
const { requestGeminiCaptions } = require('../src/gemini-captions.cjs');

test('429 gövdesinden retryDelay ve kota metriği okunur; model ve tahmini bekleme açıklanır', () => {
  assert.equal(parseDuration('1m 12s'), 72);
  const details = readQuotaDetails({ error: { details: [
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '60s' },
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaMetric: 'generativelanguage.googleapis.com/requests_per_minute' }] },
  ] } });
  assert.equal(details.retryDelaySeconds, 60);
  assert.equal(details.daily, false);
  assert.match(quotaMessage({ model: 'gemini-flash', details }), /gemini-flash modelinde .*requests_per_minute.*1 dk 0 sn/);
});

test('günlük kota açıklaması yarın/alternatif model yönlendirmesi verir ve anahtar parçalarını sızdırmaz', () => {
  const key = 'AIzaSySecretKeyPart0000000000000000';
  const details = readQuotaDetails({ error: { details: [{ quotaMetric: 'requestsPerDay', message: key }] } });
  const message = quotaMessage({ model: 'gemini-flash', details, apiKey: key });
  assert.equal(details.daily, true);
  assert.match(message, /Günlük kota doldu/);
  assert.match(message, /yarın tekrar dene veya başka model\/anahtar kullan/i);
  assert.equal(message.includes(key), false);
  assert.equal(message.includes(key.slice(0, 8)), false);
  assert.equal(message.includes(key.slice(-6)), false);
});

test('sahte 429 dakika kotası retryDelay kadar geri sayıp otomatik dener ve başarıyla döner', async () => {
  let attempts = 0; const waits = []; const progress = [];
  const fetchImpl = async () => {
    attempts++;
    if (attempts === 1) return { status: 429, ok: false, headers: { get: () => '' }, json: async () => ({ error: { details: [{ retryDelay: '2s' }, { quotaMetric: 'requests_per_minute' }] } }) };
    return { status: 200, ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ instagram: 'A', tiktok: 'B', youtube: 'C' }) }] } }] }) };
  };
  const result = await requestGeminiCaptions({ item: { tur: 'örnek', metin_tr: 'CSV satırı', kaynak: 'CSV kaynağı' }, model: 'gemini-test', apiKey: 'AIzaDoNotShowThisKey', fetchImpl, wait: async ms => waits.push(ms), onProgress: message => progress.push(message) });
  assert.deepEqual(result, { instagram: 'A', tiktok: 'B', youtube: 'C' });
  assert.equal(attempts, 2);
  assert.deepEqual(waits, [1000, 1000]);
  assert.match(progress[0], /2 sn kaldı/);
  assert.ok(progress.every(message => !message.includes('AIzaDoNotShowThisKey')));
});

test('sahte günlük kota 429 yeniden denemeden anlaşılır hata verir, sır saklanmaz', async () => {
  let attempts = 0; const apiKey = 'AIzaNeverExposeSecretPart000000';
  await assert.rejects(requestGeminiCaptions({ item: { tur: 'test', metin_tr: 'CSV', kaynak: 'CSV' }, model: 'gemini-test', apiKey, fetchImpl: async () => {
    attempts++; return { status: 429, ok: false, headers: { get: () => '' }, json: async () => ({ error: { details: [{ quotaMetric: 'requests_per_day', retryDelay: '24h' }], message: apiKey } }) };
  } }), error => {
    assert.match(error.message, /Günlük kota doldu/);
    assert.equal(error.message.includes(apiKey), false);
    assert.equal(error.message.includes(apiKey.slice(0, 8)), false);
    return true;
  });
  assert.equal(attempts, 1);
});
