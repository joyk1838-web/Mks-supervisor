import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  handleMcpJsonRpc,
  getMcpDbMode,
  MCP_PROTOCOL_VERSION,
  MCP_SERVER_INFO,
  MCP_TOOLS,
} from '../mcp-server/core';
import {
  getApps as getClientApps,
  getApp as getClientApp,
  initializeApp as initializeClientApp,
  type FirebaseApp,
  type FirebaseOptions,
} from 'firebase/app';
import {
  getFirestore as getClientFirestore,
  collection,
  addDoc,
  getDoc,
  doc,
  deleteDoc,
  type Firestore as ClientFirestore,
} from 'firebase/firestore';
import {
  getApps as getAdminApps,
  getApp as getAdminApp,
  initializeApp as initializeAdminApp,
  cert,
  type App as AdminApp,
} from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import {
  getFirestore as getAdminFirestore,
  FieldValue as AdminFieldValue,
  type Firestore as AdminFirestore,
} from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';

const FALLBACK_FIRESTORE_DATABASE_ID = 'ai-studio-23d41264-d2a4-4f0c-bc0f-cf26b21121bc';

interface FirebaseAppletConfig extends FirebaseOptions {
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  try {
    const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, 'utf8');
      const parsed = JSON.parse(raw) as FirebaseAppletConfig;
      if (parsed && parsed.projectId) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not read firebase-applet-config.json:', err);
  }

  return {
    apiKey: process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY || '',
    authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN || process.env.FIREBASE_AUTH_DOMAIN || '',
    projectId: process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0181657191',
    storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET || process.env.FIREBASE_STORAGE_BUCKET || '',
    messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || process.env.FIREBASE_MESSAGING_SENDER_ID || '',
    appId: process.env.VITE_FIREBASE_APP_ID || process.env.FIREBASE_APP_ID || '',
    firestoreDatabaseId: process.env.FIREBASE_DATABASE_ID || FALLBACK_FIRESTORE_DATABASE_ID,
  };
}

const firebaseConfig = loadFirebaseConfig();
const rawDbId = firebaseConfig.firestoreDatabaseId;
const firestoreDatabaseId =
  rawDbId && rawDbId.trim() && rawDbId.trim() !== '(default)'
    ? rawDbId.trim()
    : FALLBACK_FIRESTORE_DATABASE_ID;

let clientApp: FirebaseApp | null = null;
let clientDb: ClientFirestore | null = null;

function getDb(): ClientFirestore {
  if (clientDb) return clientDb;
  if (!clientApp) {
    clientApp = getClientApps().length > 0 ? getClientApp() : initializeClientApp(firebaseConfig);
  }
  clientDb = getClientFirestore(clientApp, firestoreDatabaseId);
  return clientDb;
}

/* =========================================================================
   FIREBASE ADMIN INITIALIZATION (OPTIONAL — FOR REAL FCM PUSH DISPATCH)
   ========================================================================= */
let adminReady = false;
let adminApp: AdminApp | null = null;
let adminDb: AdminFirestore | null = null;
let adminMissingReason: string | null = 'FIREBASE_SERVICE_ACCOUNT_JSON environment variable is not set.';

function initFirebaseAdmin(): void {
  if (adminReady && adminApp && adminDb) return;

  if (getAdminApps().length > 0) {
    adminApp = getAdminApp();
    adminDb =
      firestoreDatabaseId && firestoreDatabaseId !== '(default)'
        ? getAdminFirestore(adminApp, firestoreDatabaseId)
        : getAdminFirestore(adminApp);
    adminReady = true;
    adminMissingReason = null;
    return;
  }

  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawJson || !rawJson.trim()) {
    adminReady = false;
    adminApp = null;
    adminDb = null;
    adminMissingReason = 'FIREBASE_SERVICE_ACCOUNT_JSON environment variable is not configured.';
    return;
  }

  try {
    const parsed = JSON.parse(rawJson);
    adminApp = initializeAdminApp({
      credential: cert(parsed),
      projectId: parsed.project_id || firebaseConfig.projectId || 'gen-lang-client-0181657191',
    });
    adminDb =
      firestoreDatabaseId && firestoreDatabaseId !== '(default)'
        ? getAdminFirestore(adminApp, firestoreDatabaseId)
        : getAdminFirestore(adminApp);
    adminReady = true;
    adminMissingReason = null;
  } catch (err: any) {
    adminReady = false;
    adminApp = null;
    adminDb = null;
    adminMissingReason = `Invalid FIREBASE_SERVICE_ACCOUNT_JSON format: ${err?.message || err}`;
    console.warn('Firebase Admin init error:', adminMissingReason);
  }
}

