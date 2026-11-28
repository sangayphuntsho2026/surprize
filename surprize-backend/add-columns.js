require('dotenv').config();
const db = require('./src/db');

(async () => {
  try {
    await db.query(`ALTER TABLE orders
      ADD COLUMN for_who VARCHAR(100) NULL AFTER occasion,
      ADD COLUMN budget DECIMAL(10,2) NULL AFTER for_who,
      ADD COLUMN card_message VARCHAR(250) NULL AFTER budget`);
    console.log('Columns added.');
  } catch (e) {
    console.error('ERROR:', e.message);
  } finally {
    await db.end();
  }
})();