const crypto = require('crypto');
const mongoose = require('mongoose');

const offerHistoryEntrySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: [
        'created',
        'synced',
        'pdf_generated',
        'activated',
        'revoked',
        'reinstated',
        'marked_pending',
        'token_regenerated',
      ],
      required: true,
    },
    actor: {
      type: String,
      default: 'system',
      trim: true,
    },
    note: {
      type: String,
      default: '',
      trim: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const offerLetterSchema = new mongoose.Schema(
  {
    offerId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    verificationTokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
      select: false,
    },
    candidateName: {
      type: String,
      required: true,
      trim: true,
    },
    candidateEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    collegeName: {
      type: String,
      default: '',
      trim: true,
    },
    rollNumber: {
      type: String,
      default: '',
      trim: true,
    },
    internshipRole: {
      type: String,
      required: true,
      trim: true,
    },
    domain: {
      type: String,
      default: 'Software Development',
      trim: true,
      index: true,
    },
    department: {
      type: String,
      default: '',
      trim: true,
    },
    duration: {
      type: String,
      default: '',
      trim: true,
    },
    mode: {
      type: String,
      enum: ['Remote', 'On-site', 'Hybrid'],
      default: 'Remote',
    },
    stipend: {
      type: String,
      default: 'Unpaid',
      trim: true,
    },
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
      type: Date,
      default: null,
    },
    issuedDate: {
      type: Date,
      default: Date.now,
      index: true,
    },
    issuedBy: {
      type: String,
      default: 'SUJJU Software Solutions',
      trim: true,
    },
    status: {
      type: String,
      enum: ['pending', 'active', 'revoked'],
      default: 'active',
      index: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokedReason: {
      type: String,
      default: '',
      trim: true,
    },
    source: {
      sheetId: { type: String, default: '', trim: true },
      sheetRowNumber: { type: Number, default: null },
      googleDocId: { type: String, default: '', trim: true },
      pdfUrl: { type: String, default: '', trim: true },
    },
    history: {
      type: [offerHistoryEntrySchema],
      default: [],
    },
    verificationCount: {
      type: Number,
      default: 0,
    },
    lastVerifiedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

offerLetterSchema.statics.generateRawToken = function () {
  return crypto.randomBytes(32).toString('hex');
};

offerLetterSchema.statics.hashToken = function (rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
};

offerLetterSchema.statics.verifyTokenHash = function (rawToken, storedHash) {
  if (!rawToken || !storedHash) return false;
  const candidateHash = this.hashToken(rawToken);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

offerLetterSchema.statics.generateNextOfferId = async function () {
  const year = new Date().getFullYear();
  const prefix = `SSS-OFR-${year}-`;
  const latest = await this.findOne({ offerId: new RegExp(`^${prefix}\\d+$`) })
    .sort({ offerId: -1 })
    .select('offerId')
    .lean();

  let nextSeq = 1;
  if (latest?.offerId) {
    const parts = latest.offerId.split('-');
    const lastNum = parseInt(parts[parts.length - 1], 10);
    if (!Number.isNaN(lastNum)) {
      nextSeq = lastNum + 1;
    }
  }
  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
};

module.exports = mongoose.model('OfferLetter', offerLetterSchema);
