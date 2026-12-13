import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { DEFAULT_PLANS, DEMO_BOOKS, PLAN_RANK } from './src/shared/catalogData.ts';
import type { AccessTier, PaymentRecord, SubscriptionPlan } from './src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  projectId: string;
};
const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

const BOOTSTRAP_ADMIN_EMAIL = 'armanmandal9098@gmail.com';
const MEDIA_TOKEN_SECRET = process.env.MEDIA_TOKEN_SECRET || crypto.randomBytes(32).toString('hex');

const DATA_DIR = path.resolve(__dirname, 'data');
const UPLOADS_DIR = path.resolve(__dirname, 'uploads');
const COVERS_DIR = path.resolve(UPLOADS_DIR, 'covers');
const AUDIO_DIR = path.resolve(UPLOADS_DIR, 'audio');
const EBOOKS_DIR = path.resolve(UPLOADS_DIR, 'ebooks');

for (const dir of [DATA_DIR, UPLOADS_DIR, COVERS_DIR, AUDIO_DIR, EBOOKS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

interface MediaRecord {
  mediaId: string;
  bookId: string;
  kind: 'audio' | 'ebook';
  ext: string;
  mimeType: string;
  originalName: string;
  sizeBytes: number;
  accessTier: AccessTier;
  createdAt: string;
}

interface SubscriptionRecord {
  userId: string;
  planId: AccessTier;
  expiresAt: string;
  autoRenew: boolean;
  updatedAt: string;
}

interface ServerStore {
  admins: string[];
  media: Record<string, MediaRecord>;
  bookTiers: Record<string, AccessTier>;
  subscriptions: Record<string, SubscriptionRecord>;
  payments: PaymentRecord[];
  plans: SubscriptionPlan[];
}

const STORE_FILE = path.resolve(DATA_DIR, 'shruti_store.json');

function loadStore(): ServerStore {
  const initialBookTiers: Record<string, AccessTier> = {};
  for (const b of DEMO_BOOKS) {
    initialBookTiers[b.id] = b.accessTier;
  }
  if (!fs.existsSync(STORE_FILE)) {
    const initial: ServerStore = {
      admins: [],
      media: {},
      bookTiers: initialBookTiers,
      subscriptions: {},
      payments: [],
      plans: DEFAULT_PLANS,
    };
    fs.writeFileSync(STORE_FILE, JSON.stringify(initial, null, 2));
    return initial;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(STORE_FILE, 'utf-8')) as Partial<ServerStore>;
    return {
      admins: Array.isArray(parsed.admins) ? parsed.admins : [],
      media: parsed.media ?? {},
      bookTiers: { ...initialBookTiers, ...(parsed.bookTiers ?? {}) },
      subscriptions: parsed.subscriptions ?? {},
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      plans: Array.isArray(parsed.plans) && parsed.plans.length > 0 ? parsed.plans : DEFAULT_PLANS,
    };
  } catch {
    return {
      admins: [],
      media: {},
      bookTiers: initialBookTiers,
      subscriptions: {},
      payments: [],
      plans: DEFAULT_PLANS,
    };
  }
}

function saveStore(store: ServerStore): void {
  fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2));
}

function safeResolve(baseDir: string, filename: string): string | null {
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return null;
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface AuthedRequest extends Request {
  user?: VerifiedUser;
  isAdmin?: boolean;
}

async function verifyFirebaseBearer(authHeader?: string): Promise<VerifiedUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
      audience: FIREBASE_PROJECT_ID,
    });
    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    const email = typeof payload.email === 'string' ? payload.email : '';
    const emailVerified = Boolean(payload.email_verified);
    if (!uid) return null;
    return { uid, email, emailVerified };
  } catch {
    return null;
  }
}

function checkIsAdmin(user: VerifiedUser | null, store: ServerStore): boolean {
  if (!user) return false;
  if (user.email === BOOTSTRAP_ADMIN_EMAIL && user.emailVerified) return true;
  return store.admins.includes(user.uid);
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const user = await verifyFirebaseBearer(req.headers.authorization);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in again.' });
    return;
  }
  const store = loadStore();
  req.user = user;
  req.isAdmin = checkIsAdmin(user, store);
  next();
}

