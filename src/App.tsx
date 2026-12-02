import React, { useEffect } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AppProvider, useApp } from './context/AppContext.tsx';
import { Layout } from './components/Layout.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { PredictorPage } from './pages/PredictorPage.tsx';
import { CutoffsPage } from './pages/CutoffsPage.tsx';
import { ComparePage } from './pages/ComparePage.tsx';
import { ChoiceBuilderPage } from './pages/ChoiceBuilderPage.tsx';
import { SharedChoiceListPage } from './pages/SharedChoiceListPage.tsx';
import { AuthPage } from './pages/AuthPage.tsx';
import { AdminPage } from './pages/AdminPage.tsx';
import { usePageSeo } from './lib/seo.ts';

const ScrollToTop: React.FC = () => {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname, hash]);
  return null;
};

const NotFoundPage: React.FC = () => {
  usePageSeo({
    title: 'Page Not Found',
    description: 'The requested page on Famral Navigator does not exist or may have moved.',
    noIndex: true,
  });

  return (
    <div className="max-w-lg mx-auto px-4 sm:px-6 py-24 text-center space-y-4">
      <p className="font-mono text-xs font-semibold text-[#0067C0]">404</p>
      <h1 className="font-display text-2xl font-bold text-[#0B1F3A]">Page not found</h1>
      <p className="text-sm text-slate-600">
        The Famral Navigator page you requested does not exist or may have moved.
      </p>
      <div className="flex items-center justify-center gap-3 pt-2">
        <Link
          to="/"
          className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#132C50] rounded-md"
        >
          Back to Home
        </Link>
        <Link
          to="/predictor"
          className="px-4 py-2 text-xs font-semibold text-[#0B1F3A] border border-slate-300 hover:bg-slate-50 rounded-md"
        >
          Open College Predictor
        </Link>
      </div>
    </div>
  );
};

const AuthenticatedApp: React.FC = () => {
  const { user, authLoading } = useApp();
  const location = useLocation();

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="w-10 h-10 rounded-[10px] bg-gradient-to-br from-[#0067C0] via-[#0284C7] to-[#4F46E5] text-white flex items-center justify-center shadow-[0_4px_14px_rgba(0,103,192,0.28)]">
            <Compass className="w-5 h-5 text-white" aria-hidden="true" />
          </span>
          <div className="space-y-0.5">
            <p className="text-sm font-display font-bold text-slate-900">Famral Navigator</p>
            <p className="text-xs text-slate-500">Checking your session...</p>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    const requestedPath =
      location.pathname === '/login' || location.pathname === '/signup'
        ? '/'
        : `${location.pathname}${location.search}${location.hash}`;

    return (
      <Routes>
        <Route path="/login" element={<AuthPage initialMode="login" />} />
        <Route path="/signup" element={<AuthPage initialMode="signup" />} />
        <Route
          path="*"
          element={<Navigate to="/login" state={{ from: requestedPath }} replace />}
        />
      </Routes>
    );
  }

  const postLoginTarget =
    (location.state as { from?: string } | null)?.from &&
    !(location.state as { from?: string }).from?.startsWith('/login') &&
    !(location.state as { from?: string }).from?.startsWith('/signup')
      ? (location.state as { from: string }).from
      : '/';

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/predictor" element={<PredictorPage />} />
        <Route path="/predictor/:system" element={<PredictorPage />} />

        {/* Cutoff Explorer & SEO Routes */}
        <Route path="/cutoffs" element={<CutoffsPage />} />
        <Route path="/cutoffs/:param1" element={<CutoffsPage />} />
        <Route path="/cutoffs/:param1/:param2" element={<CutoffsPage />} />

        {/* Legacy Colleges URLs -> Cutoff Explorer */}
        <Route path="/colleges" element={<Navigate to="/cutoffs" replace />} />
        <Route path="/colleges/:slug" element={<Navigate to="/cutoffs" replace />} />

        {/* Planning Tools */}
        <Route path="/compare" element={<ComparePage />} />
        <Route path="/choice-builder" element={<ChoiceBuilderPage />} />
        <Route path="/shared/:token" element={<SharedChoiceListPage />} />

        {/* Account & Role-Gated Admin */}
        <Route path="/dashboard" element={<Navigate to="/" replace />} />
        <Route path="/login" element={<Navigate to={postLoginTarget} replace />} />
        <Route path="/signup" element={<Navigate to={postLoginTarget} replace />} />
        <Route path="/admin" element={<AdminPage />} />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Layout>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AppProvider>
          <ScrollToTop />
          <AuthenticatedApp />
        </AppProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
