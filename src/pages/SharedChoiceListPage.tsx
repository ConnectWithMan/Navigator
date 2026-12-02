import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { fetchSharedChoiceListByToken } from '../lib/firestoreService.ts';
import { isQuotaExceededError } from '../lib/firebase.ts';
import { SharedChoiceList } from '../types/domain.ts';
import { exportSharedChoiceListPdf } from '../lib/pdfExporters.ts';
import { usePageSeo } from '../lib/seo.ts';

export const SharedChoiceListPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [shared, setShared] = useState<SharedChoiceList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  usePageSeo({
    title: shared ? `${shared.title} – Shared Preference List` : 'Shared Choice List',
    description: 'Read-only shared counselling preference list on Famral Navigator.',
    noIndex: true,
  });

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    fetchSharedChoiceListByToken(token)
      .then((res) => {
        setShared(res);
        setLoading(false);
      })
      .catch((err) => {
        if (isQuotaExceededError(err)) {
          setError(
            'Cloud reads are temporarily paused because the Firestore free-tier daily read quota has been reached. Quota resets tomorrow.'
          );
        } else {
          setError('This share link is invalid or has been revoked by its owner.');
        }
        setLoading(false);
      });
  }, [token]);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-slate-600">
        Loading shared choice list...
      </div>
    );
  }

  if (error || !shared) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="app-panel rounded-[8px] p-8 text-center space-y-3">
          <h1 className="text-2xl font-display font-bold text-slate-900">Share Link Unavailable</h1>
          <p className="text-sm text-slate-500">
            {error || 'This preference list link has been revoked or does not exist.'}
          </p>
          <Link to="/" className="inline-block text-sm font-semibold text-[#0067C0] hover:underline">
            Go to Famral Navigator →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#0067C0]">
            Read-Only Shared Choice List · {shared.systemCode.toUpperCase()} {shared.academicYear}
          </p>
          <h1 className="text-2xl sm:text-[26px] font-display font-bold text-slate-900 tracking-tight">
            {shared.title}
          </h1>
        </div>
        <div className="flex items-center gap-2 no-print">
          {pdfNotice && <span className="text-xs text-emerald-700 font-medium">{pdfNotice}</span>}
          <button
            type="button"
            disabled={exportingPdf || shared.items.length === 0}
            onClick={async () => {
              if (exportingPdf) return;
              setExportingPdf(true);
              setPdfNotice(null);
              try {
                await exportSharedChoiceListPdf(shared);
                setPdfNotice('PDF downloaded');
              } catch {
                setPdfNotice('Could not generate PDF');
              } finally {
                setExportingPdf(false);
              }
            }}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg saas-btn-dark text-xs font-semibold disabled:opacity-50 transition-all whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> {exportingPdf ? 'Generating PDF...' : 'Download PDF'}
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-blue-200/80 bg-blue-50/55 px-4 py-3 text-xs text-slate-800">
        Planning list only — final choices must always be entered and locked on the official counselling portal.
      </div>

      <div className="app-panel rounded-[8px] overflow-hidden">
        <div className="overflow-x-auto app-scroll-x">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/75 text-[11.5px] font-medium text-slate-500">
                <th className="py-3 px-4 font-medium">Order</th>
                <th className="py-3 px-3 font-medium">Tag</th>
                <th className="py-3 px-3 font-medium">Institute &amp; Programme</th>
                <th className="py-3 px-3 font-medium">Quota / Category</th>
                <th className="py-3 px-4 text-right font-medium">Historical Closing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shared.items.map((item, idx) => (
                <tr key={item.id} className="hover:bg-slate-50/90 transition-colors">
                  <td className="py-3.5 px-4 font-mono font-bold text-slate-900">#{idx + 1}</td>
                  <td className="py-3.5 px-3 font-medium text-slate-700">{item.tag}</td>
                  <td className="py-3.5 px-3">
                    <div className="font-semibold text-slate-900">{item.institutionName}</div>
                    <div className="text-slate-600">{item.programmeName}</div>
                    {item.notes && <div className="text-[11px] text-slate-500 mt-0.5">Note: {item.notes}</div>}
                  </td>
                  <td className="py-3.5 px-3 text-slate-600">
                    {item.quota} · {item.seatCategory} · {item.seatPool}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {item.closingRank != null ? item.closingRank.toLocaleString('en-IN') : 'Not available'}
                    {item.isDemo && (
                      <div className="text-[10px] font-sans font-normal text-amber-700">Reference data</div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
