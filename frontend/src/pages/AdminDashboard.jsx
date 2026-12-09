import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ShieldCheck,
  PlusCircle,
  Search,
  Upload,
  CheckCircle2,
  User,
  Building2,
  Book,
  GraduationCap,
  Calendar,
  Clock,
  Award,
  AlertCircle,
  Briefcase,
  RefreshCw,
  Ban,
  RotateCcw,
  Copy,
  Check,
  ExternalLink,
  Eye,
  X,
  History,
  FileText,
} from 'lucide-react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import SEO from '../components/SEO';

const AdminDashboard = () => {
  const { user, token } = useAuth();
  const [activeTab, setActiveTab] = useState('generate'); // generate, view
  
  // Form State
  const [formData, setFormData] = useState({
    certificateId: '', // Optional auto-gen
    studentName: '',
    studentEmail: '',
    rollNumber: '',
    collegeName: '',
    department: '',
    year: '',
    course: '',
    duration: '30 Days',
    grade: 'A',
    issuedDate: new Date().toISOString().split('T')[0],
  });
  const [file, setFile] = useState(null);
  
  // Status State
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  // Offer Letters Tab State
  const [offers, setOffers] = useState([]);
  const [offerStats, setOfferStats] = useState({ total: 0, active: 0, revoked: 0, pending: 0 });
  const [offerDomains, setOfferDomains] = useState([]);
  const [offersLoading, setOffersLoading] = useState(false);
  const [offerSearch, setOfferSearch] = useState('');
  const [offerStatusFilter, setOfferStatusFilter] = useState('');
  const [offerDomainFilter, setOfferDomainFilter] = useState('');
  const [offerIssueDateFilter, setOfferIssueDateFilter] = useState('');
  const [selectedOffer, setSelectedOffer] = useState(null);
  const [offerError, setOfferError] = useState('');
  const [offerSuccess, setOfferSuccess] = useState('');
  const [showNewOfferForm, setShowNewOfferForm] = useState(false);
  const [createdVerifyUrl, setCreatedVerifyUrl] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [newOffer, setNewOffer] = useState({
    offerId: '',
    candidateName: '',
    candidateEmail: '',
    collegeName: '',
    rollNumber: '',
    internshipRole: '',
    domain: 'Software Development',
    department: '',
    duration: '8 Weeks',
    mode: 'Remote',
    stipend: 'Unpaid',
    status: 'active',
    startDate: new Date().toISOString().split('T')[0],
    endDate: '',
    pdfUrl: '',
  });

  const fetchOffers = async ({
    search = offerSearch,
    status = offerStatusFilter,
    domain = offerDomainFilter,
    issueDate = offerIssueDateFilter,
  } = {}) => {
    setOffersLoading(true);
    setOfferError('');
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (status) params.set('status', status);
      if (domain) params.set('domain', domain);
      if (issueDate) params.set('issueDate', issueDate);
      const response = await axios.get(`/offers?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.data.success) {
        const fetched = response.data.offers || [];
        setOffers(fetched);
        setOfferStats(response.data.stats || { total: 0, active: 0, revoked: 0, pending: 0 });
        setOfferDomains(response.data.domains || []);
        if (selectedOffer) {
          const updatedSelected = fetched.find((o) => o.offerId === selectedOffer.offerId);
          if (updatedSelected) setSelectedOffer(updatedSelected);
        }
      }
    } catch (err) {
      setOfferError(err.response?.data?.message || 'Failed to load offer letters');
    } finally {
      setOffersLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'offers' && token) {
      fetchOffers();
    }
  }, [activeTab, token]);

  const handleCreateOffer = async (e) => {
    e.preventDefault();
    setOfferError('');
    setOfferSuccess('');
    setCreatedVerifyUrl('');
    try {
      // Uses strict POST /offers so duplicate Offer IDs are rejected with 409
      const response = await axios.post('/offers', newOffer, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.data.success) {
        setOfferSuccess(`Offer ${response.data.offerId} created successfully.`);
        if (response.data.verifyUrl) {
          setCreatedVerifyUrl(response.data.verifyUrl);
        }
        setNewOffer({
          offerId: '',
          candidateName: '',
          candidateEmail: '',
          collegeName: '',
          rollNumber: '',
          internshipRole: '',
          domain: 'Software Development',
          department: '',
          duration: '8 Weeks',
          mode: 'Remote',
          stipend: 'Unpaid',
          status: 'active',
          startDate: new Date().toISOString().split('T')[0],
          endDate: '',
          pdfUrl: '',
        });
        fetchOffers();
      }
    } catch (err) {
      setOfferError(err.response?.data?.message || 'Failed to create offer letter');
    }
  };

  const handleToggleOfferStatus = async (offer, explicitNextStatus) => {
    const nextStatus = explicitNextStatus || (offer.status === 'active' ? 'revoked' : 'active');
    let revokedReason = '';
    if (nextStatus === 'revoked') {
      const input = window.prompt(`Enter revocation reason for ${offer.offerId} (optional):`, '');
      if (input === null) return;
      revokedReason = input;
    }

    setOfferError('');
    setOfferSuccess('');
    try {
      const response = await axios.patch(
        `/offers/${encodeURIComponent(offer.offerId)}/status`,
        { status: nextStatus, revokedReason },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (response.data.success) {
        setOfferSuccess(response.data.message);
        fetchOffers();
      }
    } catch (err) {
      setOfferError(err.response?.data?.message || 'Failed to update offer status');
    }
  };

  const handleClearOfferFilters = () => {
    setOfferSearch('');
    setOfferStatusFilter('');
    setOfferDomainFilter('');
    setOfferIssueDateFilter('');
    fetchOffers({ search: '', status: '', domain: '', issueDate: '' });
  };

  const handleCopyUrl = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore clipboard failure
    }
  };

  const handleInputChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleFileChange = (e) => {
    if (e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');

    const data = new FormData();
    Object.keys(formData).forEach(key => {
      data.append(key, formData[key]);
    });
    
    if (file) {
      data.append('certificateFile', file);
    }

    try {
      const response = await axios.post('/certificates', data, {
        headers: {
          'Content-Type': 'multipart/form-data',
          Authorization: `Bearer ${token}`
        }
      });
      
      if (response.data.success) {
        setSuccess(`Certificate successfully generated for ${formData.studentName} with ID: ${response.data.certificate.certificateId}`);
        // Reset form
        setFormData({
          ...formData,
          certificateId: '',
          studentName: '',
          studentEmail: '',
          rollNumber: '',
          course: '',
        });
        setFile(null);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to generate certificate');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050B14] pt-[120px] pb-24 px-4 md:px-8">
      <SEO title="Admin Dashboard | SUJJU Software Solutions" />
      
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
          <div>
            <h1 className="text-3xl font-bold font-outfit text-white flex items-center gap-3">
              <ShieldCheck className="text-brand-gold w-8 h-8" />
              Admin Portal
            </h1>
            <p className="text-gray-400 mt-1">Welcome back, {user?.fullName}</p>
          </div>
          
          <div className="flex flex-wrap w-full md:w-auto bg-black/40 p-1 rounded-xl border border-white/10 gap-1">
            <button
              onClick={() => setActiveTab('generate')}
              className={`px-6 py-2.5 rounded-lg font-medium text-sm transition-all flex items-center gap-2 ${
                activeTab === 'generate' ? 'bg-brand-gold text-brand-navy shadow-lg' : 'text-gray-400 hover:text-white'
              }`}
            >
              <PlusCircle className="w-4 h-4" />
              Generate Certificate
            </button>
            <button
              onClick={() => setActiveTab('view')}
              className={`px-6 py-2.5 rounded-lg font-medium text-sm transition-all flex items-center gap-2 ${
                activeTab === 'view' ? 'bg-brand-gold text-brand-navy shadow-lg' : 'text-gray-400 hover:text-white'
              }`}
            >
              <Search className="w-4 h-4" />
              Search Certificates
            </button>
            <button
              onClick={() => setActiveTab('offers')}
              className={`px-6 py-2.5 rounded-lg font-medium text-sm transition-all flex items-center gap-2 ${
                activeTab === 'offers' ? 'bg-brand-gold text-brand-navy shadow-lg' : 'text-gray-400 hover:text-white'
              }`}
            >
              <Briefcase className="w-4 h-4" />
              Offer Letters
            </button>
          </div>
        </div>

        {activeTab === 'generate' && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white/5 border border-white/10 rounded-3xl p-6 md:p-8 backdrop-blur-xl"
          >
            <h2 className="text-xl font-bold text-white mb-6 border-b border-white/10 pb-4">Create New Certificate</h2>
            
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                
                {/* Auto Gen ID Info */}
                <div className="md:col-span-2 bg-brand-gold/10 border border-brand-gold/30 p-4 rounded-xl text-brand-gold text-sm flex gap-3">
                  <AlertCircle className="w-5 h-5 shrink-0" />
                  <p>Leave <strong>Certificate ID</strong> blank to auto-generate a unique SSS ID.</p>
                </div>

                <div>
                  <label className="text-sm text-gray-400 mb-1 block">Certificate ID (Optional)</label>
                  <div className="relative">
                    <ShieldCheck className="absolute left-3 top-3 h-5 w-5 text-gray-500" />
                    <input type="text" name="certificateId" value={formData.certificateId} onChange={handleInputChange}
                      className="w-full pl-10 pr-4 py-2.5 bg-black/30 border border-white/10 rounded-xl text-white focus:border-brand-gold outline-none" placeholder="e.g. SSS_1001" />
                  </div>
                </div>

                <div>
                  <label className="text-sm text-gray-400 mb-1 block">Student Name *</label>
                  <div className="relative">
                    <User className="absolute left-3 top-3 h-5 w-5 text-gray-500" />
                    <input type="text" name="studentName" value={formData.studentName} onChange={handleInputChange} required
                      className="w-full pl-10 pr-4 py-2.5 bg-black/30 border border-white/10 rounded-xl text-white focus:border-brand-gold outline-none" />
                  </div>
                </div>

                <div>
                  <label className="text-sm text-gray-400 mb-1 block">Student Email *</label>
                  <div className="relative">
                    <User className="absolute left-3 top-3 h-5 w-5 text-gray-500" />
                    <input type="email" name="studentEmail" value={formData.studentEmail} onChange={handleInputChange} required
                      className="w-full pl-10 pr-4 py-2.5 bg-black/30 border border-white/10 rounded-xl text-white focus:border-brand-gold outline-none" />
                  </div>
                </div>

                <div>
                  <label className="text-sm text-gray-400 mb-1 block">Roll Number</label>
                  <div className="relative">
                    <Book className="absolute left-3 top-3 h-5 w-5 text-gray-500" />
                    <input type="text" name="rollNumber" value={formData.rollNumber} onChange={handleInputChange}
                      className="w-full pl-10 pr-4 py-2.5 bg-black/30 border border-white/10 rounded-xl text-white focus:border-brand-gold outline-none" />
                  </div>
                </div>

                <div>
                  <label className="text-sm text-gray-400 mb-1 block">College Name</label>
                  <div className="relative">
                    <Building2 className="absolute left-3 top-3 h-5 w-5 text-gray-500" />
                    <input type="text" name="collegeName" value={formData.collegeName} onChange={handleInputChange}
                      className="w-full pl-10 pr-4 py-2.5 bg-black/30 border border-white/10 rounded-xl text-white focus:border-brand-gold outline-none" />
                  </div>
                </div>
                
                <div>
                  <label className="text-sm text-gray-400 mb-1 block">Course / Internship Topic *</label>
                  <div className="relative">
                    <GraduationCap className="absolute left-3 top-3 h-5 w-5 text-gray-500" />
                    <input type="text" name="course" value={formData.course} onChange={handleInputChange} required
                      className="w-full pl-10 pr-4 py-2.5 bg-black/30 border border-white/10 rounded-xl text-white focus:border-brand-gold outline-none" placeholder="e.g. Frontend Development" />
                  </div>
                </div>

                <div>
                  <label className="text-sm text-gray-400 mb-1 block">Duration</label>
                  <div className="relative">
                    <Clock className="absolute left-3 top-3 h-5 w-5 text-gray-500" />
                    <input type="text" name="duration" value={formData.duration} onChange={handleInputChange}
                      className="w-full pl-10 pr-4 py-2.5 bg-black/30 border border-white/10 rounded-xl text-white focus:border-brand-gold outline-none" />
                  </div>
                </div>

                <div>
                  <label className="text-sm text-gray-400 mb-1 block">Grade</label>
                  <div className="relative">
                    <Award className="absolute left-3 top-3 h-5 w-5 text-gray-500" />
                    <input type="text" name="grade" value={formData.grade} onChange={handleInputChange}
                      className="w-full pl-10 pr-4 py-2.5 bg-black/30 border border-white/10 rounded-xl text-white focus:border-brand-gold outline-none" />
                  </div>
                </div>

                <div>
                  <label className="text-sm text-gray-400 mb-1 block">Issue Date *</label>
                  <div className="relative">
                    <Calendar className="absolute left-3 top-3 h-5 w-5 text-gray-500" />
                    <input type="date" name="issuedDate" value={formData.issuedDate} onChange={handleInputChange} required
                      className="w-full pl-10 pr-4 py-2.5 bg-black/30 border border-white/10 rounded-xl text-white focus:border-brand-gold outline-none [color-scheme:dark]" />
                  </div>
                </div>

                {/* File Upload */}
                <div className="md:col-span-2">
                  <label className="text-sm text-gray-400 mb-1 block">Upload Certificate PDF/Image</label>
                  <div className="relative border-2 border-dashed border-white/20 rounded-xl p-6 text-center hover:bg-white/5 transition-colors">
                    <input type="file" accept=".pdf,image/*" onChange={handleFileChange} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
                    <div className="flex flex-col items-center pointer-events-none">
                      <Upload className="w-8 h-8 text-brand-gold mb-2" />
                      <p className="text-white font-medium">{file ? file.name : 'Click or drag file to upload'}</p>
                      <p className="text-gray-500 text-sm mt-1">PDF, JPG or PNG (Max 5MB)</p>
                    </div>
                  </div>
                </div>
              </div>

              {error && (
                <div className="bg-red-500/10 border border-red-500/50 text-red-500 p-4 rounded-xl text-sm flex gap-3">
                  <AlertCircle className="w-5 h-5 shrink-0" />
                  {error}
                </div>
              )}
              
              {success && (
                <div className="bg-green-500/10 border border-green-500/50 text-green-400 p-4 rounded-xl text-sm flex gap-3">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  {success}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="px-8 py-3 rounded-xl font-bold text-brand-navy shadow-[0_4px_15px_rgba(212,175,55,0.3)] transition-transform hover:scale-[1.02] active:scale-95 disabled:opacity-70 flex items-center justify-center gap-2 w-full md:w-auto"
                style={{ background: 'linear-gradient(135deg, #F4C542 0%, #D4AF37 100%)' }}
              >
                {loading ? 'Processing...' : 'Generate Certificate'}
              </button>
            </form>
          </motion.div>
        )}

        {activeTab === 'view' && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white/5 border border-white/10 rounded-3xl p-6 md:p-8 backdrop-blur-xl text-center"
          >
            <Search className="w-16 h-16 text-gray-500 mx-auto mb-4" />
            <h2 className="text-2xl font-bold text-white mb-2">Search Certificates</h2>
            <p className="text-gray-400 mb-6">Use the public Verify Certificate page to search for generated IDs.</p>
            <a href="/verify-certificate" className="inline-block px-6 py-3 rounded-xl bg-brand-gold/10 text-brand-gold font-bold hover:bg-brand-gold/20 transition-colors border border-brand-gold/30">
              Go to Verification Portal
            </a>
          </motion.div>
        )}

        {activeTab === 'offers' && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-6"
          >
            {/* Offer Stats (Total, Active, Pending, Revoked) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white/5 border border-white/10 rounded-2xl p-5">
                <p className="text-gray-400 text-xs uppercase tracking-wider">Total Offers</p>
                <p className="text-3xl font-bold text-white mt-1 font-outfit">{offerStats.total}</p>
              </div>
              <div className="bg-green-500/10 border border-green-500/20 rounded-2xl p-5">
                <p className="text-green-300 text-xs uppercase tracking-wider">Active / Verified</p>
                <p className="text-3xl font-bold text-green-400 mt-1 font-outfit">{offerStats.active}</p>
              </div>
              <div className="bg-blue-500/10 border border-blue-500/20 rounded-2xl p-5">
                <p className="text-blue-300 text-xs uppercase tracking-wider">Pending</p>
                <p className="text-3xl font-bold text-blue-400 mt-1 font-outfit">{offerStats.pending || 0}</p>
              </div>
              <div className="bg-amber-500/10 border border-amber-500/20 rounded-2xl p-5">
                <p className="text-amber-300 text-xs uppercase tracking-wider">Revoked</p>
                <p className="text-3xl font-bold text-amber-400 mt-1 font-outfit">{offerStats.revoked}</p>
              </div>
            </div>

            {/* Controls + Optional Manual Offer Form */}
            <div className="bg-white/5 border border-white/10 rounded-3xl p-5 sm:p-6 md:p-8 backdrop-blur-xl space-y-6">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-white/10 pb-4">
                <div>
                  <h2 className="text-xl font-bold text-white">Internship Offer Letters</h2>
                  <p className="text-gray-400 text-sm">
                    Synced from Google Sheets &amp; Google Docs automation or issued manually.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => fetchOffers()}
                    className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-medium flex items-center gap-2 transition-colors"
                  >
                    <RefreshCw className={`w-4 h-4 ${offersLoading ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewOfferForm((prev) => !prev)}
                    className="px-4 py-2 rounded-xl font-bold text-sm text-brand-navy flex items-center gap-2"
                    style={{ background: 'linear-gradient(135deg, #F4C542 0%, #D4AF37 100%)' }}
                  >
                    <PlusCircle className="w-4 h-4" />
                    {showNewOfferForm ? 'Close Form' : 'New Offer Letter'}
                  </button>
                </div>
              </div>

              {offerError && (
                <div className="bg-red-500/10 border border-red-500/40 text-red-400 p-3.5 rounded-xl text-sm flex gap-2">
                  <AlertCircle className="w-5 h-5 shrink-0" />
                  <span>{offerError}</span>
                </div>
              )}

              {offerSuccess && (
                <div className="bg-green-500/10 border border-green-500/40 text-green-300 p-3.5 rounded-xl text-sm space-y-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    <span>{offerSuccess}</span>
                  </div>
                  {createdVerifyUrl && (
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 bg-black/40 p-3 rounded-lg border border-white/10">
                      <span className="text-xs font-mono text-brand-gold break-all flex-1">{createdVerifyUrl}</span>
                      <button
                        type="button"
                        onClick={() => handleCopyUrl(createdVerifyUrl)}
                        className="px-3 py-1.5 rounded-lg bg-brand-gold/20 text-brand-gold text-xs font-bold flex items-center gap-1 shrink-0"
                      >
                        {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedUrl ? 'Copied' : 'Copy QR URL'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {showNewOfferForm && (
                <form onSubmit={handleCreateOffer} className="bg-black/30 border border-white/10 rounded-2xl p-5 space-y-4">
                  <h3 className="text-base font-bold text-white">Issue Manual Offer Letter Record</h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <input
                      type="text"
                      placeholder="Offer ID (blank = auto SSS-OFR-...)"
                      value={newOffer.offerId}
                      onChange={(e) => setNewOffer({ ...newOffer, offerId: e.target.value })}
                      className="px-4 py-2.5 bg-black/40 border border-white/10 rounded-xl text-white text-sm focus:border-brand-gold outline-none font-mono"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Candidate Name *"
                      value={newOffer.candidateName}
                      onChange={(e) => setNewOffer({ ...newOffer, candidateName: e.target.value })}
                      className="px-4 py-2.5 bg-black/40 border border-white/10 rounded-xl text-white text-sm focus:border-brand-gold outline-none"
                    />
                    <input
                      type="email"
                      required
                      placeholder="Candidate Email *"
                      value={newOffer.candidateEmail}
                      onChange={(e) => setNewOffer({ ...newOffer, candidateEmail: e.target.value })}
                      className="px-4 py-2.5 bg-black/40 border border-white/10 rounded-xl text-white text-sm focus:border-brand-gold outline-none"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Internship Role *"
                      value={newOffer.internshipRole}
                      onChange={(e) => setNewOffer({ ...newOffer, internshipRole: e.target.value })}
                      className="px-4 py-2.5 bg-black/40 border border-white/10 rounded-xl text-white text-sm focus:border-brand-gold outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Domain (e.g. Web Development, AI/ML)"
                      value={newOffer.domain}
                      onChange={(e) => setNewOffer({ ...newOffer, domain: e.target.value })}
                      className="px-4 py-2.5 bg-black/40 border border-white/10 rounded-xl text-white text-sm focus:border-brand-gold outline-none"
                    />
                    <input
                      type="text"
                      placeholder="College Name"
                      value={newOffer.collegeName}
                      onChange={(e) => setNewOffer({ ...newOffer, collegeName: e.target.value })}
                      className="px-4 py-2.5 bg-black/40 border border-white/10 rounded-xl text-white text-sm focus:border-brand-gold outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Roll Number"
                      value={newOffer.rollNumber}
                      onChange={(e) => setNewOffer({ ...newOffer, rollNumber: e.target.value })}
                      className="px-4 py-2.5 bg-black/40 border border-white/10 rounded-xl text-white text-sm focus:border-brand-gold outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Duration (e.g. 8 Weeks)"
                      value={newOffer.duration}
                      onChange={(e) => setNewOffer({ ...newOffer, duration: e.target.value })}
                      className="px-4 py-2.5 bg-black/40 border border-white/10 rounded-xl text-white text-sm focus:border-brand-gold outline-none"
                    />
                    <select
                      value={newOffer.mode}
                      onChange={(e) => setNewOffer({ ...newOffer, mode: e.target.value })}
                      className="px-4 py-2.5 bg-[#0A1120] border border-white/10 rounded-xl text-white text-sm focus:border-brand-gold outline-none"
                    >
                      <option value="Remote">Remote</option>
                      <option value="On-site">On-site</option>
                      <option value="Hybrid">Hybrid</option>
                    </select>
                    <select
                      value={newOffer.status}
                      onChange={(e) => setNewOffer({ ...newOffer, status: e.target.value })}
                      className="px-4 py-2.5 bg-[#0A1120] border border-white/10 rounded-xl text-white text-sm focus:border-brand-gold outline-none"
                    >
                      <option value="active">Status: Active</option>
                      <option value="pending">Status: Pending</option>
                    </select>
                    <input
                      type="date"
                      required
                      title="Start Date"
                      value={newOffer.startDate}
                      onChange={(e) => setNewOffer({ ...newOffer, startDate: e.target.value })}
                      className="px-4 py-2.5 bg-black/40 border border-white/10 rounded-xl text-white text-sm focus:border-brand-gold outline-none [color-scheme:dark]"
                    />
                    <input
                      type="url"
                      placeholder="Generated PDF Link (optional)"
                      value={newOffer.pdfUrl}
                      onChange={(e) => setNewOffer({ ...newOffer, pdfUrl: e.target.value })}
                      className="px-4 py-2.5 bg-black/40 border border-white/10 rounded-xl text-white text-sm focus:border-brand-gold outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl font-bold text-sm text-brand-navy"
                    style={{ background: 'linear-gradient(135deg, #F4C542 0%, #D4AF37 100%)' }}
                  >
                    Create &amp; Generate Official QR Link
                  </button>
                </form>
              )}

              {/* Search & Multi-Filters (Offer ID/Name, Domain, Issue Date, Status) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                <div className="relative lg:col-span-4">
                  <Search className="w-4 h-4 text-gray-500 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    value={offerSearch}
                    onChange={(e) => setOfferSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && fetchOffers({ search: e.target.value })}
                    placeholder="Search Offer ID or student name..."
                    className="w-full pl-10 pr-4 py-2.5 bg-black/30 border border-white/10 rounded-xl text-white text-sm focus:border-brand-gold outline-none"
                  />
                </div>
                <select
                  value={offerDomainFilter}
                  onChange={(e) => {
                    setOfferDomainFilter(e.target.value);
                    fetchOffers({ domain: e.target.value });
                  }}
                  className="lg:col-span-3 px-4 py-2.5 bg-[#0A1120] border border-white/10 rounded-xl text-white text-sm focus:border-brand-gold outline-none"
                >
                  <option value="">All Domains</option>
                  {offerDomains.map((dom) => (
                    <option key={dom} value={dom}>
                      {dom}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  title="Filter by Issue Date"
                  value={offerIssueDateFilter}
                  onChange={(e) => {
                    setOfferIssueDateFilter(e.target.value);
                    fetchOffers({ issueDate: e.target.value });
                  }}
                  className="lg:col-span-2 px-3 py-2.5 bg-[#0A1120] border border-white/10 rounded-xl text-white text-sm focus:border-brand-gold outline-none [color-scheme:dark]"
                />
                <select
                  value={offerStatusFilter}
                  onChange={(e) => {
                    setOfferStatusFilter(e.target.value);
                    fetchOffers({ status: e.target.value });
                  }}
                  className="lg:col-span-2 px-4 py-2.5 bg-[#0A1120] border border-white/10 rounded-xl text-white text-sm focus:border-brand-gold outline-none"
                >
                  <option value="">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="pending">Pending</option>
                  <option value="revoked">Revoked</option>
                </select>
                <button
                  type="button"
                  onClick={() => fetchOffers()}
                  className="lg:col-span-1 px-4 py-2.5 rounded-xl bg-brand-gold/20 text-brand-gold border border-brand-gold/30 text-sm font-semibold hover:bg-brand-gold/30 transition-colors"
                >
                  Go
                </button>
              </div>

              {(offerSearch || offerDomainFilter || offerIssueDateFilter || offerStatusFilter) && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleClearOfferFilters}
                    className="text-xs text-gray-400 hover:text-brand-gold underline"
                  >
                    Clear all filters
                  </button>
                </div>
              )}

              {/* Offers Table */}
              {offersLoading ? (
                <div className="flex justify-center py-10">
                  <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-brand-gold" />
                </div>
              ) : offers.length === 0 ? (
                <div className="text-center py-12 text-gray-400">
                  No offer letters match the current filters.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-white/10 text-gray-400 text-xs uppercase tracking-wider">
                        <th className="py-3 pr-4">Offer ID</th>
                        <th className="py-3 pr-4">Candidate</th>
                        <th className="py-3 pr-4">Role &amp; Domain</th>
                        <th className="py-3 pr-4">Issued</th>
                        <th className="py-3 pr-4">Status</th>
                        <th className="py-3 pr-4">PDF</th>
                        <th className="py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {offers.map((offer) => (
                        <tr key={offer._id || offer.offerId} className="hover:bg-white/[0.02]">
                          <td className="py-3.5 pr-4 font-mono text-brand-gold font-semibold whitespace-nowrap">
                            {offer.offerId}
                          </td>
                          <td className="py-3.5 pr-4">
                            <p className="text-white font-medium">{offer.candidateName}</p>
                            <p className="text-gray-500 text-xs">{offer.candidateEmail}</p>
                          </td>
                          <td className="py-3.5 pr-4">
                            <p className="text-gray-200">{offer.internshipRole}</p>
                            <p className="text-gray-500 text-xs">{offer.domain || 'Software Development'}</p>
                          </td>
                          <td className="py-3.5 pr-4 text-gray-400 whitespace-nowrap">
                            {offer.issuedDate ? new Date(offer.issuedDate).toLocaleDateString() : '—'}
                          </td>
                          <td className="py-3.5 pr-4">
                            {offer.status === 'active' && (
                              <span className="inline-block px-2.5 py-1 rounded-full text-xs font-bold bg-green-500/20 text-green-400">
                                ACTIVE
                              </span>
                            )}
                            {offer.status === 'pending' && (
                              <span className="inline-block px-2.5 py-1 rounded-full text-xs font-bold bg-blue-500/20 text-blue-300">
                                PENDING
                              </span>
                            )}
                            {offer.status === 'revoked' && (
                              <span className="inline-block px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-400">
                                REVOKED
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 pr-4 whitespace-nowrap">
                            {offer.source?.pdfUrl ? (
                              <a
                                href={offer.source.pdfUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-gold hover:underline"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                PDF
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <span className="text-xs text-gray-600">—</span>
                            )}
                          </td>
                          <td className="py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setSelectedOffer(offer)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white/10 text-gray-200 hover:bg-white/20 transition-colors"
                              >
                                <Eye className="w-3.5 h-3.5" /> Details
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleOfferStatus(offer)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                  offer.status === 'active'
                                    ? 'bg-red-500/15 text-red-400 hover:bg-red-500/25 border border-red-500/30'
                                    : 'bg-green-500/15 text-green-400 hover:bg-green-500/25 border border-green-500/30'
                                }`}
                              >
                                {offer.status === 'active' ? (
                                  <>
                                    <Ban className="w-3.5 h-3.5" /> Revoke
                                  </>
                                ) : (
                                  <>
                                    <RotateCcw className="w-3.5 h-3.5" /> Activate
                                  </>
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Candidate, Internship Details & Generation History Modal */}
            <AnimatePresence>
              {selectedOffer && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
                  onClick={() => setSelectedOffer(null)}
                >
                  <motion.div
                    initial={{ scale: 0.95, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.95, opacity: 0 }}
                    onClick={(e) => e.stopPropagation()}
                    className="w-full max-w-2xl max-h-[85vh] overflow-y-auto bg-[#0A1120] border border-white/15 rounded-3xl p-6 md:p-8 shadow-2xl space-y-6"
                  >
                    <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
                      <div>
                        <p className="text-xs uppercase tracking-wider text-brand-gold font-mono">
                          {selectedOffer.offerId}
                        </p>
                        <h3 className="text-2xl font-bold text-white font-outfit mt-0.5">
                          {selectedOffer.candidateName}
                        </h3>
                        <p className="text-gray-400 text-sm">{selectedOffer.candidateEmail}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedOffer(null)}
                        className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300"
                        aria-label="Close details"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                      <div className="bg-black/30 rounded-xl p-3.5 border border-white/5">
                        <p className="text-gray-500 text-xs">Internship Role</p>
                        <p className="text-white font-medium mt-0.5">{selectedOffer.internshipRole}</p>
                      </div>
                      <div className="bg-black/30 rounded-xl p-3.5 border border-white/5">
                        <p className="text-gray-500 text-xs">Domain</p>
                        <p className="text-white font-medium mt-0.5">
                          {selectedOffer.domain || 'Software Development'}
                        </p>
                      </div>
                      <div className="bg-black/30 rounded-xl p-3.5 border border-white/5">
                        <p className="text-gray-500 text-xs">College &amp; Roll Number</p>
                        <p className="text-white font-medium mt-0.5">
                          {selectedOffer.collegeName || '—'}
                          {selectedOffer.rollNumber ? ` (${selectedOffer.rollNumber})` : ''}
                        </p>
                      </div>
                      <div className="bg-black/30 rounded-xl p-3.5 border border-white/5">
                        <p className="text-gray-500 text-xs">Duration / Mode / Stipend</p>
                        <p className="text-white font-medium mt-0.5">
                          {[selectedOffer.duration, selectedOffer.mode, selectedOffer.stipend]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      <div className="bg-black/30 rounded-xl p-3.5 border border-white/5">
                        <p className="text-gray-500 text-xs">Start / End Date</p>
                        <p className="text-white font-medium mt-0.5">
                          {selectedOffer.startDate
                            ? new Date(selectedOffer.startDate).toLocaleDateString()
                            : '—'}
                          {selectedOffer.endDate
                            ? ` → ${new Date(selectedOffer.endDate).toLocaleDateString()}`
                            : ''}
                        </p>
                      </div>
                      <div className="bg-black/30 rounded-xl p-3.5 border border-white/5">
                        <p className="text-gray-500 text-xs">Public Verifications</p>
                        <p className="text-white font-medium mt-0.5">
                          {selectedOffer.verificationCount || 0} check(s)
                          {selectedOffer.lastVerifiedAt
                            ? ` · Last: ${new Date(selectedOffer.lastVerifiedAt).toLocaleString()}`
                            : ''}
                        </p>
                      </div>
                    </div>

                    {selectedOffer.source?.pdfUrl && (
                      <a
                        href={selectedOffer.source.pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm text-brand-navy"
                        style={{ background: 'linear-gradient(135deg, #F4C542 0%, #D4AF37 100%)' }}
                      >
                        <FileText className="w-4 h-4" />
                        Open Generated Offer PDF
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}

                    {/* Generation & Status History */}
                    <div className="border-t border-white/10 pt-4">
                      <h4 className="text-sm font-bold text-white flex items-center gap-2 mb-3">
                        <History className="w-4 h-4 text-brand-gold" />
                        Offer Generation &amp; Audit History
                      </h4>
                      {selectedOffer.history && selectedOffer.history.length > 0 ? (
                        <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
                          {[...selectedOffer.history].reverse().map((entry, idx) => (
                            <div
                              key={idx}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 bg-black/30 border border-white/5 rounded-xl px-3.5 py-2.5 text-xs"
                            >
                              <div>
                                <span className="font-mono uppercase font-bold text-brand-gold">
                                  {entry.action}
                                </span>
                                {entry.note && <span className="text-gray-300 ml-2">{entry.note}</span>}
                                <p className="text-gray-500 mt-0.5">By: {entry.actor || 'system'}</p>
                              </div>
                              <span className="text-gray-500 whitespace-nowrap">
                                {entry.timestamp ? new Date(entry.timestamp).toLocaleString() : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-gray-500">No history events recorded yet.</p>
                      )}
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </div>
    </div>
  );
};

export default AdminDashboard;
