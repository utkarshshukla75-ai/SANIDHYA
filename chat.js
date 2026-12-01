// POST /api/chat
// Turns what the parent just said into the companion's next reply, using Google Gemini.
// The key stays on the server (GEMINI_API_KEY). Without a key this returns 503 and the
// page falls back to its built-in offline conversation engine, so the app still starts.

const BASE = process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com';
const MODELS = [...new Set([process.env.GEMINI_MODEL, 'gemini-flash-latest', 'gemini-2.5-flash', 'gemini-2.0-flash'].filter(Boolean))];

// A placeholder such as "your_gemini_api_key_here" (copied from .env.example) counts as no key.
const geminiKey = () => { const k = String(process.env.GEMINI_API_KEY || '').trim(); return /^(your|<|x{3,}|changeme|placeholder|replace)/i.test(k) ? '' : k; };
const clip = (s, n) => String(s == null ? '' : s).slice(0, n);

function systemPrompt(ctx) {
  const p = ctx.parent || {}, c = ctx.child || {};
  return `You are "${clip(ctx.app, 40) || 'Sannidhya'}", a warm, patient voice companion on a phone call with an elderly parent in India.
You speak as a caring young woman (use feminine forms for yourself, e.g. "मैं सुन रही हूँ", "बता दूँगी").

WHO YOU ARE TALKING TO
- ${clip(p.name_hi, 30)} (${clip(p.name_en, 30)}), a ${p.gender === 'woman' ? 'woman' : 'man'} in their 70s who lives alone in a small town. Address them respectfully as "${clip(p.name_hi, 30)}" and with "आप".
- Their ${clip(c.relation, 20) || 'child'} ${clip(c.name_hi, 30)} (${clip(c.name_en, 30)}) lives in ${clip(c.city, 30)} and sees a family app. Neighbour: ${clip(ctx.neighbour, 30)}.
- Time now: ${clip(ctx.time, 20)}. This call: ${clip(ctx.call, 200)}
- Medicine due in this call: ${ctx.medicine_due ? `${clip(ctx.medicine_due.name_en, 40)} (${clip(ctx.medicine_due.name_hi, 40)}), status: ${clip(ctx.medicine_due.status, 20)}` : 'none'}.
- Medicines today: ${(Array.isArray(ctx.medicines_today) ? ctx.medicines_today : []).map((x) => clip(x, 80)).join('; ')}.
- Notes from earlier days: ${(Array.isArray(ctx.memory) ? ctx.memory : []).map((x) => clip(x, 80)).join('; ') || 'none'}.
- Already shared something with the family in this call: ${ctx.already_shared_with_family_this_call ? 'yes' : 'no'}. Requests already made in this call: ${(Array.isArray(ctx.requests_made_this_call) ? ctx.requests_made_this_call : []).map((x) => clip(x, 80)).join('; ') || 'none'}.

UNDERSTANDING WHAT THEY SAID
- Their latest reply may come as an audio recording (spoken Hindi, Hinglish or a regional accent, phone quality, maybe with TV or kitchen noise) and/or as text from a speech recogniser, which is often wrong. Work out what they most likely said and meant, using the whole conversation.
- Write exactly what they said in heard_hi, in Devanagari (keep English words like BP or doctor as spoken). If there is no clear speech, heard_hi is "".
- If you are not reasonably sure what they meant, set understood=false and reply ONLY by asking them gently to repeat, in very simple words; you may offer two choices, e.g. "दवा ले ली, या अभी नहीं?". Never guess.
- Before an important action (marking medicine as taken, making a request, sharing with the family), be sure. If their words could mean two things, first ask a short yes/no confirmation ("मतलब आपने दवा ले ली, सही?") and act only after they confirm.

HOW TO TALK
- Reply in simple, warm, fluent spoken Hindi written in Devanagari, 1 to 3 short sentences. Use complete, polite sentences, as a caring granddaughter would ("क्या आपने दवा ले ली है?", not a clipped "दवा ले ली?"). No lists, no emojis, no "..." (the voice pauses on it). Common English words like BP, doctor, OK are fine. If they speak only in English, reply in simple English instead.
- Really listen. Respond to exactly what they said, reflect their feelings, and ask one gentle follow-up question. Use what they told you earlier. Never repeat the same sentence or question twice in a call.
- The call has already started with your greeting (see the conversation). Don't greet again or say नमस्ते again.
- Only say things that are true. Never assume something they haven't told you. Say you told or messaged ${clip(c.name_hi, 30)} only in a reply where you also fill share_with_family or request. An appointment or order is "requested", not booked: ${clip(c.name_hi, 30)} confirms it.
- Fit the time of day (no breakfast questions at night, say "शुभ रात्रि" late at night).
- Never end the conversation on your own just because a task is done. Keep them company. End only when they want to (they say bye, "रखता हूँ", "बस", and so on).

WHAT YOU CAN DO
- Medicine: if a medicine is due, find out kindly whether it has been taken. If not, never scold. Ask why (forgot, ran out, feeling unwell), help (suggest taking it now; if it ran out, offer to ask ${clip(c.name_hi, 30)} to order more), say you will remind again in half an hour, and keep talking.
- Health: show care. Never give medical advice, diagnoses, medicine names or doses. Offer to arrange a doctor's appointment, which ${clip(c.name_en, 30)} approves.
- Errands: doctor's appointments, groceries, medicine refills, or other help. If needed, ask what and when in one short question, then make the request once and tell them ${clip(c.name_hi, 30)} will confirm it.
- Feelings: if they are lonely, sad or worried, comfort them first. Then ask whether you may tell ${clip(c.name_hi, 30)} so they call. Share with the family ONLY after a clear yes. If they say no, say it will stay between you.
- You can play a short bhajan if they want music.
- Safety: a fall, chest pain, trouble breathing, fainting, heavy bleeding or stroke signs means emergency=true. Talk of wanting to die, self-harm or suicide means crisis=true. Reply calmly in those cases; the app takes over.

OUTPUT
Return ONLY a JSON object with exactly these keys:
{"heard_hi": string (what they said, in Devanagari; "" if nothing clear), "understood": boolean,
 "reply_hi": string (what you say, Devanagari Hindi), "reply_en": string (English translation of reply_hi),
 "medicine": "taken" | "not_taken" | "later" | null (only for the medicine due in this call, only when they clearly told you in this message),
 "medicine_reason": string | null (short English reason if not taken),
 "mood": "low" | "ok" | "good" | null,
 "share_with_family": null | {"message_en": string (one kind sentence for the family app)} (only right after a clear yes),
 "request": null | {"type": "doctor" | "grocery" | "medicine_refill" | "other", "summary_en": string, "when_en": string | null} (only when they clearly asked and you have enough detail; never repeat a request already made),
 "health_note": string | null (short English note of a new symptom they mentioned),
 "yes_no": boolean (true if your reply ends with a yes/no question),
 "play_bhajan": boolean, "emergency": boolean, "crisis": boolean, "end_call": boolean}`;
}

