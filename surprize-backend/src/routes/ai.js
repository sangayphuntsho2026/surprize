const express = require('express');
const db = require('../db');
const router = express.Router();

// The product list in the prompt comes from the database (cached for 60s)
// instead of being typed into the code.
let cache = { at: 0, text: '' };
async function catalogueText() {
  if (Date.now() - cache.at < 60_000 && cache.text) return cache.text;
  const [rows] = await db.query('SELECT name,price FROM gifts WHERE active=1 ORDER BY price DESC LIMIT 40');
  cache = {
    at: Date.now(),
    text: rows.map(g => `${g.name} (Nu. ${Number(g.price).toLocaleString('en-US')})`).join(', ')
  };
  return cache.text;
}

async function systemPrompt() {
  return `You are the Surprize AI Assistant for a gift and surprise-planning website in Bhutan.
Help users choose gifts, plan surprises, and write short card messages.
Prices are in Nu. (Ngultrum). Available items: ${await catalogueText() || 'none listed right now'}.
Only recommend items from this list. Keep answers short, warm and practical.
Only talk about gifts, occasions and surprises.`;
}

router.post('/chat', async (req, res) => {
  try {
    const key = process.env.GROQ_API_KEY;
    const model = process.env.GROQ_MODEL;
    if (!key || !model) return res.status(500).json({ message: 'The AI assistant is not set up yet.' });

    const messages = (Array.isArray(req.body.messages) ? req.body.messages : [])
      .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .slice(-10)
      .map(m => ({ role: m.role, content: m.content.slice(0, 500) }));

    if (!messages.length || messages[0].role !== 'user') {
      return res.status(400).json({ message: 'Please type a message.' });
    }

    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model,
        max_tokens: 1000,
        messages: [{ role: 'system', content: await systemPrompt() }, ...messages]
      })
    });

    const data = await r.json();
    if (r.status === 429) return res.status(429).json({ message: 'Too many requests right now. Please try again in a minute.' });
    if (!r.ok) {
      console.error('AI error:', data);
      return res.status(502).json({ message: 'The assistant is unavailable right now.' });
    }
    res.json({ reply: data.choices?.[0]?.message?.content || 'Sorry, I could not think of an answer.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Something went wrong.' });
  }
});

module.exports = router;