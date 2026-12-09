const QRCode = require('qrcode');
const OfferLetter = require('../models/OfferLetter');

const OFFICIAL_QR_VERIFY_URL = 'https://sujjusoftwaresolutions.com/verify-certificate';
const OFFER_ID_REGEX = /^[A-Z0-9_-]{4,64}$/;
const TOKEN_HEX_REGEX = /^[a-fA-F0-9]{32,128}$/;
const ALLOWED_MODES = ['Remote', 'On-site', 'Hybrid'];
const ALLOWED_STATUSES = ['pending', 'active', 'revoked'];

const getVerifyBaseUrl = () => {
  const configured = process.env.OFFER_VERIFY_BASE_URL || OFFICIAL_QR_VERIFY_URL;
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

const normalizeDetail = (val) =>
  String(val || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

const getActorLabel = (req) => {
  if (req.user?.email) return req.user.email;
  if (req.authSource === 'webhook') return 'google-sheets-webhook';
  return 'system';
};

/**
 * Public-safe projection: never exposes confidential student PII (email, rollNumber,
 * stipend), private Drive/Sheet metadata, history logs, or verificationTokenHash.
 */
const serializePublicOffer = (offer) => ({
  offerId: offer.offerId,
  candidateName: offer.candidateName,
  collegeName: offer.collegeName || '',
  internshipRole: offer.internshipRole,
  domain: offer.domain || 'Software Development',
  department: offer.department || '',
  duration: offer.duration || '',
  mode: offer.mode || 'Remote',
  startDate: offer.startDate,
  endDate: offer.endDate,
  issuedDate: offer.issuedDate,
  issuedBy: offer.issuedBy || 'SUJJU Software Solutions',
  status: offer.status,
  revokedAt: offer.status === 'revoked' ? offer.revokedAt : null,
  revokedReason: offer.status === 'revoked' ? offer.revokedReason || '' : '',
});

const matchesManualVerificationDetail = (offer, providedDetail) => {
  const normalizedInput = normalizeDetail(providedDetail);
  if (!normalizedInput) return false;

  const candidates = [
    normalizeDetail(offer.candidateName),
    normalizeDetail(offer.rollNumber),
    normalizeDetail(offer.candidateEmail),
  ].filter(Boolean);

  return candidates.includes(normalizedInput);
};

// @desc    Publicly verify an internship offer letter via QR token OR Offer ID + verification detail
// @route   GET /api/offers/verify  OR  GET /api/offers/verify/:offerId
// @access  Public
const verifyOffer = async (req, res) => {
  try {
    const rawOfferId = req.params.offerId || req.query.offerId || req.query.id || '';
    const normalizedId = String(rawOfferId).trim().toUpperCase();
    const rawToken = req.query.token ? String(req.query.token).trim() : '';
    const manualDetail =
      req.query.detail ||
      req.query.verificationDetail ||
      req.query.name ||
      req.query.rollNumber ||
      req.query.email ||
      '';

    if (!normalizedId || !OFFER_ID_REGEX.test(normalizedId)) {
      return res.status(400).json({
        success: false,
        verificationStatus: 'invalid',
        qrVerified: false,
        message: 'Invalid Offer ID format. Please enter a valid Offer ID (e.g. SSS-OFR-2026-0001).',
      });
    }

    const offer = await OfferLetter.findOne({ offerId: normalizedId }).select('+verificationTokenHash');
    if (!offer) {
      return res.status(404).json({
        success: false,
        verificationStatus: 'not_found',
        qrVerified: false,
        message: 'Offer ID not found in the official SUJJU Software Solutions registry.',
      });
    }

    let qrVerified = false;
    let verificationMethod = 'manual';

    if (rawToken) {
      verificationMethod = 'qr';
      if (!TOKEN_HEX_REGEX.test(rawToken) || !OfferLetter.verifyTokenHash(rawToken, offer.verificationTokenHash)) {
        return res.status(400).json({
          success: false,
          verificationStatus: 'invalid',
          qrVerified: false,
          verificationMethod,
          message: 'Invalid or tampered QR verification token. This document could not be authenticated.',
        });
      }
      qrVerified = true;
    } else {
      if (!String(manualDetail).trim()) {
        return res.status(400).json({
          success: false,
          verificationStatus: 'invalid',
          qrVerified: false,
          verificationMethod,
          message:
            'Additional verification detail is required for manual lookup (enter Candidate Name, Roll Number, or Email).',
        });
      }

      if (!matchesManualVerificationDetail(offer, manualDetail)) {
        return res.status(400).json({
          success: false,
          verificationStatus: 'invalid',
          qrVerified: false,
          verificationMethod,
          message: 'Verification detail does not match our official record for this Offer ID.',
        });
      }
    }

    // Record verification audit counters asynchronously
    OfferLetter.updateOne(
      { _id: offer._id },
      { $inc: { verificationCount: 1 }, $set: { lastVerifiedAt: new Date() } }
    ).catch((err) => console.error('Offer verification counter update failed:', err.message));

    if (offer.status === 'pending') {
      return res.status(200).json({
        success: false,
        verificationStatus: 'invalid',
        qrVerified,
        verificationMethod,
        message: 'This internship offer letter is pending final issuance and is not yet active.',
        offer: null,
      });
    }

    const publicOffer = serializePublicOffer(offer);

    if (offer.status === 'revoked') {
      return res.status(200).json({
        success: true,
        verificationStatus: 'revoked',
        qrVerified,
        verificationMethod,
        message: 'This internship offer letter has been revoked by SUJJU Software Solutions.',
        offer: publicOffer,
      });
    }

    return res.status(200).json({
      success: true,
      verificationStatus: 'verified',
      qrVerified,
      verificationMethod,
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
// @route   POST /api/offers/sync  (upsert for same candidate)  OR  POST /api/offers (strict create, rejects duplicates)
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
      domain = 'Software Development',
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
      pdfUrl = '',
      regenerateToken = false,
      allowUpdate,
    } = req.body;

    const isSyncEndpoint = req.path === '/sync' || allowUpdate === true;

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
    const rawStatus = String(status || 'active').trim().toLowerCase();
    const normalizedStatus = ALLOWED_STATUSES.includes(rawStatus) ? rawStatus : 'active';
    const normalizedEmail = String(candidateEmail).trim().toLowerCase();
    const resolvedPdfUrl = String(source?.pdfUrl || pdfUrl || '').trim();
    const actor = getActorLabel(req);

    const finalOfferId = offerId
      ? String(offerId).trim().toUpperCase()
      : await OfferLetter.generateNextOfferId();

    if (!OFFER_ID_REGEX.test(finalOfferId)) {
      return res.status(400).json({
        success: false,
        message: 'Offer ID may only contain letters, numbers, hyphens, and underscores (4–64 characters).',
      });
    }

    const existing = await OfferLetter.findOne({ offerId: finalOfferId }).select('+verificationTokenHash');

    if (existing) {
      // Strictly prevent duplicate Offer IDs on direct create OR when email conflicts during sheet sync
      if (!isSyncEndpoint || existing.candidateEmail !== normalizedEmail) {
        return res.status(409).json({
          success: false,
          message: `Duplicate Offer ID: ${finalOfferId} is already assigned to another offer record.`,
        });
      }

      const previousStatus = existing.status;
      const previousPdfUrl = existing.source?.pdfUrl || '';

      existing.candidateName = String(candidateName).trim();
      existing.collegeName = String(collegeName).trim();
      existing.rollNumber = String(rollNumber).trim();
      existing.internshipRole = String(internshipRole).trim();
      existing.domain = String(domain || existing.domain || 'Software Development').trim();
      existing.department = String(department).trim();
      existing.duration = String(duration).trim();
      existing.mode = normalizedMode;
      existing.stipend = String(stipend || 'Unpaid').trim();
      existing.startDate = parsedStartDate;
      existing.endDate = parsedEndDate;
      existing.issuedDate = parsedIssuedDate;
      existing.issuedBy = String(issuedBy || 'SUJJU Software Solutions').trim();

      if (normalizedStatus === 'revoked' && previousStatus !== 'revoked') {
        existing.status = 'revoked';
        existing.revokedAt = new Date();
        existing.revokedReason = String(revokedReason || '').trim();
        existing.history.push({
          action: 'revoked',
          actor,
          note: existing.revokedReason || 'Revoked via sync',
          timestamp: new Date(),
        });
      } else if (normalizedStatus === 'active' && previousStatus !== 'active') {
        existing.status = 'active';
        existing.revokedAt = null;
        existing.revokedReason = '';
        existing.history.push({
          action: previousStatus === 'revoked' ? 'reinstated' : 'activated',
          actor,
          note: 'Status set to active via sync',
          timestamp: new Date(),
        });
      } else if (normalizedStatus === 'pending' && previousStatus !== 'pending') {
        existing.status = 'pending';
        existing.history.push({
          action: 'marked_pending',
          actor,
          note: 'Status set to pending via sync',
          timestamp: new Date(),
        });
      } else if (normalizedStatus === 'revoked' && revokedReason) {
        existing.revokedReason = String(revokedReason).trim();
      }

      existing.source = {
        sheetId: source?.sheetId ?? existing.source?.sheetId ?? '',
        sheetRowNumber: source?.sheetRowNumber ?? existing.source?.sheetRowNumber ?? null,
        googleDocId: source?.googleDocId ?? existing.source?.googleDocId ?? '',
        pdfUrl: resolvedPdfUrl || previousPdfUrl,
      };

      if (resolvedPdfUrl && resolvedPdfUrl !== previousPdfUrl) {
        existing.history.push({
          action: 'pdf_generated',
          actor,
          note: 'Offer PDF link linked from Google Docs',
          timestamp: new Date(),
        });
      } else if (previousStatus === normalizedStatus) {
        existing.history.push({
          action: 'synced',
          actor,
          note: 'Offer details synchronized',
          timestamp: new Date(),
        });
      }

      let rawToken;
      let verifyUrl;
      if (regenerateToken) {
        rawToken = OfferLetter.generateRawToken();
        existing.verificationTokenHash = OfferLetter.hashToken(rawToken);
        verifyUrl = buildVerifyUrl(existing.offerId, rawToken);
        existing.history.push({
          action: 'token_regenerated',
          actor,
          note: 'Verification QR token rotated',
          timestamp: new Date(),
        });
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

    const initialHistory = [
      {
        action: 'created',
        actor,
        note: `Offer ${finalOfferId} generated (${normalizedStatus})`,
        timestamp: new Date(),
      },
    ];
    if (resolvedPdfUrl) {
      initialHistory.push({
        action: 'pdf_generated',
        actor,
        note: 'Offer PDF URL attached on creation',
        timestamp: new Date(),
      });
    }

    const created = await OfferLetter.create({
      offerId: finalOfferId,
      verificationTokenHash: tokenHash,
      candidateName: String(candidateName).trim(),
      candidateEmail: normalizedEmail,
      collegeName: String(collegeName).trim(),
      rollNumber: String(rollNumber).trim(),
      internshipRole: String(internshipRole).trim(),
      domain: String(domain || 'Software Development').trim(),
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
        pdfUrl: resolvedPdfUrl,
      },
      history: initialHistory,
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
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'Duplicate Offer ID detected. Each offer letter must have a unique Offer ID.',
      });
    }
    console.error('Offer sync error:', error.message);
    return res.status(500).json({
      success: false,
      message: `Server error while syncing offer letter: ${error.message}`,
    });
  }
};

// @desc    Update offer letter status (pending / active / revoked)
// @route   PATCH /api/offers/:offerId/status
// @access  Webhook (X-Webhook-Secret) or Admin JWT
const updateOfferStatus = async (req, res) => {
  try {
    const normalizedId = String(req.params.offerId || '').trim().toUpperCase();
    const { status, revokedReason = '' } = req.body;

    if (!OFFER_ID_REGEX.test(normalizedId)) {
      return res.status(400).json({ success: false, message: 'Invalid Offer ID format.' });
    }

    const normalizedStatus = String(status || '').trim().toLowerCase();
    if (!ALLOWED_STATUSES.includes(normalizedStatus)) {
      return res.status(400).json({
        success: false,
        message: 'Status must be "active", "revoked", or "pending".',
      });
    }

    const offer = await OfferLetter.findOne({ offerId: normalizedId });
    if (!offer) {
      return res.status(404).json({ success: false, message: 'Offer letter not found.' });
    }

    const prevStatus = offer.status;
    const actor = getActorLabel(req);
    offer.status = normalizedStatus;

    if (normalizedStatus === 'revoked') {
      offer.revokedAt = new Date();
      offer.revokedReason = String(revokedReason || '').trim();
      offer.history.push({
        action: 'revoked',
        actor,
        note: offer.revokedReason || 'Offer revoked',
        timestamp: new Date(),
      });
    } else if (normalizedStatus === 'active') {
      offer.revokedAt = null;
      offer.revokedReason = '';
      offer.history.push({
        action: prevStatus === 'revoked' ? 'reinstated' : 'activated',
        actor,
        note: prevStatus === 'revoked' ? 'Offer reinstated as active' : 'Offer activated',
        timestamp: new Date(),
      });
    } else {
      offer.revokedAt = null;
      offer.revokedReason = '';
      offer.history.push({
        action: 'marked_pending',
        actor,
        note: 'Offer marked as pending',
        timestamp: new Date(),
      });
    }

    await offer.save();

    return res.status(200).json({
      success: true,
      message: `Offer ${offer.offerId} status updated to ${normalizedStatus}.`,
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

// @desc    List all internship offer letters with search & filters (Admin Dashboard)
// @route   GET /api/offers?search=&domain=&issueDate=&status=
// @access  Private (Admin)
const listOffers = async (req, res) => {
  try {
    const { search = '', status = '', domain = '', issueDate = '' } = req.query;
    const filter = {};

    if (ALLOWED_STATUSES.includes(String(status).trim().toLowerCase())) {
      filter.status = String(status).trim().toLowerCase();
    }

    if (domain && String(domain).trim()) {
      const escapedDomain = String(domain)
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.domain = new RegExp(`^${escapedDomain}$`, 'i');
    }

    if (issueDate && /^\d{4}-\d{2}-\d{2}$/.test(String(issueDate).trim())) {
      const dayStart = new Date(`${String(issueDate).trim()}T00:00:00.000Z`);
      const dayEnd = new Date(`${String(issueDate).trim()}T23:59:59.999Z`);
      if (!Number.isNaN(dayStart.getTime())) {
        filter.issuedDate = { $gte: dayStart, $lte: dayEnd };
      }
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
        { domain: regex },
      ];
    }

    const [offers, totalCount, activeCount, revokedCount, pendingCount, distinctDomains] = await Promise.all([
      OfferLetter.find(filter).sort({ issuedDate: -1, createdAt: -1 }).limit(300).lean(),
      OfferLetter.countDocuments(),
      OfferLetter.countDocuments({ status: 'active' }),
      OfferLetter.countDocuments({ status: 'revoked' }),
      OfferLetter.countDocuments({ status: 'pending' }),
      OfferLetter.distinct('domain'),
    ]);

    return res.status(200).json({
      success: true,
      stats: {
        total: totalCount,
        active: activeCount,
        revoked: revokedCount,
        pending: pendingCount,
      },
      domains: distinctDomains.filter(Boolean).sort((a, b) => a.localeCompare(b)),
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

// @desc    Generate QR PNG image for a verified offer on our own backend (no third-party QR service)
// @route   POST /api/offers/qr
// @access  Webhook (X-Webhook-Secret) or Admin JWT
const generateOfferQrImage = async (req, res) => {
  try {
    const normalizedId = String(req.body?.offerId || '').trim().toUpperCase();
    const rawToken = String(req.body?.verificationToken || '').trim();

    if (!normalizedId || !OFFER_ID_REGEX.test(normalizedId) || !rawToken || !TOKEN_HEX_REGEX.test(rawToken)) {
      return res.status(400).json({
        success: false,
        message: 'Valid offerId and verificationToken are required.',
      });
    }

    const offer = await OfferLetter.findOne({ offerId: normalizedId }).select('+verificationTokenHash');
    if (!offer) {
      return res.status(404).json({
        success: false,
        message: 'Offer letter not found.',
      });
    }

    if (!OfferLetter.verifyTokenHash(rawToken, offer.verificationTokenHash)) {
      return res.status(403).json({
        success: false,
        message: 'Verification token does not match this offer record.',
      });
    }

    const verifyUrl = buildVerifyUrl(offer.offerId, rawToken);
    const pngBuffer = await QRCode.toBuffer(verifyUrl, {
      type: 'png',
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#050B14',
        light: '#FFFFFF',
      },
    });

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(pngBuffer);
  } catch (error) {
    // Never log request body, raw token, or verification URL
    console.error('Offer QR image generation error:', error.name || 'Error');
    return res.status(500).json({
      success: false,
      message: 'Failed to generate verification QR image.',
    });
  }
};

module.exports = {
  verifyOffer,
  syncOffer,
  updateOfferStatus,
  listOffers,
  generateOfferQrImage,
  OFFICIAL_QR_VERIFY_URL,
};
