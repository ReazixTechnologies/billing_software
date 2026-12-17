// Clients › a customer's loyalty points: balance, history, Redeem and hand
// changes. Redeem is approved here (owner PIN, or a confirmation when the shop
// chose that), then a new bill opens with the points on it: goods worth the
// points, or a discount on what the customer buys. The bill's save uses them.
import { useEffect, useState } from 'react';
import { Award, Gift, Percent, PlusCircle, X } from 'lucide-react';
import { getLoyaltyCustomer, approveLoyaltyRedeem, adjustLoyaltyPoints } from '../store';
import { cleanPhone, redeemCheck, pointsValue } from '../utils/loyalty';
import { toast } from './Toast';
import HelpButton from './HelpButton';

const TYPE_LABEL = { earn: 'Earned', 'earn-reverse': 'Taken back', redeem: 'Used', 'redeem-reverse': 'Given back', adjust: 'By hand' };
const showDate = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('-') : '');
const errText = (err, fallback) => {
  if (err?.status === 401) return 'Wrong PIN.';
  if (err?.status === 429) return `Too many wrong PINs. Wait ${err.body?.wait || 30} seconds.`;
  return err?.body?.message || fallback;
};

function PinField({ settings, pinSet, value, onChange, onEnter }) {
  if (settings.redeem.approval === 'confirm') return null;
  return (
    <div className="form-group">
      <label className="form-label" htmlFor="loyalty-pin">Owner PIN</label>
      <input id="loyalty-pin" type="password" inputMode="numeric" autoComplete="off" className="form-input" value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter') onEnter(); }}
        placeholder={pinSet ? 'The app PIN' : 'No PIN set: Settings › App lock'} />
    </div>
  );
}

function RedeemModal({ client, info, settings, pinSet, onClose, onApproved }) {
  const word = (settings.pointName || 'Points').toLowerCase();
  const max = redeemCheck(settings, info.balance, info.balance).max;
  const [points, setPoints] = useState(String(max));
  const [choice, setChoice] = useState('goods');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const n = Math.trunc(Number(points) || 0);
  const check = redeemCheck(settings, info.balance, n);
  const approve = async () => {
    if (!check.ok) { toast(check.error, 'warning'); return; }
    setBusy(true);
    try {
      const r = await approveLoyaltyRedeem({ phone: info.phone, points: n, pin });
      onApproved({ ...r, choice, client, name: client?.name || '' });
    } catch (err) {
      toast(errText(err, 'Could not approve the points'), 'error');
    } finally { setBusy(false); }
  };
  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Redeem points">
      <div className="modal-content" style={{ maxWidth: 460 }}>
        <div className="flex justify-between items-center mb-4">
          <h3 className="section-title" style={{ margin: 0 }}>Redeem {word} <HelpButton title="Redeeming points" doc="loyalty#redeeming" size={16} /></h3>
          <button type="button" className="icon-btn" onClick={onClose} title="Close"><X size={18} /></button>
        </div>
        <p style={{ fontSize: '0.88rem', marginBottom: '0.75rem' }}>
          {client?.name || info.phone} has <b>{info.balance} {word}</b> (₹{info.value}).
          {' '}Redeem from {settings.redeem.min}, in steps of {settings.redeem.step}.
        </p>
        <div className="form-group">
          <label className="form-label" htmlFor="redeem-points">{settings.pointName} to use</label>
          <input id="redeem-points" type="number" className="form-input" min={0} step={settings.redeem.step} value={points} onChange={(e) => setPoints(e.target.value)} />
          <div style={{ fontSize: '0.8rem', marginTop: 4, color: check.ok ? 'var(--text-muted)' : '#dc2626' }}>
            {check.ok ? `Worth ₹${pointsValue(n, settings)}` : check.error}
          </div>
        </div>
        <div className="form-group">
          <span className="form-label">The customer takes</span>
          <div style={{ display: 'flex', gap: 8 }}>
            {[['goods', <Gift key="i" size={16} />, 'Goods worth the points', 'Pick items up to this value'], ['discount', <Percent key="i" size={16} />, 'A discount', 'Off what they buy now']].map(([id, icon, title, sub]) => (
              <button key={id} type="button" onClick={() => setChoice(id)} aria-pressed={choice === id}
                style={{ flex: 1, textAlign: 'left', padding: '0.6rem 0.75rem', borderRadius: 8, cursor: 'pointer', border: `2px solid ${choice === id ? 'var(--primary, #2563eb)' : 'var(--border, #e2e8f0)'}`, background: choice === id ? 'rgba(37,99,235,0.06)' : 'transparent' }}>
                {icon} <b style={{ fontSize: '0.85rem' }}>{title}</b>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{sub}</div>
              </button>
            ))}
          </div>
        </div>
        <PinField settings={settings} pinSet={pinSet} value={pin} onChange={setPin} onEnter={approve} />
        <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: '0.25rem 0 1rem' }}>
          A new bill opens with the {word} on it as a payment. Save it within 30 minutes; GST is on the full price of the goods.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={approve} disabled={busy || !check.ok}>{busy ? 'Checking…' : 'Approve and make the bill'}</button>
        </div>
      </div>
    </div>
  );
}

