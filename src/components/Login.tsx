import React, { useState, useEffect } from 'react';
import { signInWithPopup, GoogleAuthProvider } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { LogIn, Loader2, AlertCircle, ExternalLink, ShieldAlert, ShieldCheck } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { BRAND, getNettoyageLogo } from '../constants/brand';

export default function Login() {
  const [loading, setLoading] = useState(false);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const prefersReducedMotion = useReducedMotion();

  const isIframe = typeof window !== 'undefined' && window.self !== window.top;
  const newTabUrl = typeof window !== 'undefined' ? window.location.href.split('?')[0] : '/';

  const handleLogin = async () => {
    if (loading || auth.currentUser) return;
    setLoading(true);
    setErrorNotice(null);

    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    try {
      await signInWithPopup(auth, provider);
    } catch (error: any) {
      console.error('Login failed:', error);
      const code = error?.code || '';
      const isCancelled =
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/popup-closed-by-user';

      if (!isCancelled) {
        if (code === 'auth/popup-blocked') {
          setErrorNotice('Sign-in pop-up was blocked by the browser. Click "Open in New Tab" below and then click "Sign in with Google".');
        } else if (code === 'auth/unauthorized-domain') {
          setErrorNotice(`This domain (${window.location.hostname}) is not authorized in Firebase Authentication. Add it under Firebase Console → Authentication → Settings → Authorized domains.`);
        } else if (code === 'auth/operation-not-allowed') {
          setErrorNotice('Google Sign-In is disabled in Firebase Console. Enable Google under Authentication → Sign-in method.');
        } else if (code === 'auth/network-request-failed') {
          setErrorNotice('Network request failed inside preview frame. Please open the app in a new tab to sign in.');
        } else if (code === 'auth/web-storage-unsupported') {
          setErrorNotice('Browser storage or third-party cookies are blocked in this frame. Please open the app in a new tab to sign in.');
        } else {
          setErrorNotice(error?.message || 'Login failed. Please try opening the application in a new tab.');
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('autologin') === 'true') {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#0B4068] flex items-center justify-center p-4 relative overflow-hidden">
      {/* Subtle compositor-only ambient geometric accents */}
      {!prefersReducedMotion && (
        <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
          <motion.div
            initial={{ opacity: 0.18, scale: 0.96 }}
            animate={{ opacity: [0.18, 0.28, 0.18], scale: [0.96, 1.04, 0.96] }}
            transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute -top-32 -left-24 w-96 h-96 rounded-full bg-blue-500/20 blur-3xl"
          />
          <motion.div
            initial={{ opacity: 0.14, scale: 1 }}
            animate={{ opacity: [0.14, 0.24, 0.14], scale: [1, 1.06, 1] }}
            transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut', delay: 1.5 }}
            className="absolute -bottom-32 -right-24 w-[28rem] h-[28rem] rounded-full bg-cyan-400/15 blur-3xl"
          />
        </div>
      )}

      <motion.div
        initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 max-w-md w-full bg-white rounded-3xl shadow-2xl p-8 space-y-6 text-center border border-slate-200/80"
      >
        <div className="flex flex-col items-center gap-4">
          <motion.div
            initial={prefersReducedMotion ? { scale: 1 } : { scale: 0.88, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={prefersReducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 280, damping: 22 }}
            className="w-48 h-20 px-3 py-2 bg-white rounded-2xl flex items-center justify-center shadow-lg overflow-hidden border border-slate-100"
          >
            <img
              src={BRAND.logo}
              alt={BRAND.name}
              onError={(e) => {
                const fallback = getNettoyageLogo();
                if (fallback && e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
              }}
              className="w-full h-full object-contain"
              referrerPolicy="no-referrer"
            />
          </motion.div>
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: prefersReducedMotion ? 0 : 0.08 }}
          >
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[10px] font-bold uppercase tracking-wider text-[#0B4068] mb-2">
              <ShieldCheck className="w-3 h-3" /> MKS Cleaning Operations Portal
            </div>
            <h1 className="text-2xl font-extrabold text-slate-900 uppercase tracking-tight">{BRAND.name}</h1>
            <p className="text-slate-500 text-xs font-semibold tracking-wide mt-0.5">
              Supervisor & Client Assurance Management System
            </p>
          </motion.div>
        </div>

        {isIframe && !errorNotice && (
          <div className="bg-amber-50/90 border border-amber-200 text-amber-900 text-xs p-3.5 rounded-2xl text-left flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong>Preview Mode Notice:</strong> If your browser blocks Google Sign-In pop-ups inside this frame, use <strong>Open in New Tab</strong> below.
            </p>
          </div>
        )}

        {errorNotice && (
          <div className="bg-rose-50 border border-rose-200 text-rose-900 text-xs p-4 rounded-2xl text-left space-y-3">
            <div className="flex items-start gap-2.5 font-medium">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{errorNotice}</p>
            </div>
            <a
              href={newTabUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-3 bg-[#0B4068] hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-md"
            >
              <ExternalLink className="w-4 h-4 text-amber-400" />
              Open in New Tab to Sign In
            </a>
          </div>
        )}

        <div className="space-y-3">
          <p className="text-slate-500 text-xs">
            Sign in with your authorized supervisor account to access live attendance, complaints, tasks, and push alerts.
          </p>

          <button
            onClick={handleLogin}
            disabled={loading}
            className="w-full py-4 bg-[#0B4068] text-white rounded-2xl font-bold flex items-center justify-center gap-3 hover:bg-slate-800 transition-all active:scale-95 shadow-lg disabled:opacity-50 disabled:active:scale-100 disabled:cursor-not-allowed"
          >
            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <LogIn className="w-5 h-5" />}
            {loading ? 'Signing in...' : 'Sign in with Google'}
          </button>

          <a
            href={newTabUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3 bg-slate-100 text-slate-700 border border-slate-200 rounded-2xl text-xs font-bold hover:bg-slate-200/70 transition-all flex items-center justify-center gap-2"
          >
            <ExternalLink className="w-4 h-4 text-[#0B4068]" />
            Open in New Tab & Sign In
          </a>
        </div>

        <div className="pt-2 border-t border-slate-100">
          <p className="text-[10px] text-slate-400 uppercase tracking-widest font-bold">
            Authorized Personnel Only • Central Cloud Sync
          </p>
        </div>
      </motion.div>
    </div>
  );
}
