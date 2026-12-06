'use client';

import Script from 'next/script';
import {ChangeEvent, useCallback, useEffect, useRef, useState} from 'react';

declare global {
  interface Window {
    QRCodeStyling?: new (options: Record<string, unknown>) => {
      append: (element: HTMLElement) => void;
      download: (options: {name: string; extension: string}) => void;
    };
  }
}

const WORKER_URL = 'https://nanoware-autopilot.prabhurajvardhan.workers.dev';
const DEFAULT_LOGO = '/nanoware-logo.png';

type DistributorData = {
  affiliateId: string;
  shopName: string;
  licenseKey: string;
};

export default function DistributorPageClient() {
  const [inviteToken, setInviteToken] = useState('');
  const [status, setStatus] = useState('');
  const [data, setData] = useState<DistributorData | null>(null);
  const [landingUrl, setLandingUrl] = useState('https://nanowareai.in/autopilot');
  const [size, setSize] = useState('1200');
  const [format, setFormat] = useState('png');
  const [logoDataUrl, setLogoDataUrl] = useState(DEFAULT_LOGO);
  const [stats, setStats] = useState('');
  const qrRef = useRef<{
    append: (element: HTMLElement) => void;
    download: (options: {name: string; extension: string}) => void;
  } | null>(null);
  const sessionToken = useRef<string | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  const renderQr = useCallback(() => {
    if (!data || !previewRef.current || !window.QRCodeStyling) return;
    const qrSize = Number.parseInt(size, 10) || 1200;
    const base = landingUrl.trim() || 'https://nanowareai.in/';
    const separator = base.includes('?') ? '&' : '?';
    const url = `${base}${separator}ref=${encodeURIComponent(data.affiliateId)}`;
    previewRef.current.innerHTML = '';
    qrRef.current = new window.QRCodeStyling({
      width: qrSize,
      height: qrSize,
      type: 'svg',
      data: url,
      image: logoDataUrl,
      dotsOptions: {color: '#102033', type: 'rounded'},
      backgroundOptions: {color: '#fdfcf8'},
      imageOptions: {crossOrigin: 'anonymous', margin: 8, imageSize: 0.22},
      qrOptions: {errorCorrectionLevel: 'H'},
    });
    qrRef.current.append(previewRef.current);
  }, [data, landingUrl, logoDataUrl, size]);

  useEffect(() => {
    if (data && window.QRCodeStyling) renderQr();
  }, [data, renderQr]);

  async function activate() {
    const token = inviteToken.trim();
    if (!token) {
      setStatus('Paste your invite code first.');
      return;
    }
    setStatus('Checking your invite…');
    try {
      const response = await fetch(`${WORKER_URL}/distributor/activate`, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({invite_token: token}),
      });
      const result = await response.json();
      if (!result.ok) {
        setStatus(result.error || 'That invite code was not accepted.');
        return;
      }
      sessionToken.current = result.session_token;
      const nextData = {
        affiliateId: result.affiliate_id,
        shopName: result.shop_name || 'Distributor',
        licenseKey: '',
      };
      setData(nextData);
      setStatus('');
      await loadAccount(nextData);
    } catch {
      setStatus('Could not reach the activation service. Please try again.');
    }
  }

  async function loadAccount(current: DistributorData) {
    const token = sessionToken.current;
    if (!token) return;
    try {
      const response = await fetch(`${WORKER_URL}/distributor/me`, {
        headers: {Authorization: `Bearer ${token}`},
      });
      const result = await response.json();
      if (result.ok) setData({...current, licenseKey: result.license_key || ''});
    } catch {
      // The QR generator remains usable if account metadata is temporarily unavailable.
    }
    try {
      const response = await fetch(`${WORKER_URL}/distributor/stats`, {
        headers: {Authorization: `Bearer ${token}`},
      });
      const result = await response.json();
      if (result.ok) {
        setStats(result.upgraded
          ? `${result.sales_count} sale(s) driven · $${result.commission_usd} commission earned · demo license upgraded`
          : `${result.sales_count} sale(s) driven · $${result.commission_usd} commission earned · ${result.sales_to_next_upgrade} more to unlock a full license`);
      }
    } catch {
      setStats('');
    }
  }

  async function downloadBundle() {
    const token = sessionToken.current;
    if (!token) return;
    try {
      const response = await fetch(`${WORKER_URL}/distributor/bundle`, {
        headers: {Authorization: `Bearer ${token}`},
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        window.alert(result.error || 'Could not download the bundle right now.');
        return;
      }
      const blobUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = 'Nanoware-Autopilot-Buyer-Bundle.zip';
      link.click();
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.alert('Could not download the bundle right now.');
    }
  }

  function onLogoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setLogoDataUrl(String(reader.result));
    reader.readAsDataURL(file);
  }

  function downloadQr() {
    if (!qrRef.current || !data) {
      renderQr();
      return;
    }
    qrRef.current.download({name: `nanoware-qr-${data.affiliateId || 'counter-card'}`, extension: format});
  }

  return (
    <>
      <Script
        src="https://cdn.jsdelivr.net/npm/qr-code-styling@1.6.0-rc.1/lib/qr-code-styling.js"
        strategy="afterInteractive"
        onLoad={renderQr}
      />
      <main className="distributor-shell">
        <div className="distributor-orb distributor-orb-one" />
        <div className="distributor-orb distributor-orb-two" />
        <div className="distributor-container">
          <header className="distributor-header">
            <div className="distributor-mark" aria-hidden="true">N</div>
            <div>
              <p className="distributor-kicker">Partner tools · private access</p>
              <h1>Counter Card QR Generator</h1>
              <p className="distributor-intro">Create a scan-safe, logo-centered QR code for your shop counter. Your affiliate identity is supplied and locked by Nanoware AI.</p>
            </div>
          </header>

          {!data ? (
            <section className="distributor-card distributor-gate">
              <div className="distributor-card-heading">
                <span className="distributor-step">01</span>
                <div>
                  <h2>Unlock your partner workspace</h2>
                  <p>Use the one-time invite code sent by Nanoware AI. Your Gumroad affiliate ID is never entered here or trusted on its own.</p>
                </div>
              </div>
              <label htmlFor="inviteToken">Invite code</label>
              <input id="inviteToken" value={inviteToken} onChange={(event) => setInviteToken(event.target.value)} placeholder="Paste your invite code" onKeyDown={(event) => event.key === 'Enter' && activate()} />
              <button type="button" onClick={activate}>Unlock my QR generator <span aria-hidden="true">→</span></button>
              {status && <p className="distributor-status" role="status">{status}</p>}
            </section>
          ) : (
            <section className="distributor-card">
              <div className="distributor-account">
                <div>
                  <p className="distributor-kicker">Authorized partner workspace</p>
                  <h2>{data.shopName}</h2>
                  <p className="distributor-meta">Affiliate ID <code>{data.affiliateId}</code>{data.licenseKey && <> · License <code>{data.licenseKey}</code></>}</p>
                  {stats && <p className="distributor-stats">{stats}</p>}
                </div>
                <button type="button" className="distributor-secondary" onClick={downloadBundle}>Download buyer bundle</button>
              </div>

              <div className="distributor-section-rule" />
              <div className="distributor-card-heading compact"><span className="distributor-step">02</span><div><h2>Design your counter card</h2><p>The QR always points to your landing page with your locked affiliate reference.</p></div></div>
              <label htmlFor="landingUrl">Landing page URL</label>
              <input id="landingUrl" value={landingUrl} onChange={(event) => setLandingUrl(event.target.value)} />
              <label htmlFor="shopId">Locked affiliate ID</label>
              <input id="shopId" value={data.affiliateId} readOnly className="distributor-locked" />
              <div className="distributor-grid">
                <div><label htmlFor="size">Size (px)</label><input id="size" type="number" min="300" max="4000" value={size} onChange={(event) => setSize(event.target.value)} /></div>
                <div><label htmlFor="format">Download format</label><select id="format" value={format} onChange={(event) => setFormat(event.target.value)}><option value="png">PNG · print-ready</option><option value="svg">SVG · vector</option></select></div>
              </div>
              <label htmlFor="logoFile">Center logo <span>optional override</span></label>
              <input id="logoFile" type="file" accept="image/*" onChange={onLogoChange} />
              <p className="distributor-note">Error correction is fixed at <strong>Level H</strong> so the logo stays scan-safe.</p>
              <div className="distributor-actions"><button type="button" onClick={renderQr}>Generate QR <span aria-hidden="true">→</span></button><button type="button" className="distributor-secondary" onClick={downloadQr}>Download</button></div>
            </section>
          )}

          <div ref={previewRef} className={`distributor-qr-preview${data ? ' active' : ''}`} aria-label="QR preview" />
          <footer>Built &amp; engineered by <a href="https://nanowareai.in" target="_blank" rel="noreferrer">Nanoware AI</a></footer>
        </div>
      </main>
    </>
  );
}