function AdjustModal({ info, settings, pinSet, onClose, onDone }) {
  const word = (settings.pointName || 'Points').toLowerCase();
  const [points, setPoints] = useState('');
  const [reason, setReason] = useState('Goodwill');
  const [note, setNote] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const r = await adjustLoyaltyPoints({ phone: info.phone, points: Number(points), reason, note, pin });
      toast(`Done. Balance ${r.balance} ${word}.`, 'success');
      onDone();
    } catch (err) {
      toast(errText(err, 'Could not change the points'), 'error');
    } finally { setBusy(false); }
  };
  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Change points by hand">
      <div className="modal-content" style={{ maxWidth: 420 }}>
        <div className="flex justify-between items-center mb-4">
          <h3 className="section-title" style={{ margin: 0 }}>Change {word} by hand</h3>
          <button type="button" className="icon-btn" onClick={onClose} title="Close"><X size={18} /></button>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="adjust-points">{settings.pointName} (a minus number takes away)</label>
          <input id="adjust-points" type="number" className="form-input" value={points} onChange={(e) => setPoints(e.target.value)} placeholder="e.g. 50 or -50" />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="adjust-reason">Reason</label>
          <select id="adjust-reason" className="form-input" value={reason} onChange={(e) => setReason(e.target.value)}>
            {['Goodwill', 'Birthday', 'Complaint', 'Correction', 'Old card points', 'Other'].map((r) => <option key={r}>{r}</option>)}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="adjust-note">Note</label>
          <input id="adjust-note" className="form-input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        </div>
        <PinField settings={settings} pinSet={pinSet} value={pin} onChange={setPin} onEnter={save} />
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: '0.75rem' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={busy || !Math.trunc(Number(points))}>Save</button>
        </div>
      </div>
    </div>
  );
}

export default function ClientLoyaltyPanel({ client, phone: phoneIn, settings, pinSet, onRedeem, onChanged }) {
  const phone = cleanPhone(phoneIn || client?.phone);
  const [info, setInfo] = useState(null);
  const [ask, setAsk] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!phone) return undefined;
    let live = true;
    getLoyaltyCustomer(phone).then((r) => { if (live) setInfo(r); }).catch(() => { if (live) setInfo({ phone, balance: 0, value: 0, entries: [], earned: 0, used: 0 }); });
    return () => { live = false; };
  }, [phone, tick]);
  const word = (settings.pointName || 'Points').toLowerCase();
  const box = { padding: '0.75rem 1.5rem', borderBottom: '1px solid var(--border)', fontSize: '0.82rem' };
  if (!phone) {
    return <div style={{ ...box, color: 'var(--text-muted)' }}><Award size={14} style={{ verticalAlign: -2 }} /> {settings.programName}: add a mobile number to this client to give and use {word}.</div>;
  }
  if (!info) return <div style={box}>Loading {word}…</div>;
  const entries = showAll ? info.entries : info.entries.slice(0, 5);
  const canRedeem = redeemCheck(settings, info.balance, settings.redeem.min).ok;
  return (
    <div style={box} data-loyalty-panel="">
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 600 }}><Award size={15} style={{ verticalAlign: -3, color: '#d97706' }} /> {settings.programName}</span>
        <span><b style={{ fontSize: '1rem' }}>{info.balance}</b> {word} <span className="text-muted">(₹{info.value})</span></span>
        <span className="text-muted">Earned {info.earned} · Used {info.used}{info.expired ? ` · Expired ${info.expired}` : ''}</span>
        {info.nextExpiry?.points ? <span style={{ color: '#b45309' }}>{info.nextExpiry.points} expire {showDate(info.nextExpiry.date)}</span> : null}
        <span style={{ flex: 1 }} />
        <button type="button" className="btn btn-secondary" style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem' }} onClick={() => setAsk('adjust')}><PlusCircle size={14} /> Change by hand</button>
        <button type="button" className="btn btn-primary" style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem' }} disabled={!canRedeem}
          title={canRedeem ? `Use ${word} on a new bill` : `Needs at least ${settings.redeem.min} ${word}`} onClick={() => setAsk('redeem')}><Gift size={14} /> Redeem</button>
      </div>
      {info.entries.length > 0 && (
        <table className="data-table" style={{ marginTop: '0.5rem', marginBottom: 0, fontSize: '0.8rem' }}>
          <thead><tr><th>Date</th><th>What</th><th>Bill</th><th style={{ textAlign: 'right' }}>{settings.pointName}</th><th>Note</th></tr></thead>
          <tbody>
            {entries.filter((e) => e.points).map((e) => (
              <tr key={e.id}>
                <td>{showDate(e.date)}</td>
                <td>{TYPE_LABEL[e.type] || e.type}{e.slabName ? ` · ${e.slabName}` : ''}{e.draw?.lucky ? ' · lucky' : ''}</td>
                <td>{e.invoiceNumber || ''}</td>
                <td style={{ textAlign: 'right', color: e.points > 0 ? '#059669' : '#dc2626', fontWeight: 600 }}>{e.points > 0 ? `+${e.points}` : e.points}</td>
                <td className="text-muted">{[e.reason, e.note].filter(Boolean).join(': ')}{e.expiresOn ? ` (expires ${showDate(e.expiresOn)})` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {info.entries.length > 5 && (
        <button type="button" className="btn-link" style={{ background: 'none', border: 0, color: 'var(--primary, #2563eb)', cursor: 'pointer', fontSize: '0.78rem', marginTop: 4 }} onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show less' : `Show all ${info.entries.length}`}
        </button>
      )}
      {ask === 'redeem' && <RedeemModal client={client} info={info} settings={settings} pinSet={pinSet} onClose={() => setAsk(null)}
        onApproved={(r) => { setAsk(null); onRedeem?.({ ...r, client: client || { name: r.name, phone } }); }} />}
      {ask === 'adjust' && <AdjustModal info={info} settings={settings} pinSet={pinSet} onClose={() => setAsk(null)}
        onDone={() => { setAsk(null); setTick((t) => t + 1); onChanged?.(); }} />}
    </div>
  );
}
