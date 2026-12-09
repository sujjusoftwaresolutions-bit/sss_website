const crypto = require('crypto');
const { protect, admin } = require('./authMiddleware');

/**
 * Constant-time string comparison for webhook shared secrets.
 * Trims leading/trailing whitespace and rejects empty values.
 */
const safeCompare = (provided, expected) => {
  const cleanProvided = String(provided || '').trim();
  const cleanExpected = String(expected || '').trim();
  if (!cleanProvided || !cleanExpected) return false;

  const a = Buffer.from(cleanProvided, 'utf8');
  const b = Buffer.from(cleanExpected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

/**
 * Allows either:
 * 1) A trusted Google Apps Script / automation webhook carrying `X-Webhook-Secret`, OR
 * 2) An authenticated Admin user carrying `Authorization: Bearer <jwt>`.
 */
const verifyWebhookOrAdmin = (req, res, next) => {
  const rawProvided = req.headers['x-webhook-secret'];
  const expectedSecret = String(process.env.OFFER_WEBHOOK_SECRET || '').trim();

  if (rawProvided !== undefined) {
    if (!expectedSecret) {
      console.error('OFFER_WEBHOOK_SECRET is not configured on the server.');
      return res.status(500).json({
        success: false,
        message: 'Offer webhook authentication is not configured on the server.',
      });
    }

    const providedSecret = String(rawProvided).trim();
    if (!providedSecret) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: webhook secret cannot be empty.',
      });
    }

    if (safeCompare(providedSecret, expectedSecret)) {
      req.authSource = 'webhook';
      return next();
    }

    return res.status(401).json({
      success: false,
      message: 'Unauthorized: invalid webhook secret.',
    });
  }

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    req.authSource = 'admin';
    return protect(req, res, (err) => {
      if (err) return next(err);
      return admin(req, res, next);
    });
  }

  return res.status(401).json({
    success: false,
    message: 'Unauthorized: webhook secret or admin token is required.',
  });
};

module.exports = { verifyWebhookOrAdmin, safeCompare };
