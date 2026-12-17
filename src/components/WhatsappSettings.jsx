// Loyalty points › WhatsApp: the shop's own WhatsApp Business number, used to
// send the redeem OTP. The access token goes to the local server and never
// comes back to the browser.
import { useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { saveWhatsapp, removeWhatsapp, getWhatsappTemplate, createWhatsappTemplate, testWhatsapp } from '../store';
import { toast } from './Toast';
import { confirmAction } from './ConfirmModal';
import HelpButton from './HelpButton';

const TEMPLATE_STATUS = {
  NONE: 'Not created yet', APPROVED: 'Approved, ready to use', PENDING: 'Waiting for Meta to approve it', REJECTED: 'Rejected by Meta',
  PAUSED: 'Paused by Meta', DISABLED: 'Switched off by Meta', IN_APPEAL: 'In appeal at Meta',
};
const said = (err, fallback) => err?.body?.message || fallback;

export default function WhatsappSettings({ status, onChanged }) {
  const st = status || {};
  const [f, setF] = useState({ phoneNumberId: st.phoneNumberId || '', businessId: st.businessId || '', templateName: st.templateName || '', language: st.language || '', token: '' });
  const [busy, setBusy] = useState('');
  const [template, setTemplate] = useState(null);
  const [phone, setPhone] = useState('');
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const run = async (name, work, fallback) => {
    setBusy(name);
    try { await work(); } catch (err) { toast(said(err, fallback), 'error'); } finally { setBusy(''); }
  };
  const connect = () => run('save', async () => {
    const r = await saveWhatsapp(f);
    setF((x) => ({ ...x, token: '' }));
    setTemplate(null);
    onChanged(r.whatsapp);
    toast('WhatsApp connected', 'success');
  }, 'Could not connect WhatsApp');
  const disconnect = async () => {
    if (!await confirmAction({ title: 'Disconnect WhatsApp?', message: 'The saved access token is removed from this computer, and redeem codes cannot be sent until you connect again.', confirmLabel: 'Disconnect', tone: 'danger' })) return;
    run('remove', async () => { const r = await removeWhatsapp(); setTemplate(null); onChanged(r.whatsapp); }, 'Could not disconnect');
  };
  const check = () => run('check', async () => setTemplate(await getWhatsappTemplate()), 'Could not check the message');
  const create = () => run('create', async () => { setTemplate(await createWhatsappTemplate()); toast('Sent to Meta for approval', 'success'); }, 'Could not create the message');
  const test = () => run('test', async () => {
    const r = await testWhatsapp(phone);
    toast(r.testMode ? 'Test mode: nothing was sent' : 'WhatsApp accepted the test message (code 123456)', 'success');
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
      <h3 className="section-title">WhatsApp for the redeem OTP <HelpButton title="WhatsApp for the OTP" doc="loyalty#whatsapp" size={16} /></h3>
      <p style={{ fontSize: '0.88rem' }}>
        {st.connected
          ? <><CheckCircle2 size={15} style={{ verticalAlign: -3, color: '#16a34a' }} /> Connected: <b>{st.name || 'your number'}</b> {st.number}</>
          : <><AlertTriangle size={15} style={{ verticalAlign: -3, color: '#b45309' }} /> {st.tokenLost ? 'The access token was saved on another computer or user. Paste it again.' : 'Not connected: redeem codes cannot be sent yet.'}</>}
      </p>
      {st.testMode && <p style={{ fontSize: '0.85rem', color: '#b45309' }}><b>Test mode:</b> no WhatsApp message is sent. The code shows on the Redeem screen instead.</p>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0 1rem' }}>
        {field('phoneNumberId', 'Phone number ID', 'From Meta\'s WhatsApp Manager. Not the phone number itself.', { inputMode: 'numeric' })}
        {field('businessId', 'WhatsApp Business Account ID', 'Needed to create and check the OTP message.', { inputMode: 'numeric' })}
        {field('token', 'Access token', 'Kept locked on this computer and not shown again.', { type: 'password', autoComplete: 'new-password', placeholder: st.connected ? 'Saved. Paste a new one to change it' : 'Paste it here' })}
        {field('templateName', 'OTP message name', 'Leave it as it is, unless you made your own in Meta.')}
        {field('language', 'Message language', 'A code, like en, en_US or hi.')}
      </div>
      <div style={row}>
        <button type="button" className="btn btn-primary" onClick={connect} disabled={!!busy}>{busy === 'save' ? 'Checking with Meta…' : st.connected ? 'Save' : 'Connect'}</button>
        {(st.connected || st.tokenLost) && <button type="button" className="btn btn-secondary" onClick={disconnect} disabled={!!busy}>Disconnect</button>}
      </div>
      {st.connected && (
        <>
          <h4 style={{ margin: '1.25rem 0 0.5rem' }}>OTP message</h4>
          <div style={row}>
            <button type="button" className="btn btn-secondary" onClick={check} disabled={!!busy}>{busy === 'check' ? 'Checking…' : 'Check'}</button>
            <button type="button" className="btn btn-secondary" onClick={create} disabled={!!busy || template?.status === 'APPROVED' || template?.status === 'PENDING'}>{busy === 'create' ? 'Sending…' : 'Create the OTP message'}</button>
            {template && <span style={{ fontSize: '0.85rem' }}>{TEMPLATE_STATUS[template.status] || template.status}{template.status === 'REJECTED' && template.reason ? `: ${template.reason}` : ''}</span>}
          </div>
        </>
      )}
      {(st.connected || st.testMode) && (
        <>
          <h4 style={{ margin: '1.25rem 0 0.5rem' }}>Send a test</h4>
          <div style={row}>
            <input className="form-input" style={{ width: 200 }} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Your mobile number" aria-label="Mobile number for the test" inputMode="tel" />
            <button type="button" className="btn btn-secondary" onClick={test} disabled={!!busy || !phone.trim()}>{busy === 'test' ? 'Sending…' : 'Send test'}</button>
          </div>
        </>
      )}
    </div>
  );
}
