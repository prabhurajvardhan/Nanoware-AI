'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowRight, BellRing, CalendarCheck2, Check, ChevronDown, FileCheck2, LockKeyhole, Mail, ReceiptText, RotateCcw, ShieldCheck, Sparkles, X } from 'lucide-react';
import { buildCheckoutUrl } from '@/lib/autopilot/contracts';

type AuditResult = {
  ok: true;
  receipts_found: number;
  estimated_deductions: number;
  renewals_flagged: number;
  audit_mode?: 'ai' | 'deterministic';
  ai_audits_remaining?: number;
};

type AuditState = 'idle' | 'loading' | 'success' | 'error';

const sampleSubjects = [
  'Uber receipt for your Monday ride',
  'Your Delta Air Lines itinerary and receipt',
  'Adobe Creative Cloud plan renews next month',
  'Your AWS monthly invoice is ready',
  'Re: Follow-up on the Q4 consulting proposal',
  'Figma Professional plan renewal confirmation',
  'Office Depot order receipt #48192',
  'QuickBooks: your monthly subscription renews soon',
  'Client notes and next steps from today’s call',
  'We received your hotel reservation payment',
  'Can you share the updated project estimate?',
  'Your Dropbox annual plan price is changing',
];

const pillars = [
  {
    icon: ReceiptText,
    number: '01',
    title: 'Silent Automated Tax & Receipt Vault',
    description: 'Automatically rename and file PDF receipts in Google Drive, then keep a CPA-ready Google Sheet up to date.',
  },
  {
    icon: BellRing,
    number: '02',
    title: 'Price-Hike & Auto-Renewal Radar',
    description: 'Get price-hike alerts, copy-ready cancellation scripts and calendar warnings 48 hours before renewals.',
  },
  {
    icon: Mail,
    number: '03',
    title: '48-Hour “No-Reply” Follow-Up Drafts',
    description: 'Polite Gmail reply drafts appear inside unanswered human threads, ready for your review before sending.',
  },
  {
    icon: CalendarCheck2,
    number: '04',
    title: '7:00 AM Executive Brief & Self-Email Task Capture',
    description: 'Start with a calm five-bullet daily brief and turn one-line email tasks into Calendar reminders.',
  },
];

const standardCheckout = process.env.NEXT_PUBLIC_AUTOPILOT_GUMROAD_STANDARD_URL || 'https://prabhuraj6.gumroad.com/';
const vipCheckout = process.env.NEXT_PUBLIC_AUTOPILOT_GUMROAD_VIP_URL || 'https://prabhuraj6.gumroad.com/';

function BrandMark() {
  return (
    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#102033] text-[#f5f1e7]" aria-hidden="true">
      <svg viewBox="0 0 32 32" className="h-6 w-6" fill="none">
        <path d="M6 25V7h4.5L22 17.6V7h4v18h-4L10 14.2V25H6Z" fill="currentColor" />
        <circle cx="25.7" cy="5.4" r="2.4" fill="#d6b36f" />
      </svg>
    </span>
  );
}

