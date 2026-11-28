require('dotenv').config();
const db = require('./src/db');

(async () => {
  try {
    const [rows] = await db.query("SELECT id, name, email, role FROM users WHERE role='admin'");
    console.log(rows.length ? rows : 'No admin account found.');
  } catch (e) {
    console.error('ERROR:', e.message);
  } finally {
    await db.end();
  }
})();