require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const cron = require('node-cron');
const { Server } = require('socket.io');

const connectDB = require('./config/db');
const { initSocket } = require('./config/socket');
const { ensureDefaultAdmin } = require('./services/adminBootstrapService');
const { resetMonthlyPoints } = require('./services/rewardService');

// Routes
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const communityRoutes = require('./routes/communities');
const issueRoutes = require('./routes/issues');
const rankingRoutes = require('./routes/rankings');
const notificationRoutes = require('./routes/notifications');
const rewardRoutes = require('./routes/rewards');
const ngoRoutes = require('./routes/ngo');
const mlRoutes = require('./routes/ml');
const adminRoutes = require('./routes/admin');

const errorHandler = require('./middleware/errorHandler');

const app = express();
const server = http.createServer(app);

// Socket.io
const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    methods: ['GET', 'POST'],
  },
});
initSocket(io);

// Connect to MongoDB
connectDB();
ensureDefaultAdmin();

// Setup monthly reset cron job - runs at 00:00 on the 1st of each month (UTC)
cron.schedule('0 0 1 * *', async () => {
  try {
    console.log('🕐 Running monthly points reset at', new Date().toISOString());
    const result = await resetMonthlyPoints();
    if (result.success) {
      console.log(`✅ Monthly reset completed: ${result.usersReset} users reset, ${result.awardsGenerated.awardsGenerated} awards generated`);
    } else {
      console.error('❌ Monthly reset failed:', result.error);
    }
  } catch (err) {
    console.error('❌ Cron job error:', err.message);
  }
});

// Security Middleware
app.use(helmet());
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
}));

// Rate Limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  max: 200,
  message: 'Too many requests from this IP, please try again later.',
});
app.use('/api/', limiter);

// Body Parser
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Logger
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// Health Check
app.get('/health', (req, res) => res.json({ status: 'OK', timestamp: new Date() }));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/communities', communityRoutes);
app.use('/api/issues', issueRoutes);
app.use('/api/rankings', rankingRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/rewards', rewardRoutes);
app.use('/api/ngo', ngoRoutes);
app.use('/api/ml', mlRoutes);
app.use('/api/admin', adminRoutes);

// Error Handler
app.use(errorHandler);

const PORT = Number(process.env.PORT || 5001);

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Backend is likely already running in another terminal.`);
    process.exit(0);
  }
  throw err;
});

server.listen(PORT, () => {
  console.log(`DISHA API Server running on port ${PORT} [${process.env.NODE_ENV || 'development'}]`);
});

module.exports = { app, server };
