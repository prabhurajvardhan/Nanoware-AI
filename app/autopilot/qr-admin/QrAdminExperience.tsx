'use client';

import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, Download, ExternalLink, ImagePlus, QrCode, RotateCcw, ShieldCheck, Upload } from 'lucide-react';
import Image from 'next/image';
import type QRCodeStyling from 'qr-code-styling';

const DEFAULT_LOGO = '/nanoware-ai-qr-logo.svg';
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export default function QrAdminExperience() {
  const [shopId, setShopId] = useState('JOESCOFFEE');
  const [logo, setLogo] = useState(DEFAULT_LOGO);
  const [logoName, setLogoName] = useState('Nanoware AI mark');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const qrContainerRef = useRef<HTMLDivElement>(null);
  const qrInstanceRef = useRef<QRCodeStyling | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const safeShopId = shopId.trim();
  const shopIdValid = !safeShopId || /^[a-zA-Z0-9_-]{2,40}$/.test(safeShopId);
  const targetUrl = useMemo(() => {
    const url = new URL('/autopilot', 'https://nanowareai.in');
    if (safeShopId && /^[a-zA-Z0-9_-]{2,40}$/.test(safeShopId)) url.searchParams.set('ref', safeShopId);
    return url.toString();
  }, [safeShopId]);

  useEffect(() => {
    let active = true;
    async function renderCode() {
      if (!qrContainerRef.current) return;
      try {
        const { default: QRCodeStyling } = await import('qr-code-styling');
        if (!active || !qrContainerRef.current) return;
        const options = {
          type: 'svg' as const,
          width: 1024,
          height: 1024,
          margin: 28,
          data: targetUrl,
          image: logo,
          qrOptions: { errorCorrectionLevel: 'H' as const },
          imageOptions: { saveAsBlob: true, hideBackgroundDots: true, imageSize: 0.22, margin: 10, crossOrigin: 'anonymous' as const },
          dotsOptions: { type: 'rounded' as const, color: '#13243a' },
          cornersSquareOptions: { type: 'extra-rounded' as const, color: '#13243a' },
          cornersDotOptions: { type: 'dot' as const, color: '#bd9854' },
          backgroundOptions: { color: '#ffffff' },
        };

        if (!qrInstanceRef.current) {
          qrInstanceRef.current = new QRCodeStyling(options);
          qrInstanceRef.current.append(qrContainerRef.current);
        } else {
          qrInstanceRef.current.update(options);
        }
        setError('');
      } catch {
        setError('The QR preview could not be rendered. Refresh this page and try again.');
      }
    }
    void renderCode();
    return () => { active = false; };
  }, [targetUrl, logo]);

  function uploadLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Choose an image file to use as the center logo.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setError('Choose a logo image smaller than 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogo(reader.result);
        setLogoName(file.name);
        setError('');
      } else {
        setError('That image could not be loaded. Choose another file.');
      }
    };
    reader.onerror = () => setError('That image could not be loaded. Choose another file.');
    reader.readAsDataURL(file);
  }

  async function download(extension: 'png' | 'svg') {
    if (!qrInstanceRef.current) return;
    setDownloadBusy(true);
    setError('');
    const safeName = safeShopId.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase() || 'partner';
    try {
      await qrInstanceRef.current.download({ name: `nanoware-${safeName}`, extension });
    } catch {
      setError(`Unable to create the ${extension.toUpperCase()} file. Try again or use the other format.`);
    } finally {
      setDownloadBusy(false);
    }
  }

  async function copyTarget() {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard access is unavailable. Select and copy the target URL instead.');
    }
  }

  return (
    <main className="min-h-screen bg-[#f5f3ed] px-5 py-8 text-[#102033] sm:px-8 sm:py-12">
      <div className="mx-auto max-w-6xl">
        <a href="/admin" className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 transition hover:text-[#102033]"><ArrowLeft className="h-4 w-4" /> Admin portal</a>
        <div className="mt-6 flex flex-col justify-between gap-5 border-b border-[#ddd8cd] pb-7 sm:flex-row sm:items-end">
          <div>
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[#9a773e]"><QrCode className="h-4 w-4" /> Partner campaign tool</p>
            <h1 className="mt-3 font-heading text-3xl font-semibold tracking-tight sm:text-4xl">Counter QR generator</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">Create a shop-attributed QR code for the Personal Executive Autopilot landing page, with a print-ready 1024 px PNG or SVG.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <a href="/autopilot/qr-admin/invites" className="inline-flex items-center gap-2 rounded-full border border-[#d8c49d] bg-[#fffaf0] px-3 py-2 text-xs font-semibold text-[#7c5d2d] transition hover:border-[#b79450]"><ExternalLink className="h-3.5 w-3.5" /> Invite console</a>
            <span className="inline-flex w-fit items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800"><ShieldCheck className="h-4 w-4" /> Admin + MFA verified</span>
          </div>
        </div>

        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <section className="rounded-3xl border border-[#e3ded3] bg-white p-5 shadow-[0_16px_48px_rgba(16,32,51,0.05)] sm:p-7" aria-labelledby="settings-title">
            <h2 id="settings-title" className="font-heading text-xl font-semibold">QR code settings</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">A distinct shop ID is embedded as the Autopilot referral code.</p>

            <label htmlFor="shop-id" className="mt-6 block text-sm font-semibold text-slate-700">Shop / Distributor ID</label>
            <input id="shop-id" value={shopId} onChange={(event) => setShopId(event.target.value)} maxLength={40} placeholder="e.g. JOESCOFFEE" autoCapitalize="characters" className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-[#b79450] focus:ring-4 focus:ring-[#b79450]/10" aria-invalid={!shopIdValid} aria-describedby="shop-id-help" />
            <p id="shop-id-help" className={`mt-2 text-xs ${shopIdValid ? 'text-slate-500' : 'text-rose-700'}`}>{shopIdValid ? 'Use 2–40 letters, numbers, dashes or underscores.' : 'Enter 2–40 letters, numbers, dashes or underscores.'}</p>

            <div className="mt-6">
              <p className="text-sm font-semibold text-slate-700">Center logo</p>
              <div className="mt-3 flex items-center gap-4 rounded-2xl border border-slate-200 bg-[#fbfaf7] p-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white"><Image src={logo} alt="Selected QR center logo" width={64} height={64} unoptimized className="h-full w-full object-contain p-1" /></div>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-slate-800">{logoName}</p><p className="mt-1 text-xs text-slate-500">Max file size 2 MB</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => fileInputRef.current?.click()} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-[#b79450]"><Upload className="h-3.5 w-3.5" /> Upload / override</button>{logo !== DEFAULT_LOGO && <button type="button" onClick={() => { setLogo(DEFAULT_LOGO); setLogoName('Nanoware AI mark'); }} className="inline-flex items-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-slate-500 transition hover:text-slate-900"><RotateCcw className="h-3.5 w-3.5" /> Restore default</button>}</div></div>
              </div>
              <input ref={fileInputRef} type="file" accept="image/*" onChange={uploadLogo} className="sr-only" aria-label="Upload a center logo image" />
            </div>

            <div className="mt-6 rounded-2xl border border-[#e5dfd2] bg-[#f7f5ef] p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.13em] text-slate-600"><ShieldCheck className="h-4 w-4 text-emerald-700" /> Print-friendly settings</div>
              <ul className="mt-3 space-y-2 text-sm text-slate-600"><li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-700" /> Error correction: H (30%)</li><li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-700" /> Logo background dots hidden</li><li className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-700" /> Exports: 1024 × 1024 PNG and SVG</li></ul>
            </div>

            <div className="mt-6">
              <div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold text-slate-700">Live target URL</p><button type="button" onClick={() => void copyTarget()} className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[#8b6b36] hover:text-[#102033]"><Copy className="h-3.5 w-3.5" /> {copied ? 'Copied' : 'Copy link'}</button></div>
              <a href={targetUrl} target="_blank" rel="noreferrer" className="mt-2 block break-all rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs leading-5 text-slate-600 hover:border-[#b79450]">{targetUrl} <ExternalLink className="ml-1 inline h-3.5 w-3.5" /></a>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <button type="button" onClick={() => void download('png')} disabled={!shopIdValid || !safeShopId || downloadBusy} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#102033] px-3 py-3 text-sm font-bold text-white transition hover:bg-[#1b2b40] disabled:cursor-not-allowed disabled:opacity-40"><Download className="h-4 w-4" /> Download PNG</button>
              <button type="button" onClick={() => void download('svg')} disabled={!shopIdValid || !safeShopId || downloadBusy} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#cfc8bb] bg-white px-3 py-3 text-sm font-bold text-[#102033] transition hover:bg-[#f5f3ed] disabled:cursor-not-allowed disabled:opacity-40"><ImagePlus className="h-4 w-4" /> Download SVG</button>
            </div>
            <p className="mt-3 text-center text-xs text-slate-500">Files are generated locally in your browser. No upload is required.</p>
          </section>

          <section className="rounded-3xl border border-[#e3ded3] bg-white p-5 shadow-[0_16px_48px_rgba(16,32,51,0.05)] sm:p-7" aria-labelledby="preview-title">
            <div className="flex items-start justify-between gap-4"><div><h2 id="preview-title" className="font-heading text-xl font-semibold">Print preview</h2><p className="mt-1 text-sm text-slate-500">Scan with a phone camera before printing.</p></div><span className="rounded-full bg-[#f5f1e7] px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-[#8d6d37]">1024 px source</span></div>
            <div className="mt-6 flex min-h-[320px] items-center justify-center rounded-2xl bg-[#f5f3ed] p-6 sm:min-h-[440px] sm:p-10"><div className="w-full max-w-[340px] overflow-hidden rounded-2xl border border-slate-100 bg-white p-3 shadow-[0_12px_35px_rgba(16,32,51,0.10)]"><div ref={qrContainerRef} className="aspect-square w-full [&>svg]:block [&>svg]:h-full [&>svg]:w-full" /></div></div>
            <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-[#e5dfd2] bg-[#fbfaf7] p-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="text-xs font-bold uppercase tracking-widest text-slate-500">Partner attribution</p><p className="mt-1 truncate text-sm font-semibold text-[#102033]">{safeShopId || 'Add a shop ID'}</p></div><span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800"><Check className="h-3.5 w-3.5" /> Referral retained</span></div>
            {error && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
          </section>
        </div>
        <p className="mt-8 text-center text-xs leading-5 text-slate-400">Generated code points to the Autopilot landing page on nanowareai.in. Please test the exported artwork at final print size.</p>
      </div>
    </main>
  );
}
