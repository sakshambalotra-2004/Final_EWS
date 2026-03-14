const express    = require('express');
const mongoose   = require('mongoose');
const cors       = require('cors');
const dotenv     = require('dotenv');
const path       = require('path');
const { createServer } = require('http');

// Gracefully handle missing socket.js (e.g. during initial setup)
let initSocket;
try {
  initSocket = require('./socket');
} catch (e) {
  console.warn('⚠️  socket.js not found — real-time chat disabled. Create socket.js to enable it.');
  initSocket = () => {};
}

dotenv.config();

// Log presence of important env vars (do not print secrets)
console.log('ENV: PORT=' + (process.env.PORT || '5000') + ', NODE_ENV=' + (process.env.NODE_ENV || 'development'));
console.log('ENV: GEMINI_API_KEY present=' + (!!process.env.GEMINI_API_KEY));

const app        = express();
const httpServer = createServer(app);

// Middleware
app.use(cors({
  origin:      ['http://localhost:3000', 'http://localhost:5173'],
  credentials: true
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Routes
app.use('/api/auth',      require('./routes/auth'));
app.use('/api/admin',     require('./routes/admin'));
app.use('/api/faculty',   require('./routes/faculty'));
app.use('/api/counselor', require('./routes/counselor'));
app.use('/api/student',   require('./routes/student'));
app.use('/api/subjects',  require('./routes/subjects'));
app.use('/api/chat',      require('./routes/chat'));       // ← NEW
app.use('/api/reports',   require('./routes/reports'));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'SMART-EWS Backend Running', timestamp: new Date() });
});

// Initialize Socket.io
initSocket(httpServer);                                    // ← NEW

// Connect to MongoDB
mongoose.connect(process.env.MONGODB_URI)
  .then(() => {
    console.log('✅ MongoDB connected');
    httpServer.listen(process.env.PORT || 5000, () => {   // ← CHANGED: httpServer not app
      console.log(`🚀 SMART-EWS Backend running on port ${process.env.PORT || 5000}`);
    });
  })
  .catch(err => {
    console.error('❌ MongoDB connection error:', err);
    process.exit(1);
  });

module.exports = app;