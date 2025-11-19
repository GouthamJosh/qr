import express from 'express';
import bodyParser from 'body-parser';
import { fileURLToPath } from 'url';
import path from 'path';
import cors from 'cors'; // Install: npm install cors
import rateLimit from 'express-rate-limit'; // Install: npm install express-rate-limit

import pairRouter from './pair.js';
import qrRouter from './qr.js';
import QRCode from 'qrcode';

// Increase EventEmitter listeners for high-load scenarios (e.g., multiple pairing attempts)
import('events').then(events => {
    events.EventEmitter.defaultMaxListeners = 500;
});

const app = express();

// FIX: Set trust proxy to handle proxies (e.g., Render/Koyeb) correctly for rate limiting
app.set('trust proxy', 1);

// Set port from environment or fallback to 3000
const PORT = process.env.PORT || 3000;

// Resolve __dirname in ESM
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Middleware
app.use(cors()); // Enable CORS for cross-origin requests (e.g., if device is on different domain)
app.use(bodyParser.json({ limit: '10mb' })); // Increased limit for larger payloads if needed
app.use(bodyParser.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.static(__dirname));

// Rate limiting to prevent abuse on sensitive routes
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // Limit each IP to 100 requests per windowMs
    message: 'Too many requests from this IP, please try again later.',
});
app.use('/pair', limiter);
app.use('/qr', limiter);

// Routes with logging
app.get('/', (req, res) => {
    try {
        console.log('Serving pair.html');
        res.sendFile(path.join(__dirname, 'pair.html'));
    } catch (error) {
        console.error('Error serving pair.html:', error);
        res.status(500).send('Internal server error');
    }
});

// Health check endpoint for monitoring (e.g., Render/Koyeb uptime checks)
app.get('/health', (req, res) => {
    res.status(200).send('Server is healthy');
});

// Use routers with error handling and logging
app.use('/pair', (req, res, next) => {
    console.log(`Incoming request to /pair: ${req.method} ${req.url}`);
    next();
}, pairRouter);

app.use('/qr', (req, res, next) => {
    console.log(`Incoming request to /qr: ${req.method} ${req.url}`);
    next();
}, qrRouter);

// Global error handler
app.use((err, req, res, next) => {
    console.error('Global error:', err);
    res.status(500).send('Something went wrong!');
});

// Start server
app.listen(PORT, '0.0.0.0', () => {
    console.log(`GitHub: GouthamSER`);
    console.log(`Server running at http://0.0.0.0:${PORT}`);
    console.log(`Health check: http://0.0.0.0:${PORT}/health`);
});

export default app;
