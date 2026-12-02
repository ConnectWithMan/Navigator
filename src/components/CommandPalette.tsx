import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, FolderKanban, Search, X } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { COUNSELLING_SYSTEMS } from '../config/systems/registry.ts';
import {
  FluentAdminIcon,
  FluentChoicesIcon,
  FluentCollegesIcon,
  FluentCompareIcon,
  FluentCutoffsIcon,
  FluentDashboardIcon,
  FluentIconProps,
  FluentPredictorIcon,
} from './FluentNavIcons.tsx';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

interface CommandItem {
  id: string;
  group: 'Tools' | 'Institutes' | 'Counselling Systems';
  title: string;
  subtitle: string;
  to: string;
  keywords: string;
  icon: React.ComponentType<FluentIconProps>;
}

const FluentAccountIcon: React.FC<FluentIconProps> = ({ className }) => (
  <FolderKanban className={className} />
);

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onClose }) => {
  const { institutions, isAdmin } = useApp();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const allItems = useMemo<CommandItem[]>(() => {
    const tools: CommandItem[] = [
      {
        id: 'tool-home',
        group: 'Tools',
        title: 'Dashboard',
        subtitle: 'Quick rank evaluator, workspace summary, and participating institutes',
        to: '/',
        keywords: 'home overview dashboard workspace command center',
        icon: FluentDashboardIcon,
      },
      {
        id: 'tool-predictor',
        group: 'Tools',
        title: 'College Predictor',
        subtitle: 'Compare CRL or category rank across JoSAA (JEE Main), JEE Advanced & CSAB',
        to: '/predictor',
        keywords: 'predict rank jee main jee advanced iit josaa csab nit iiit gfti',
        icon: FluentPredictorIcon,
      },
      {
        id: 'tool-choice-builder',
        group: 'Tools',
        title: 'Choice List Builder',
        subtitle: 'Order Dream, Target, and Safer choices for JoSAA, JEE Advanced & CSAB',
        to: '/choice-builder',
        keywords: 'choice preference list order export pdf share josaa jee advanced iit csab',
        icon: FluentChoicesIcon,
      },
      {
        id: 'tool-cutoffs',
        group: 'Tools',
        title: 'Cutoff Explorer',
        subtitle: 'Filter multi-year opening & closing ranks across JoSAA (JEE Main & JEE Advanced) and CSAB',
        to: '/cutoffs',
        keywords: 'cutoff opening closing rank trends history round josaa jee advanced iit csab',
        icon: FluentCutoffsIcon,
      },
      {
        id: 'tool-compare',
        group: 'Tools',
        title: 'Compare Colleges',
        subtitle: 'Side-by-side institute comparison with custom priority weights',
        to: '/compare',
        keywords: 'compare side by side colleges institutes',
        icon: FluentCompareIcon,
      },
      {
        id: 'tool-dashboard',
        group: 'Tools',
        title: 'Dashboard & Exam Profile',
        subtitle: 'Overview, choice lists, exam profile, and privacy settings',
        to: '/#profile-settings',
        keywords: 'dashboard overview profile account journey settings',
        icon: FluentAccountIcon,
      },
    ];

    if (isAdmin) {
      tools.push({
        id: 'tool-admin',
        group: 'Tools',
        title: 'Admin Console',
        subtitle: 'CSV cutoff import, dataset versioning, and error reports',
        to: '/admin',
        keywords: 'admin import csv datasets reports moderation',
        icon: FluentAdminIcon,
      });
    }

    const instituteItems: CommandItem[] = institutions
      .filter((inst) => inst.status === 'published')
      .map((inst) => ({
        id: `inst-${inst.id}`,
        group: 'Institutes',
        title: inst.name,
        subtitle: `${inst.type} · ${inst.city}, ${inst.state} · Cutoffs`,
        to: `/cutoffs/${inst.slug}`,
        keywords: `${inst.name} ${inst.shortName} ${inst.city} ${inst.state} ${inst.type}`,
        icon: FluentCollegesIcon,
      }));

    const systemItems: CommandItem[] = COUNSELLING_SYSTEMS.map((sys) => ({
      id: `sys-${sys.code}`,
      group: 'Counselling Systems',
      title: `${sys.shortName} — ${sys.name}`,
      subtitle: `${sys.examName} · Verified Cutoffs`,
      to: `/predictor/${sys.code}`,
      keywords: `${sys.code} ${sys.shortName} ${sys.name} ${sys.examName}`,
      icon: FluentPredictorIcon,
    }));

    return [...tools, ...instituteItems, ...systemItems];
  }, [institutions, isAdmin]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return [
        ...allItems.filter((i) => i.group === 'Tools').slice(0, 8),
        ...allItems.filter((i) => i.group === 'Institutes').slice(0, 5),
      ];
    }
    return allItems
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.keywords.toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [allItems, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((idx) => (filtered.length === 0 ? 0 : (idx + 1) % filtered.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((idx) =>
          filtered.length === 0 ? 0 : (idx - 1 + filtered.length) % filtered.length
        );
      } else if (e.key === 'Enter' && filtered[selectedIndex]) {
        e.preventDefault();
        navigate(filtered[selectedIndex].to);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, filtered, selectedIndex, navigate, onClose]);

  if (!open) return null;

  const grouped: { group: CommandItem['group']; items: { item: CommandItem; flatIndex: number }[] }[] = [];
  filtered.forEach((item, flatIndex) => {
    let bucket = grouped.find((g) => g.group === item.group);
    if (!bucket) {
      bucket = { group: item.group, items: [] };
      grouped.push(bucket);
    }
    bucket.items.push({ item, flatIndex });
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/35 backdrop-blur-[4px] pt-[11vh] px-4 no-print"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick navigation and search"
    >
      <div
        className="w-full max-w-xl rounded-[10px] bg-white/95 backdrop-blur-2xl ring-1 ring-black/[0.09] shadow-[0_24px_64px_-12px_rgba(0,0,0,0.22)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Fluent Search Input */}
        <div className="flex items-center gap-3 px-4 h-13 border-b border-black/[0.07]">
          <Search className="w-4 h-4 text-[#0067C0] shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a tool, college, or system (JoSAA, JEE Advanced, CSAB)..."
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 border-none focus:outline-none focus:ring-0 focus:shadow-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 text-slate-400 hover:text-slate-700 rounded-[5px] transition-colors"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="text-[10.5px] font-mono font-medium text-slate-500 hover:text-slate-800 border border-black/[0.08] bg-slate-100/80 px-1.5 py-0.5 rounded-[4px]"
          >
            ESC
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[56vh] overflow-y-auto py-2 px-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-10 text-center space-y-1">
              <p className="text-sm font-semibold text-slate-900">No matching tools or institutes</p>
              <p className="text-xs text-slate-500">
                Try searching for &ldquo;IIT&rdquo;, &ldquo;NIT&rdquo;, &ldquo;Cutoffs&rdquo;, &ldquo;Choice Builder&rdquo;, or &ldquo;JEE Advanced&rdquo;.
              </p>
            </div>
          ) : (
            grouped.map((section) => (
              <div key={section.group} className="mb-2 last:mb-0">
                <div className="px-3 py-1.5 text-[11px] font-medium text-slate-500">
                  {section.group}
                </div>
                <div className="space-y-0.5">
                  {section.items.map(({ item, flatIndex }) => {
                    const Icon = item.icon;
                    const active = flatIndex === selectedIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setSelectedIndex(flatIndex)}
                        onClick={() => {
                          navigate(item.to);
                          onClose();
                        }}
                        className={`relative w-full pl-3.5 pr-2.5 py-2 rounded-[6px] flex items-center justify-between gap-3 text-left transition-colors ${
                          active ? 'bg-black/[0.045] text-slate-950' : 'text-slate-700 hover:bg-black/[0.03]'
                        }`}
                      >
                        {active && (
                          <span
                            aria-hidden="true"
                            className="absolute left-1 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-full bg-[#0067C0]"
                          />
                        )}
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-7.5 h-7.5 rounded-[6px] flex items-center justify-center shrink-0 transition-colors ${
                              active
                                ? 'bg-white text-[#0067C0] shadow-[0_1px_2px_rgba(0,0,0,0.06)] ring-1 ring-black/[0.06]'
                                : 'bg-black/[0.04] text-slate-500'
                            }`}
                          >
                            <Icon active={active} className="w-[16px] h-[16px]" />
                          </span>
                          <div className="min-w-0">
                            <p
                              className={`text-[13px] truncate ${
                                active ? 'text-slate-950 font-semibold' : 'text-slate-800 font-medium'
                              }`}
                            >
                              {item.title}
                            </p>
                            <p className="text-[11.5px] text-slate-500 truncate">{item.subtitle}</p>
                          </div>
                        </div>
                        <ArrowRight
                          className={`w-3.5 h-3.5 shrink-0 transition-opacity ${
                            active ? 'opacity-100 text-[#0067C0]' : 'opacity-0'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Keyboard hint bar */}
        <div className="px-4 py-2 border-t border-black/[0.06] bg-[#F5F7FA] flex items-center justify-between text-[11px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <kbd className="font-mono text-[10px] px-1 py-0.5 rounded-[4px] bg-white border border-black/[0.08] text-slate-600">↑↓</kbd>
            <span>navigate</span>
            <span aria-hidden="true" className="text-slate-300 mx-0.5">·</span>
            <kbd className="font-mono text-[10px] px-1 py-0.5 rounded-[4px] bg-white border border-black/[0.08] text-slate-600">↵</kbd>
            <span>open</span>
          </span>
          <span className="font-medium text-slate-400">Famral Navigator</span>
        </div>
      </div>
    </div>
  );
};