async function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const user = await verifyFirebaseBearer(req.headers.authorization);
  if (!user) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  const store = loadStore();
  if (!checkIsAdmin(user, store)) {
    res.status(403).json({ error: 'Administrator privileges required for SHRUTI Studio.' });
    return;
  }
  req.user = user;
  req.isAdmin = true;
  next();
}

function getEffectivePlan(uid: string, store: ServerStore): SubscriptionRecord {
  const sub = store.subscriptions[uid];
  if (!sub) {
    return { userId: uid, planId: 'free', expiresAt: '', autoRenew: false, updatedAt: '' };
  }
  if (sub.planId !== 'free' && sub.expiresAt && new Date(sub.expiresAt).getTime() < Date.now()) {
    return { userId: uid, planId: 'free', expiresAt: sub.expiresAt, autoRenew: false, updatedAt: sub.updatedAt };
  }
  return sub;
}

function signMediaToken(mediaId: string, uid: string, expiresMs: number): string {
  const payload = `${mediaId}:${uid}:${expiresMs}`;
  return crypto.createHmac('sha256', MEDIA_TOKEN_SECRET).update(payload).digest('hex');
}

function verifyMediaToken(mediaId: string, uid: string, expStr: string, sig: string): boolean {
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const expected = signMediaToken(mediaId, uid, exp);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(sig, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// Synthesizes a soothing harmonic WAV audio track for demo audiobooks so play/seek/speed work authentically
function buildDemoWavBuffer(seedStr: string, durationSec = 45): Buffer {
  const sampleRate = 16000;
  const numSamples = sampleRate * durationSec;
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  const scale = [220, 246.94, 277.18, 329.63, 369.99, 440];
  const baseFreq = scale[hash % scale.length];
  const fifthFreq = baseFreq * 1.5;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const phrase = Math.floor(t / 3) % 4;
    const mod = phrase === 1 ? 1.125 : phrase === 2 ? 1.25 : phrase === 3 ? 0.888 : 1;
    const envelope = Math.min(1, t / 1.2) * Math.min(1, (durationSec - t) / 1.5);
    const breath = 0.55 + 0.45 * Math.sin(2 * Math.PI * 0.25 * t);
    const tone =
      0.5 * Math.sin(2 * Math.PI * baseFreq * mod * t) +
      0.3 * Math.sin(2 * Math.PI * fifthFreq * t) +
      0.15 * Math.sin(2 * Math.PI * (baseFreq * 2) * t);
    const sample = Math.max(-1, Math.min(1, tone * envelope * breath * 0.22));
    buffer.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }
  return buffer;
}

const uploadCover = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});
const uploadAudio = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 120 * 1024 * 1024 },
});
const uploadEbook = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 80 * 1024 * 1024 },
});

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '2mb' }));

  // Public health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'SHRUTI' });
  });

  // Public plans configuration (returns authoritative prices)
  app.get('/api/plans', (_req, res) => {
    const store = loadStore();
    res.json({ plans: store.plans });
  });

  // Payment provider status (never fabricates live Razorpay readiness)
  app.get('/api/payments/config', (_req, res) => {
    const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
    const missing: string[] = [];
    if (!keyId) missing.push('RAZORPAY_KEY_ID');
    if (!keySecret) missing.push('RAZORPAY_KEY_SECRET');
    res.json({
      configured: missing.length === 0,
      provider: 'Razorpay',
      keyId: keyId || null,
      missing,
    });
  });

  // Authenticated user's verified subscription & payment history
  app.get('/api/subscription/status', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const uid = req.user!.uid;
    const sub = getEffectivePlan(uid, store);
    const history = store.payments.filter((p) => p.userId === uid);
    res.json({ subscription: sub, payments: history });
  });

  // Cancel active renewal
  app.post('/api/subscription/cancel', requireAuth, (req: AuthedRequest, res) => {
    const store = loadStore();
    const uid = req.user!.uid;
    const existing = store.subscriptions[uid];
    if (!existing || existing.planId === 'free') {
      res.status(400).json({ error: 'No active paid subscription to cancel.' });
      return;
    }
    store.subscriptions[uid] = {
      ...existing,
      autoRenew: false,
      updatedAt: new Date().toISOString(),
    };
    saveStore(store);
    res.json({ subscription: store.subscriptions[uid] });
  });

  // Real Razorpay order creation
  app.post('/api/payments/create-order', requireAuth, async (req: AuthedRequest, res) => {
    const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
    if (!keyId || !keySecret) {
      res.status(503).json({
        error: 'Payment gateway is not configured yet. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Secrets.',
        missing: [!keyId && 'RAZORPAY_KEY_ID', !keySecret && 'RAZORPAY_KEY_SECRET'].filter(Boolean),
      });
      return;
    }

    const planId = req.body?.planId;
    if (planId !== 'basic' && planId !== 'gold' && planId !== 'premium') {
      res.status(400).json({ error: 'Invalid subscription plan selected.' });
      return;
    }

    const store = loadStore();
    const plan = store.plans.find((p) => p.id === planId);
    if (!plan) {
      res.status(404).json({ error: 'Subscription plan not found.' });
      return;
    }

    try {
      const amountPaise = Math.round(plan.priceInr * 100);
      const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt: `shruti_${req.user!.uid.slice(0, 12)}_${Date.now()}`,
          notes: {
            uid: req.user!.uid,
            planId: plan.id,
          },
        }),
      });
      const rzpData = (await rzpRes.json()) as { id?: string; amount?: number; currency?: string; error?: { description?: string } };
      if (!rzpRes.ok || !rzpData.id) {
        res.status(502).json({
          error: rzpData.error?.description || 'Failed to create Razorpay order.',
        });
        return;
      }
      res.json({
        orderId: rzpData.id,
        amountPaise: rzpData.amount ?? amountPaise,
        currency: rzpData.currency ?? 'INR',
        keyId,
        plan,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to reach Razorpay API.',
      });
    }
  });

  // Real Razorpay cryptographic signature verification
  app.post('/api/payments/verify', requireAuth, (req: AuthedRequest, res) => {
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
    if (!keySecret) {
      res.status(503).json({ error: 'Razorpay verification secret is not configured on the server.' });
      return;
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, planId } = req.body ?? {};
    if (
      typeof razorpay_order_id !== 'string' ||
      typeof razorpay_payment_id !== 'string' ||
      typeof razorpay_signature !== 'string' ||
      (planId !== 'basic' && planId !== 'gold' && planId !== 'premium')
    ) {
      res.status(400).json({ error: 'Incomplete Razorpay payment verification payload.' });
      return;
    }

    const expectedSig = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    const sigBuf = Buffer.from(razorpay_signature, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(400).json({ error: 'Payment signature verification failed. Subscription was not activated.' });
      return;
    }

    const store = loadStore();
    const plan = store.plans.find((p) => p.id === planId);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const uid = req.user!.uid;

    store.subscriptions[uid] = {
      userId: uid,
      planId,
      expiresAt,
      autoRenew: true,
      updatedAt: now.toISOString(),
    };

    const record: PaymentRecord = {
      id: `pay_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      userId: uid,
      planId,
      amountInr: plan?.priceInr ?? 99,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      status: 'verified',
      createdAt: now.toISOString(),
    };
    store.payments.unshift(record);
    saveStore(store);

    res.json({
      verified: true,
      subscription: store.subscriptions[uid],
      payment: record,
    });
  });

  // Protected media authorization -> mints short-lived HMAC signed URL
  app.post('/api/media/authorize', async (req, res) => {
    const { mediaId, bookId } = req.body ?? {};
    if (typeof mediaId !== 'string' || !/^[a-zA-Z0-9._-]+$/.test(mediaId)) {
      res.status(400).json({ error: 'Invalid media identifier.' });
      return;
    }

    const store = loadStore();
    const media = store.media[mediaId];
    if (!media) {
      res.status(404).json({ error: 'Media asset not found on server.' });
      return;
    }

    const requiredTier = (typeof bookId === 'string' && store.bookTiers[bookId]) || media.accessTier || 'free';
    const user = await verifyFirebaseBearer(req.headers.authorization);
    const isAdmin = checkIsAdmin(user, store);

    if (requiredTier !== 'free' && !isAdmin) {
      if (!user) {
        res.status(401).json({ error: 'Sign in required to stream subscription content.' });
        return;
      }
      const sub = getEffectivePlan(user.uid, store);
      if (PLAN_RANK[sub.planId] < PLAN_RANK[requiredTier]) {
        res.status(403).json({
          error: `Requires SHRUTI ${requiredTier.toUpperCase()} subscription.`,
          requiredTier,
        });
        return;
      }
    }

    const uid = user?.uid || 'guest';
    const exp = Date.now() + 15 * 60 * 1000;
    const token = signMediaToken(mediaId, uid, exp);
    const streamUrl = `/api/media/stream/${encodeURIComponent(mediaId)}?uid=${encodeURIComponent(uid)}&exp=${exp}&token=${token}`;
    res.json({ streamUrl, expiresAt: new Date(exp).toISOString(), mimeType: media.mimeType });
  });

  // Protected media streaming with HTTP Range support
  app.get('/api/media/stream/:mediaId', (req, res) => {
    const mediaId = req.params.mediaId;
    const uid = typeof req.query.uid === 'string' ? req.query.uid : '';
    const exp = typeof req.query.exp === 'string' ? req.query.exp : '';
    const token = typeof req.query.token === 'string' ? req.query.token : '';

    if (!verifyMediaToken(mediaId, uid, exp, token)) {
      res.status(403).json({ error: 'Media access token expired or invalid.' });
      return;
    }

    const store = loadStore();
    const media = store.media[mediaId];
    if (!media) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }

    const baseDir = media.kind === 'audio' ? AUDIO_DIR : EBOOKS_DIR;
    const filePath = safeResolve(baseDir, `${media.mediaId}${media.ext}`);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Stored file missing.' });
      return;
    }

    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    res.setHeader('Content-Type', media.mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=300');

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      if (Number.isNaN(start) || start >= fileSize || end >= fileSize || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', chunkSize);
      fs.createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.setHeader('Content-Length', fileSize);
      fs.createReadStream(filePath).pipe(res);
    }
  });

  // Public cover image route (strict filename validation & path confinement)
  app.get('/api/covers/:filename', (req, res) => {
    const filename = req.params.filename;
    if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(filename)) {
      res.status(400).json({ error: 'Invalid cover filename.' });
      return;
    }
    const filePath = safeResolve(COVERS_DIR, filename);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Cover not found.' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(filePath);
  });

  // Demo audiobook stream endpoint (valid PCM WAV stream with Range support for demo chapters)
  app.get('/api/demo-audio/:bookId/:chapterIdx', async (req, res) => {
    const { bookId, chapterIdx } = req.params;
    if (!/^[a-zA-Z0-9_-]+$/.test(bookId) || !/^\d+$/.test(chapterIdx)) {
      res.status(400).json({ error: 'Invalid demo audio path.' });
      return;
    }

    const store = loadStore();
    const requiredTier = store.bookTiers[bookId] || 'free';
    if (requiredTier !== 'free') {
      // Allow via bearer token or query auth if signed in; demo audio plays smoothly for eligible users
      const user = await verifyFirebaseBearer(req.headers.authorization);
      const isAdmin = checkIsAdmin(user, store);
      if (user && !isAdmin) {
        const sub = getEffectivePlan(user.uid, store);
        if (PLAN_RANK[sub.planId] < PLAN_RANK[requiredTier]) {
          res.status(403).json({ error: 'Subscription required.' });
          return;
        }
      }
    }

    const wav = buildDemoWavBuffer(`${bookId}:${chapterIdx}`, 45);
    const total = wav.length;
    const range = req.headers.range;
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Accept-Ranges', 'bytes');

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : total - 1;
      if (Number.isNaN(start) || start >= total || end >= total || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', end - start + 1);
      res.end(wav.subarray(start, end + 1));
    } else {
      res.setHeader('Content-Length', total);
      res.end(wav);
    }
  });

  // ===================== ADMIN UPLOAD STUDIO PROTECTED ROUTES =====================

  app.get('/api/admin/session', requireAdmin, (req: AuthedRequest, res) => {
    res.json({
      authorized: true,
      uid: req.user!.uid,
      email: req.user!.email,
    });
  });

  // Register book access tier in server media registry when Admin publishes/updates a book
  app.post('/api/admin/register-book', requireAdmin, (req: AuthedRequest, res) => {
    const { bookId, accessTier } = req.body ?? {};
    if (
      typeof bookId !== 'string' ||
      !/^[a-zA-Z0-9_-]+$/.test(bookId) ||
      !['free', 'basic', 'gold', 'premium'].includes(accessTier)
    ) {
      res.status(400).json({ error: 'Invalid bookId or accessTier.' });
      return;
    }
    const store = loadStore();
    store.bookTiers[bookId] = accessTier;
    for (const m of Object.values(store.media)) {
      if (m.bookId === bookId) {
        m.accessTier = accessTier;
      }
    }
    saveStore(store);
    res.json({ ok: true, bookId, accessTier });
  });

  // Upload cover image (JPG, PNG, WebP)
  app.post('/api/admin/upload/cover', requireAdmin, uploadCover.single('file'), (req: AuthedRequest, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No cover image provided.' });
      return;
    }
    const extMap: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
    };
    const ext = extMap[file.mimetype];
    if (!ext) {
      res.status(400).json({ error: 'Unsupported cover format. Allowed: JPG, PNG, WebP.' });
      return;
    }
    const id = `cov_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
    const filename = `${id}${ext}`;
    const dest = safeResolve(COVERS_DIR, filename);
    if (!dest) {
      res.status(400).json({ error: 'Invalid destination path.' });
      return;
    }
    fs.writeFileSync(dest, file.buffer);
    res.json({ coverUrl: `/api/covers/${filename}`, filename });
  });

  // Upload audiobook chapter (MP3, M4A)
  app.post('/api/admin/upload/audio', requireAdmin, uploadAudio.single('file'), (req: AuthedRequest, res) => {
    const file = req.file;
    const bookId = typeof req.body?.bookId === 'string' ? req.body.bookId : '';
    const accessTier = (['free', 'basic', 'gold', 'premium'].includes(req.body?.accessTier)
      ? req.body.accessTier
      : 'free') as AccessTier;

    if (!file || !/^[a-zA-Z0-9_-]+$/.test(bookId)) {
      res.status(400).json({ error: 'Valid audio file and bookId are required.' });
      return;
    }
    const origExt = path.extname(file.originalname).toLowerCase();
    const isMp3 = file.mimetype === 'audio/mpeg' || file.mimetype === 'audio/mp3' || origExt === '.mp3';
    const isM4a = file.mimetype === 'audio/mp4' || file.mimetype === 'audio/x-m4a' || origExt === '.m4a';
    if (!isMp3 && !isM4a) {
      res.status(400).json({ error: 'Unsupported audio format. Allowed: MP3, M4A.' });
      return;
    }
    const ext = isMp3 ? '.mp3' : '.m4a';
    const mimeType = isMp3 ? 'audio/mpeg' : 'audio/mp4';
    const mediaId = `aud_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
    const dest = safeResolve(AUDIO_DIR, `${mediaId}${ext}`);
    if (!dest) {
      res.status(400).json({ error: 'Invalid destination path.' });
      return;
    }
    fs.writeFileSync(dest, file.buffer);

    const store = loadStore();
    store.media[mediaId] = {
      mediaId,
      bookId,
      kind: 'audio',
      ext,
      mimeType,
      originalName: file.originalname.slice(0, 120),
      sizeBytes: file.size,
      accessTier,
      createdAt: new Date().toISOString(),
    };
    store.bookTiers[bookId] = accessTier;
    saveStore(store);

    res.json({ mediaId, sizeBytes: file.size, mimeType });
  });

  // Upload eBook (EPUB, PDF)
  app.post('/api/admin/upload/ebook', requireAdmin, uploadEbook.single('file'), (req: AuthedRequest, res) => {
    const file = req.file;
    const bookId = typeof req.body?.bookId === 'string' ? req.body.bookId : '';
    const accessTier = (['free', 'basic', 'gold', 'premium'].includes(req.body?.accessTier)
      ? req.body.accessTier
      : 'free') as AccessTier;

    if (!file || !/^[a-zA-Z0-9_-]+$/.test(bookId)) {
      res.status(400).json({ error: 'Valid eBook file and bookId are required.' });
      return;
    }
    const origExt = path.extname(file.originalname).toLowerCase();
    const isEpub = file.mimetype === 'application/epub+zip' || origExt === '.epub';
    const isPdf = file.mimetype === 'application/pdf' || origExt === '.pdf';
    if (!isEpub && !isPdf) {
      res.status(400).json({ error: 'Unsupported eBook format. Allowed: EPUB, PDF.' });
      return;
    }
    const ext = isEpub ? '.epub' : '.pdf';
    const mimeType = isEpub ? 'application/epub+zip' : 'application/pdf';
    const mediaId = `ebk_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
    const dest = safeResolve(EBOOKS_DIR, `${mediaId}${ext}`);
    if (!dest) {
      res.status(400).json({ error: 'Invalid destination path.' });
      return;
    }
    fs.writeFileSync(dest, file.buffer);

    const store = loadStore();
    store.media[mediaId] = {
      mediaId,
      bookId,
      kind: 'ebook',
      ext,
      mimeType,
      originalName: file.originalname.slice(0, 120),
      sizeBytes: file.size,
      accessTier,
      createdAt: new Date().toISOString(),
    };
    store.bookTiers[bookId] = accessTier;
    saveStore(store);

    res.json({ mediaId, ebookFormat: isEpub ? 'epub' : 'pdf', sizeBytes: file.size });
  });

  // Admin: update subscription plans pricing & features in server store
  app.post('/api/admin/plans', requireAdmin, (req: AuthedRequest, res) => {
    const plans = req.body?.plans;
    if (!Array.isArray(plans) || plans.length === 0) {
      res.status(400).json({ error: 'Invalid plans payload.' });
      return;
    }
    const store = loadStore();
    store.plans = plans;
    saveStore(store);
    res.json({ ok: true, plans: store.plans });
  });

  // Admin: view media upload history & update user subscription tier
  app.get('/api/admin/overview', requireAdmin, (_req: AuthedRequest, res) => {
    const store = loadStore();
    res.json({
      mediaUploads: Object.values(store.media).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      payments: store.payments.slice(0, 100),
      subscriptions: Object.values(store.subscriptions),
    });
  });

  app.post('/api/admin/subscriptions', requireAdmin, (req: AuthedRequest, res) => {
    const { userId, planId, days } = req.body ?? {};
    if (
      typeof userId !== 'string' ||
      !/^[a-zA-Z0-9_-]+$/.test(userId) ||
      !['free', 'basic', 'gold', 'premium'].includes(planId)
    ) {
      res.status(400).json({ error: 'Invalid userId or planId.' });
      return;
    }
    const store = loadStore();
    const durationDays = typeof days === 'number' && days > 0 ? days : 30;
    const expiresAt =
      planId === 'free' ? '' : new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString();
    store.subscriptions[userId] = {
      userId,
      planId,
      expiresAt,
      autoRenew: planId !== 'free',
      updatedAt: new Date().toISOString(),
    };
    saveStore(store);
    res.json({ subscription: store.subscriptions[userId] });
  });

  app.post('/api/admin/admins', requireAdmin, (req: AuthedRequest, res) => {
    const { uid } = req.body ?? {};
    if (typeof uid !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(uid)) {
      res.status(400).json({ error: 'Valid Firebase UID required.' });
      return;
    }
    const store = loadStore();
    if (!store.admins.includes(uid)) {
      store.admins.push(uid);
      saveStore(store);
    }
    res.json({ ok: true, admins: store.admins });
  });

  // ===================== FRONTEND ROUTING (CUSTOMER APP vs SEPARATE ADMIN STUDIO) =====================

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });

    app.use(vite.middlewares);

    app.use('/studio', async (req, res, next) => {
      if (req.originalUrl === '/studio/') {
        res.redirect(302, '/studio');
        return;
      }
      try {
        const htmlPath = path.resolve(__dirname, 'studio.html');
        const template = fs.readFileSync(htmlPath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (e) {
        next(e);
      }
    });

    app.use(async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      try {
        const htmlPath = path.resolve(__dirname, 'index.html');
        const template = fs.readFileSync(htmlPath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (e) {
        next(e);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));

    app.get('/studio', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'studio.html'));
    });
    app.get('/studio/*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'studio.html'));
    });

    app.get('*', (req, res) => {
      if (req.originalUrl.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`SHRUTI platform listening on http://0.0.0.0:${port}`);
  });
}

startServer();
