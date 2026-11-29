// Vercel serverless function: /api/chat
// Gemini key sirf yahan (server par) rehti hai, browser ko kabhi nahi dikhti.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Sirf POST allowed hai' });

  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(500).json({ error: 'GEMINI_API_KEY Vercel me set nahi hai' });

  // Pehla model na mile to agla try hota hai
const models = [process.env.GEMINI_MODEL, 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash'].filter(Boolean);
  const { messages = [], voice = false } = req.body || {};

  const contents = messages.slice(-20).map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: String(m.text || '').slice(0, 4000) }],
  }));
  if (!contents.length || contents[contents.length - 1].role !== 'user') {
    return res.status(400).json({ error: 'Message khali hai' });
  }

  const today = new Date().toLocaleDateString('en-IN', { dateStyle: 'full', timeZone: 'Asia/Kolkata' });
  const system =
    `Tum "AI Vani" ho, ek dosti bhara, samajhdar AI assistant. Aaj ki tarikh: ${today}.\n` +
    `- User jis bhasha me likhe (Hindi, English ya Hinglish), usi me jawab do.\n` +
    `- Jawab sahi aur sach hona chahiye. Agar pakka pata na ho to saaf bolo "mujhe pakka nahi pata", andaza mat lagao. Taaza jankari ke liye search ka use karo.\n` +
    `- Tum user ke phone/laptop ko control nahi kar sakte (files, apps, settings). Aisi command aaye to ye imandari se batao aur jo kar sakte ho wo batao (steps, code, jankari).\n` +
    `- Seedhi, kaam ki baat karo. Bakwaas ya lamba bhashan nahi.\n` +
    (voice
      ? `- Ye voice conversation hai: jawab chhota rakho (1 se 3 vaakya), bina markdown, bina list ya emoji ke, jaise bolkar baat karte hain.`
      : `- Zarurat ho tabhi list ya code block use karo.`);

  const call = async (withSearch, model) => {
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig: { temperature: 0.6, maxOutputTokens: voice ? 300 : 1500 },
    };
    if (withSearch) body.tools = [{ google_search: {} }];
    return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
    });
  };

  try {
    let r, data;
    for (const model of models) {
      r = await call(true, model);
      if (!r.ok && r.status !== 404 && r.status !== 429) r = await call(false, model); // search tool na chale to bina search ke
      data = await r.json();
      const m = (data.error && data.error.message) || '';
      if (r.ok || !(r.status === 404 || /no longer available|not found|not supported/i.test(m))) break;
    }
    if (!r.ok) {
      const msg = (data.error && data.error.message) || 'Gemini se jawab nahi mila';
      return res.status(r.status === 429 ? 429 : 502).json({ error: msg });
    }
    const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
    const reply = parts.map((p) => p.text || '').join('').trim();
    return res.status(200).json({ reply: reply || 'Mujhe iska jawab nahi mila, dobara poochiye.' });
  } catch (e) {
    return res.status(500).json({ error: 'Server error: ' + e.message });
  }
};

