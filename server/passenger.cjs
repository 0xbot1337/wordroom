// Startup file for Phusion Passenger (cPanel "Setup Node.js App"). Passenger loads the startup file
// with require(), which cannot load src/index.js directly (ES module with top-level await), so this
// CommonJS wrapper imports it. Variables from server/.env are loaded when the panel does not set them.
const { resolve } = require('node:path');
try { process.loadEnvFile(resolve(__dirname, '.env')); } catch { /* no .env: use the panel's variables */ }
import('./src/index.js').catch((err) => { console.error(err); process.exit(1); });
