require('dotenv').config();
const db = require('./src/db');

// current name in database -> [new name, image file]
const RENAME = {
  'Birthday Cake':    ['Chocolate Oreo Cake', 'Chocolate Oreo Cake.jpg'],
  'Chocolate Box':    ['Chocolate Gift Box',  'Chocolate Gift Box.jpg'],
  'Flower Bouquet':   ['Red Rose Bouquet',    'Red Rose Bouquet.jpg'],
  'Greeting Card':    ['Greeting Card',       'Greeting Card.jpg'],
  'Personalized Mug': ['Personalised Mug',    'Personalised Mug.jpg'],
  'Photo Frame':      ['Heart Photo Frame',   'Heart Photo Frame.jpg']
};

(async () => {
  try {
    for (const [oldName, [newName, file]] of Object.entries(RENAME)) {
      const [r] = await db.execute(
        'UPDATE gifts SET name=?, image_url=? WHERE name=?',
        [newName, 'image/' + file, oldName]
      );
      console.log(r.affectedRows ? 'Updated' : 'NOT FOUND', oldName, '->', newName);
    }
    const [rows] = await db.query('SELECT id, name, type, price, image_url FROM gifts WHERE active=1 ORDER BY id');
    console.table(rows);
    console.log('Active gifts:', rows.length);
  } catch (e) {
    console.error('ERROR:', e.message);
  } finally {
    await db.end();
  }
})();