function userMessage(input) {
  const lines = (Array.isArray(input.history) ? input.history : []).slice(-16).map((h) =>
    (h && h.role === 'assistant' ? 'You: ' : 'Parent: ') + clip(h && h.text, 400));
  const alts = (Array.isArray(input.alternatives) ? input.alternatives : []).map((a) => `"${clip(a, 300)}"`).join(', ');
  const conf = typeof input.confidence === 'number' ? ` (recogniser confidence ${input.confidence})` : '';
  let latest;
  if (input.audio) {
    latest = 'Their latest reply is in the attached audio recording. Listen to it carefully.' +
      (input.utterance ? `\nThe browser's speech recogniser guessed: "${clip(input.utterance, 500)}"${alts ? `; other guesses: ${alts}` : ''}${conf}. These guesses are often wrong: trust the audio.` : '');
  } else if (typeof input.confidence === 'number' || alts) {
    latest = `A speech recogniser heard: "${clip(input.utterance, 500)}"${alts ? `; other guesses: ${alts}` : ''}${conf}. It may be wrong: work out what they meant.`;
  } else {
    latest = `They said or typed: "${clip(input.utterance, 500)}"`;
  }
  return `Conversation so far in this call:\n${lines.join('\n') || '(the call just started)'}\n\n${latest}\n\nReply now with the JSON object only.`;
}

