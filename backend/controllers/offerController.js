const OfferLetter = require('../models/OfferLetter');

const OFFER_ID_REGEX = /^[A-Z0-9_-]{4,64}$/;
const TOKEN_HEX_REGEX = /^[a-fA-F0-9]{32,128}$/;

const ALLOWED_MODES = ['Remote', 'On-site', 'Hybrid'];

const getVerifyBaseUrl = () => {
  const configured =
    process.env.OFFER_VERIFY_BASE_URL ||
    `${(process.env.FRONTEND_URL || 'https://sujjusoftwaresolutions.com').replace(/\/+$/, '')}/verify-certificate`;
  return configured.replace(/\/+$/, '');
};

const buildVerifyUrl = (offerId, rawToken) => {
  const base = getVerifyBaseUrl();
  const params = new URLSearchParams({
    type: 'offer',
    id: offerId,
    token: rawToken,
  });
  return `${base}?${params.toString()}`;
};

const serializePublicOffer = (offer) => ({
  offerId: offer.offerId,
  candidateName: offer.candidateName,
  collegeName: offer.collegeName || '',
  rollNumber: offer.rollNumber || '',
  internshipRole: offer.internshipRole,
  department: offer.department || '',
  duration: offer.duration || '',
  mode: offer.mode || 'Remote',
  stipend: offer.stipend || 'Unpaid',
  startDate: offer.startDate,
  endDate: offer.endDate,
  issuedDate: offer.issuedDate,
  issuedBy: offer.issuedBy || 'SUJJU Software Solutions',
  status: offer.status,
  revokedAt: offer.status === 'revoked' ? offer.revokedAt : null,
  revokedReason: offer.status === 'revoked' ? offer.revokedReason || '' : '',
});

// @desc    Publicly verify an internship offer letter by Offer ID and optional QR token
// @route   GET /api/offers/verify  OR  GET /api/offers/verify/:offerId
// @access  Public
const verifyOffer = async (req, res) => {
  try {
    const rawOfferId = req.params.offerId || req.query.offerId || req.query.id || '';
    const normalizedId = String(rawOfferId).trim().toUpperCase();
    const rawToken = req.query.token ? String(req.query.token).trim() : '';

    if (!normalizedId || !OFFER_ID_REGEX.test(normalizedId)) {
      return res.status(404).json({
        success: false,
        verificationStatus: 'invalid',
        qrVerified: false,
        message: 'Invalid Offer ID format. Please check the ID and try again.',
      });
    }

    const offer = await OfferLetter.findOne({ offerId: normalizedId }).select('+verificationTokenHash');
    if (!offer) {
      return res.status(404).json({
        success: false,
        verificationStatus: 'invalid',
        qrVerified: false,
        message: 'Offer letter not found. This document is invalid or was not issued by SUJJU Software Solutions.',
      });
    }

    let qrVerified = false;
    if (rawToken) {
      if (!TOKEN_HEX_REGEX.test(rawToken) || !OfferLetter.verifyTokenHash(rawToken, offer.verificationTokenHash)) {
        return res.status(404).json({
          success: false,
          verificationStatus: 'invalid',
          qrVerified: false,
          message: 'Invalid or tampered verification token. This QR code could not be authenticated.',
        });
      }
      qrVerified = true;
    }

    // Record verification audit counters without blocking response on transient errors
    OfferLetter.updateOne(
      { _id: offer._id },
      { $inc: { verificationCount: 1 }, $set: { lastVerifiedAt: new Date() } }
    ).catch((err) => console.error('Offer verification counter update failed:', err.message));

    const publicOffer = serializePublicOffer(offer);

    if (offer.status === 'revoked') {
      return res.status(200).json({
        success: true,
        verificationStatus: 'revoked',
        qrVerified,
        message: 'This internship offer letter has been revoked by SUJJU Software Solutions.',
        offer: publicOffer,
      });
    }

    return res.status(200).json({
      success: true,
      verificationStatus: 'verified',
      qrVerified,
      message: 'This internship offer letter is authentic and officially verified.',
      offer: publicOffer,
    });
  } catch (error) {
    console.error('Offer verification error:', error.message);
    return res.status(500).json({
      success: false,
      verificationStatus: 'invalid',
      message: 'Server error while verifying offer letter.',
    });
  }
};

