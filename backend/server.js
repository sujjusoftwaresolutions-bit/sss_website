require('dotenv').config();
const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const hpp = require('hpp');

const app = express();
const PORT = process.env.PORT || 5000;

// ─── Reverse Proxy Trust (Required for Cloudflare & cPanel Passenger Rate Limiting) ─
app.set('trust proxy', 1);

// ─── Disable X-Powered-By Header ──────────────────────────────────────────────
app.disable('x-powered-by');

// ─── Enterprise High-Security HTTP Headers (Helmet) ───────────────────────────
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://res.cloudinary.com', 'https://images.unsplash.com'],
        connectSrc: ["'self'", 'https://api.cloudinary.com', 'https://*.mongodb.net'],
        frameSrc: ["'none'"],
        objectSrc: ["'none'"],
        upgradeInsecureRequests: [],
      },
    },
    crossOriginEmbedderPolicy: false,
    hsts: {
      maxAge: 31536000, // 1 year
      includeSubDomains: true,
      preload: true,
    },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  })
);

// ─── Dynamic CORS (Whitelist production domains + Netlify + local dev) ────────
const allowedOrigins = [
  process.env.FRONTEND_URL,
  'http://localhost:5173',
  'http://localhost:3000',
  'https://sujjusoftwaresolutions.netlify.app',
  'https://www.sujjusoftwaresolutions.netlify.app',
  'https://sujjusoftwaresolutions.com',
  'https://www.sujjusoftwaresolutions.com',
  'https://sujjusoftware.com',
  'https://www.sujjusoftware.com',
].filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    // Allow non-browser calls (like curl, mobile app) in dev mode or whitelisted origins
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Access Denied: CORS policy restricts this request.'));
    }
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'X-Webhook-Secret'],
  credentials: true,
}));

// ─── Rate Limiting (DDoS & Brute-Force Shield) ───────────────────────────────
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 150,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please try again after 15 minutes.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // Limit repeated login/register attempts per 15 mins
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts. Please try again after 15 minutes.' },
});

const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  message: { success: false, message: 'Too many messages sent. Please try again later.' },
});

const offerVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 40, // Prevent automated Offer ID enumeration while allowing normal verification
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, verificationStatus: 'invalid', message: 'Too many verification attempts. Please try again in 15 minutes.' },
});

app.use('/api/', apiLimiter);
app.use(['/api/auth/login', '/auth/login'], authLimiter);
app.use(['/api/auth/register', '/auth/register'], authLimiter);
app.use(['/api/contact', '/contact'], contactLimiter);
app.use(['/api/offers/verify', '/offers/verify'], offerVerifyLimiter);

// ─── Body Parsing & Data Sanitization ──────────────────────────────────────────
app.use(express.json({ limit: '10kb' })); // Prevent large payload flooding
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// Prevent NoSQL Query Injection ($gt, $ne, etc.) - Express 5 Compatible
app.use((req, res, next) => {
  const sanitizeObj = (obj) => {
    if (obj && typeof obj === 'object') {
      for (const key of Object.keys(obj)) {
        if (/^\$|\./.test(key)) {
          delete obj[key];
        } else {
          sanitizeObj(obj[key]);
        }
      }
    }
  };
  if (req.body) sanitizeObj(req.body);
  if (req.params) sanitizeObj(req.params);
  if (req.query) sanitizeObj(req.query);
  next();
});

// Protect against HTTP Parameter Pollution (HPP)
app.use(hpp());

// ─── Static Files ──────────────────────────────────────────────────────────────
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ─── MongoDB Connection ────────────────────────────────────────────────────────
mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/sujju_software')
  .then(() => console.log('✅ Connected to MongoDB'))
  .catch(err => {
    console.error('❌ MongoDB connection error:', err.message);
    process.exit(1);
  });

// ─── Routes (Dual Support for Passenger Subpath Routing) ─────────────────────
['/api/contact', '/contact'].forEach(p => app.use(p, require('./routes/contactRoutes')));
['/api/services', '/services'].forEach(p => app.use(p, require('./routes/serviceRoutes')));
['/api/gallery', '/gallery'].forEach(p => app.use(p, require('./routes/galleryRoutes')));
['/api/certificates', '/certificates'].forEach(p => app.use(p, require('./routes/certificateRoutes')));
['/api/offers', '/offers'].forEach(p => app.use(p, require('./routes/offerRoutes')));
['/api/auth', '/auth'].forEach(p => app.use(p, require('./routes/authRoutes')));
['/api/ai', '/ai'].forEach(p => app.use(p, require('./routes/aiRoutes')));

// ─── Root Route ───────────────────────────────────────────────────────────────
app.get(['/', '/api'], (req, res) => {
  res.status(200).json({
    success: true,
    message: '🚀 SUJJU Software Solutions API is live!',
    version: '1.0.0',
    endpoints: {
      auth: '/api/auth',
      certificates: '/api/certificates',
      offers: '/api/offers',
      contact: '/api/contact',
      health: '/api/health',
    }
  });
});

// ─── Health Check ─────────────────────────────────────────────────────────────
app.get(['/health', '/api/health'], (req, res) => {
  res.status(200).json({
    status: 'ok',
    message: 'SUJJU Software Solutions API is running',
    timestamp: new Date().toISOString(),
  });
});

// ─── 404 Handler ──────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Route not found' });
});

// ─── Global Error Handler ──────────────────────────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('Unhandled Error:', err.message);
  res.status(err.status || 500).json({
    success: false,
    message: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
  });
});

// ─── Start Server ──────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT} [${process.env.NODE_ENV || 'development'}]`);
});

module.exports = app;

