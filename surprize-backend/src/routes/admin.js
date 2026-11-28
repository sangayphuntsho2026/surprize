const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { asyncRoute } = require('../utils');
const router = express.Router();
router.use(requireAdmin);

const ORDER_STATUSES = ['Pending', 'Packaging', 'Dispatched', 'Delivered', 'Cancelled'];
const PAYMENT_STATUSES = ['Paid', 'Pay on Delivery'];

async function notify(orderId, message) {
  const [[order]] = await db.execute('SELECT user_id FROM orders WHERE id=?', [orderId]);
  if (order) await db.execute('INSERT INTO notifications (user_id,message) VALUES (?,?)', [order.user_id, message]);
}

router.get('/stats', asyncRoute(async (req, res) => {
  const [[s]] = await db.query(`
    SELECT
      (SELECT COUNT(*) FROM users WHERE role='customer') AS users,
      (SELECT COUNT(*) FROM gifts WHERE active=1) AS products,
      (SELECT COUNT(*) FROM orders) AS orders,
      (SELECT COUNT(*) FROM orders WHERE status IN ('Pending','Packaging')) AS pending,
      (SELECT COALESCE(SUM(o.total),0) FROM orders o JOIN payments p ON p.order_id=o.id
         WHERE p.status IN ('Paid','Completed')) AS revenue`);
  res.json({ users: s.users, products: s.products, orders: s.orders, pending: s.pending, revenue: Number(s.revenue) });
}));

router.get('/users', asyncRoute(async (req, res) => {
  const [rows] = await db.query(
    `SELECT u.id,u.name,u.email,u.phone,u.created_at AS joined,COUNT(o.id) AS orderCount
     FROM users u LEFT JOIN orders o ON o.user_id=u.id
     WHERE u.role='customer' GROUP BY u.id ORDER BY u.created_at DESC`
  );
  res.json({ users: rows });
}));

router.get('/orders', asyncRoute(async (req, res) => {
  const status = String(req.query.status || '');
  const where = ORDER_STATUSES.includes(status) ? 'WHERE o.status=?' : '';
  const [rows] = await db.execute(
    `SELECT o.*,u.email,p.method AS payment_method,p.status AS payment_status
     FROM orders o JOIN users u ON u.id=o.user_id LEFT JOIN payments p ON p.order_id=o.id
     ${where} ORDER BY o.created_at DESC`,
    where ? [status] : []
  );
  res.json({ orders: rows });
}));

router.patch('/orders/:id/status', asyncRoute(async (req, res) => {
  if (!ORDER_STATUSES.includes(req.body.status)) return res.status(400).json({ message: 'Invalid order status.' });
  const [result] = await db.execute('UPDATE orders SET status=? WHERE id=?', [req.body.status, req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ message: 'Order not found.' });
  await notify(req.params.id, `Your order #${req.params.id} status is now ${req.body.status}.`);
  res.json({ message: 'Order status updated.' });
}));

// Creates the payment row if it doesn't exist yet (e.g. the customer paid through WhatsApp).
router.patch('/orders/:id/payment', asyncRoute(async (req, res) => {
  if (!PAYMENT_STATUSES.includes(req.body.status)) return res.status(400).json({ message: 'Invalid payment status.' });
  const [[order]] = await db.execute('SELECT id FROM orders WHERE id=?', [req.params.id]);
  if (!order) return res.status(404).json({ message: 'Order not found.' });
  await db.execute(
    `INSERT INTO payments (order_id,method,status,verified_by) VALUES (?,?,?,?)
     ON DUPLICATE KEY UPDATE status=VALUES(status), verified_by=VALUES(verified_by)`,
    [req.params.id, 'bank_transfer', req.body.status, req.session.user.id]
  );
  await notify(req.params.id, `Payment for order #${req.params.id}: ${req.body.status}.`);
  res.json({ message: 'Payment status updated.' });
}));

// Only active gifts, so deleted products disappear from the admin list.
router.get('/gifts', asyncRoute(async (req, res) => {
  const [rows] = await db.query('SELECT * FROM gifts WHERE active=1 ORDER BY id DESC');
  res.json({ gifts: rows });
}));

router.post('/gifts', asyncRoute(async (req, res) => {
  const { name, type, description, price, emoji, image_url } = req.body;
  if (!name || !type || !Number.isFinite(Number(price)) || Number(price) < 0) {
    return res.status(400).json({ message: 'Name, category and a valid price are required.' });
  }
  const [result] = await db.execute(
    'INSERT INTO gifts (name,type,description,price,emoji,image_url) VALUES (?,?,?,?,?,?)',
    [String(name).trim(), String(type).trim(), description || null, Number(price), emoji || '🎁', image_url || null]
  );
  res.status(201).json({ id: result.insertId, message: 'Gift created.' });
}));

// Partial update: only the fields you send are changed.
const GIFT_FIELDS = {
  name: v => String(v).trim(),
  type: v => String(v).trim(),
  description: v => v || null,
  price: v => Number(v),
  emoji: v => v || '🎁',
  image_url: v => v || null,
  active: v => (v === false || v === 0 || v === '0' ? 0 : 1)
};

router.put('/gifts/:id', asyncRoute(async (req, res) => {
  if (req.body.price !== undefined && (!Number.isFinite(Number(req.body.price)) || Number(req.body.price) < 0)) {
    return res.status(400).json({ message: 'Enter a valid price.' });
  }
  const sets = [], vals = [];
  for (const [key, clean] of Object.entries(GIFT_FIELDS)) {
    if (req.body[key] !== undefined) { sets.push(`${key}=?`); vals.push(clean(req.body[key])); }
  }
  if (!sets.length) return res.status(400).json({ message: 'Nothing to update.' });
  const [result] = await db.execute(`UPDATE gifts SET ${sets.join(',')} WHERE id=?`, [...vals, req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ message: 'Gift not found.' });
  res.json({ message: 'Gift updated.' });
}));

router.delete('/gifts/:id', asyncRoute(async (req, res) => {
  const [result] = await db.execute('UPDATE gifts SET active=0 WHERE id=?', [req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ message: 'Gift not found.' });
  res.json({ message: 'Gift removed from catalogue.' });
}));

module.exports = router;