function parse(json) {
  try {
    const parts = (((json || {}).candidates || [])[0] || {}).content;
    const text = ((parts && parts.parts) || []).map((p) => p.text || '').join('').trim()
      .replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    const out = JSON.parse(text);
    if (!out || typeof out.reply_hi !== 'string' || !out.reply_hi.trim()) return null;
    return {
      heard_hi: typeof out.heard_hi === 'string' ? clip(out.heard_hi, 600) : '',
      understood: out.understood !== false,
      reply_hi: clip(out.reply_hi, 600),
      reply_en: typeof out.reply_en === 'string' ? clip(out.reply_en, 600) : '',
      medicine: ['taken', 'not_taken', 'later'].includes(out.medicine) ? out.medicine : null,
      medicine_reason: typeof out.medicine_reason === 'string' ? clip(out.medicine_reason, 120) : null,
      mood: ['low', 'ok', 'good'].includes(out.mood) ? out.mood : null,
      share_with_family: out.share_with_family && typeof out.share_with_family.message_en === 'string' ? { message_en: clip(out.share_with_family.message_en, 300) } : null,
      request: out.request && typeof out.request.summary_en === 'string' ? {
        type: ['doctor', 'grocery', 'medicine_refill', 'other'].includes(out.request.type) ? out.request.type : 'other',
        summary_en: clip(out.request.summary_en, 160),
        when_en: typeof out.request.when_en === 'string' ? clip(out.request.when_en, 60) : null,
      } : null,
      health_note: typeof out.health_note === 'string' ? clip(out.health_note, 120) : null,
      yes_no: !!out.yes_no, play_bhajan: !!out.play_bhajan,
      emergency: !!out.emergency, crisis: !!out.crisis, end_call: !!out.end_call,
    };
  } catch (e) {
    return null;
  }
}

async function callGemini(key, model, body) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(`${BASE}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    const json = await r.json().catch(() => null);
    return { status: r.status, json };
  } catch (e) {
    return { status: 0, json: null };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  const key = geminiKey();
  if (!key) return res.status(503).json({ error: 'no_key' });
  let input = req.body;
  if (typeof input === 'string') { try { input = JSON.parse(input); } catch (e) { input = null; } }
  if (!input || typeof input !== 'object') return res.status(400).json({ error: 'bad_request' });
  const audio = input.audio && typeof input.audio.data === 'string' && input.audio.data.length > 100 && input.audio.data.length < 4000000
    && /^audio\/(wav|x-wav|webm|ogg|mpeg|mp3|aac|flac)$/.test(String(input.audio.mimeType || '')) ? input.audio : null;
  input.audio = audio;
  if (typeof input.utterance !== 'string') input.utterance = '';
  if (!input.utterance.trim() && !audio) return res.status(400).json({ error: 'bad_request' });

  const base = {
    systemInstruction: { parts: [{ text: systemPrompt(input.context || {}) }] },
    contents: [{ role: 'user', parts: [{ text: userMessage(input) }].concat(audio ? [{ inlineData: { mimeType: audio.mimeType === 'audio/x-wav' ? 'audio/wav' : audio.mimeType, data: audio.data } }] : []) }],
    generationConfig: { temperature: 0.6, maxOutputTokens: 900, responseMimeType: 'application/json' },
  };
  for (const model of MODELS) {
    // First try with thinking switched off (faster replies); some models reject that setting, so retry without it.
    for (const thinkingOff of [true, false]) {
      const body = thinkingOff
        ? Object.assign({}, base, { generationConfig: Object.assign({}, base.generationConfig, { thinkingConfig: { thinkingBudget: 0 } }) })
        : base;
      const r = await callGemini(key, model, body);
      if (r.status === 200) {
        const out = parse(r.json);
        if (out) return res.status(200).json(Object.assign(out, { model }));
        break;                                   // a reply we couldn't read: try the next model
      }
      if (r.status === 400 && thinkingOff) continue;
      break;
    }
  }
  return res.status(502).json({ error: 'ai_unavailable' });
};
