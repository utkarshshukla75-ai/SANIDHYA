# Sannidhya: a voice companion for India's elders

**Elderly parents just talk, in Hindi, on a phone call. It keeps them company, reminds them about medicines, helps with errands, and tells their children what they need to know, with permission.**

*Why the name:* Sannidhya (सान्निध्य) means the calm you feel when someone you love is near. That nearness is exactly what a parent living alone is missing.

Built for *India Runs on Voice* (Scaler × Wispr Flow), Round 2.

- **Live demo:** ADD YOUR VERCEL LINK *(open in Chrome and allow the microphone)*
- **Demo video:** ADD YOUR YOUTUBE LINK

![Papa ji's phone on the left, the family app on the right](screenshot.png)

## The pain point

India is getting older, and its children are moving away for work. Their parents stay behind, often alone. They have no one to talk to all day, no one to remind them about medicines, and no one to notice when their health slips. When the children call, they hear only "Sab theek hai, beta".

Most of these parents can't use apps: more than half of people over 60 rely fully or partly on basic or feature phones. But every one of them can answer a phone and talk.

## What it does

One core flow, done entirely by voice: **the daily call.**

| Papa ji says | What happens |
|---|---|
| "हाँ, ले ली" (to the medicine call) | Marked **taken**; his son sees a green tick |
| "मैंने दवा नहीं ली" | Asks why, kindly. Ran out: it asks his son to order more. Forgot: it reminds him again in 30 minutes. Then it keeps talking with him |
| "आज बहुत अकेला लग रहा है" / "मुझे एक और परेशानी है" | Listens, remembers, comforts, and **asks permission** before telling his son. "नहीं" keeps it private |
| "मुझे डॉक्टर को दिखाना है" / "दूध और सब्ज़ी मंगवा दो" | Creates a request; his son approves it in one tap and Papa ji hears the confirmation |
| "मैं गिर गया, मदद करो" | Alerts his son and the neighbour at once, then asks "एम्बुलेंस बुलाऊँ?". Yes or silence: 108. "थोड़ा सा": no ambulance, asks him to sit and rest, reminds him of the SOS button, and calls back in 10 minutes |
| Talks about not wanting to live | Alerts the family and offers Tele-MANAS (14416), the free 24×7 mental-health helpline |
| Presses **SOS** (no words needed) | Alerts his son and the neighbour at once and asks about an ambulance; silence means help |
| Says something unclear | Asks again in simpler words instead of guessing; after three tries it asks his son to call him |

He can also call it any time with one big button. **The family app** shows alerts, requests to approve, today's medicines, mood this week, and whether it's working. It never shows his full conversations.

## How does Papa ji reach it? And why not just call his son?

It is a phone number, not an app. In the real product:

- **It calls him** every day at medicine time, so he never has to remember anything.
- **He calls it** with one saved number on speed dial, or just gives a **missed call**, which India already knows well, and it calls him back in seconds, free.
- **SOS:** senior feature phones have an SOS key that calls a saved number. Ours is that number.
- **If he can't call at all**, two unanswered check-in calls send the neighbour.

**Why not call his son directly?** His son may be in a meeting, asleep abroad, or not picking up; parents also avoid "disturbing" their children, which is the whole "sab theek hai" problem. One call to us is answered in seconds, day or night, alerts the son, the daughter and the neighbour together, and gets an ambulance moving. WhatsApp needs reading and typing, which is impossible in an emergency. And it never replaces family: its job is to make sure family knows and calls back.

## Run it

It **starts without any secret keys** and shows its main screen with no `.env` file at all.

**One command (Docker Compose):**

```
docker compose up
```

Then open http://localhost:3000 in Chrome.

**Without Docker:** `node server.js` (Node 18 or newer, no packages needed), or just open `index.html`.

**Full AI conversation (optional):** get a key at [Google AI Studio](https://aistudio.google.com/apikey). Copy `.env.example` to `.env` and put your key in `GEMINI_API_KEY` (never commit `.env`). Without a key, the app uses its built-in offline engine and the chip at the top says **"AI key not set"**.

| Environment variable | Needed? | What it does |
|---|---|---|
| `GEMINI_API_KEY` | Optional | Turns on the AI conversation (Google Gemini). |
| `GEMINI_MODEL` | Optional | Which Gemini model to try first. |
| `PORT` | Optional | Port on your computer (default 3000). |
| `GEMINI_BASE_URL` | Testing only | Points the AI calls at a stand-in server. |

**Deploy on Vercel:** import this repo with Framework Preset "Other", add the environment variable `GEMINI_API_KEY`, and deploy.

### Try it in two minutes

1. Click **💊 Medicine call**, then **उठाइए**, and speak, for example "मैंने दवा नहीं ली".
2. Or tap the green **बात कीजिए** button and talk about anything.
3. No microphone? Type what Papa ji says in the box at the top.
4. Act as the son in the family app: approve requests, or press **Call Papa ji**.
5. **⏩ +30 min** moves time forward; **📋 Monthly check** runs the loneliness questions; **↺ Reset demo** starts over.

## How it's built

```
Browser (index.html)                         Server (server.js or Vercel)
 ├─ Hindi speech in and out (Web Speech API)  └─ /api/chat → Google Gemini
 ├─ Safety layer: emergency and crisis words       (the key stays here, never in the browser)
 │  are checked on every reply, before the AI
 ├─ Offline engine (rules) if the AI is unavailable
 └─ Papa ji's phone + the family app
```

- **AI listening:** the page records Papa ji's voice, notices when he has finished (it waits through pauses), and sends the recording to Gemini, which understands accents and mixed Hindi-English far better than the browser's recogniser. It shows what it heard, asks again when unsure, and confirms before acting. A toggle switches back to the browser's recogniser.
- **AI conversation:** Gemini returns a Hindi reply plus actions: medicine status, mood, requests, and what the parent agreed to share. The page applies them to the family app.
- **Safety outside the AI:** emergencies and crises never depend on the model. If the AI is down, the offline engine takes over mid-call.
- **Elders first:** it waits through pauses, listens only after it finishes speaking, uses large captions with an English line under each, and shows at most two big answer buttons.
- **Tests:** `node engine.test.js` runs 124 checks on the conversation logic.

## Impact in India

- India had **149 million people aged 60+ in 2022**, heading to **347 million by 2050** ([India Ageing Report 2023](https://india.unfpa.org/sites/default/files/pub-pdf/iar_2023_rgb_web.pdf)).
- **13.4% of over-60s often feel lonely**, about **2 crore people** ([LASI Wave 1 study](https://pmc.ncbi.nlm.nih.gov/articles/PMC10569325)). Loneliness is linked to depression, suicidal thoughts and early death ([IJMR review](https://ijmr.org.in/prevalence-and-determinants-of-social-isolation-and-loneliness-among-the-elderly-in-india-a-systematic-review/)).
- **How we'd know it works:** the [standard three-question loneliness scale](https://www.ons.gov.uk/peoplepopulationandcommunity/wellbeing/compendium/nationalmeasurementofloneliness/2018/recommendednationalindicatorsofloneliness), asked by voice monthly. Target: after three months, 1 in 3 parents who started lonely no longer score as lonely; parents call it 3+ times a week; children call back within a day after 8 in 10 "feeling low" messages.

## Demo versus a real product

The prototype simulates the phone call in the browser and sends nothing for real (no calls, messages, bookings, orders or payments), and the family data is sample data. A real version adds real phone calls through telephony (so any basic phone works), Indian-language speech models, partners for doctors, deliveries and emergencies, and a human team behind every alert.

## How I built it with Wispr Flow

<!-- Replace this with your own words. Only describe what you actually did. -->
WRITE THIS YOURSELF: which parts you dictated with Wispr Flow, for example the idea, your instructions and feedback to the AI coding assistant, this README and the submission.

## Helplines in India

Ambulance: **108** · Tele-MANAS (mental health, free, 24×7): **14416** · Elderline (senior citizens): **14567**
