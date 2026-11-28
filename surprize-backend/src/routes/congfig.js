const express = require('express');
const router = express.Router();

router.get('/', (req, res) => {
  const list = v => String(v || '').split(',').map(s => s.trim()).filter(Boolean);
  res.json({
    whatsapp: process.env.WHATSAPP_NUMBER || '+975 77299782',
    contactEmail: process.env.CONTACT_EMAIL || 'admin@surprize.bt',
    contactPhone: process.env.CONTACT_PHONE || '+975 77299782',
    address: process.env.CONTACT_ADDRESS || 'Bhutan',
    deliveryCharge: Number(process.env.DELIVERY_CHARGE || 50),
    occasions: list(process.env.OCCASIONS).length
      ? list(process.env.OCCASIONS)
      : ['Birthday', 'Anniversary', 'Graduation', 'Proposal', 'Other Event'],
    social: {
      instagram: process.env.INSTAGRAM_URL || '',
      facebook: process.env.FACEBOOK_URL || '',
      tiktok: process.env.TIKTOK_URL || ''
    }
  });
});

module.exports = router;