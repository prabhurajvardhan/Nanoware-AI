'use client';

import { FormEvent, useState } from 'react';
import { ArrowLeft, Check, Clipboard, KeyRound, ShieldAlert, ShieldCheck, UserPlus, UserX } from 'lucide-react';

type Result = { tone: 'success' | 'error' | 'neutral'; message: string } | null;

type InviteResponse = {
  ok?: boolean;
  invite_token?: string;
  expires_at?: string;
  error?: string;
};

export default function InviteConsole() {
  const [adminSecret, setAdminSecret] = useState('');
  const [affiliateId, setAffiliateId] = useState('');
  const [shopName, setShopName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [gumroadEmail, setGumroadEmail] = useState('');
  const [expiresDays, setExpiresDays] = useState('2');
  const [revokeAffiliateId, setRevokeAffiliateId] = useState('');
  const [inviteResult, setInviteResult] = useState<Result>(null);
  const [revokeResult, setRevokeResult] = useState<Result>(null);
  const [inviteToken, setInviteToken] = useState('');
  const [readyMessage, setReadyMessage] = useState('');
  const [busy, setBusy] = useState<'invite' | 'revoke' | null>(null);

  async function callWorker(action: 'invite' | 'revoke', body: Record<string, unknown>) {
    const response = await fetch('/api/admin/distributor-invites', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Secret': adminSecret.trim(),
      },
      body: JSON.stringify({ action, ...body }),
    });
    const data = (await response.json().catch(() => ({}))) as InviteResponse;
    if (!response.ok || !data.ok) throw new Error(data.error || 'The Worker rejected the request.');
    return data;
  }

  async function createInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInviteResult(null);
    setInviteToken('');
    setReadyMessage('');
    if (!adminSecret.trim()) {
      setInviteResult({ tone: 'error', message: 'Enter the Worker admin secret. It remains only in this tab.' });
      return;
    }
    setBusy('invite');
    try {
      const data = await callWorker('invite', {
        affiliate_id: affiliateId.trim(),
        shop_name: shopName.trim(),
        contact_email: contactEmail.trim(),
        gumroad_affiliate_email: gumroadEmail.trim() || undefined,
        expires_in_days: Math.min(30, Math.max(1, Number.parseInt(expiresDays, 10) || 2)),
      });
      const token = data.invite_token || '';
      const expires = data.expires_at ? new Date(data.expires_at) : null;
      const dateLabel = expires && !Number.isNaN(expires.valueOf()) ? expires.toLocaleDateString() : 'the expiry date shown by the Worker';
      const message = `Hi ${shopName.trim() || 'there'}, here is your Nanoware AI partner invite code:\n\n${token}\n\nGo to https://nanowareai.in/distributors and paste it to unlock your QR generator, license key, and partner kit. This code expires on ${dateLabel}.`;
      setInviteToken(token);
      setReadyMessage(message);
      setInviteResult({ tone: 'success', message: `Invite created. Expires: ${data.expires_at || 'not supplied'}` });
    } catch (error) {
      setInviteResult({ tone: 'error', message: error instanceof Error ? error.message : 'Could not create the invite.' });
    } finally {
      setBusy(null);
    }
  }

  async function revokeInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRevokeResult(null);
    if (!adminSecret.trim()) {
      setRevokeResult({ tone: 'error', message: 'Enter the Worker admin secret first.' });
      return;
    }
    setBusy('revoke');
    try {
      await callWorker('revoke', { affiliate_id: revokeAffiliateId.trim() });
      setRevokeResult({ tone: 'success', message: `Access for ${revokeAffiliateId.trim()} was revoked.` });
    } catch (error) {
      setRevokeResult({ tone: 'error', message: error instanceof Error ? error.message : 'Could not revoke access.' });
    } finally {
      setBusy(null);
    }
  }

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(readyMessage);
      setInviteResult({ tone: 'success', message: 'Ready-to-send message copied.' });
    } catch {
      setInviteResult({ tone: 'error', message: 'Clipboard access is unavailable. Select the message and copy it manually.' });
    }
  }

  const inputClass = 'mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-[#b79450] focus:ring-4 focus:ring-[#b79450]/10';

  return (
    <main className="min-h-screen bg-[#f5f3ed] px-5 py-8 text-[#102033] sm:px-8 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <a href="/autopilot/qr-admin" className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 transition hover:text-[#102033]"><ArrowLeft className="h-4 w-4" /> QR admin tools</a>
        <header className="mt-6 flex flex-col justify-between gap-5 border-b border-[#ddd8cd] pb-7 sm:flex-row sm:items-end">
          <div>
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[#9a773e]"><KeyRound className="h-4 w-4" /> Internal operations</p>
            <h1 className="mt-3 font-heading text-3xl font-semibold tracking-tight sm:text-4xl">Distributor invite console</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">Mint invite-only distributor access and revoke it immediately when needed.</p>
          </div>
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800"><ShieldCheck className="h-4 w-4" /> Admin + MFA verified</span>
        </header>

        <section className="mt-8 rounded-3xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-950 sm:p-6">
          <div className="flex items-start gap-3"><ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" /><div><strong>Internal use only.</strong> This page is protected by the Nanoware admin login and MFA. The Worker secret is used only for requests from this tab and is not saved to local storage, cookies, or the database. Close or reload the page to clear it.</div></div>
        </section>

        <section className="mt-6 rounded-3xl border border-[#e3ded3] bg-white p-5 shadow-[0_16px_48px_rgba(16,32,51,0.05)] sm:p-7">
          <h2 className="font-heading text-xl font-semibold">Secure connection</h2>
          <label className="mt-5 block max-w-xl text-sm font-semibold text-slate-700">Worker admin secret<input className={inputClass} value={adminSecret} onChange={(event) => setAdminSecret(event.target.value)} type="password" autoComplete="off" placeholder="Paste ADMIN_SECRET for this session" /></label>
          <p className="mt-3 text-xs text-slate-500">The app verifies your admin + MFA session and forwards requests only to the configured Nanoware Autopilot Worker.</p>
        </section>

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
          <form onSubmit={createInvite} className="rounded-3xl border border-[#e3ded3] bg-white p-5 shadow-[0_16px_48px_rgba(16,32,51,0.05)] sm:p-7">
            <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#f5f1e7] text-[#8d6d37]"><UserPlus className="h-5 w-5" /></span><div><h2 className="font-heading text-xl font-semibold">Create invite</h2><p className="text-sm text-slate-500">One invite for one partner shop.</p></div></div>
            <label className="mt-6 block text-sm font-semibold text-slate-700">Gumroad Affiliate ID<input className={inputClass} required value={affiliateId} onChange={(event) => setAffiliateId(event.target.value)} placeholder="e.g. a1b2c3d4" /></label>
            <label className="mt-4 block text-sm font-semibold text-slate-700">Shop name<input className={inputClass} value={shopName} onChange={(event) => setShopName(event.target.value)} placeholder="e.g. Mumbai Electronics" /></label>
            <label className="mt-4 block text-sm font-semibold text-slate-700">Contact email<input className={inputClass} required type="email" value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} placeholder="shop@example.com" /></label>
            <label className="mt-4 block text-sm font-semibold text-slate-700">Gumroad affiliate email <span className="font-normal text-slate-400">(optional)</span><input className={inputClass} type="email" value={gumroadEmail} onChange={(event) => setGumroadEmail(event.target.value)} placeholder="If different from contact email" /></label>
            <label className="mt-4 block text-sm font-semibold text-slate-700">Expires in days<input className={inputClass} type="number" min="1" max="30" value={expiresDays} onChange={(event) => setExpiresDays(event.target.value)} /></label>
            <button type="submit" disabled={busy !== null} className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#102033] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#1b2b40] disabled:cursor-not-allowed disabled:opacity-50">{busy === 'invite' ? 'Creating invite…' : 'Create invite'}</button>
            {inviteResult && <p role="status" className={`mt-4 rounded-xl border px-4 py-3 text-sm ${inviteResult.tone === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : inviteResult.tone === 'error' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-slate-200 bg-slate-50 text-slate-700'}`}>{inviteResult.message}</p>}
            {inviteToken && <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4"><p className="text-xs font-bold uppercase tracking-widest text-emerald-800">Invite token</p><p className="mt-2 break-all font-mono text-sm text-emerald-950">{inviteToken}</p><button type="button" onClick={() => void navigator.clipboard.writeText(inviteToken)} className="mt-3 inline-flex items-center gap-2 text-xs font-bold text-emerald-800 hover:text-emerald-950"><Clipboard className="h-3.5 w-3.5" /> Copy token</button></div>}
            {readyMessage && <div className="mt-4"><div className="flex items-center justify-between gap-3"><p className="text-xs font-bold uppercase tracking-widest text-slate-500">Ready-to-send message</p><button type="button" onClick={() => void copyMessage()} className="inline-flex items-center gap-1.5 text-xs font-bold text-[#8d6d37] hover:text-[#102033]"><Clipboard className="h-3.5 w-3.5" /> Copy</button></div><textarea readOnly value={readyMessage} className="mt-2 min-h-36 w-full rounded-xl border border-slate-200 bg-[#fbfaf7] px-4 py-3 text-sm leading-6 text-slate-700 outline-none" /></div>}
          </form>

          <form onSubmit={revokeInvite} className="rounded-3xl border border-rose-200 bg-white p-5 shadow-[0_16px_48px_rgba(16,32,51,0.05)] sm:p-7">
            <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-50 text-rose-700"><UserX className="h-5 w-5" /></span><div><h2 className="font-heading text-xl font-semibold">Revoke access</h2><p className="text-sm text-slate-500">Use the kill-switch by affiliate ID.</p></div></div>
            <p className="mt-6 rounded-2xl border border-rose-100 bg-rose-50 p-4 text-sm leading-6 text-rose-800">Revocation disables the invite record, active distributor session checks, and the generated distributor demo license.</p>
            <label className="mt-5 block text-sm font-semibold text-slate-700">Gumroad Affiliate ID<input className={inputClass} required value={revokeAffiliateId} onChange={(event) => setRevokeAffiliateId(event.target.value)} placeholder="e.g. a1b2c3d4" /></label>
            <button type="submit" disabled={busy !== null} className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 py-3 text-sm font-bold text-white transition hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-50">{busy === 'revoke' ? 'Revoking…' : 'Revoke distributor access'}</button>
            {revokeResult && <p role="status" className={`mt-4 rounded-xl border px-4 py-3 text-sm ${revokeResult.tone === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>{revokeResult.message}</p>}
          </form>
        </div>

        <p className="mt-8 text-center text-xs leading-5 text-slate-400">Never share the admin secret with a distributor. Send only the generated invite token.</p>
      </div>
    </main>
  );
}