export default function AutopilotExperience() {
  const [referral, setReferral] = useState('');
  const [subjectsText, setSubjectsText] = useState('');
  const [auditState, setAuditState] = useState<AuditState>('idle');
  const [auditResult, setAuditResult] = useState<AuditResult | null>(null);
  const [auditError, setAuditError] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [licenseKey, setLicenseKey] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetMessage, setResetMessage] = useState('');
  const [resetError, setResetError] = useState('');

  useEffect(() => {
    const incomingRef = new URLSearchParams(window.location.search).get('ref')?.trim();
    const savedRef = incomingRef || window.localStorage.getItem('nanoware_ref') || '';
    if (incomingRef) window.localStorage.setItem('nanoware_ref', incomingRef);
    const frame = window.requestAnimationFrame(() => setReferral(savedRef));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!resetOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setResetOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [resetOpen]);

  const standardUrl = useMemo(() => buildCheckoutUrl(standardCheckout, referral), [referral]);
  const vipUrl = useMemo(() => buildCheckoutUrl(vipCheckout, referral), [referral]);

  const runAudit = useCallback(async (incomingSubjects?: string[]) => {
    const subjects = (incomingSubjects || subjectsText.split(/\n/)).map((subject) => subject.trim()).filter(Boolean);
    if (subjects.length < 5 || subjects.length > 20) {
      setAuditState('error');
      setAuditResult(null);
      setAuditError('Paste between 5 and 20 recent email subjects to run your audit.');
      return;
    }

    setSubjectsText(subjects.join('\n'));
    setAuditState('loading');
    setAuditError('');
    setAuditResult(null);
    try {
      const response = await fetch('/api/autopilot/audit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ subjects }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'The audit could not be completed. Please try again.');
      setAuditResult(payload as AuditResult);
      setAuditState('success');
    } catch (error) {
      setAuditState('error');
      setAuditError(error instanceof Error ? error.message : 'The audit could not be completed. Please try again.');
    }
  }, [subjectsText]);

  async function submitReset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResetBusy(true);
    setResetMessage('');
    setResetError('');
    try {
      const response = await fetch('/api/autopilot/reset-slots', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ license_key: licenseKey, buyer_email: buyerEmail }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'We could not reset those account slots.');
      setResetMessage(payload.message || 'Your account slots have been reset.');
      setLicenseKey('');
      setBuyerEmail('');
    } catch (error) {
      setResetError(error instanceof Error ? error.message : 'We could not reset those account slots.');
    } finally {
      setResetBusy(false);
    }
  }

  const money = auditResult ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(auditResult.estimated_deductions) : '$—';

  return (
    <main className="min-h-screen bg-[#f7f5ef] text-[#102033]">
      <header className="relative z-20 border-b border-white/10 bg-[#0c1424] text-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <a href="#top" className="flex items-center gap-3" aria-label="Nanoware AI Autopilot home">
            <BrandMark />
            <span className="text-sm font-semibold tracking-[0.16em]">NANOWARE <span className="text-[#d6b36f]">AI</span></span>
          </a>
          <nav className="hidden items-center gap-8 text-sm text-white/70 md:flex" aria-label="Main navigation">
            <a href="#how-it-works" className="transition hover:text-white">What it does</a>
            <a href="#audit" className="transition hover:text-white">Live audit</a>
            <a href="#pricing" className="transition hover:text-white">Pricing</a>
          </nav>
          <a href="#audit" className="inline-flex items-center gap-2 rounded-full border border-white/20 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/10 sm:text-sm">
            Try it free <ArrowRight className="h-4 w-4" />
          </a>
        </div>
      </header>

      <section id="top" className="relative overflow-hidden bg-[#0c1424] text-white">
        <div className="pointer-events-none absolute -right-36 -top-40 h-[30rem] w-[30rem] rounded-full bg-[#b99351]/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-56 left-1/3 h-[28rem] w-[28rem] rounded-full bg-sky-300/5 blur-3xl" />
        <div className="relative mx-auto grid max-w-7xl gap-12 px-5 pb-16 pt-14 sm:px-8 sm:pb-20 sm:pt-20 lg:grid-cols-[1fr_0.93fr] lg:items-center lg:gap-16 lg:py-24">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#d6b36f]/30 bg-[#d6b36f]/10 px-3.5 py-2 text-xs font-medium tracking-wide text-[#e4c88f]">
              <Sparkles className="h-3.5 w-3.5" /> PERSONAL EXECUTIVE AUTOPILOT
            </div>
            <h1 className="mt-7 max-w-3xl font-heading text-[2.65rem] font-medium leading-[1.08] tracking-[-0.045em] sm:text-5xl lg:text-[3.8rem]">
              Your Inbox, Tax Receipts &amp; Renewals—<span className="text-[#e1c27e]">On Autopilot Forever.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-white/70 sm:text-lg sm:leading-8">
              Built by Nanoware AI. Runs privately inside your own Google account. <strong className="font-semibold text-white">$299 once</strong> (less than 2 months of daily coffee). <strong className="font-semibold text-white">$0/month</strong> in recurring fees.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a href={standardUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-13 items-center justify-center gap-2 rounded-xl bg-[#d6b36f] px-6 py-3.5 text-sm font-bold text-[#162033] shadow-lg shadow-black/20 transition hover:bg-[#e2c681]">
                Get lifetime access · $299 <ArrowRight className="h-4 w-4" />
              </a>
              <a href="#audit" className="inline-flex min-h-13 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10">
                Run the 60-second audit <ArrowDown className="h-4 w-4" />
              </a>
            </div>
            <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-xs text-white/55">
              <span className="inline-flex items-center gap-1.5"><LockKeyhole className="h-3.5 w-3.5 text-[#d6b36f]" /> Runs in your Google account</span>
              <span className="inline-flex items-center gap-1.5"><RotateCcw className="h-3.5 w-3.5 text-[#d6b36f]" /> One-time purchase</span>
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-[#d6b36f]" /> Review drafts before sending</span>
            </div>
          </div>

          <section id="audit" className="scroll-mt-6 rounded-[1.65rem] border border-white/10 bg-[#fdfcf8] p-5 text-[#102033] shadow-[0_28px_80px_rgba(0,0,0,0.35)] sm:p-7" aria-labelledby="audit-title">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#95743c]">
                  <span className={`h-2 w-2 rounded-full ${auditState === 'loading' ? 'animate-pulse bg-amber-500' : 'bg-emerald-500'}`} />
                  Live inbox audit
                </div>
                <h2 id="audit-title" className="mt-2 font-heading text-2xl font-semibold tracking-tight sm:text-[1.7rem]">Find the loose ends hiding in your inbox.</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">Try a sample first, or paste 5–20 recent subject lines. No inbox connection is needed.</p>
              </div>
              <span className="hidden rounded-xl bg-[#f1eee5] p-3 text-[#8d6d37] sm:block"><FileCheck2 className="h-5 w-5" /></span>
            </div>

            <button type="button" onClick={() => void runAudit(sampleSubjects)} disabled={auditState === 'loading'} className="mt-5 flex w-full items-center justify-between gap-3 rounded-xl border border-[#d9c9a7] bg-[#f8f3e6] px-4 py-3 text-left text-sm font-semibold text-[#34435a] transition hover:border-[#c8a86a] hover:bg-[#f4ecd9] disabled:cursor-wait disabled:opacity-60">
              <span className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-[#97723b]" /> Test With Sample Executive Inbox <span className="hidden text-xs font-normal text-slate-500 sm:inline">12 realistic subjects</span></span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </button>

            <div className="my-4 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400"><span className="h-px flex-1 bg-slate-200" /> or use your own <span className="h-px flex-1 bg-slate-200" /></div>
            <label htmlFor="email-subjects" className="mb-2 block text-xs font-semibold text-slate-700">Paste recent email subjects <span className="font-normal text-slate-500">(one per line)</span></label>
            <p className="mb-2 text-xs leading-5 text-slate-500">Only the subjects you paste are sent to the audit service. Avoid including sensitive information.</p>
            <textarea id="email-subjects" value={subjectsText} onChange={(event) => setSubjectsText(event.target.value)} rows={4} maxLength={5000} placeholder={'Your Adobe subscription renews soon\nReceipt for your recent trip\nRe: Q4 proposal follow-up\n…'} className="w-full resize-y rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-6 text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#b79450] focus:ring-4 focus:ring-[#b79450]/10" aria-describedby="subject-count" />
            <div className="mt-2 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <span id="subject-count" className="text-xs text-slate-500">{subjectsText.split(/\n/).filter((item) => item.trim()).length}/20 subjects · 5 minimum</span>
              <button type="button" onClick={() => void runAudit()} disabled={auditState === 'loading'} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#102033] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#1a2b42] disabled:cursor-wait disabled:opacity-60">
                {auditState === 'loading' ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> Scanning subjects…</> : <>Run 60-second audit <ArrowRight className="h-4 w-4" /></>}
              </button>
            </div>

            {auditError && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{auditError}</p>}
            <div className={`mt-5 overflow-hidden rounded-2xl border transition-all duration-500 ${auditResult ? 'border-[#d8d0bd] bg-white opacity-100' : 'border-slate-200 bg-slate-50/70'}`} aria-live="polite" aria-busy={auditState === 'loading'}>
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-600">Live scorecard</h3>
                <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">{auditResult ? 'Audit complete' : auditState === 'loading' ? 'Reviewing…' : 'Results appear here'}</span>
              </div>
              <div className="grid grid-cols-3 divide-x divide-slate-100">
                <div className="px-3 py-4 sm:px-4"><p className="text-[10px] leading-4 text-slate-500 sm:text-xs">Unfiled tax receipts</p><p className="mt-2 text-xl font-semibold tracking-tight text-[#102033] sm:text-2xl">{auditState === 'loading' ? '…' : auditResult?.receipts_found ?? '—'}</p><p className="mt-1 text-[10px] text-slate-400">found</p></div>
                <div className="px-3 py-4 sm:px-4"><p className="text-[10px] leading-4 text-slate-500 sm:text-xs">Est. annual deductions</p><p className="mt-2 text-lg font-semibold tracking-tight text-[#102033] sm:text-2xl">{auditState === 'loading' ? '…' : money}</p><p className="mt-1 text-[10px] text-slate-400">potential value</p></div>
                <div className="px-3 py-4 sm:px-4"><p className="text-[10px] leading-4 text-slate-500 sm:text-xs">Renewal / price risks</p><p className="mt-2 text-xl font-semibold tracking-tight text-[#102033] sm:text-2xl">{auditState === 'loading' ? '…' : auditResult?.renewals_flagged ?? '—'}</p><p className="mt-1 text-[10px] text-slate-400">flagged</p></div>
              </div>
              {auditResult?.audit_mode === 'deterministic' && <p className="border-t border-slate-100 bg-[#f8f3e6] px-4 py-2 text-xs leading-5 text-slate-600">This audit used deterministic rules because the AI allowance was reached or AI was unavailable.</p>}
              {auditResult && <div className="border-t border-slate-100 px-4 py-2 text-[10px] leading-4 text-slate-400">Estimates are illustrative and are not tax advice. Confirm deductions with your tax professional.</div>}
            </div>
            {auditResult && <a href={standardUrl} target="_blank" rel="noopener noreferrer" className="mt-4 flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-[#bf9852] px-5 py-3.5 text-center text-sm font-bold text-[#172238] transition hover:bg-[#d1ad68]">Lock In Lifetime Access — $299 One-Time <ArrowRight className="h-4 w-4" /></a>}
          </section>
        </div>
      </section>

      <section id="how-it-works" className="scroll-mt-10 px-5 py-16 sm:px-8 sm:py-24">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#a17d41]">A quieter workday, built in</p>
            <h2 className="mt-4 font-heading text-3xl font-medium leading-tight tracking-tight text-[#102033] sm:text-4xl">The small tasks that steal your focus—handled in the background.</h2>
            <p className="mt-4 max-w-xl leading-7 text-slate-600">Your tools stay yours. Autopilot works within your own Google account, with drafts and reminders designed to keep you in control.</p>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {pillars.map(({ icon: Icon, number, title, description }) => (
              <article key={number} className="group rounded-2xl border border-[#e8e3d8] bg-white p-5 shadow-[0_12px_32px_rgba(16,32,51,0.04)] transition hover:-translate-y-1 hover:border-[#d3bd92] hover:shadow-[0_18px_40px_rgba(16,32,51,0.08)] sm:p-6">
                <div className="flex items-center justify-between"><span className="rounded-xl bg-[#f5f1e7] p-3 text-[#9a773e]"><Icon className="h-5 w-5" /></span><span className="text-xs font-semibold tracking-widest text-slate-300">{number}</span></div>
                <h3 className="mt-6 font-heading text-lg font-semibold leading-6 text-[#102033]">{title}</h3>
                <p className="mt-3 text-sm leading-6 text-slate-600">{description}</p>
              </article>
            ))}
          </div>
          <div className="mt-10 flex flex-col gap-5 rounded-2xl border border-[#d8d0bd] bg-[#f0ece2] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
            <div className="flex items-start gap-4"><span className="mt-0.5 rounded-full bg-white p-2.5 text-emerald-700"><Check className="h-5 w-5" /></span><div><h3 className="font-semibold text-[#102033]">Set it up once. Stay in control.</h3><p className="mt-1 text-sm leading-6 text-slate-600">Keep the automation in your own Google account. Review follow-up drafts before they leave your outbox.</p></div></div>
            <a href="#pricing" className="inline-flex shrink-0 items-center gap-2 text-sm font-bold text-[#7f612f] hover:text-[#102033]">Compare plans <ArrowRight className="h-4 w-4" /></a>
          </div>
        </div>
      </section>

      <section id="pricing" className="scroll-mt-10 bg-[#ebe7dd] px-5 py-16 sm:px-8 sm:py-24">
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#95743c]">Simple lifetime pricing</p>
            <h2 className="mt-4 font-heading text-3xl font-medium tracking-tight text-[#102033] sm:text-4xl">Pay once. Keep your time back.</h2>
            <p className="mt-4 leading-7 text-slate-600">No subscription meter. Choose the number of Google account seats that fit your work and household.</p>
          </div>
          <div className="mx-auto mt-10 grid max-w-5xl gap-5 lg:grid-cols-2">
            <article className="flex flex-col rounded-[1.6rem] border border-[#d8d0bd] bg-white p-6 shadow-[0_20px_60px_rgba(16,32,51,0.06)] sm:p-8">
              <div className="flex items-center justify-between"><h3 className="font-heading text-xl font-semibold text-[#102033]">Standard Lifetime License</h3><span className="rounded-full bg-[#f5f1e7] px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[#8e6b34]">Most popular</span></div>
              <p className="mt-4 text-5xl font-semibold tracking-[-0.06em] text-[#102033]">$299 <span className="text-sm font-medium tracking-normal text-slate-500">one time</span></p>
              <p className="mt-2 text-sm text-slate-600">Your personal executive setup, for life.</p>
              <ul className="mt-7 space-y-3.5 text-sm text-slate-700">
                {['3 Google Account Seats', '100 runs per day', 'CPA-ready tax sheet', '3-minute setup guide', '$0/month forever'].map((item) => <li key={item} className="flex items-start gap-2.5"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />{item}</li>)}
              </ul>
              <a href={standardUrl} target="_blank" rel="noopener noreferrer" className="mt-8 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#102033] px-5 py-3.5 text-sm font-bold text-white transition hover:bg-[#1b2b40]">Buy Standard — $299 <ArrowRight className="h-4 w-4" /></a>
            </article>
            <article className="relative flex flex-col overflow-hidden rounded-[1.6rem] border border-[#b99a5e] bg-[#102033] p-6 text-white shadow-[0_20px_60px_rgba(16,32,51,0.15)] sm:p-8">
              <div className="absolute right-0 top-0 rounded-bl-2xl bg-[#d6b36f] px-4 py-2 text-[10px] font-bold uppercase tracking-[0.15em] text-[#142137]">Household + business</div>
              <h3 className="mt-2 font-heading text-xl font-semibold">VIP Household &amp; Business Duo</h3>
              <p className="mt-4 text-5xl font-semibold tracking-[-0.06em]">$599 <span className="text-sm font-medium tracking-normal text-white/60">one time</span></p>
              <p className="mt-2 text-sm text-white/65">More seats, business context and a personal setup call.</p>
              <ul className="mt-7 space-y-3.5 text-sm text-white/85">
                {['6 Google Account Seats', '300 runs per day', 'Business vs. Personal tax splitter', 'CPA Deduction & Net-Worth Vault', '15-minute live 1-on-1 white-glove setup call', '$0/month forever'].map((item) => <li key={item} className="flex items-start gap-2.5"><Check className="mt-0.5 h-4 w-4 shrink-0 text-[#e4c88f]" />{item}</li>)}
              </ul>
              <a href={vipUrl} target="_blank" rel="noopener noreferrer" className="mt-8 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#d6b36f] px-5 py-3.5 text-sm font-bold text-[#162033] transition hover:bg-[#e2c681]">Buy VIP Duo — $599 <ArrowRight className="h-4 w-4" /></a>
            </article>
          </div>
          <p className="mx-auto mt-5 max-w-3xl text-center text-xs leading-5 text-slate-500">Automation behavior depends on the Google account permissions and connected services you approve. Deduction results are estimates, not tax advice.</p>
        </div>
      </section>

      <footer className="bg-[#0c1424] px-5 py-8 text-white sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <a href="#top" className="flex items-center gap-3"><BrandMark /><span className="text-sm font-semibold tracking-wide">Engineered by Nanoware AI</span></a>
          <button type="button" onClick={() => { setResetOpen(true); setResetMessage(''); setResetError(''); }} className="inline-flex w-fit items-center gap-2 text-sm text-white/65 transition hover:text-white"><RotateCcw className="h-4 w-4" /> Manage / Reset License Account Slots <ChevronDown className="h-3.5 w-3.5" /></button>
        </div>
      </footer>

      {resetOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#08111e]/70 p-0 backdrop-blur-sm sm:items-center sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) setResetOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="reset-title" className="w-full max-w-lg rounded-t-[1.6rem] bg-[#fdfcf8] p-6 shadow-2xl sm:rounded-[1.6rem] sm:p-8">
            <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[#95743c]">License support</p><h2 id="reset-title" className="mt-2 font-heading text-2xl font-semibold text-[#102033]">Manage account slots</h2><p className="mt-2 text-sm leading-6 text-slate-600">Verify your purchase details to reset the Google account seats on your license.</p></div><button type="button" onClick={() => setResetOpen(false)} aria-label="Close dialog" className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"><X className="h-5 w-5" /></button></div>
            <form onSubmit={submitReset} className="mt-6 space-y-4">
              <label className="block text-sm font-medium text-slate-700">License key<input required minLength={6} maxLength={512} autoComplete="off" type="password" value={licenseKey} onChange={(event) => setLicenseKey(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-[#b79450] focus:ring-4 focus:ring-[#b79450]/10" /></label>
              <label className="block text-sm font-medium text-slate-700">Buyer email<input required maxLength={254} autoComplete="email" type="email" value={buyerEmail} onChange={(event) => setBuyerEmail(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-[#b79450] focus:ring-4 focus:ring-[#b79450]/10" /></label>
              {resetMessage && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{resetMessage}</p>}
              {resetError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{resetError}</p>}
              <button type="submit" disabled={resetBusy} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#102033] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#1b2b40] disabled:cursor-wait disabled:opacity-60">{resetBusy ? 'Verifying license…' : 'Reset account slots'} <ArrowRight className="h-4 w-4" /></button>
            </form>
            <p className="mt-4 text-xs leading-5 text-slate-500">Your license key is sent securely to the license service only to verify this request.</p>
          </section>
        </div>
      )}
    </main>
  );
}
