import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { getApps, getApp, initializeApp, cert, App } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore, FieldValue as AdminFieldValue, Firestore as AdminFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { db } from './src/lib/firebase';
import firebaseConfig from './firebase-applet-config.json';
import { collection, addDoc, getDoc, doc, deleteDoc } from 'firebase/firestore';

/* =========================================================================
   FIREBASE ADMIN INITIALIZATION (FOR REAL FCM PUSH DISPATCH)
   ========================================================================= */
let adminReady = false;
let adminApp: App | null = null;
let adminDb: AdminFirestore | null = null;
let adminMissingReason: string | null = 'FIREBASE_SERVICE_ACCOUNT_JSON environment variable is not set.';

function initFirebaseAdmin() {
  const FALLBACK_FIRESTORE_DATABASE_ID = 'ai-studio-23d41264-d2a4-4f0c-bc0f-cf26b21121bc';
  const rawDbId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
  const firestoreDatabaseId =
    rawDbId && rawDbId.trim() && rawDbId.trim() !== '(default)'
      ? rawDbId.trim()
      : FALLBACK_FIRESTORE_DATABASE_ID;
  if (getApps().length > 0) {
    adminApp = getApp();
    adminDb = firestoreDatabaseId && firestoreDatabaseId !== '(default)'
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
    adminApp = initializeApp({
      credential: cert(parsed),
      projectId: parsed.project_id || firebaseConfig.projectId || 'gen-lang-client-0181657191'
    });
    adminDb = firestoreDatabaseId && firestoreDatabaseId !== '(default)'
      ? getAdminFirestore(adminApp, firestoreDatabaseId)
      : getAdminFirestore(adminApp);
    adminReady = true;
    adminMissingReason = null;
    console.log('Firebase Admin SDK initialized for FCM push notifications & Firestore scheduler.');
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
    day: '2-digit'
  }).format(now);
  const timeStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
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

