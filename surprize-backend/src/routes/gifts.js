const express = require('express');
const db = require('../db');
const { requireLogin } = require('../middleware/auth');
const { asyncRoute } = require('../utils');
const { getGiftSuggestions } = require('../ai-gifts');
const router = express.Router();

router.get('/', asyncRoute(async (req, res) => {
  const search = `%${String(req.query.q || '').trim()}%`;
  const type = String(req.query.type || '').trim();
  const [rows] = await db.execute(
    `SELECT id,name,type,description AS \`desc\`,price,emoji,image_url
     FROM gifts WHERE active=1 AND (name LIKE ? OR type LIKE ? OR description LIKE ?)
     AND (?='' OR type=?) ORDER BY name`,
    [search, search, search, type, type]
  );
  res.json({ gifts: rows });
}));

// Categories come from the data, so the frontend filter never needs a hardcoded list.
router.get('/types', asyncRoute(async (req, res) => {
  const [rows] = await db.query('SELECT DISTINCT type FROM gifts WHERE active=1 ORDER BY type');
  res.json({ types: rows.map(r => r.type) });
}));

router.get('/favorites', requireLogin, asyncRoute(async (req, res) => {
  const [rows] = await db.execute(
    `SELECT g.id,g.name,g.type,g.description AS \`desc\`,g.price,g.emoji,g.image_url
     FROM favorites f JOIN gifts g ON g.id=f.gift_id WHERE f.user_id=? AND g.active=1`,
    [req.session.user.id]
  );
  res.json({ gifts: rows });
}));

router.post('/favorites/:giftId', requireLogin, asyncRoute(async (req, res) => {
  const [[gift]] = await db.execute('SELECT id FROM gifts WHERE id=? AND active=1', [Number(req.params.giftId)]);
  if (!gift) return res.status(404).json({ message: 'Gift not found.' });
  await db.execute('INSERT IGNORE INTO favorites (user_id,gift_id) VALUES (?,?)', [req.session.user.id, gift.id]);
  res.json({ message: 'Added to favorites.' });
}));

router.delete('/favorites/:giftId', requireLogin, asyncRoute(async (req, res) => {
  await db.execute('DELETE FROM favorites WHERE user_id=? AND gift_id=?', [req.session.user.id, Number(req.params.giftId)]);
  res.json({ message: 'Removed from favorites.' });
}));

router.post('/ai-suggestions', asyncRoute(async (req, res) => {
  res.json(await getGiftSuggestions(req.body));
}));

module.exports = router;