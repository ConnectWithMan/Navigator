import React, { useState } from 'react';
import { Download, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../lib/usePWAInstall.ts';
import { useApp } from '../context/AppContext.tsx';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="w-full h-8.5 inline-flex items-center justify-center gap-1.5 rounded-[6px] border border-black/[0.08] border-b-black/[0.16] bg-white/90 px-3 text-xs font-medium text-slate-700 hover:text-slate-950 hover:bg-white transition-colors shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
      >
        <Download className="w-3.5 h-3.5 text-[#0067C0]" aria-hidden="true" />
        <span>Install Navigator App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="w-full h-8.5 inline-flex items-center justify-center gap-1.5 rounded-[6px] border border-black/[0.08] border-b-black/[0.16] bg-white/90 px-3 text-xs font-medium text-slate-700 hover:text-slate-950 hover:bg-white transition-colors shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
        >
          <Download className="w-3.5 h-3.5 text-[#0067C0]" aria-hidden="true" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 backdrop-blur-[2px] p-4">
            <div className="w-full max-w-sm rounded-xl bg-white p-6 ring-1 ring-slate-900/10 shadow-xl space-y-3">
              <h3 className="text-base font-display font-semibold text-slate-950">
                Install Famral Navigator on iOS
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                1. Tap the <strong>Share</strong> button in Safari.<br />
                2. Scroll down and choose <strong>Add to Home Screen</strong> to access your saved choice lists offline.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full h-9 rounded-lg saas-btn-dark text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { t } = useApp();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-900 px-3.5 py-2 text-xs font-medium text-white shadow-lg no-print"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{t('offlineNotice')}</span>
    </div>
  );
};
