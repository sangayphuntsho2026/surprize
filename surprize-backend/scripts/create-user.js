// Set USER_NAME, USER_EMAIL, USER_PHONE, USER_PASSWORD in the environment, then: npm run create-user
require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('../src/db');

(async () => {
  try {
    const { USER_NAME, USER_EMAIL, USER_PHONE, USER_PASSWORD } = process.env;
    if (!USER_NAME || !USER_EMAIL || !USER_PHONE || !USER_PASSWORD) {
      throw new Error('Set USER_NAME, USER_EMAIL, USER_PHONE and USER_PASSWORD first.');
    }
    const hash = await bcrypt.hash(USER_PASSWORD, 12);
    await db.execute(
      `INSERT INTO users (name,email,phone,password_hash,role) VALUES (?,?,?,?, 'customer')
       ON DUPLICATE KEY UPDATE name=VALUES(name), phone=VALUES(phone), password_hash=VALUES(password_hash)`,
      [USER_NAME, USER_EMAIL.toLowerCase(), USER_PHONE, hash]
    );
    console.log(`User ready: ${USER_EMAIL}`);
  } catch (e) {
    console.error('ERROR:', e.message);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
})();