initFirebaseAdmin();

function getKlDateTime(): { dateStr: string; timeStr: string; totalMinutes: number } {
  const now = new Date();
  const dateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const timeStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
  const [h, m] = timeStr.split(':').map(Number);
  return { dateStr, timeStr, totalMinutes: h * 60 + m };
}

function isWithinQuietHours(currentTimeStr: string, startStr: string, endStr: string): boolean {
  const toMin = (s: string) => {
    const [h, m] = (s || '00:00').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const cur = toMin(currentTimeStr);
  const start = toMin(startStr);
  const end = toMin(endStr);
  if (start <= end) {
    return cur >= start && cur <= end;
  }
  return cur >= start || cur <= end;
}

function getRequestOrigin(req: express.Request): string {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const proto = forwardedProto === 'http' || forwardedProto === 'https' ? forwardedProto : 'https';
  const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const host = forwardedHost || req.get('host') || '';
  return `${proto}://${host}`;
}

function isSafeDocId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

const ALLOWED_DOC_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const EXPIRED_IMAGE_SVG = `
  <svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400">
    <rect width="600" height="400" fill="#f8fafc"/>
    <rect x="50" y="50" width="500" height="300" rx="30" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
    <path d="M300 110 L330 170 L270 170 Z" fill="#ef4444" stroke="#ef4444" stroke-width="4"/>
    <text x="300" y="220" font-family="Helvetica,Arial,sans-serif" font-weight="950" font-size="22" fill="#1e293b" text-anchor="middle">IMAGE PROOF EXPIRED</text>
    <text x="300" y="255" font-family="Helvetica,Arial,sans-serif" font-size="14" fill="#64748b" text-anchor="middle">Proof images are auto deleted after 7 days</text>
    <text x="300" y="295" font-family="Helvetica,Arial,sans-serif" font-weight="bold" font-size="12" fill="#0f172a" text-anchor="middle">TOILET INSPECTION PROOF SYSTEM</text>
  </svg>
`;

async function logPushDelivery(entry: Record<string, any>): Promise<void> {
  if (!adminDb) return;
  try {
    const { dateStr, timeStr } = getKlDateTime();
    const id = `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    await adminDb.collection('notificationHistory').doc(id).set({
      id,
      ...entry,
      createdDate: dateStr,
      createdTime: timeStr,
      deliveredAt: AdminFieldValue.serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not log notificationHistory:', err);
  }
}

async function dispatchPushNotification(params: {
  uid?: string;
  title: string;
  body: string;
  category: string;
  targetRoute?: string;
  reminderId?: string;
  dedupeKey: string;
}): Promise<{
  ok: boolean;
  status: string;
  sentCount: number;
  failedCount: number;
  missing?: string[];
  error?: string;
}> {
  const { dateStr, timeStr } = getKlDateTime();
  initFirebaseAdmin();

  if (!adminReady || !adminDb || !adminApp) {
    return {
      ok: false,
      status: 'CONFIG_MISSING',
      sentCount: 0,
      failedCount: 0,
      missing: ['FIREBASE_SERVICE_ACCOUNT_JSON'],
      error: adminMissingReason || 'FIREBASE_SERVICE_ACCOUNT_JSON is required on the server to send FCM push messages.',
    };
  }

  if (params.dedupeKey) {
    try {
      const dupSnap = await adminDb
        .collection('notificationHistory')
        .where('dedupeKey', '==', params.dedupeKey)
        .get();
      const alreadySent = dupSnap.docs.some((d) => ['SENT', 'PARTIAL'].includes(d.data()?.status));
      if (alreadySent) {
        return { ok: true, status: 'DUPLICATE_PREVENTED', sentCount: 0, failedCount: 0 };
      }
    } catch {
      // Proceed if query fails
    }
  }

  if (params.uid) {
    try {
      const settingsSnap = await adminDb.collection('notificationSettings').doc(params.uid).get();
      if (settingsSnap.exists) {
        const s = settingsSnap.data() || {};
        if (s.pushEnabled === false) {
          return {
            ok: false,
            status: 'SKIPPED_DISABLED',
            sentCount: 0,
            failedCount: 0,
            error: 'Push notifications disabled in user settings.',
          };
        }
        if (s.enabledCategories && s.enabledCategories[params.category] === false) {
          return {
            ok: false,
            status: 'SKIPPED_CATEGORY',
            sentCount: 0,
            failedCount: 0,
            error: `Category ${params.category} muted by user.`,
          };
        }
        if (s.quietHoursEnabled && isWithinQuietHours(timeStr, s.quietHoursStart || '22:00', s.quietHoursEnd || '06:30')) {
          await logPushDelivery({
            reminderId: params.reminderId || '',
            dedupeKey: params.dedupeKey,
            title: params.title,
            body: params.body,
            category: params.category,
            targetRoute: params.targetRoute || '/reminders',
            status: 'SKIPPED_QUIET_HOURS',
            sentCount: 0,
            failedCount: 0,
          });
          return {
            ok: false,
            status: 'SKIPPED_QUIET_HOURS',
            sentCount: 0,
            failedCount: 0,
            error: 'Suppressed during configured quiet hours.',
          };
        }
      }
    } catch {
      // Non-blocking
    }
  }

  const devicesSnap = await adminDb.collection('pushDevices').get();
  const activeDevices = devicesSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) }))
    .filter((d) => d.isActive !== false && d.token && (!params.uid || d.uid === params.uid));

  if (activeDevices.length === 0) {
    await logPushDelivery({
      reminderId: params.reminderId || '',
      dedupeKey: params.dedupeKey,
      title: params.title,
      body: params.body,
      category: params.category,
      targetRoute: params.targetRoute || '/reminders',
      status: 'FAILED',
      sentCount: 0,
      failedCount: 0,
      errorMessage: 'No active registered FCM device tokens found.',
    });
    return {
      ok: false,
      status: 'FAILED',
      sentCount: 0,
      failedCount: 0,
      error: 'No active registered devices found. Enable notifications on at least one device first.',
    };
  }

  const tokens = activeDevices.map((d) => d.token as string);
  const response = await getMessaging(adminApp).sendEachForMulticast({
    tokens,
    notification: {
      title: params.title,
      body: params.body,
    },
    data: {
      route: params.targetRoute || '/reminders',
      category: params.category,
      reminderId: params.reminderId || '',
      dedupeKey: params.dedupeKey,
      date: dateStr,
    },
    webpush: {
      fcmOptions: {
        link: params.targetRoute || '/reminders',
      },
    },
  });

  const invalidCodes = new Set([
    'messaging/registration-token-not-registered',
    'messaging/invalid-registration-token',
  ]);

  await Promise.all(
    response.responses.map(async (r, idx) => {
      if (!r.success && r.error?.code && invalidCodes.has(r.error.code)) {
        const dev = activeDevices[idx];
        if (dev?.id && adminDb) {
          await adminDb
            .collection('pushDevices')
            .doc(dev.id)
            .update({
              isActive: false,
              updatedAt: AdminFieldValue.serverTimestamp(),
            })
            .catch(() => {});
        }
      }
    }),
  );

  const deliveryStatus =
    response.successCount === tokens.length ? 'SENT' : response.successCount > 0 ? 'PARTIAL' : 'FAILED';

  await logPushDelivery({
    reminderId: params.reminderId || '',
    dedupeKey: params.dedupeKey,
    title: params.title,
    body: params.body,
    category: params.category,
    targetRoute: params.targetRoute || '/reminders',
    status: deliveryStatus,
    sentCount: response.successCount,
    failedCount: response.failureCount,
  });

  return {
    ok: response.successCount > 0,
    status: deliveryStatus,
    sentCount: response.successCount,
    failedCount: response.failureCount,
  };
}

async function verifyPushCaller(req: express.Request): Promise<{ ok: boolean; uid?: string; error?: string }> {
  if (!adminApp) return { ok: false, error: 'Firebase Admin is not configured.' };
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return { ok: false, error: 'Missing Authorization Bearer token.' };
  }
  try {
    const decoded = await getAdminAuth(adminApp).verifyIdToken(authHeader.slice(7));
    return { ok: true, uid: decoded.uid };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Invalid Firebase ID token.' };
  }
}

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '4mb' }));
app.use(express.urlencoded({ limit: '4mb', extended: true }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', runtime: 'vercel-serverless' });
});

app.get('/api/push/status', (_req, res) => {
  initFirebaseAdmin();
  res.json({
    adminConfigured: adminReady,
    schedulerActive: false,
    missing: adminReady ? [] : ['FIREBASE_SERVICE_ACCOUNT_JSON'],
    reason: adminMissingReason,
  });
});

app.post('/api/push/send', async (req, res) => {
  try {
    initFirebaseAdmin();
    if (!adminReady) {
      const result = await dispatchPushNotification({
        title: String(req.body?.title || 'MKS Notification'),
        body: String(req.body?.body || ''),
        category: String(req.body?.category || 'CUSTOM_SUPERVISOR'),
        dedupeKey: String(req.body?.dedupeKey || `API_${Date.now()}`),
      });
      return res.status(503).json(result);
    }

    const authCheck = await verifyPushCaller(req);
    if (!authCheck.ok) {
      return res.status(401).json({
        ok: false,
        status: 'FAILED',
        sentCount: 0,
        failedCount: 0,
        error: authCheck.error,
      });
    }

    const { uid, title, body, category, targetRoute, reminderId, dedupeKey } = req.body || {};
    if (!title || !body || typeof title !== 'string' || typeof body !== 'string') {
      return res.status(400).json({ ok: false, error: 'Missing title or body' });
    }
    const result = await dispatchPushNotification({
      uid: uid && uid === authCheck.uid ? uid : authCheck.uid,
      title,
      body,
      category: typeof category === 'string' ? category : 'CUSTOM_SUPERVISOR',
      targetRoute: typeof targetRoute === 'string' ? targetRoute : '/reminders',
      reminderId: typeof reminderId === 'string' ? reminderId : undefined,
      dedupeKey: typeof dedupeKey === 'string' ? dedupeKey : `API_${Date.now()}`,
    });
    res.status(200).json(result);
  } catch (err: any) {
    res.status(500).json({
      ok: false,
      status: 'FAILED',
      sentCount: 0,
      failedCount: 0,
      error: err?.message || 'Push send error',
    });
  }
});

app.post('/api/push/test', async (req, res) => {
  try {
    initFirebaseAdmin();
    const { dateStr, timeStr } = getKlDateTime();
    if (!adminReady) {
      const result = await dispatchPushNotification({
        title: 'MKS Ops — Test Notification',
        body: `Push pipeline check at ${dateStr} ${timeStr} MYT.`,
        category: 'CUSTOM_SUPERVISOR',
        dedupeKey: `TEST_${Date.now()}`,
      });
      return res.status(503).json(result);
    }

    const authCheck = await verifyPushCaller(req);
    if (!authCheck.ok) {
      return res.status(401).json({
        ok: false,
        status: 'FAILED',
        sentCount: 0,
        failedCount: 0,
        error: authCheck.error,
      });
    }

    const requestedUid = req.body?.uid;
    const result = await dispatchPushNotification({
      uid: requestedUid && requestedUid === authCheck.uid ? requestedUid : authCheck.uid,
      title: 'MKS Ops — Test Notification',
      body: `Push pipeline verified at ${dateStr} ${timeStr} MYT.`,
      category: 'CUSTOM_SUPERVISOR',
      targetRoute: '/reminders',
      dedupeKey: `TEST_${Date.now()}`,
    });
    res.status(200).json(result);
  } catch (err: any) {
    res.status(500).json({
      ok: false,
      status: 'FAILED',
      sentCount: 0,
      failedCount: 0,
      error: err?.message || 'Test push error',
    });
  }
});

app.post('/api/upload-photo', async (req, res) => {
  try {
    const { base64, contentType } = req.body || {};
    if (!base64 || typeof base64 !== 'string') {
      return res.status(400).json({ error: 'Missing base64 image data' });
    }

    const rawMime = String(contentType || 'image/jpeg').split(';')[0].trim().toLowerCase();
    const cleanType = ALLOWED_IMAGE_MIME_TYPES.has(rawMime)
      ? rawMime === 'image/jpg'
        ? 'image/jpeg'
        : rawMime
      : 'image/jpeg';

    const rawBase64 = base64.includes(',') ? base64.split(',')[1] : base64;
    const estimatedBytes = Math.ceil((rawBase64.length * 3) / 4);
    if (estimatedBytes > 900_000) {
      return res.status(413).json({
        error: 'Image exceeds 900 KB upload limit. Please use a smaller photo.',
      });
    }

    const db = getDb();
    const docRef = await addDoc(collection(db, 'toiletPhotos'), {
      base64,
      contentType: cleanType,
      createdAt: new Date().toISOString(),
    });

    const publicUrl = `${getRequestOrigin(req)}/api/images/${docRef.id}`;
    res.json({ url: publicUrl, id: docRef.id });
  } catch (err: any) {
    console.error('Failed to upload image:', err);
    res.status(500).json({ error: err?.message || 'Failed to upload photo' });
  }
});

app.get('/api/images/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!isSafeDocId(id)) {
      return res.status(400).send('Invalid image identifier.');
    }

    const db = getDb();
    const docRef = doc(db, 'toiletPhotos', id);
    const snapshot = await getDoc(docRef);

    if (!snapshot.exists()) {
      res.setHeader('Content-Type', 'image/svg+xml');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.send(EXPIRED_IMAGE_SVG);
    }

    const data = snapshot.data() as Record<string, any>;
    const createdAtStr = data.createdAt;
    const createdDate = createdAtStr ? new Date(createdAtStr) : new Date();
    const differenceInDays = (Date.now() - createdDate.getTime()) / (1000 * 3600 * 24);

    if (differenceInDays > 7) {
      await deleteDoc(docRef).catch(() => {});
      res.setHeader('Content-Type', 'image/svg+xml');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.send(EXPIRED_IMAGE_SVG);
    }

    const base64Data = String(data.base64 || '');
    const matches = base64Data.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);

    let rawType = String(data.contentType || 'image/png').split(';')[0].trim().toLowerCase();
    let buffer: Buffer;

    if (matches && matches.length === 3) {
      rawType = matches[1].toLowerCase();
      buffer = Buffer.from(matches[2], 'base64');
    } else {
      buffer = Buffer.from(base64Data, 'base64');
    }

    const safeType = ALLOWED_IMAGE_MIME_TYPES.has(rawType)
      ? rawType === 'image/jpg'
        ? 'image/jpeg'
        : rawType
      : 'image/png';

    res.setHeader('Content-Type', safeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  } catch (err) {
    console.error('Failed to get public image proof:', err);
    res.status(500).send('Error loading image proof.');
  }
});

app.post('/api/upload-document', async (req, res) => {
  try {
    const { base64, contentType, fileName, module } = req.body || {};
    if (!base64 || typeof base64 !== 'string') {
      return res.status(400).json({ error: 'Missing file payload.' });
    }
    const cleanType = String(contentType || 'application/pdf').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_DOC_MIME_TYPES.has(cleanType)) {
      return res.status(400).json({ error: `Unsupported file type: ${cleanType}` });
    }
    const rawBase64 = base64.includes(',') ? base64.split(',')[1] : base64;
    const estimatedBytes = Math.ceil((rawBase64.length * 3) / 4);
    if (estimatedBytes > 700_000) {
      return res.status(413).json({
        error: 'File exceeds 700 KB cloud upload limit. Compress file or attach a cloud Drive/SharePoint link.',
      });
    }
    const safeName = String(fileName || 'document.pdf')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120);

    const db = getDb();
    const docRef = await addDoc(collection(db, 'uploadedFiles'), {
      fileName: safeName,
      contentType: cleanType,
      module: String(module || 'general').slice(0, 64),
      base64: rawBase64,
      sizeBytes: estimatedBytes,
      createdAt: new Date().toISOString(),
    });

    const publicUrl = `${getRequestOrigin(req)}/api/documents/${docRef.id}`;
    res.json({ url: publicUrl, id: docRef.id, fileName: safeName, sizeBytes: estimatedBytes });
  } catch (err: any) {
    console.error('Failed to upload document:', err);
    res.status(500).json({ error: err?.message || 'Failed to upload document' });
  }
});

app.get('/api/documents/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!isSafeDocId(id)) {
      return res.status(400).send('Invalid document identifier.');
    }

    const db = getDb();
    const snapshot = await getDoc(doc(db, 'uploadedFiles', id));
    if (!snapshot.exists()) {
      return res.status(404).send('Document not found.');
    }
    const data = snapshot.data() as Record<string, any>;
    const cleanType = ALLOWED_DOC_MIME_TYPES.has(String(data.contentType || '').toLowerCase())
      ? String(data.contentType)
      : 'application/octet-stream';
    const safeName = String(data.fileName || 'document').replace(/[^a-zA-Z0-9._-]/g, '_');
    const raw = String(data.base64 || '');
    const cleanBase64 = raw.includes(',') ? raw.split(',')[1] : raw;
    const buffer = Buffer.from(cleanBase64, 'base64');

    res.setHeader('Content-Type', cleanType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.send(buffer);
  } catch (err) {
    console.error('Failed to fetch stored document:', err);
    res.status(500).send('Error loading document.');
  }
});

function verifyMcpBearerToken(req: express.Request): { ok: boolean; status?: number; error?: string } {
  const configuredKey = process.env.MCP_API_KEY;
  if (!configuredKey || !configuredKey.trim()) {
    return {
      ok: false,
      status: 503,
      error: 'MCP_API_KEY environment variable is not configured on the server.',
    };
  }
  const authHeader = String(req.headers.authorization || '');
  if (!authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Missing Authorization: Bearer <MCP_API_KEY> header.' };
  }
  const provided = authHeader.slice(7).trim();
  const expectedHash = crypto.createHash('sha256').update(configuredKey.trim()).digest();
  const providedHash = crypto.createHash('sha256').update(provided).digest();
  if (!crypto.timingSafeEqual(expectedHash, providedHash)) {
    return { ok: false, status: 401, error: 'Invalid MCP API key.' };
  }
  return { ok: true };
}

app.get('/api/mcp', (req, res) => {
  const configured = Boolean(process.env.MCP_API_KEY && process.env.MCP_API_KEY.trim());
  const authCheck = verifyMcpBearerToken(req);
  if (!authCheck.ok) {
    return res.status(authCheck.status || 401).json({
      ok: false,
      configured,
      error: authCheck.error,
    });
  }
  res.json({
    ok: true,
    server: MCP_SERVER_INFO,
    protocolVersion: MCP_PROTOCOL_VERSION,
    transport: 'streamable-http',
    connectionMode: getMcpDbMode(),
    toolCount: MCP_TOOLS.length,
  });
});

app.post('/api/mcp', async (req, res) => {
  const authCheck = verifyMcpBearerToken(req);
  if (!authCheck.ok) {
    return res.status(authCheck.status || 401).json({
      jsonrpc: '2.0',
      id: req.body?.id ?? null,
      error: {
        code: authCheck.status === 503 ? -32000 : -32001,
        message: authCheck.error || 'Unauthorized',
      },
    });
  }

  try {
    const body = req.body;
    if (Array.isArray(body)) {
      const results = (await Promise.all(body.map((item) => handleMcpJsonRpc(item)))).filter(
        (r) => r !== null,
      );
      if (results.length === 0) return res.status(202).end();
      return res.json(results);
    }

    const result = await handleMcpJsonRpc(body);
    if (result === null) {
      return res.status(202).end();
    }
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({
      jsonrpc: '2.0',
      id: req.body?.id ?? null,
      error: { code: -32603, message: err?.message || 'Internal MCP server error.' },
    });
  }
});

app.delete('/api/mcp', (_req, res) => {
  res.status(204).end();
});

export default app;
