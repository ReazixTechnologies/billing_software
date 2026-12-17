// Loyalty points › WhatsApp: the shop's own WhatsApp Business number, used to
// send the redeem OTP and the points message after a bill. The access token goes to the local server and never
// comes back to the browser.
import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { saveWhatsapp, removeWhatsapp, getWhatsappTemplate, createWhatsappTemplate, testWhatsapp, getPointsMessages, sendPointsMessageAgain } from '../store';
import { toast } from './Toast';
import { confirmAction } from './ConfirmModal';
import HelpButton from './HelpButton';
import PointsMessageMark from './PointsMessageMark';

const TEMPLATE_STATUS = {
  NONE: 'Not created yet', APPROVED: 'Approved, ready to use', PENDING: 'Waiting for Meta to approve it', REJECTED: 'Rejected by Meta',
  PAUSED: 'Paused by Meta', DISABLED: 'Switched off by Meta', IN_APPEAL: 'In appeal at Meta',
};
const said = (err, fallback) => err?.body?.message || fallback;

// The points messages of the last bills, refreshed while the tab is open.
function MessageLog() {
  const [d, setD] = useState(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    const load = () => getPointsMessages().then((r) => { if (live) setD(r); }).catch(() => { /* next time */ });
    load();
    const t = setInterval(load, 10000);
    return () => { live = false; clearInterval(t); };
  }, [tick]);
  if (!d) return null;
  const again = (billId) => sendPointsMessageAgain(billId).then(() => setTick((x) => x + 1)).catch((err) => toast(said(err, 'Could not send it again'), 'error'));
  return (
    <div data-points-messages="">
      <h4 style={{ margin: '1.25rem 0 0.5rem' }}>Points messages</h4>
      <p style={{ fontSize: '0.85rem', margin: '0 0 0.5rem' }}>
        This month: {d.usage.points} points {d.usage.points === 1 ? 'message' : 'messages'} and {d.usage.otp} {d.usage.otp === 1 ? 'OTP' : 'OTPs'}, about ₹{d.spent} with GST{d.limit === null || d.limit === '' ? '' : ` of your ₹${d.limit} limit`}.
        {d.held && <span style={{ color: '#b45309' }}> {d.waiting ? `${d.waiting} waiting. ` : ''}{d.held}</span>}
      </p>
      {d.list.length > 0 && (
        <div className="table-scroll"><table className="data-table" style={{ minWidth: 0, fontSize: '0.82rem' }}>
          <thead><tr><th>Bill</th><th>Customer</th><th>Status</th><th /></tr></thead>
          <tbody>
            {d.list.map((m) => (
              <tr key={m.billId}>
                <td>{m.invoiceNumber}</td><td>{m.name || m.phone}</td>
                <td><PointsMessageMark message={m} label />{m.error ? <div className="text-muted" style={{ fontSize: '0.76rem' }}>{m.error}</div> : null}</td>
                <td>{m.status === 'failed' && <button type="button" className="btn btn-secondary" style={{ padding: '0.25rem 0.6rem', fontSize: '0.78rem' }} onClick={() => again(m.billId)}>Send again</button>}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </div>
  );
}

export default function WhatsappSettings({ status, onChanged }) {
  const st = status || {};
  const [f, setF] = useState({ phoneNumberId: st.phoneNumberId || '', businessId: st.businessId || '', templateName: st.templateName || '', pointsTemplateName: st.pointsTemplateName || '', language: st.language || '', token: '' });
  const [busy, setBusy] = useState('');
  const [templates, setTemplates] = useState({});
  const [phone, setPhone] = useState('');
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const run = async (name, work, fallback) => {
    setBusy(name);
    try { await work(); } catch (err) { toast(said(err, fallback), 'error'); } finally { setBusy(''); }
  };
  const connect = () => run('save', async () => {
    const r = await saveWhatsapp(f);
    setF((x) => ({ ...x, token: '' }));
    setTemplates({});
    onChanged(r.whatsapp);
    toast('WhatsApp connected', 'success');
  }, 'Could not connect WhatsApp');
  const disconnect = async () => {
    if (!await confirmAction({ title: 'Disconnect WhatsApp?', message: 'The saved access token is removed from this computer, and no codes or points messages can be sent until you connect again.', confirmLabel: 'Disconnect', tone: 'danger' })) return;
    run('remove', async () => { const r = await removeWhatsapp(); setTemplates({}); onChanged(r.whatsapp); }, 'Could not disconnect');
  };
  const keep = (kind, t) => setTemplates((x) => ({ ...x, [kind]: t }));
  const check = (kind) => run(`check-${kind}`, async () => keep(kind, await getWhatsappTemplate(kind)), 'Could not check the message');
  const create = (kind) => run(`create-${kind}`, async () => { keep(kind, await createWhatsappTemplate(kind)); toast('Sent to Meta for approval', 'success'); }, 'Could not create the message');
  const test = (kind) => run(`test-${kind}`, async () => {
    const r = await testWhatsapp(phone, kind);
    toast(r.testMode ? 'Test mode: nothing was sent' : 'WhatsApp accepted the test message', 'success');
  }, 'Could not send the test');
  const field = (k, label, hint, props = {}) => (
    <div className="form-group">
      <label className="form-label" htmlFor={`wa-${k}`}>{label}</label>
      <input id={`wa-${k}`} className="form-input" value={f[k]} onChange={set(k)} autoComplete="off" {...props} />
      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 3 }}>{hint}</div>
    </div>
  );
  const row = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' };
  return (
    <div className="glass-panel p-4" style={{ maxWidth: 820 }}>
      <h3 className="section-title">WhatsApp for loyalty points <HelpButton title="WhatsApp for loyalty points" doc="loyalty#whatsapp" size={16} /></h3>
      <p style={{ fontSize: '0.88rem' }}>
        {st.connected
          ? <><CheckCircle2 size={15} style={{ verticalAlign: -3, color: '#16a34a' }} /> Connected: <b>{st.name || 'your number'}</b> {st.number}</>
          : <><AlertTriangle size={15} style={{ verticalAlign: -3, color: '#b45309' }} /> {st.tokenLost ? 'The access token was saved on another computer or user. Paste it again.' : 'Not connected: redeem codes and points messages cannot be sent yet.'}</>}
      </p>
      {st.testMode && <p style={{ fontSize: '0.85rem', color: '#b45309' }}><b>Test mode:</b> no WhatsApp message is sent. The code shows on the Redeem screen instead.</p>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0 1rem' }}>
        {field('phoneNumberId', 'Phone number ID', 'From Meta\'s WhatsApp Manager. Not the phone number itself.', { inputMode: 'numeric' })}
        {field('businessId', 'WhatsApp Business Account ID', 'Needed to create and check the messages.', { inputMode: 'numeric' })}
        {field('token', 'Access token', 'Kept locked on this computer and not shown again.', { type: 'password', autoComplete: 'new-password', placeholder: st.connected ? 'Saved. Paste a new one to change it' : 'Paste it here' })}
        {field('templateName', 'OTP message name', 'Leave it as it is, unless you made your own in Meta.')}
        {field('pointsTemplateName', 'Points message name', 'Leave it as it is, unless you made your own in Meta.')}
        {field('language', 'Message language', 'A code, like en, en_US or hi.')}
      </div>
      <div style={row}>
        <button type="button" className="btn btn-primary" onClick={connect} disabled={!!busy}>{busy === 'save' ? 'Checking with Meta…' : st.connected ? 'Save' : 'Connect'}</button>
        {(st.connected || st.tokenLost) && <button type="button" className="btn btn-secondary" onClick={disconnect} disabled={!!busy}>Disconnect</button>}
      </div>
      {st.connected && (
        <>
          <h4 style={{ margin: '1.25rem 0 0.5rem' }}>Messages for Meta to approve</h4>
          {[['otp', 'OTP message'], ['points', 'Points message']].map(([kind, name]) => {
            const t = templates[kind];
            return (
              <div key={kind} style={{ ...row, marginBottom: 8 }}>
                <span style={{ width: 115, fontSize: '0.88rem' }}>{name}</span>
                <button type="button" className="btn btn-secondary" onClick={() => check(kind)} disabled={!!busy} aria-label={`Check the ${name}`}>{busy === `check-${kind}` ? 'Checking…' : 'Check'}</button>
                <button type="button" className="btn btn-secondary" onClick={() => create(kind)} disabled={!!busy || t?.status === 'APPROVED' || t?.status === 'PENDING'} aria-label={`Create the ${name}`}>{busy === `create-${kind}` ? 'Sending…' : 'Create'}</button>
                {t && <span style={{ fontSize: '0.85rem' }}>{TEMPLATE_STATUS[t.status] || t.status}{t.status === 'REJECTED' && t.reason ? `: ${t.reason}` : ''}</span>}
                {kind === 'points' && String(t?.category).toUpperCase() === 'MARKETING' && <span style={{ fontSize: '0.83rem', color: '#b45309' }}>Meta counts this as Marketing, which costs more. Set the new price in Settings, or ask Meta for a review.</span>}
              </div>
            );
          })}
        </>
      )}
      {(st.connected || st.testMode) && (
        <>
          <h4 style={{ margin: '1.25rem 0 0.5rem' }}>Send a test</h4>
          <div style={row}>
            <input className="form-input" style={{ width: 200 }} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Your mobile number" aria-label="Mobile number for the test" inputMode="tel" />
            <button type="button" className="btn btn-secondary" onClick={() => test('otp')} disabled={!!busy || !phone.trim()}>{busy === 'test-otp' ? 'Sending…' : 'Test OTP'}</button>
            <button type="button" className="btn btn-secondary" onClick={() => test('points')} disabled={!!busy || !phone.trim()}>{busy === 'test-points' ? 'Sending…' : 'Test points message'}</button>
          </div>
        </>
      )}
      <MessageLog />
    </div>
  );
}
