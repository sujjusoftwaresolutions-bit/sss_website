import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  ShieldCheck,
  ShieldAlert,
  AlertCircle,
  Loader2,
  Award,
  Briefcase,
  QrCode,
  Calendar,
  Building2,
  User,
  Clock,
  MapPin,
} from 'lucide-react';
import { useSearchParams, useParams } from 'react-router-dom';
import axios from 'axios';
import SEO from '../components/SEO';

const API_BASE =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.PROD ? 'https://sss-website.onrender.com/api' : 'http://localhost:5000/api');

const formatDate = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const VerifyCertificate = ({ defaultMode = 'certificate' }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { offerId: routeOfferId } = useParams();

  const initialTypeParam = searchParams.get('type');
  const initialIdParam = routeOfferId || searchParams.get('offerId') || searchParams.get('id') || '';
  const initialTokenParam = searchParams.get('token') || '';
  const looksLikeOffer =
    defaultMode === 'offer' ||
    initialTypeParam === 'offer' ||
    Boolean(routeOfferId) ||
    Boolean(searchParams.get('offerId')) ||
    Boolean(initialTokenParam) ||
    initialIdParam.toUpperCase().startsWith('SSS-OFR');

  const [mode, setMode] = useState(looksLikeOffer ? 'offer' : 'certificate');

  // Certificate verification state (existing flow preserved)
  const [certId, setCertId] = useState(!looksLikeOffer ? initialIdParam : '');
  const [certLoading, setCertLoading] = useState(false);
  const [downloadLoading, setDownloadLoading] = useState(false);
  const [certResult, setCertResult] = useState(null);

  // Internship Offer Letter verification state
  const [offerIdInput, setOfferIdInput] = useState(looksLikeOffer ? initialIdParam : '');
  const [offerToken, setOfferToken] = useState(looksLikeOffer ? initialTokenParam : '');
  const [offerLoading, setOfferLoading] = useState(false);
  const [offerResult, setOfferResult] = useState(null);

  const verifyCertificateById = useCallback(async (idToVerify) => {
    const trimmed = idToVerify.trim();
    if (!trimmed) return;

    // Auto-switch if user enters an Offer ID inside the Certificate tab
    if (trimmed.toUpperCase().startsWith('SSS-OFR')) {
      setMode('offer');
      setOfferIdInput(trimmed.toUpperCase());
      setOfferToken('');
      verifyOfferById(trimmed, '');
      return;
    }

    setCertLoading(true);
    setCertResult(null);

    try {
      const response = await axios.get(`${API_BASE}/certificates/${encodeURIComponent(trimmed)}`);
      setCertResult({ status: 'success', data: response.data });
    } catch (error) {
      setCertResult({
        status: 'error',
        message: error.response?.data?.message || 'Certificate not found or invalid ID.',
      });
    } finally {
      setCertLoading(false);
    }
  }, []);

  const verifyOfferById = useCallback(async (idToVerify, tokenToVerify = '') => {
    const trimmedId = String(idToVerify || '').trim().toUpperCase();
    const trimmedToken = String(tokenToVerify || '').trim();
    if (!trimmedId) return;

    setOfferLoading(true);
    setOfferResult(null);

    try {
      const query = trimmedToken ? `?token=${encodeURIComponent(trimmedToken)}` : '';
      const response = await axios.get(`${API_BASE}/offers/verify/${encodeURIComponent(trimmedId)}${query}`);
      const payload = response.data;

      setOfferResult({
        verificationStatus: payload.verificationStatus || (payload.offer?.status === 'revoked' ? 'revoked' : 'verified'),
        qrVerified: Boolean(payload.qrVerified),
        message: payload.message,
        offer: payload.offer,
      });
    } catch (error) {
      const errData = error.response?.data;
      setOfferResult({
        verificationStatus: errData?.verificationStatus || 'invalid',
        qrVerified: false,
        message:
          errData?.message ||
          'Offer letter not found or verification token is invalid. Please double-check your Offer ID.',
        offer: null,
      });
    } finally {
      setOfferLoading(false);
    }
  }, []);

  // Auto-verify when opened via QR code or deep link
  useEffect(() => {
    const typeParam = searchParams.get('type');
    const qOfferId = routeOfferId || searchParams.get('offerId') || searchParams.get('id') || '';
    const qToken = searchParams.get('token') || '';

    const isOfferLink =
      defaultMode === 'offer' ||
      typeParam === 'offer' ||
      Boolean(routeOfferId) ||
      Boolean(searchParams.get('offerId')) ||
      Boolean(qToken) ||
      qOfferId.toUpperCase().startsWith('SSS-OFR');

    if (isOfferLink) {
      setMode('offer');
      if (qOfferId) {
        setOfferIdInput(qOfferId);
        setOfferToken(qToken);
        verifyOfferById(qOfferId, qToken);
      }
    } else if (qOfferId) {
      setMode('certificate');
      setCertId(qOfferId);
      verifyCertificateById(qOfferId);
    }
  }, [defaultMode, routeOfferId, searchParams, verifyCertificateById, verifyOfferById]);

  const handleModeSwitch = (nextMode) => {
    setMode(nextMode);
    if (nextMode === 'certificate') {
      setOfferResult(null);
      if (searchParams.get('type') === 'offer') {
        setSearchParams({});
      }
    } else {
      setCertResult(null);
    }
  };

  const handleVerifyCertificate = async (e) => {
    e.preventDefault();
    await verifyCertificateById(certId);
  };

  const handleVerifyOffer = async (e) => {
    e.preventDefault();
    // If user manually edits the Offer ID away from the scanned QR ID, drop stale token
    const urlId = (routeOfferId || searchParams.get('offerId') || searchParams.get('id') || '').toUpperCase();
    const tokenToSend = offerIdInput.trim().toUpperCase() === urlId ? offerToken : '';
    await verifyOfferById(offerIdInput, tokenToSend);
  };

  const handleDownload = async (certificateId) => {
    setDownloadLoading(true);
    try {
      const response = await fetch(`${API_BASE}/certificates/download/${encodeURIComponent(certificateId)}`);

      if (!response.ok) {
        let errMsg = 'Download failed. Please try again.';
        try {
          const err = await response.json();
          errMsg = err.message || errMsg;
        } catch (e) {}
        alert(errMsg);
        return;
      }

      const disposition = response.headers.get('Content-Disposition');
      let filename = `Certificate_${certificateId}`;
      if (disposition) {
        const match = disposition.match(/filename="?([^"]+)"?/);
        if (match) filename = match[1];
      } else {
        const contentType = response.headers.get('Content-Type') || '';
        if (contentType.includes('png')) filename += '.png';
        else if (contentType.includes('jpeg') || contentType.includes('jpg')) filename += '.jpg';
        else filename += '.pdf';
      }

      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch (error) {
      console.error('Download failed:', error);
      alert('Download failed. Please try again.');
    } finally {
      setDownloadLoading(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="min-h-screen bg-[#050B14] pt-[120px] pb-24 px-4 md:px-8 flex flex-col items-center relative overflow-hidden"
    >
      <SEO
        title={
          mode === 'offer'
            ? 'Verify Internship Offer Letter | SUJJU Software Solutions'
            : 'Verify Certificate | SUJJU Software Solutions'
        }
        description="Verify the authenticity of SUJJU Software Solutions certificates and internship offer letters."
      />

      {/* Ambient Brand Glow */}
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[35%] h-[35%] rounded-full bg-brand-gold/10 blur-[120px]" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[35%] h-[35%] rounded-full bg-brand-gold/10 blur-[120px]" />
      </div>

      <div className="w-full max-w-3xl mx-auto flex flex-col items-center relative z-10">
        {/* Header */}
        <div className="text-center mb-8 w-full">
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 200, damping: 20 }}
            className="w-20 h-20 bg-brand-gold/20 rounded-full flex items-center justify-center mx-auto mb-6 shadow-[0_0_30px_rgba(212,175,55,0.3)] border border-brand-gold/30"
          >
            {mode === 'offer' ? (
              <Briefcase className="w-9 h-9 text-brand-gold" />
            ) : (
              <ShieldCheck className="w-10 h-10 text-brand-gold" />
            )}
          </motion.div>
          <motion.h1
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.1 }}
            className="text-3xl md:text-5xl font-outfit font-extrabold text-white mb-4"
          >
            {mode === 'offer' ? 'Internship Offer Verification' : 'Certificate Verification'}
          </motion.h1>
          <motion.p
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.2 }}
            className="text-gray-400 text-lg max-w-xl mx-auto"
          >
            {mode === 'offer'
              ? 'Verify an official SUJJU Software Solutions internship offer letter by Offer ID or QR code.'
              : 'Enter a certificate ID below to verify its authenticity and download your official certificate.'}
          </motion.p>
        </div>

        {/* Mode Toggle Tabs */}
        <motion.div
          initial={{ y: 15, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.25 }}
          className="inline-flex bg-white/5 border border-white/10 p-1.5 rounded-2xl mb-8 backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => handleModeSwitch('certificate')}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-outfit font-semibold text-sm md:text-base transition-all ${
              mode === 'certificate'
                ? 'text-brand-navy shadow-[0_4px_15px_rgba(212,175,55,0.3)]'
                : 'text-gray-300 hover:text-white'
            }`}
            style={
              mode === 'certificate'
                ? { background: 'linear-gradient(135deg, #F4C542 0%, #D4AF37 100%)' }
                : undefined
            }
          >
            <Award className="w-4 h-4" />
            Certificate
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch('offer')}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-outfit font-semibold text-sm md:text-base transition-all ${
              mode === 'offer'
                ? 'text-brand-navy shadow-[0_4px_15px_rgba(212,175,55,0.3)]'
                : 'text-gray-300 hover:text-white'
            }`}
            style={
              mode === 'offer'
                ? { background: 'linear-gradient(135deg, #F4C542 0%, #D4AF37 100%)' }
                : undefined
            }
          >
            <Briefcase className="w-4 h-4" />
            Internship Offer Letter
          </button>
        </motion.div>

        {/* ─── CERTIFICATE VERIFICATION TAB ──────────────────────────────────── */}
        {mode === 'certificate' && (
          <>
            <motion.div
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.3 }}
              className="w-full bg-white/5 border border-white/10 rounded-2xl p-6 md:p-10 backdrop-blur-sm"
            >
              <form onSubmit={handleVerifyCertificate} className="flex flex-col md:flex-row gap-4">
                <div className="relative flex-1">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <Search className="h-5 w-5 text-gray-400" />
                  </div>
                  <input
                    type="text"
                    value={certId}
                    onChange={(e) => setCertId(e.target.value)}
                    placeholder="Enter Certificate ID e.g. SSS_3245"
                    className="w-full bg-[#03070C] border border-white/20 rounded-xl py-4 pl-12 pr-4 text-white placeholder-gray-500 focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold transition-colors"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={certLoading || !certId.trim()}
                  className="py-4 px-8 rounded-xl font-bold text-brand-navy shadow-[0_4px_15px_rgba(212,175,55,0.3)] hover:scale-[1.02] active:scale-95 transition-all disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2"
                  style={{ background: 'linear-gradient(135deg, #F4C542 0%, #D4AF37 100%)' }}
                >
                  {certLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Verify Now'}
                </button>
              </form>
            </motion.div>

            <div className="w-full mt-8">
              <AnimatePresence mode="wait">
                {certResult?.status === 'error' && (
                  <motion.div
                    key="cert-error"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="bg-red-500/10 border border-red-500/20 rounded-2xl p-6 flex flex-col items-center justify-center text-center gap-3"
                  >
                    <AlertCircle className="w-10 h-10 text-red-500" />
                    <h3 className="text-xl font-outfit font-bold text-red-500">Verification Failed</h3>
                    <p className="text-red-200">{certResult.message}</p>
                  </motion.div>
                )}

                {certResult?.status === 'success' && (
                  <motion.div
                    key="cert-success"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="bg-green-500/10 border border-green-500/20 rounded-2xl p-6 md:p-8 flex flex-col items-center"
                  >
                    <div className="flex items-center gap-3 mb-6">
                      <ShieldCheck className="w-8 h-8 text-green-500" />
                      <h3 className="text-2xl font-outfit font-bold text-green-500">Certificate Verified ✓</h3>
                    </div>

                    <div className="w-full bg-black/40 rounded-xl p-6 mb-6">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <p className="text-gray-400 text-sm">Certificate ID</p>
                          <p className="text-white font-mono font-medium text-lg">{certResult.data.certificateId}</p>
                        </div>
                        <div>
                          <p className="text-gray-400 text-sm">Issued To</p>
                          <p className="text-white font-medium text-lg">{certResult.data.studentName}</p>
                        </div>
                        <div>
                          <p className="text-gray-400 text-sm">Course</p>
                          <p className="text-white font-medium text-lg">
                            {certResult.data.course || certResult.data.courseName}
                          </p>
                        </div>
                        <div>
                          <p className="text-gray-400 text-sm">Issue Date</p>
                          <p className="text-white font-medium text-lg">
                            {formatDate(certResult.data.issuedDate || certResult.data.issueDate)}
                          </p>
                        </div>
                        <div>
                          <p className="text-gray-400 text-sm">Status</p>
                          <span className="inline-block bg-green-500/20 text-green-400 font-bold px-3 py-1 rounded-full text-sm">
                            {certResult.data.status?.toUpperCase() || 'VALID'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {certResult.data.certificateURL && (
                      <button
                        onClick={() => handleDownload(certResult.data.certificateId)}
                        disabled={downloadLoading}
                        className="flex items-center gap-2 py-3 px-8 rounded-xl font-bold text-brand-navy disabled:opacity-70"
                        style={{ background: 'linear-gradient(135deg, #F4C542 0%, #D4AF37 100%)' }}
                      >
                        {downloadLoading ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin" /> Downloading...
                          </>
                        ) : (
                          'Download Certificate'
                        )}
                      </button>
                    )}

                    <p className="text-gray-400 text-sm mt-6 text-center max-w-lg">
                      This certificate is officially verified and tamper-proof by SUJJU Software Solutions.
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </>
        )}

        {/* ─── INTERNSHIP OFFER LETTER VERIFICATION TAB ──────────────────────── */}
        {mode === 'offer' && (
          <>
            <motion.div
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.1 }}
              className="w-full bg-white/5 border border-white/10 rounded-2xl p-6 md:p-10 backdrop-blur-sm"
            >
              <form onSubmit={handleVerifyOffer} className="flex flex-col md:flex-row gap-4">
                <div className="relative flex-1">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <Search className="h-5 w-5 text-gray-400" />
                  </div>
                  <input
                    type="text"
                    value={offerIdInput}
                    onChange={(e) => setOfferIdInput(e.target.value)}
                    placeholder="Enter Offer ID e.g. SSS-OFR-2026-0001"
                    className="w-full bg-[#03070C] border border-white/20 rounded-xl py-4 pl-12 pr-4 text-white placeholder-gray-500 focus:outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold transition-colors uppercase font-mono"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={offerLoading || !offerIdInput.trim()}
                  className="py-4 px-8 rounded-xl font-bold text-brand-navy shadow-[0_4px_15px_rgba(212,175,55,0.3)] hover:scale-[1.02] active:scale-95 transition-all disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2 shrink-0"
                  style={{ background: 'linear-gradient(135deg, #F4C542 0%, #D4AF37 100%)' }}
                >
                  {offerLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Verify Offer'}
                </button>
              </form>

              <div className="mt-4 flex items-center gap-2 text-xs text-gray-400">
                <QrCode className="w-4 h-4 text-brand-gold shrink-0" />
                <span>
                  Scanning the QR code printed on an official SUJJU offer letter automatically verifies its cryptographic token.
                </span>
              </div>
            </motion.div>

            <div className="w-full mt-8">
              <AnimatePresence mode="wait">
                {/* INVALID OFFER */}
                {offerResult?.verificationStatus === 'invalid' && (
                  <motion.div
                    key="offer-invalid"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="bg-red-500/10 border border-red-500/30 rounded-2xl p-6 md:p-8 flex flex-col items-center text-center gap-3"
                  >
                    <div className="p-3 rounded-full bg-red-500/20">
                      <AlertCircle className="w-10 h-10 text-red-400" />
                    </div>
                    <span className="inline-block bg-red-500/20 text-red-300 font-bold px-4 py-1 rounded-full text-xs tracking-wider uppercase">
                      INVALID OFFER
                    </span>
                    <h3 className="text-2xl font-outfit font-bold text-red-400">Offer Verification Failed</h3>
                    <p className="text-red-200 max-w-lg">{offerResult.message}</p>
                    <p className="text-gray-400 text-xs mt-2">
                      Please check the Offer ID printed on the letter or scan the official QR code again.
                    </p>
                  </motion.div>
                )}

                {/* REVOKED OFFER */}
                {offerResult?.verificationStatus === 'revoked' && offerResult.offer && (
                  <motion.div
                    key="offer-revoked"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-6 md:p-8 flex flex-col items-center"
                  >
                    <div className="p-3 rounded-full bg-amber-500/20 mb-3">
                      <ShieldAlert className="w-10 h-10 text-amber-400" />
                    </div>
                    <span className="inline-block bg-amber-500/20 text-amber-300 border border-amber-400/30 font-bold px-4 py-1 rounded-full text-xs tracking-wider uppercase mb-2">
                      REVOKED
                    </span>
                    <h3 className="text-2xl font-outfit font-bold text-amber-400 text-center">
                      Offer Letter Revoked
                    </h3>
                    <p className="text-amber-100/90 text-center max-w-xl mt-2 mb-6">
                      {offerResult.message}
                    </p>

                    <div className="w-full bg-black/40 border border-amber-500/20 rounded-xl p-6">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <p className="text-gray-400 text-xs uppercase tracking-wider">Offer ID</p>
                          <p className="text-white font-mono font-semibold text-lg mt-0.5">
                            {offerResult.offer.offerId}
                          </p>
                        </div>
                        <div>
                          <p className="text-gray-400 text-xs uppercase tracking-wider">Candidate Name</p>
                          <p className="text-white font-semibold text-lg mt-0.5">
                            {offerResult.offer.candidateName}
                          </p>
                        </div>
                        <div>
                          <p className="text-gray-400 text-xs uppercase tracking-wider">Internship Role</p>
                          <p className="text-white font-medium mt-0.5">{offerResult.offer.internshipRole}</p>
                        </div>
                        <div>
                          <p className="text-gray-400 text-xs uppercase tracking-wider">Revoked Date</p>
                          <p className="text-amber-300 font-medium mt-0.5">
                            {formatDate(offerResult.offer.revokedAt)}
                          </p>
                        </div>
                        {offerResult.offer.revokedReason && (
                          <div className="md:col-span-2">
                            <p className="text-gray-400 text-xs uppercase tracking-wider">Reason</p>
                            <p className="text-amber-200 mt-0.5">{offerResult.offer.revokedReason}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* VERIFIED OFFER */}
                {offerResult?.verificationStatus === 'verified' && offerResult.offer && (
                  <motion.div
                    key="offer-verified"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="bg-green-500/10 border border-green-500/30 rounded-2xl p-6 md:p-8 flex flex-col items-center"
                  >
                    <div className="flex flex-wrap items-center justify-center gap-3 mb-3">
                      <ShieldCheck className="w-8 h-8 text-green-400" />
                      <h3 className="text-2xl font-outfit font-bold text-green-400">
                        Internship Offer Verified ✓
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-2 mb-6">
                      <span className="inline-flex items-center gap-1.5 bg-green-500/20 text-green-300 border border-green-400/30 font-bold px-3.5 py-1 rounded-full text-xs tracking-wider uppercase">
                        VERIFIED &amp; ACTIVE
                      </span>
                      {offerResult.qrVerified ? (
                        <span className="inline-flex items-center gap-1.5 bg-brand-gold/20 text-brand-gold border border-brand-gold/40 font-semibold px-3.5 py-1 rounded-full text-xs">
                          <QrCode className="w-3.5 h-3.5" />
                          QR Token Cryptographically Authenticated
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 bg-white/10 text-gray-300 border border-white/10 font-medium px-3.5 py-1 rounded-full text-xs">
                          Verified via Offer ID
                        </span>
                      )}
                    </div>

                    <div className="w-full bg-black/40 border border-white/10 rounded-xl p-6 mb-6">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        <div>
                          <p className="text-gray-400 text-xs uppercase tracking-wider">Offer ID</p>
                          <p className="text-brand-gold font-mono font-bold text-lg mt-0.5">
                            {offerResult.offer.offerId}
                          </p>
                        </div>
                        <div>
                          <p className="text-gray-400 text-xs uppercase tracking-wider flex items-center gap-1">
                            <User className="w-3.5 h-3.5" /> Candidate Name
                          </p>
                          <p className="text-white font-semibold text-lg mt-0.5">
                            {offerResult.offer.candidateName}
                          </p>
                        </div>
                        <div>
                          <p className="text-gray-400 text-xs uppercase tracking-wider flex items-center gap-1">
                            <Briefcase className="w-3.5 h-3.5" /> Internship Role
                          </p>
                          <p className="text-white font-medium text-base mt-0.5">
                            {offerResult.offer.internshipRole}
                          </p>
                        </div>
                        {offerResult.offer.collegeName && (
                          <div>
                            <p className="text-gray-400 text-xs uppercase tracking-wider flex items-center gap-1">
                              <Building2 className="w-3.5 h-3.5" /> College
                            </p>
                            <p className="text-white font-medium text-base mt-0.5">
                              {offerResult.offer.collegeName}
                            </p>
                          </div>
                        )}
                        {offerResult.offer.rollNumber && (
                          <div>
                            <p className="text-gray-400 text-xs uppercase tracking-wider">Roll Number</p>
                            <p className="text-white font-mono text-base mt-0.5">
                              {offerResult.offer.rollNumber}
                            </p>
                          </div>
                        )}
                        {offerResult.offer.department && (
                          <div>
                            <p className="text-gray-400 text-xs uppercase tracking-wider">Department</p>
                            <p className="text-white font-medium text-base mt-0.5">
                              {offerResult.offer.department}
                            </p>
                          </div>
                        )}
                        <div>
                          <p className="text-gray-400 text-xs uppercase tracking-wider flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" /> Start Date
                          </p>
                          <p className="text-white font-medium text-base mt-0.5">
                            {formatDate(offerResult.offer.startDate)}
                          </p>
                        </div>
                        {offerResult.offer.endDate && (
                          <div>
                            <p className="text-gray-400 text-xs uppercase tracking-wider flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5" /> End Date
                            </p>
                            <p className="text-white font-medium text-base mt-0.5">
                              {formatDate(offerResult.offer.endDate)}
                            </p>
                          </div>
                        )}
                        {offerResult.offer.duration && (
                          <div>
                            <p className="text-gray-400 text-xs uppercase tracking-wider flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" /> Duration
                            </p>
                            <p className="text-white font-medium text-base mt-0.5">
                              {offerResult.offer.duration}
                            </p>
                          </div>
                        )}
                        <div>
                          <p className="text-gray-400 text-xs uppercase tracking-wider flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5" /> Work Mode
                          </p>
                          <p className="text-white font-medium text-base mt-0.5">
                            {offerResult.offer.mode || 'Remote'}
                          </p>
                        </div>
                        <div>
                          <p className="text-gray-400 text-xs uppercase tracking-wider">Issued Date</p>
                          <p className="text-white font-medium text-base mt-0.5">
                            {formatDate(offerResult.offer.issuedDate)}
                          </p>
                        </div>
                        <div>
                          <p className="text-gray-400 text-xs uppercase tracking-wider">Issued By</p>
                          <p className="text-white font-medium text-base mt-0.5">
                            {offerResult.offer.issuedBy || 'SUJJU Software Solutions'}
                          </p>
                        </div>
                      </div>
                    </div>

                    <p className="text-gray-400 text-sm text-center max-w-lg">
                      This internship offer letter is officially issued and authenticated by SUJJU Software Solutions.
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </>
        )}
      </div>
    </motion.div>
  );
};

export default VerifyCertificate;
