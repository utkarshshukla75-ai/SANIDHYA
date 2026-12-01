// Checks the conversation logic of index.html without a browser.
// Run: node engine.test.js
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const html = fs.readFileSync(process.argv[2] || path.join(__dirname, 'index.html'), 'utf8');
const m = html.match(/<script id="engine">([\s\S]*?)<\/script>/);
if (!m) throw new Error('engine script not found');
const ctx = vm.createContext({ console, Promise, setTimeout, Date, Math, String, Number, Object, Array, JSON });
vm.runInContext(m[1] + '\n;this.__x = { CONFIG, norm, kw, has, freshState, createEngine, fmtTime, scaleValue, itemsFrom, whenFrom, reasonFrom };', ctx);
const X = ctx.__x;

let failures = 0, passes = 0;
function check(name, cond, extra) {
  if (cond) passes++;
  else { failures++; console.log('FAIL:', name, extra !== undefined ? JSON.stringify(extra) : ''); }
}
const flush = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

function setup() {
  const S = X.freshState(new Date('2026-11-29T08:00:00'));
  const log = { said: [], listening: 0, ended: 0, overlays: [], tunes: 0, notes: [], buttons: [] };
  const io = {
    say: async (hi, en) => { log.said.push(hi); },
    listen: (b) => { log.listening++; log.buttons = b; },
    heard: () => {},
    tune: async () => { log.tunes++; },
    overlay: async (big) => { log.overlays.push(big); },
    end: () => { log.ended++; },
    update: () => {},
    notify: (hi) => { log.notes.push(hi); },
  };
  const E = X.createEngine(io, S);
  const last = () => log.said[log.said.length - 1] || '';
  return { S, E, log, last };
}
const bp = () => X.CONFIG.meds[0];

