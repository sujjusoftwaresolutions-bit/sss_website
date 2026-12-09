const express = require('express');
const {
  verifyOffer,
  syncOffer,
  updateOfferStatus,
  listOffers,
  generateOfferQrImage,
} = require('../controllers/offerController');
const { protect, admin } = require('../middleware/authMiddleware');
const { verifyWebhookOrAdmin } = require('../middleware/webhookAuthMiddleware');

const router = express.Router();

// Public verification endpoints (QR scan or manual Offer ID)
router.get('/verify', verifyOffer);
router.get('/verify/:offerId', verifyOffer);

// Google Sheets / Docs Apps Script webhook OR Admin JWT
router.post('/sync', verifyWebhookOrAdmin, syncOffer);
router.post('/qr', verifyWebhookOrAdmin, generateOfferQrImage);
router.post('/', verifyWebhookOrAdmin, syncOffer);
router.patch('/:offerId/status', verifyWebhookOrAdmin, updateOfferStatus);

// Admin-only listing
router.get('/', protect, admin, listOffers);

module.exports = router;
