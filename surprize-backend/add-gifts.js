require('dotenv').config();
const db = require('./src/db');

// name, category, price (Nu.), emoji, image file
// Edit any category or price here, then run the script again. It updates what exists and adds what is missing.
const GIFTS = [
  ['Tulip Glass Lamp',        'Lamps',        800, '💡', 'Tulip Glass Lamp.jpg'],
  ['Cute Bear Night Lamp',    'Lamps',        700, '🧸', 'Cute Bear Night Lamp.jpg'],
  ['Bubble Candle',           'Candles',      300, '🕯️', 'Bubble Candle.jpg'],
  ['Heart Photo Frame',       'Personalized', 350, '🖼️', 'Heart Photo Frame.jpg'],
  ['Chocolate Oreo Cake',     'Cakes',        650, '🎂', 'Chocolate Oreo Cake.jpg'],
  ['Pastel Design Cake',      'Cakes',        700, '🎂', 'Pastel Design Cake.jpg'],
  ['Crochet Flower Bouquet',  'Flowers',      500, '💐', 'Crochet Flower Bouquet.jpg'],
  ['Red Rose Bouquet',        'Flowers',      450, '🌹', 'Red Rose Bouquet.jpg'],
  ['Cute Teddy Pair',         'Teddy Bears',  600, '🧸', 'Cute Teddy Pair.jpg'],
  ['Graduation Teddy',        'Teddy Bears',  450, '🎓', 'Graduation Teddy.jpg'],
  ['Balloon Decoration Set',  'Decoration',   900, '🎈', 'Balloon Decoration Set.jpg'],
  ['Proposal Setup',          'Decoration',  3000, '💍', 'Proposal Setup.jpg'],
  ['Chocolate Gift Box',      'Chocolate',    300, '🍫', 'Chocolate Gift Box.jpg'],
  ['Personalised Mug',        'Personalized', 250, '☕', 'Personalised Mug.jpg'],
  ['Greeting Card',           'Cards',        100, '💌', 'Greeting Card.jpg']
];

(async () => {
  try {
    for (const [name, type, price, emoji, file] of GIFTS) {
      const image = 'image/' + file;
      const [[row]] = await db.execute('SELECT id FROM gifts WHERE name=?', [name]);
      if (row) {
        await db.execute(
          'UPDATE gifts SET type=?, price=?, emoji=?, image_url=?, active=1 WHERE id=?',
          [type, price, emoji, image, row.id]
        );
        console.log('Updated:', name);
      } else {
        await db.execute(
          'INSERT INTO gifts (name,type,description,price,emoji,image_url) VALUES (?,?,?,?,?,?)',
          [name, type, '', price, emoji, image]
        );
        console.log('Added:', name);
      }
    }
    const [rows] = await db.query('SELECT id, name, type, price FROM gifts WHERE active=1 ORDER BY id');
    console.table(rows);
    console.log('Active gifts:', rows.length);
  } catch (e) {
    console.error('ERROR:', e.message);
  } finally {
    await db.end();
  }
})();