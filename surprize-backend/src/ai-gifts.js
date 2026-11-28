const OpenAI = require('openai');
const db = require('./db');

const STOP = new Set(['the', 'and', 'for', 'with', 'who', 'loves', 'likes', 'she', 'her', 'his', 'him', 'are', 'has', 'have', 'not', 'other', 'event']);

function tokens(text) {
  return [...new Set(String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(t => t.length > 2 && !STOP.has(t)))];
}

function parseJson(text) {
  return JSON.parse(String(text || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
}

// Relevance is calculated from the live catalogue: how many words from the
// occasion / recipient / interests appear in the gift's name, category or description.
function relevance(gift, words) {
  const hay = `${gift.name} ${gift.type} ${gift.desc_text || ''}`.toLowerCase();
  return words.reduce((n, w) => n + (hay.includes(w) ? 1 : 0), 0);
}

function cardMessages(occasion, recipient) {
  const to = recipient ? ` ${recipient}` : '';
  const o = occasion.toLowerCase();
  return [
    `Dear${to}, wishing you a wonderful ${o} filled with joy and beautiful memories!`,
    `You make every moment special. Hope this ${o} surprise brings a big smile!`,
    `A little surprise for someone truly special. With love!`
  ];
}

function ruleSuggestions(gifts, input) {
  const { occasion, budget, recipient, interests } = input;
  const words = tokens(`${occasion} ${recipient} ${interests}`);
  const ranked = gifts
    .map(g => ({ g, score: relevance(g, words) }))
    .sort((a, b) => b.score - a.score || Number(a.g.price) - Number(b.g.price))
    .map(x => x.g);

  const bundle = [];
  const usedTypes = new Set();
  let spent = 0;
  // First pass: one item per category for variety. Second pass: fill remaining budget.
  for (const pass of [0, 1]) {
    for (const gift of ranked) {
      if (bundle.length >= 5) break;
      if (bundle.includes(gift)) continue;
      if (pass === 0 && usedTypes.has(gift.type)) continue;
      const price = Number(gift.price);
      if (price <= budget - spent) {
        bundle.push(gift);
        usedTypes.add(gift.type);
        spent += price;
      }
    }
  }
  return {
    source: 'rules',
    explanation: 'These suggestions were picked from the Surprize catalogue to match your occasion, interests and budget.',
    bundle,
    spent,
    ideas: ranked.filter(g => !bundle.includes(g)).slice(0, 5),
    messages: cardMessages(occasion, recipient)
  };
}

async function getGiftSuggestions(raw) {
  const input = {
    occasion: String(raw.occasion || '').trim().slice(0, 40),
    budget: Number(raw.budget),
    interests: String(raw.interests || '').trim().slice(0, 500),
    recipient: String(raw.recipient || '').trim().slice(0, 100)
  };
  const { occasion, budget, interests, recipient } = input;

  if (!occasion || !Number.isFinite(budget) || budget <= 0) {
    throw Object.assign(new Error('Please provide an occasion and a budget greater than zero.'), { status: 400 });
  }

  const [gifts] = await db.execute(
    'SELECT id,name,type,description AS desc_text,price,emoji FROM gifts WHERE active=1 AND price<=? ORDER BY price ASC',
    [budget]
  );
  if (!gifts.length) {
    return { source: 'rules', explanation: 'No catalogue gifts currently fit this budget.', bundle: [], spent: 0, ideas: [], messages: [] };
  }
  if (!process.env.OPENAI_API_KEY) return ruleSuggestions(gifts, input);

  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const response = await client.responses.create({
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      instructions: [
        'You are Surprize, a thoughtful gift-planning assistant.',
        'Recommend only items from the supplied catalogue. Never invent products or IDs.',
        'The sum of all recommended items must not exceed the user budget.',
        'Use Bhutanese Ngultrum (Nu.) when discussing prices.',
        'Return ONLY valid JSON with keys: explanation, recommendedGiftIds (array of integer IDs), messages (array of 3 short card messages).'
      ].join(' '),
      input: JSON.stringify({
        request: input,
        availableCatalogue: gifts.map(g => ({
          id: Number(g.id), name: g.name, category: g.type,
          description: g.desc_text || '', price: Number(g.price)
        }))
      })
    });

    const parsed = parseJson(response.output_text);
    const allowed = new Map(gifts.map(g => [Number(g.id), g]));
    const selected = [];
    let spent = 0;
    for (const id of Array.isArray(parsed.recommendedGiftIds) ? parsed.recommendedGiftIds : []) {
      const gift = allowed.get(Number(id));
      if (gift && !selected.includes(gift) && spent + Number(gift.price) <= budget) {
        selected.push(gift);
        spent += Number(gift.price);
      }
      if (selected.length >= 5) break;
    }
    if (!selected.length) return ruleSuggestions(gifts, input);

    return {
      source: 'ai',
      explanation: String(parsed.explanation || 'Here are some ideas chosen for your celebration.'),
      bundle: selected,
      spent,
      ideas: gifts.filter(g => !selected.includes(g)).slice(0, 5),
      messages: Array.isArray(parsed.messages) ? parsed.messages.filter(x => typeof x === 'string').slice(0, 3) : cardMessages(occasion, recipient)
    };
  } catch (error) {
    console.error('AI suggestion error; using rules fallback:', error.message);
    return ruleSuggestions(gifts, input);
  }
}

module.exports = { getGiftSuggestions, ruleSuggestions };