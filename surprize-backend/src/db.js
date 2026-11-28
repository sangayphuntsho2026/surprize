const mysql = require('mysql2/promise');

// One shared config for the query pool and the session store.
// Cloud databases (Aiven etc.) need DB_SSL=true. Put the CA text in DB_SSL_CA to verify the certificate.
const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'surprize_db'
};

if (String(process.env.DB_SSL || '').toLowerCase() === 'true') {
  dbConfig.ssl = process.env.DB_SSL_CA
    ? { ca: process.env.DB_SSL_CA.replace(/\\n/g, '\n'), rejectUnauthorized: true }
    : { rejectUnauthorized: false };
}

const pool = mysql.createPool({
  ...dbConfig,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  dateStrings: true
});

pool.checkConnection = async function checkConnection() {
  try {
    await pool.query('SELECT 1');
    const [tables] = await pool.query("SHOW TABLES LIKE 'users'");
    if (!tables.length) {
      console.error(`[DB] Connected, but no "users" table in "${dbConfig.database}". Run setup-db.js / schema.sql.`);
    } else {
      console.log(`[DB] Connected to ${dbConfig.host}:${dbConfig.port}/${dbConfig.database}`);
    }
  } catch (err) {
    console.error(`[DB] Cannot connect: ${err.code || ''} ${err.message}`);
    console.error(`[DB] Tried ${dbConfig.user}@${dbConfig.host}:${dbConfig.port}/${dbConfig.database} (ssl=${dbConfig.ssl ? 'on' : 'off'})`);
  }
};

// Make sure uploaded product photos fit in the database (runs once at start-up)
(async () => {
  try {
    const [c1] = await pool.query("SHOW COLUMNS FROM gifts LIKE 'image_url'");
    console.log('[DB] gifts.image_url before:', c1[0] && c1[0].Type);
    await pool.query('ALTER TABLE gifts MODIFY image_url LONGTEXT NULL');
    const [c2] = await pool.query("SHOW COLUMNS FROM gifts LIKE 'image_url'");
    console.log('[DB] gifts.image_url after:', c2[0] && c2[0].Type);
  } catch (e) {
    console.error('[DB] IMAGE COLUMN FIX FAILED:', e.message);
  }
})();

pool.dbConfig = dbConfig;
module.exports = pool;