// @desc    Create or sync an internship offer letter from Google Sheets/Docs or Admin Dashboard
// @route   POST /api/offers/sync  OR  POST /api/offers
// @access  Webhook (X-Webhook-Secret) or Admin JWT
const syncOffer = async (req, res) => {
  try {
    const {
      offerId,
      candidateName,
      candidateEmail,
      collegeName = '',
      rollNumber = '',
      internshipRole,
      department = '',
      duration = '',
      mode = 'Remote',
      stipend = 'Unpaid',
      startDate,
      endDate = null,
      issuedDate,
      issuedBy = 'SUJJU Software Solutions',
      status = 'active',
      revokedReason = '',
      source = {},
      regenerateToken = false,
    } = req.body;

    if (!candidateName || !candidateEmail || !internshipRole || !startDate) {
      return res.status(400).json({
        success: false,
        message: 'candidateName, candidateEmail, internshipRole, and startDate are required.',
      });
    }

    const parsedStartDate = new Date(startDate);
    if (Number.isNaN(parsedStartDate.getTime())) {
      return res.status(400).json({ success: false, message: 'Invalid startDate format.' });
    }

    let parsedEndDate = null;
    if (endDate) {
      parsedEndDate = new Date(endDate);
      if (Number.isNaN(parsedEndDate.getTime())) {
        return res.status(400).json({ success: false, message: 'Invalid endDate format.' });
      }
    }

    let parsedIssuedDate = new Date();
    if (issuedDate) {
      const candidateIssued = new Date(issuedDate);
      if (!Number.isNaN(candidateIssued.getTime())) {
        parsedIssuedDate = candidateIssued;
      }
    }

    const normalizedMode = ALLOWED_MODES.includes(mode) ? mode : 'Remote';
    const normalizedStatus = String(status).toLowerCase() === 'revoked' ? 'revoked' : 'active';

    let finalOfferId = offerId ? String(offerId).trim().toUpperCase() : await OfferLetter.generateNextOfferId();
    if (!OFFER_ID_REGEX.test(finalOfferId)) {
      return res.status(400).json({
        success: false,
        message: 'Offer ID may only contain letters, numbers, hyphens, and underscores (4–64 characters).',
      });
    }

    const existing = await OfferLetter.findOne({ offerId: finalOfferId }).select('+verificationTokenHash');

    if (existing) {
      existing.candidateName = String(candidateName).trim();
      existing.candidateEmail = String(candidateEmail).trim().toLowerCase();
      existing.collegeName = String(collegeName).trim();
      existing.rollNumber = String(rollNumber).trim();
      existing.internshipRole = String(internshipRole).trim();
      existing.department = String(department).trim();
      existing.duration = String(duration).trim();
      existing.mode = normalizedMode;
      existing.stipend = String(stipend || 'Unpaid').trim();
      existing.startDate = parsedStartDate;
      existing.endDate = parsedEndDate;
      existing.issuedDate = parsedIssuedDate;
      existing.issuedBy = String(issuedBy || 'SUJJU Software Solutions').trim();

      if (normalizedStatus === 'revoked' && existing.status !== 'revoked') {
        existing.status = 'revoked';
        existing.revokedAt = new Date();
        existing.revokedReason = String(revokedReason || '').trim();
      } else if (normalizedStatus === 'active') {
        existing.status = 'active';
        existing.revokedAt = null;
        existing.revokedReason = '';
      } else if (normalizedStatus === 'revoked' && revokedReason) {
        existing.revokedReason = String(revokedReason).trim();
      }

      if (source && typeof source === 'object') {
        existing.source = {
          sheetId: source.sheetId ?? existing.source?.sheetId ?? '',
          sheetRowNumber: source.sheetRowNumber ?? existing.source?.sheetRowNumber ?? null,
          googleDocId: source.googleDocId ?? existing.source?.googleDocId ?? '',
          pdfUrl: source.pdfUrl ?? existing.source?.pdfUrl ?? '',
        };
      }

      let rawToken;
      let verifyUrl;
      if (regenerateToken) {
        rawToken = OfferLetter.generateRawToken();
        existing.verificationTokenHash = OfferLetter.hashToken(rawToken);
        verifyUrl = buildVerifyUrl(existing.offerId, rawToken);
      }

      await existing.save();

      return res.status(200).json({
        success: true,
        updated: true,
        message: 'Offer letter record synced successfully.',
        offerId: existing.offerId,
        ...(rawToken ? { verificationToken: rawToken, verifyUrl } : {}),
        offer: serializePublicOffer(existing),
      });
    }

    const rawToken = OfferLetter.generateRawToken();
    const tokenHash = OfferLetter.hashToken(rawToken);

    const created = await OfferLetter.create({
      offerId: finalOfferId,
      verificationTokenHash: tokenHash,
      candidateName: String(candidateName).trim(),
      candidateEmail: String(candidateEmail).trim().toLowerCase(),
      collegeName: String(collegeName).trim(),
      rollNumber: String(rollNumber).trim(),
      internshipRole: String(internshipRole).trim(),
      department: String(department).trim(),
      duration: String(duration).trim(),
      mode: normalizedMode,
      stipend: String(stipend || 'Unpaid').trim(),
      startDate: parsedStartDate,
      endDate: parsedEndDate,
      issuedDate: parsedIssuedDate,
      issuedBy: String(issuedBy || 'SUJJU Software Solutions').trim(),
      status: normalizedStatus,
      revokedAt: normalizedStatus === 'revoked' ? new Date() : null,
      revokedReason: normalizedStatus === 'revoked' ? String(revokedReason || '').trim() : '',
      source: {
        sheetId: source?.sheetId || '',
        sheetRowNumber: source?.sheetRowNumber ?? null,
        googleDocId: source?.googleDocId || '',
        pdfUrl: source?.pdfUrl || '',
      },
    });

    const verifyUrl = buildVerifyUrl(created.offerId, rawToken);

    return res.status(201).json({
      success: true,
      created: true,
      message: 'Offer letter created and registered for verification.',
      offerId: created.offerId,
      verificationToken: rawToken,
      verifyUrl,
      offer: serializePublicOffer(created),
    });
  } catch (error) {
    console.error('Offer sync error:', error.message);
    return res.status(500).json({
      success: false,
      message: `Server error while syncing offer letter: ${error.message}`,
    });
  }
};