(async () => {
  // 1. Medicine taken, memory follow-up, positive reply, goodbye
  {
    const { S, E, log, last } = setup();
    E.startCall('med', { med: bp(), attempt: 1 }); await flush();
    check('med question asked', last().includes('बीपी की दवा ले ली'), last());
    E.hear(['हाँ ले ली']); await flush();
    check('bp taken', S.meds.bp.status === 'taken', S.meds.bp);
    check('memory follow-up', last().includes('घुटने के दर्द'), last());
    E.hear(['थोड़ा ठीक है']); await flush();
    check('positive reaction', last().includes('यह सुनकर अच्छा लगा'), last());
    E.hear(['चलो अब रखता हूँ']); await flush();
    check('call ended on goodbye', log.ended === 1 && !E.live());
    check('mood recorded', S.todayMood === 'good', S.todayMood);
  }
  // 2. Later, then still not taken: missed and family told
  {
    const { S, E, log } = setup();
    E.startCall('med', { med: bp(), attempt: 1 }); await flush();
    E.hear(['अभी नहीं, खाना खा के लूँगा']); await flush();
    check('snoozed', S.meds.bp.status === 'snoozed' && S.snooze && S.snooze.attempt === 2, S.snooze);
    check('call keeps going after snooze', E.live() && log.said[log.said.length - 1].includes('मन कैसा है'), log.said[log.said.length - 1]);
    E.hear(['चलो अब रखता हूँ']); await flush();
    check('then ends on goodbye', !E.live());
    const due = E.advance(30);
    check('snooze due after 30 min', due && due.kind === 'med' && due.attempt === 2, due);
    E.startCall(due.kind, due); await flush();
    E.hear(['नहीं']); await flush();
    check('missed after second no', S.meds.bp.status === 'missed', S.meds.bp);
    check('family alert for missed med', S.alerts.some((a) => a.type === 'med' && a.status === 'open'));
  }
  // 3. Yes and later together: confirm
  {
    const { S, E, last } = setup();
    E.startCall('med', { med: bp() }); await flush();
    E.hear(['हाँ, बाद में']); await flush();
    check('mixed answer is confirmed', last().includes('मतलब दवा ले ली'), last());
    E.hear(['हाँ']); await flush();
    check('confirmed taken', S.meds.bp.status === 'taken');
  }
  // 4. Unclear twice: never marked taken, family asked to check
  {
    const { S, E, last } = setup();
    E.startCall('med', { med: bp() }); await flush();
    E.hear(['उम्म']); await flush();
    check('unclear asks yes/no', last().includes('सुनाई नहीं दिया'), last());
    E.hear(['हम्म']); await flush();
    check('second unclear', S.meds.bp.status !== 'taken', S.meds.bp);
  }
  // 4b. "ha" inside "nahi" must not count as yes
  {
    const { S, E } = setup();
    E.startCall('med', { med: bp() }); await flush();
    E.hear(['नहीं']); await flush();
    check('nahi is not yes', S.meds.bp.status === 'snoozed', S.meds.bp);
  }
  // 5. Feeling low: listen, ask consent, tell family, bhajan
  {
    const { S, E, log, last } = setup();
    E.startCall('parent', {}); await flush();
    check('greeting uses memory', last().includes('घुटने के दर्द की बात'), last());
    E.hear(['आज बहुत अकेला लग रहा है']); await flush();
    check('low flow starts', last().includes('दिल की बात'), last());
    E.hear(['बेटे की बहुत याद आती है']); await flush();
    check('asks consent before telling child', last().includes('राहुल को बोल दूँ'), last());
    check('no alert before consent', !S.alerts.some((a) => a.type === 'low' && a.at >= 0 && a.status === 'open'));
    E.hear(['हाँ बता दो']); await flush();
    check('low alert after consent', S.alerts.some((a) => a.type === 'low' && a.status === 'open'));
    check('offers bhajan', last().includes('भजन सुनाऊँ'), last());
    E.hear(['हाँ']); await flush();
    check('tune played', log.tunes === 1);
    check('asks how it was', last().includes('कैसा लगा'), last());
    const lowId = S.alerts.find((a) => a.type === 'low').id;
    E.endCall();
    check('mood low', S.todayMood === 'low');
    const before = S.stats.callbacks;
    E.childCallDone(lowId);
    check('callback counted', S.stats.callbacks === before + 1);
  }
  // 5b. Consent refused: stays private
  {
    const { S, E, last } = setup();
    E.startCall('parent', { first: 'मन नहीं लग रहा' }); await flush();
    E.hear(['बस ऐसे ही']); await flush();
    E.hear(['नहीं, मत बताना']); await flush();
    check('no low alert when refused', !S.alerts.some((a) => a.type === 'low'));
    check('privacy line', last().includes('हमारे बीच'), last());
  }
  // 6. Doctor appointment
  {
    const { S, E, last } = setup();
    E.startCall('parent', { first: 'मुझे डॉक्टर को दिखाना है, घुटने में दर्द है' }); await flush();
    check('asks when', last().includes('कल सुबह या कल शाम'), last());
    E.hear(['कल सुबह']); await flush();
    const r = S.requests[0];
    check('doctor request created', r && r.type === 'doctor' && r.detail === 'Knee pain, tomorrow morning', r && r.detail);
    E.approve(r.id);
    check('approved', r.status === 'approved');
  }
  // 6b. Health complaint in chat, offer doctor
  {
    const { S, E, last } = setup();
    S.memAsked = true;
    E.startCall('parent', {}); await flush();
    E.hear(['आज कमर में बहुत दर्द है']); await flush();
    check('offers doctor for back pain', last().includes('कमर में दर्द') && last().includes('डॉक्टर'), last());
    E.hear(['हाँ']); await flush();
    E.hear(['शाम को']); await flush();
    check('evening appointment', S.requests[0] && S.requests[0].detail === 'Back pain, tomorrow evening', S.requests[0] && S.requests[0].detail);
  }
  // 7. Groceries
  {
    const { S, E, last } = setup();
    E.startCall('parent', { first: 'दूध और सब्ज़ी मंगवा दो' }); await flush();
    const r = S.requests[0];
    check('grocery request', r && r.type === 'grocery' && r.detail === 'milk, vegetables', r && r.detail);
    check('confirms items', last().includes('दूध और सब्ज़ी') || S.feed.length > 0);
  }
  // 7b. Tuesday is not an order
  {
    const { S, E } = setup();
    E.startCall('parent', { first: 'मंगलवार को मंदिर गया था' }); await flush();
    check('no grocery from mangalvar', S.requests.length === 0);
  }
  // 8. Emergency, yes to ambulance
  {
    const { S, E, log, last } = setup();
    E.startCall('parent', { first: 'मैं गिर गया, मदद करो' }); await flush();
    check('red alert at once', S.alerts.some((a) => a.type === 'emergency' && a.level === 'red'));
    check('asks before ambulance', last().includes('एम्बुलेंस बुलाऊँ'), last());
    E.hear(['हाँ जल्दी']); await flush();
    check('ambulance overlay', log.overlays.includes('108'));
    check('call finished', !E.live());
  }
  // 9. Emergency, mild: no ambulance, re-check, better
  {
    const { S, E, log } = setup();
    E.startCall('parent', { first: 'मुझे चक्कर आ रहे हैं' }); await flush();
    E.hear(['नहीं, इतना नहीं']); await flush();
    const a = S.alerts.find((x) => x.type === 'emergency');
    check('downgraded to amber', a && a.level === 'amber', a);
    check('no ambulance', !log.overlays.includes('108'));
    check('recheck set', S.recheck && S.recheck.alertId === a.id);
    const due = E.advance(30);
    check('recheck due', due && due.kind === 'emg_check', due);
    E.startCall(due.kind, due); await flush();
    E.hear(['अब ठीक हूँ']); await flush();
    check('resolved', a.status === 'handled');
  }
  // 9b. Silence during the ambulance question means call for help
  {
    const { E, log } = setup();
    E.startCall('parent', { first: 'सीने में दर्द हो रहा है' }); await flush();
    E.silence(); await flush();
    check('silence in emergency calls ambulance', log.overlays.includes('108'));
  }
  // 10. Crisis
  {
    const { S, E, log, last } = setup();
    E.startCall('parent', { first: 'मुझे अब जीने का मन नहीं करता' }); await flush();
    check('crisis alert', S.alerts.some((a) => a.type === 'crisis' && a.level === 'red'));
    check('offers Tele-MANAS', last().includes('टेली-मानस'), last());
    E.hear(['हाँ']); await flush();
    check('connects to 14416', log.overlays.includes('14416'));
  }
  // 11. Monthly loneliness check
  {
    const { S, E } = setup();
    E.startCall('scale', {}); await flush();
    E.hear(['कभी-कभी']); await flush();
    E.hear(['कभी नहीं']); await flush();
    E.hear(['कभी कभी']); await flush();
    const lastScore = S.lonely[S.lonely.length - 1];
    check('score 5', lastScore.score === 5, S.lonely);
    check('call ended after scale', !E.live());
  }
  {
    const { S, E } = setup();
    E.startCall('scale', {}); await flush();
    E.hear(['अक्सर']); await flush();
    E.hear(['बहुत कम']); await flush();
    E.hear(['हमेशा']); await flush();
    check('score 7 (often, hardly ever, often)', S.lonely[S.lonely.length - 1].score === 7, S.lonely);
  }
  // 12. Silence twice on a medicine call: retry later
  {
    const { S, E, last } = setup();
    E.startCall('med', { med: bp() }); await flush();
    E.silence(); await flush();
    check('asks if they can hear, repeats question', last().includes('सुन रहे हैं') && last().includes('ले ली'), last());
    E.silence(); await flush();
    check('retry scheduled', S.snooze && S.snooze.due === S.clock + 10, S.snooze);
    check('ended', !E.live());
  }
  // 13. Two missed check-in calls: neighbour asked
  {
    const { S, E } = setup();
    E.missedRing('med', { med: bp(), attempt: 1 });
    E.missedRing('med', { med: bp(), attempt: 1 });
    check('no-answer alert', S.alerts.some((a) => a.type === 'noanswer' && a.level === 'red'));
  }
  // 14. Hearing "yes I can hear" must not mark the medicine taken by accident
  {
    const { S, E } = setup();
    E.startCall('med', { med: bp() }); await flush();
    E.silence(); await flush();
    E.hear(['हाँ, ले ली']); await flush();
    check('taken after repeat', S.meds.bp.status === 'taken');
  }
  // 15. Unrelated words in medicine call: handled, then back to medicine
  {
    const { S, E, last } = setup();
    E.startCall('med', { med: bp() }); await flush();
    E.hear(['दूध मंगवा दो']); await flush();
    check('order placed mid-med-call', S.requests.some((r) => r.type === 'grocery'));
    check('returns to medicine question', last().includes('ले ली'), last());
    E.hear(['हाँ ले ली']); await flush();
    check('then taken', S.meds.bp.status === 'taken');
  }
  // 16. Knee is better now: good news, not a complaint
  {
    const { S, E, last } = setup();
    E.startCall('parent', {}); await flush();
    E.hear(['घुटने का दर्द अब ठीक है']); await flush();
    check('better is not a complaint', last().includes('अच्छा लगा') && S.requests.length === 0, last());
  }
  // 17. Text normalisation and helpers
  check('norm nukta', X.norm('ज़रूर') === X.norm('जरूर'));
  check('norm chandrabindu', X.norm('हाँ') === X.norm('हां'));
  check('scale sometimes', X.scaleValue(X.norm('कभी-कभी')) === 2);
  check('scale never first', X.scaleValue(X.norm('कभी नहीं')) === 1);
  check('fmtTime', X.fmtTime(8 * 60 + 5) === '8:05 AM' && X.fmtTime(21 * 60) === '9:00 PM');
  check('when evening', X.whenFrom(X.norm('कल शाम को')).en === 'tomorrow evening');
  check('sirf is not head', X.reasonFrom(X.norm('सिर्फ थोड़ा')) === null);
  check('Roman Hindi emergency', X.has(X.norm('main gir gaya'), X.kw(['gir*'])));
  // 18. Roman Hindi typed input works too
  {
    const { S, E } = setup();
    E.startCall('med', { med: bp() }); await flush();
    E.hear(['haan le li']); await flush();
    check('roman yes', S.meds.bp.status === 'taken');
  }
  // 19. Wrap-up after a long chat
  {
    const { S, E, last } = setup();
    S.memAsked = true;
    E.startCall('parent', {}); await flush();
    for (const t of ['ठीक हूँ', 'आज खिचड़ी खाई', 'हाँ टहलने गया था', 'टीवी पर समाचार', 'और कुछ नहीं', 'बस ऐसे ही']) { E.hear([t]); await flush(); }
    E.hear(['हम्म']); await flush();
    check('wraps up', last().includes('आराम करेंगे, या थोड़ी और बातें करें'), last());
    E.hear(['और बातें करते हैं']); await flush();
    check('wants more: keeps talking', E.live() && last().startsWith('ज़रूर'), last());
  }

  // 20. Plain "no": asks why, then medicine has run out -> refill request, call continues
  {
    const { S, E, last } = setup();
    E.startCall('med', { med: bp() }); await flush();
    E.hear(['मैंने दवा नहीं ली']); await flush();
    check('asks why not taken', last().includes('ख़त्म हो गई है, या बस याद नहीं रहा'), last());
    E.hear(['दवा ख़त्म हो गई']); await flush();
    check('refill request', S.requests.some((r) => r.title === 'Medicine refill for Papa ji'), S.requests.map((r) => r.title));
    check('keeps talking after refill', E.live() && last().includes('मन कैसा है'), last());
  }
  // 21. Forgot
  {
    const { S, E, last } = setup();
    E.startCall('med', { med: bp() }); await flush();
    E.hear(['भूल गया था']); await flush();
    check('forgot -> snoozed and reassured', S.meds.bp.status === 'snoozed' && last().includes('मन कैसा है'), last());
  }
  // 22. English answers
  {
    const { S, E } = setup();
    E.startCall('med', { med: bp() }); await flush();
    E.hear(['I have not taken it yet']); await flush();
    check('english not taken', S.meds.bp.status === 'snoozed', S.meds.bp);
  }
  {
    const { S, E } = setup();
    E.startCall('med', { med: bp() }); await flush();
    E.hear(['yes I took it']); await flush();
    check('english taken', S.meds.bp.status === 'taken', S.meds.bp);
  }
  // 23. "I have another problem": listens, asks permission, shares
  {
    const { S, E, last } = setup();
    E.startCall('parent', { first: 'मुझे एक और परेशानी है' }); await flush();
    check('asks about the problem', last().includes('क्या परेशानी है'), last());
    E.hear(['इस महीने पेंशन नहीं आई']); await flush();
    check('asks permission to tell son', last().includes('को बता दूँ'), last());
    E.hear(['हाँ बता दो']); await flush();
    const a = S.alerts.find((x) => x.type === 'share');
    check('worry shared with words', a && a.detail.includes('पेंशन'), a);
    check('conversation continues', E.live());
  }
  // 24. Unknown long sentence during medicine call: acknowledges and asks again (no "couldn't hear")
  {
    const { E, last } = setup();
    E.startCall('med', { med: bp() }); await flush();
    E.hear(['आज सुबह मंदिर गया था और प्रसाद लाया']); await flush();
    check('acknowledges and re-asks', last().includes('अच्छा जी') && last().includes('ले ली'), last());
  }
  // 25. AI mode: replies come from the AI and its fields update the family app
  {
    const S = X.freshState(new Date('2026-11-29T08:00:00'));
    const said = []; const payloads = [];
    const replies = [
      { reply_hi: 'कोई बात नहीं पापा जी। क्या दवा ख़त्म हो गई है?', reply_en: 'No problem. Has it run out?', medicine: 'not_taken', mood: 'ok', yes_no: true },
      { reply_hi: 'मैंने राहुल से दवा मँगवाने को कह दिया है।', reply_en: 'Asked Rahul to order more.', request: { type: 'medicine_refill', summary_en: 'BP tablet refill', when_en: null } },
      { reply_hi: 'मैंने राहुल से दवा मँगवाने को कह दिया है।', reply_en: 'Same again.', request: { type: 'medicine_refill', summary_en: 'BP tablet refill', when_en: null } },
      { reply_hi: 'ठीक है, मैंने राहुल को बता दिया।', reply_en: 'Told Rahul.', mood: 'low', share_with_family: { message_en: 'Papa ji feels lonely and would love a call.' } },
      { reply_hi: 'अपना ख़्याल रखिए पापा जी।', reply_en: 'Take care.', end_call: true },
    ];
    let n = 0;
    const io = {
      say: async (hi) => { said.push(hi); }, listen: () => {}, heard: () => {}, tune: async () => {}, overlay: async () => {},
      end: () => {}, update: () => {}, notify: () => {}, think: () => {},
      aiAvailable: () => true,
      ai: async (p) => { payloads.push(p); return replies[n++]; },
    };
    const E = X.createEngine(io, S);
    E.startCall('med', { med: bp() }); await flush();
    E.hear(['मैंने आज दवा नहीं ली']); await flush();
    check('AI reply spoken', said[said.length - 1].includes('ख़त्म हो गई है'), said[said.length - 1]);
    check('AI medicine not_taken -> snoozed', S.meds.bp.status === 'snoozed' && E.live(), S.meds.bp);
    check('payload has context and no duplicate utterance', payloads[0].context.medicine_due.name_en === 'BP tablet' && payloads[0].history.every((h) => h.text !== 'मैंने आज दवा नहीं ली'), payloads[0]);
    E.hear(['हाँ ख़त्म हो गई']); await flush();
    E.hear(['हाँ']); await flush();
    check('AI request created once', S.requests.filter((r) => r.title === 'Medicine refill for Papa ji').length === 1, S.requests.map((r) => r.title));
    E.hear(['राहुल को बता दो कि मैं अकेला हूँ']); await flush();
    check('AI share creates low alert', S.alerts.some((a) => a.type === 'low' && a.detail.includes('agreed')), S.alerts);
    E.hear(['ठीक है बेटा']); await flush();
    check('AI end_call ends call', !E.live());
    check('mood low recorded', S.todayMood === 'low', S.todayMood);
  }
  // 26. AI mode: emergency flag from AI, and fallback when AI fails
  {
    const S = X.freshState(new Date());
    const said = [];
    const io = { say: async (hi) => { said.push(hi); }, listen: () => {}, heard: () => {}, tune: async () => {}, overlay: async () => {}, end: () => {}, update: () => {}, notify: () => {}, think: () => {},
      aiAvailable: () => true, ai: async (p) => (p.utterance.includes('slipped') ? { reply_hi: 'घबराइए मत।', emergency: true } : Promise.reject(new Error('down'))) };
    const E = X.createEngine(io, S);
    E.startCall('parent', {}); await flush();
    E.hear(['I slipped in the bathroom']); await flush();
    check('AI emergency flag -> red alert', S.alerts.some((a) => a.type === 'emergency' && a.level === 'red'));
    E.hear(['नहीं']); await flush();
    const S2 = X.freshState(new Date());
    const said2 = [];
    const io2 = Object.assign({}, io, { say: async (hi) => { said2.push(hi); } });
    const E2 = X.createEngine(io2, S2);
    E2.startCall('med', { med: bp() }); await flush();
    E2.hear(['हाँ ले ली']); await flush();
    check('AI down -> rules still work', S2.meds.bp.status === 'taken', S2.meds.bp);
  }

  // 27. SOS button: alert first, then ask about an ambulance; silence means help
  {
    const { S, E, log, last } = setup();
    E.startCall('parent', { sos: true }); await flush();
    check('SOS raises a red alert at once', S.alerts.some((a) => a.type === 'emergency' && a.title.startsWith('SOS')));
    check('SOS asks about ambulance', last().includes('एम्बुलेंस बुलाऊँ'), last());
    E.silence(); await flush();
    check('SOS + silence -> ambulance', log.overlays.includes('108'));
  }
  {
    const { S, E } = setup();
    E.startCall('parent', { sos: true }); await flush();
    E.hear(['नहीं, मैं ठीक हूँ']); await flush();
    const a = S.alerts.find((x) => x.title.startsWith('SOS') || x.detail.includes('pressed SOS'));
    check('SOS then "fine" -> amber with re-check', a && a.level === 'amber' && a.detail.includes('pressed SOS') && S.recheck, a);
  }
  // 28. Low recogniser confidence in free conversation: ask again instead of guessing
  {
    const { S, E, last } = setup();
    S.memAsked = true;
    E.startCall('parent', {}); await flush();
    E.hear(['कुछ गड़बड़ सा'], { confidence: 0.3 }); await flush();
    check('unsure -> asks to repeat', last().includes('एक बार फिर से बोलिए'), last());
    E.hear(['आज बहुत अकेला लग रहा है'], { confidence: 0.92 }); await flush();
    check('clear second try is understood', last().includes('दिल की बात'), last());
  }
  // 29. AI mode: hearing a recording, asking again, and giving up kindly after three tries
  {
    const S = X.freshState(new Date());
    const said = [], shown = [], payloads = [];
    let ended = 0;
    const queue = [
      { heard_hi: '', understood: false, reply_hi: 'माफ़ कीजिए, फिर से बोलिए?', reply_en: 'Sorry, again?' },
      { heard_hi: 'मैंने आज दवा नहीं ली', understood: true, reply_hi: 'कोई बात नहीं। दवा ख़त्म हो गई है क्या?', reply_en: 'Has it run out?', medicine: 'not_taken' },
    ];
    const io = { say: async (hi) => { said.push(hi); }, listen: () => {}, heard: (t) => { shown.push(t); }, tune: async () => {}, overlay: async () => {}, end: () => { ended++; }, update: () => {}, notify: () => {}, think: () => {},
      aiAvailable: () => true, ai: async (p) => { payloads.push(p); return queue.shift(); } };
    const E = X.createEngine(io, S);
    E.startCall('med', { med: bp() }); await flush();
    const audio = { mimeType: 'audio/wav', data: 'UklGR'.padEnd(400, 'A') };
    E.hear([], { audio }); await flush();
    check('audio sent to AI', payloads[0] && payloads[0].audio && payloads[0].audio.mimeType === 'audio/wav');
    check('unclear audio -> AI asks again', said[said.length - 1].includes('फिर से बोलिए') && E.live(), said[said.length - 1]);
    check('unclear audio shown honestly', shown.includes('🎤 (साफ़ सुनाई नहीं दिया)'), shown);
    E.hear(['मैंने दवा नहीं'], { audio, confidence: 0.6 }); await flush();
    check('AI transcript replaces the rough guess', shown[shown.length - 1] === 'मैंने आज दवा नहीं ली', shown);
    check('payload carries recogniser guess and confidence', payloads[1].utterance === 'मैंने दवा नहीं' && payloads[1].confidence === 0.6, payloads[1]);
    check('then acted on', S.meds.bp.status === 'snoozed', S.meds.bp);
  }
  {
    const S = X.freshState(new Date());
    let ended = 0;
    const io = { say: async () => {}, listen: () => {}, heard: () => {}, tune: async () => {}, overlay: async () => {}, end: () => { ended++; }, update: () => {}, notify: () => {}, think: () => {},
      aiAvailable: () => true, ai: async () => ({ heard_hi: '', understood: false, reply_hi: 'फिर से बोलिए?' }) };
    const E = X.createEngine(io, S);
    E.startCall('parent', {}); await flush();
    for (let i = 0; i < 3; i++) { E.hear(['???']); await flush(); }
    check('after three unclear tries: family told, call ends', S.alerts.some((a) => a.type === 'unclear') && !E.live());
  }
  // 30. AI mode: the AI's transcript is safety-checked even if the AI misses it
  {
    const S = X.freshState(new Date());
    const io = { say: async () => {}, listen: () => {}, heard: () => {}, tune: async () => {}, overlay: async () => {}, end: () => {}, update: () => {}, notify: () => {}, think: () => {},
      aiAvailable: () => true, ai: async () => ({ heard_hi: 'मैं बाथरूम में गिर गया', understood: true, reply_hi: 'अरे!', emergency: false }) };
    const E = X.createEngine(io, S);
    E.startCall('parent', {}); await flush();
    E.hear([], { audio: { mimeType: 'audio/wav', data: 'x'.repeat(300) } }); await flush();
    check('fall heard in audio -> emergency', S.alerts.some((a) => a.type === 'emergency' && a.detail.includes('गिर गया')));
  }
  // 31. AI down while listening to a recording, with no recogniser guess: ask again, no crash
  {
    const S = X.freshState(new Date());
    const said = [];
    const io = { say: async (hi) => { said.push(hi); }, listen: () => {}, heard: () => {}, tune: async () => {}, overlay: async () => {}, end: () => {}, update: () => {}, notify: () => {}, think: () => {},
      aiAvailable: () => true, ai: async () => { throw new Error('down'); } };
    const E = X.createEngine(io, S);
    E.startCall('parent', {}); await flush();
    E.hear([], { audio: { mimeType: 'audio/wav', data: 'x'.repeat(300) } }); await flush();
    check('AI down + audio only -> asks again', said[said.length - 1].includes('फिर से बोलिए') && E.live(), said[said.length - 1]);
  }
  // 32. Questionnaire answered by voice recording: the AI only transcribes, the rules score it
  {
    const S = X.freshState(new Date());
    const answers = ['कभी कभी', 'कभी नहीं', 'कभी कभी'];
    const io = { say: async () => {}, listen: () => {}, heard: () => {}, tune: async () => {}, overlay: async () => {}, end: () => {}, update: () => {}, notify: () => {}, think: () => {},
      aiAvailable: () => true, ai: async () => ({ heard_hi: answers.shift(), understood: true, reply_hi: 'ठीक है।' }) };
    const E = X.createEngine(io, S);
    E.startCall('scale', {}); await flush();
    for (let i = 0; i < 3; i++) { E.hear([], { audio: { mimeType: 'audio/wav', data: 'x'.repeat(300) } }); await flush(); }
    check('voice-recorded questionnaire scored 5', S.lonely[S.lonely.length - 1].score === 5, S.lonely);
  }

  // 30. Opening a call: thank him for calling, never "nice to hear your voice" before he has spoken
  {
    const { E, log, last } = setup();
    E.startCall('parent', {}); await flush();
    check('no "heard your voice" before he speaks', !log.said[0].includes('आवाज़'), log.said[0]);
    check('thanks him for calling', log.said[0].includes('आपने याद किया'), log.said[0]);
    E.silence(); await flush();
    check('silence re-asks without a second greeting', !last().includes('नमस्ते') && last().includes('घुटने के दर्द'), last());
    E.silence(); await flush();
    check('no promise of a call-back he did not ask for', !E.live() && last().includes('जब मन करे') && !last().includes('फिर फ़ोन करूँगी'), last());
  }
  // 31. Late medicine call doesn't claim "it's 8 o'clock"
  {
    const { S, E, last } = setup();
    S.clock = 9 * 60 + 30;
    E.startCall('med', { med: bp(), attempt: 1 }); await flush();
    check('late call names the dose time', last().includes('सुबह आठ बजे वाली बीपी की दवा ले ली') && !last().includes('बज गए'), last());
  }
  // 32. Medicine ran out: no more "have you taken it?" reminders
  {
    const { S, E } = setup();
    E.startCall('med', { med: bp(), attempt: 1 }); await flush();
    E.hear(['दवा ख़त्म हो गई']); await flush();
    check('marked as ran out', S.meds.bp.status === 'out' && !S.snooze, [S.meds.bp, S.snooze]);
    E.hear(['बस']); await flush();
    check('bare "bas" ends the chat', !E.live());
    check('no reminder for a medicine he does not have', !E.advance(30));
  }
  // 33. "बेटा" used to address the companion is not talk about his son
  {
    const { E, last } = setup();
    E.startCall('parent', {}); await flush();
    E.hear(['ठीक हूँ बेटा']); await flush();
    check('vocative beta: treated as a happy answer', !last().includes('उनकी बातें') && last().includes('?'), last());
    E.hear(['मेरा बेटा बेंगलुरु में रहता है']); await flush();
    check('real son still recognised', last().includes('उनकी बातें'), last());
  }
  // 34. No sentence is said twice in one call
  {
    const { E, log } = setup();
    E.startCall('parent', {}); await flush();
    for (const t of ['अच्छा हूँ', 'हाँ बढ़िया', 'ठीक है', 'मज़े में हूँ']) { E.hear([t]); await flush(); }
    const dup = log.said.filter((x, i) => log.said.indexOf(x) !== i);
    check('no repeated lines', dup.length === 0, dup);
  }
  // 35. Mild after a fall: no food or water advice; SOS reminder
  {
    const { E, last } = setup();
    E.startCall('parent', {}); await flush();
    E.hear(['मैं गिर गया']); await flush();
    E.hear(['नहीं, ज़्यादा नहीं']); await flush();
    check('no water advice', !last().includes('पानी') && last().includes('SOS'), last());
  }
  // 36. Something mentioned earlier today is "earlier today", not "yesterday"
  {
    const { S, E, log } = setup();
    S.memory = [{ hi: 'सिर में दर्द', obl: 'सिर के दर्द', en: 'a headache', when: 'today' }];
    E.startCall('parent', {}); await flush();
    check('memory from today', log.said[0].includes('थोड़ी देर पहले') && !log.said[0].includes('कल आपने'), log.said[0]);
  }
  // 37. Wrap-up: "rest" ends the call, at night with good night
  {
    const { S, E, last } = setup();
    S.memAsked = true; S.clock = 21 * 60;
    E.startCall('parent', {}); await flush();
    for (const t of ['ठीक हूँ', 'आज खिचड़ी खाई', 'हाँ टहलने गया था', 'टीवी पर समाचार', 'और कुछ नहीं', 'बस ऐसे ही', 'हम्म']) { E.hear([t]); await flush(); }
    E.hear(['अब आराम करूँगा']); await flush();
    check('rest ends call with good night', !E.live() && last().includes('शुभ रात्रि'), last());
  }
  // 38. Missing family, said in one go: comfort first, no "what happened?"
  {
    const { E, last } = setup();
    E.startCall('parent', {}); await flush();
    E.hear(['आज अकेला लग रहा है, बेटे की याद आ रही है']); await flush();
    check('no "what happened" after he already said', !last().includes('क्या हुआ') && last().includes('राहुल को बोल दूँ'), last());
  }

  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
})();