async function logPushDelivery(entry: Record<string, any>) {
  if (!adminDb) return;
  try {
    const { dateStr, timeStr } = getKlDateTime();
    const id = `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    await adminDb.collection('notificationHistory').doc(id).set({
      id,
      ...entry,
      createdDate: dateStr,
      createdTime: timeStr,
      deliveredAt: AdminFieldValue.serverTimestamp()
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

  // 1. Check Firebase Admin availability honestly before any DB read
  if (!adminReady || !adminDb || !adminApp) {
    return {
      ok: false,
      status: 'CONFIG_MISSING',
      sentCount: 0,
      failedCount: 0,
      missing: ['FIREBASE_SERVICE_ACCOUNT_JSON'],
      error: adminMissingReason || 'FIREBASE_SERVICE_ACCOUNT_JSON is required on the server to send FCM push messages.'
    };
  }

  // 2. Duplicate check via Admin SDK
  if (params.dedupeKey) {
    try {
      const dupSnap = await adminDb
        .collection('notificationHistory')
        .where('dedupeKey', '==', params.dedupeKey)
        .get();
      const alreadySent = dupSnap.docs.some(d => ['SENT', 'PARTIAL'].includes(d.data()?.status));
      if (alreadySent) {
        return { ok: true, status: 'DUPLICATE_PREVENTED', sentCount: 0, failedCount: 0 };
      }
    } catch {
      // Proceed if query fails
    }
  }

  // 3. Check user notification settings (quiet hours & category toggle)
  if (params.uid) {
    try {
      const settingsSnap = await adminDb.collection('notificationSettings').doc(params.uid).get();
      if (settingsSnap.exists) {
        const s = settingsSnap.data() || {};
        if (s.pushEnabled === false) {
          return { ok: false, status: 'SKIPPED_DISABLED', sentCount: 0, failedCount: 0, error: 'Push notifications disabled in user settings.' };
        }
        if (s.enabledCategories && s.enabledCategories[params.category] === false) {
          return { ok: false, status: 'SKIPPED_CATEGORY', sentCount: 0, failedCount: 0, error: `Category ${params.category} muted by user.` };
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
            failedCount: 0
          });
          return { ok: false, status: 'SKIPPED_QUIET_HOURS', sentCount: 0, failedCount: 0, error: 'Suppressed during configured quiet hours.' };
        }
      }
    } catch {
      // Non-blocking
    }
  }

  // 4. Fetch active FCM device tokens via Admin SDK
  const devicesSnap = await adminDb.collection('pushDevices').get();
  const activeDevices = devicesSnap.docs
    .map(d => ({ id: d.id, ...(d.data() as any) }))
    .filter(d => d.isActive !== false && d.token && (!params.uid || d.uid === params.uid));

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
      errorMessage: 'No active registered FCM device tokens found.'
    });
    return {
      ok: false,
      status: 'FAILED',
      sentCount: 0,
      failedCount: 0,
      error: 'No active registered devices found. Enable notifications on at least one device first.'
    };
  }

  const tokens = activeDevices.map(d => d.token as string);
  const response = await getMessaging(adminApp).sendEachForMulticast({
    tokens,
    notification: {
      title: params.title,
      body: params.body
    },
    data: {
      route: params.targetRoute || '/reminders',
      category: params.category,
      reminderId: params.reminderId || '',
      dedupeKey: params.dedupeKey,
      date: dateStr
    },
    webpush: {
      fcmOptions: {
        link: params.targetRoute || '/reminders'
      }
    }
  });

  // Deactivate invalid / expired tokens automatically
  const invalidCodes = new Set([
    'messaging/registration-token-not-registered',
    'messaging/invalid-registration-token'
  ]);

  await Promise.all(
    response.responses.map(async (r, idx) => {
      if (!r.success && r.error?.code && invalidCodes.has(r.error.code)) {
        const dev = activeDevices[idx];
        if (dev?.id && adminDb) {
          await adminDb.collection('pushDevices').doc(dev.id).update({
            isActive: false,
            updatedAt: AdminFieldValue.serverTimestamp()
          }).catch(() => {});
        }
      }
    })
  );

  const deliveryStatus =
    response.successCount === tokens.length
      ? 'SENT'
      : response.successCount > 0
      ? 'PARTIAL'
      : 'FAILED';

  await logPushDelivery({
    reminderId: params.reminderId || '',
    dedupeKey: params.dedupeKey,
    title: params.title,
    body: params.body,
    category: params.category,
    targetRoute: params.targetRoute || '/reminders',
    status: deliveryStatus,
    sentCount: response.successCount,
    failedCount: response.failureCount
  });

  return {
    ok: response.successCount > 0,
    status: deliveryStatus,
    sentCount: response.successCount,
    failedCount: response.failureCount
  };
}

function getTimingOffsetMinutes(timingOption?: string, customOffsetMinutes?: number): number {
  switch (timingOption) {
    case '15_MIN_BEFORE': return 15;
    case '30_MIN_BEFORE': return 30;
    case '1_HOUR_BEFORE': return 60;
    case '1_DAY_BEFORE': return 1440;
    case 'CUSTOM': return Number(customOffsetMinutes || 0);
    default: return 0;
  }
}

async function runReminderSchedulerTick() {
  if (!adminReady || !adminDb) return;
  try {
    const { dateStr, totalMinutes } = getKlDateTime();
    const snap = await adminDb.collection('reminders').get();
    for (const d of snap.docs) {
      const rem = { id: d.id, ...(d.data() as any) };
      if (!rem.isActive || rem.isCompleted) continue;
      if (rem.channel === 'IN_APP') continue;
      if (!rem.dueDate || !rem.dueTime) continue;
      if (rem.snoozedUntil && new Date(rem.snoozedUntil) > new Date()) continue;

      const [h, m] = String(rem.dueTime).split(':').map(Number);
      if (isNaN(h) || isNaN(m)) continue;

      const offset = getTimingOffsetMinutes(rem.timingOption, rem.customOffsetMinutes);
      let triggerDateStr = rem.dueDate;
      let triggerMinuteOfDay = h * 60 + m - offset;

      if (triggerMinuteOfDay < 0) {
        const dt = new Date(`${rem.dueDate}T00:00:00Z`);
        dt.setUTCDate(dt.getUTCDate() - 1);
        triggerDateStr = dt.toISOString().slice(0, 10);
        triggerMinuteOfDay += 1440;
      }

      const matchesRepeat =
        rem.repeatOption === 'DAILY' ||
        (rem.repeatOption === 'WEEKLY' && new Date(dateStr).getDay() === new Date(triggerDateStr).getDay()) ||
        (rem.repeatOption === 'MONTHLY' && dateStr.slice(8, 10) === triggerDateStr.slice(8, 10)) ||
        triggerDateStr === dateStr;

      if (!matchesRepeat) continue;
      if (Math.abs(totalMinutes - triggerMinuteOfDay) > 1) continue;

      const dedupeKey = `SCHED_${rem.id}_${dateStr}`;
      if (rem.lastTriggeredDate === dateStr) continue;

      const bodyPrefix = rem.relatedRecordId ? `Ref: ${rem.relatedRecordId} · ` : '';
      await dispatchPushNotification({
        title: rem.title || 'MKS CLEANING REMINDER',
        body: `${bodyPrefix}${rem.message || `Scheduled alert (${rem.dueDate} ${rem.dueTime})`}`,
        category: rem.category || 'CUSTOM_SUPERVISOR',
        targetRoute: rem.relatedRoute || '/reminders',
        reminderId: rem.id,
        dedupeKey
      });

      await adminDb.collection('reminders').doc(rem.id).update({
        lastTriggeredDate: dateStr,
        lastTriggeredAt: AdminFieldValue.serverTimestamp()
      }).catch(() => {});
    }

    // Daily reminder summary dispatch
    const settingsSnap = await adminDb.collection('notificationSettings').get();
    for (const sDoc of settingsSnap.docs) {
      const cfg = sDoc.data() || {};
      if (!cfg.pushEnabled || !cfg.dailySummaryEnabled || !cfg.dailySummaryTime) continue;
      if (cfg.lastDailySummaryDate === dateStr) continue;
      const [sh, sm] = String(cfg.dailySummaryTime).split(':').map(Number);
      if (isNaN(sh) || isNaN(sm)) continue;
      if (Math.abs(totalMinutes - (sh * 60 + sm)) > 1) continue;

      const activePending = snap.docs.filter(d => {
        const r = d.data() || {};
        return r.isActive && !r.isCompleted && (!r.dueDate || r.dueDate <= dateStr);
      }).length;

      await dispatchPushNotification({
        uid: cfg.uid || sDoc.id,
        title: 'MKS CLEANING — DAILY REMINDER SUMMARY',
        body: `You have ${activePending} active due/upcoming operational reminder(s) for ${dateStr}.`,
        category: 'CUSTOM_SUPERVISOR',
        targetRoute: '/reminders',
        dedupeKey: `DAILY_SUMMARY_${sDoc.id}_${dateStr}`
      });

      await adminDb.collection('notificationSettings').doc(sDoc.id).update({
        lastDailySummaryDate: dateStr,
        updatedAt: AdminFieldValue.serverTimestamp()
      }).catch(() => {});
    }
  } catch (err) {
    console.warn('Reminder scheduler tick error:', err);
  }
}

async function verifyPushCaller(req: express.Request): Promise<{ ok: boolean; uid?: string; error?: string }> {
  if (!adminApp) return { ok: true };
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

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Body parses with support for 20mb base64 payload upload
  app.use(express.json({ limit: '20mb' }));
  app.use(express.urlencoded({ limit: '20mb', extended: true }));

  // Basic health check
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  // Push capability & credential status endpoint (transparent & honest)
  app.get('/api/push/status', (req, res) => {
    res.json({
      adminConfigured: adminReady,
      schedulerActive: adminReady,
      missing: adminReady ? [] : ['FIREBASE_SERVICE_ACCOUNT_JSON'],
      reason: adminMissingReason
    });
  });

  // Dispatch targeted or broadcast push notification
  app.post('/api/push/send', async (req, res) => {
    try {
      if (!adminReady) {
        const result = await dispatchPushNotification({
          title: req.body?.title || 'MKS Notification',
          body: req.body?.body || '',
          category: req.body?.category || 'CUSTOM_SUPERVISOR',
          dedupeKey: req.body?.dedupeKey || `API_${Date.now()}`
        });
        return res.status(503).json(result);
      }

      const authCheck = await verifyPushCaller(req);
      if (!authCheck.ok) {
        return res.status(401).json({ ok: false, status: 'FAILED', sentCount: 0, failedCount: 0, error: authCheck.error });
      }

      const { uid, title, body, category, targetRoute, reminderId, dedupeKey } = req.body || {};
      if (!title || !body) {
        return res.status(400).json({ ok: false, error: 'Missing title or body' });
      }
      const result = await dispatchPushNotification({
        uid: uid && uid === authCheck.uid ? uid : authCheck.uid,
        title,
        body,
        category: category || 'CUSTOM_SUPERVISOR',
        targetRoute: targetRoute || '/reminders',
        reminderId,
        dedupeKey: dedupeKey || `API_${Date.now()}`
      });
      res.status(200).json(result);
    } catch (err: any) {
      res.status(500).json({ ok: false, status: 'FAILED', sentCount: 0, failedCount: 0, error: err?.message || 'Push send error' });
    }
  });

  // Test push endpoint
  app.post('/api/push/test', async (req, res) => {
    try {
      const { dateStr, timeStr } = getKlDateTime();
      if (!adminReady) {
        const result = await dispatchPushNotification({
          title: 'MKS Ops — Test Notification',
          body: `Push pipeline check at ${dateStr} ${timeStr} MYT.`,
          category: 'CUSTOM_SUPERVISOR',
          dedupeKey: `TEST_${Date.now()}`
        });
        return res.status(503).json(result);
      }

      const authCheck = await verifyPushCaller(req);
      if (!authCheck.ok) {
        return res.status(401).json({ ok: false, status: 'FAILED', sentCount: 0, failedCount: 0, error: authCheck.error });
      }

      const requestedUid = req.body?.uid;
      const result = await dispatchPushNotification({
        uid: requestedUid && requestedUid === authCheck.uid ? requestedUid : authCheck.uid,
        title: 'MKS Ops — Test Notification',
        body: `Push pipeline verified at ${dateStr} ${timeStr} MYT.`,
        category: 'CUSTOM_SUPERVISOR',
        targetRoute: '/reminders',
        dedupeKey: `TEST_${Date.now()}`
      });
      res.status(200).json(result);
    } catch (err: any) {
      res.status(500).json({ ok: false, status: 'FAILED', sentCount: 0, failedCount: 0, error: err?.message || 'Test push error' });
    }
  });

  // Photo upload endpoint
  app.post('/api/upload-photo', async (req, res) => {
    try {
      const { base64, contentType } = req.body;
      if (!base64) {
        return res.status(400).json({ error: 'Missing base64 image data' });
      }

      const photoCol = collection(db, 'toiletPhotos');
      const docRef = await addDoc(photoCol, {
        base64,
        contentType: contentType || 'image/png',
        createdAt: new Date().toISOString()
      });

      const publicUrl = `${req.protocol}://${req.get('host')}/api/images/${docRef.id}`;
      res.json({ url: publicUrl, id: docRef.id });
    } catch (err: any) {
      console.error('Failed to upload image:', err);
      res.status(500).json({ error: err.message || 'Failed to upload photo' });
    }
  });

  // Direct public raw binary image view endpoint
  app.get('/api/images/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const docRef = doc(db, 'toiletPhotos', id);
      const snapshot = await getDoc(docRef);

      if (!snapshot.exists()) {
        res.setHeader('Content-Type', 'image/svg+xml');
        return res.send(`
          <svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400">
            <rect width="600" height="400" fill="#f8fafc"/>
            <rect x="50" y="50" width="500" height="300" rx="30" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
            <path d="M300 110 L330 170 L270 170 Z" fill="#ef4444" stroke="#ef4444" stroke-width="4"/>
            <text x="300" y="220" font-family="Helvetica,Arial,sans-serif" font-weight="950" font-size="22" fill="#1e293b" text-anchor="middle">IMAGE PROOF EXPIRED</text>
            <text x="300" y="255" font-family="Helvetica,Arial,sans-serif" font-size="14" fill="#64748b" text-anchor="middle">Proof images are auto deleted after 7 days</text>
            <text x="300" y="295" font-family="Helvetica,Arial,sans-serif" font-weight="bold" font-size="12" fill="#0f172a" text-anchor="middle">TOILET INSPECTION PROOF SYSTEM</text>
          </svg>
        `);
      }

      const data = snapshot.data();
      const createdAtStr = data.createdAt;
      const createdDate = createdAtStr ? new Date(createdAtStr) : new Date();
      const differenceInDays = (new Date().getTime() - createdDate.getTime()) / (1000 * 3600 * 24);

      if (differenceInDays > 7) {
        await deleteDoc(docRef);
        res.setHeader('Content-Type', 'image/svg+xml');
        return res.send(`
          <svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400">
            <rect width="600" height="400" fill="#f8fafc"/>
            <rect x="50" y="50" width="500" height="300" rx="30" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
            <path d="M300 110 L330 170 L270 170 Z" fill="#ef4444" stroke="#ef4444" stroke-width="4"/>
            <text x="300" y="220" font-family="Helvetica,Arial,sans-serif" font-weight="950" font-size="22" fill="#1e293b" text-anchor="middle">IMAGE PROOF EXPIRED</text>
            <text x="300" y="255" font-family="Helvetica,Arial,sans-serif" font-size="14" fill="#64748b" text-anchor="middle">Proof images are auto deleted after 7 days</text>
            <text x="300" y="295" font-family="Helvetica,Arial,sans-serif" font-weight="bold" font-size="12" fill="#0f172a" text-anchor="middle">TOILET INSPECTION PROOF SYSTEM</text>
          </svg>
        `);
      }

      const base64Data = data.base64;
      const matches = base64Data.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);

      let contentType = data.contentType || 'image/png';
      let buffer: Buffer;

      if (matches && matches.length === 3) {
        contentType = matches[1];
        buffer = Buffer.from(matches[2], 'base64');
      } else {
        buffer = Buffer.from(base64Data, 'base64');
      }

      res.setHeader('Content-Type', contentType);
      res.send(buffer);
    } catch (err) {
      console.error('Failed to get public image proof:', err);
      res.status(500).send('Error loading image proof.');
    }
  });

  // Permanent non-expiring document upload endpoint (ISO Docs, Weekly PPT, Meeting Attachments, Evidence)
  const ALLOWED_DOC_MIME_TYPES = new Set([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/png',
    'image/jpeg',
    'image/webp'
  ]);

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
          error: 'File exceeds 700 KB cloud upload limit. Compress file or attach a cloud Drive/SharePoint link.'
        });
      }
      const safeName = String(fileName || 'document.pdf')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 120);

      const docRef = await addDoc(collection(db, 'uploadedFiles'), {
        fileName: safeName,
        contentType: cleanType,
        module: String(module || 'general').slice(0, 64),
        base64: rawBase64,
        sizeBytes: estimatedBytes,
        createdAt: new Date().toISOString()
      });

      const publicUrl = `${req.protocol}://${req.get('host')}/api/documents/${docRef.id}`;
      res.json({ url: publicUrl, id: docRef.id, fileName: safeName, sizeBytes: estimatedBytes });
    } catch (err: any) {
      console.error('Failed to upload document:', err);
      res.status(500).json({ error: err?.message || 'Failed to upload document' });
    }
  });

  app.get('/api/documents/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const snapshot = await getDoc(doc(db, 'uploadedFiles', id));
      if (!snapshot.exists()) {
        return res.status(404).send('Document not found.');
      }
      const data = snapshot.data() as any;
      const cleanType = ALLOWED_DOC_MIME_TYPES.has(String(data.contentType || '').toLowerCase())
        ? data.contentType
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

  // Start lightweight 60-second background reminder scheduler
  setInterval(() => {
    runReminderSchedulerTick();
  }, 60_000);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running in ${process.env.NODE_ENV || 'development'} mode on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Critical failure starting server:', err);
  process.exit(1);
});