// @desc    Revoke or reinstate an offer letter
// @route   PATCH /api/offers/:offerId/status
// @access  Webhook (X-Webhook-Secret) or Admin JWT
const updateOfferStatus = async (req, res) => {
  try {
    const normalizedId = String(req.params.offerId || '').trim().toUpperCase();
    const { status, revokedReason = '' } = req.body;

    if (!OFFER_ID_REGEX.test(normalizedId)) {
      return res.status(400).json({ success: false, message: 'Invalid Offer ID format.' });
    }

    const normalizedStatus = String(status || '').toLowerCase();
    if (!['active', 'revoked'].includes(normalizedStatus)) {
      return res.status(400).json({
        success: false,
        message: 'Status must be either "active" or "revoked".',
      });
    }

    const offer = await OfferLetter.findOne({ offerId: normalizedId });
    if (!offer) {
      return res.status(404).json({ success: false, message: 'Offer letter not found.' });
    }

    offer.status = normalizedStatus;
    if (normalizedStatus === 'revoked') {
      offer.revokedAt = new Date();
      offer.revokedReason = String(revokedReason || '').trim();
    } else {
      offer.revokedAt = null;
      offer.revokedReason = '';
    }

    await offer.save();

    return res.status(200).json({
      success: true,
      message:
        normalizedStatus === 'revoked'
          ? `Offer ${offer.offerId} has been revoked.`
          : `Offer ${offer.offerId} has been reinstated as active.`,
      offer: serializePublicOffer(offer),
    });
  } catch (error) {
    console.error('Update offer status error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Server error while updating offer status.',
    });
  }
};

// @desc    List all internship offer letters (Admin Dashboard)
// @route   GET /api/offers
// @access  Private (Admin)
const listOffers = async (req, res) => {
  try {
    const { search = '', status = '' } = req.query;
    const filter = {};

    if (['active', 'revoked'].includes(String(status).toLowerCase())) {
      filter.status = String(status).toLowerCase();
    }

    if (search && String(search).trim()) {
      const escaped = String(search)
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [
        { offerId: regex },
        { candidateName: regex },
        { candidateEmail: regex },
        { collegeName: regex },
        { rollNumber: regex },
        { internshipRole: regex },
      ];
    }

    const [offers, totalCount, activeCount, revokedCount] = await Promise.all([
      OfferLetter.find(filter).sort({ createdAt: -1 }).limit(200).lean(),
      OfferLetter.countDocuments(),
      OfferLetter.countDocuments({ status: 'active' }),
      OfferLetter.countDocuments({ status: 'revoked' }),
    ]);

    return res.status(200).json({
      success: true,
      stats: { total: totalCount, active: activeCount, revoked: revokedCount },
      offers,
    });
  } catch (error) {
    console.error('List offers error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Server error while fetching offer letters.',
    });
  }
};

module.exports = {
  verifyOffer,
  syncOffer,
  updateOfferStatus,
  listOffers,
};
