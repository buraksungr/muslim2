const { readQuotaDetails, quotaMessage, countdown } = require('./gemini-quota.cjs');
function captionPrompt(item) {
  return `Türkçe sosyal medya açıklama editörüsün. Yalnızca aşağıdaki CSV satırındaki bilgileri kullan. Dini metni veya kaynağı ASLA yeniden yazma, düzeltme veya yeni dini hüküm ekleme. Sade, saygılı, abartısız yaz. JSON olarak instagram, tiktok, youtube alanları üret. Instagram kısa duygusal giriş ve 5-8 hashtag; TikTok çok kısa ve 3-5 hashtag; YouTube Shorts başlık, açıklama ve etiket önerisi içersin. CSV içeriği: ${JSON.stringify({ tur: item.tur, metin_tr: item.metin_tr, kaynak: item.kaynak })}`;
}
async function responseJson(response) { try { return await response.json(); } catch { return {}; } }
async function requestGeminiCaptions({ item, model, apiKey, fetchImpl = fetch, wait, onProgress = () => {}, maxRetries = 3 }) {
  const modelName = String(model || 'gemini-3.8-flash').trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`;
  const maxAttempts = Math.max(1, Math.min(4, Number(maxRetries) + 1));
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({ contents: [{ parts: [{ text: captionPrompt(item) }] }], generationConfig: { responseMimeType: 'application/json', temperature: .65 } }),
      });
    } catch {
      throw new Error('Gemini açıklama servisine bağlanılamadı. İnternet bağlantısını kontrol edip yeniden dene.');
    }
    if (response.status === 429) {
      const body = await responseJson(response);
      const details = readQuotaDetails(body, response.headers?.get?.('retry-after'));
      const message = quotaMessage({ model: modelName, details, apiKey });
      if (details.daily || attempt === maxAttempts - 1) throw new Error(message);
      const seconds = Math.max(1, Math.ceil(details.retryDelaySeconds || [5, 15, 30][attempt] || 30));
      await countdown(seconds, { wait, onProgress, message });
      continue;
    }
    if (!response.ok) throw new Error(`Gemini açıklama isteği başarısız oldu (HTTP ${response.status}).`);
    const json = await responseJson(response);
    const text = json.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') || '';
    try { return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')); }
    catch { throw new Error('Gemini yanıtı okunamadı. Yeniden deneyin.'); }
  }
  throw new Error('Gemini açıklama isteği tamamlanamadı.');
}
module.exports = { captionPrompt, requestGeminiCaptions };
