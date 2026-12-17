// Loyalty points: settings (every part of the points slabs), the report and
// earlier versions of the settings. The rules live in utils/loyalty.js; the
// server applies them to every bill (server.js › LOYALTY POINTS).
import { useEffect, useMemo, useState } from 'react';
import { Award, Plus, Trash2, Copy, ChevronUp, ChevronDown, Save, RotateCcw, Download, Upload, FlaskConical, History, BarChart3, Settings2, AlertTriangle, CheckCircle2, MessageCircle } from 'lucide-react';
import { getLoyaltySettings, saveLoyaltySettings, getLoyaltyHistory, getLoyaltyReport, getAllBills, getAllProducts } from '../store';
import {
  normalizeLoyaltySettings, validateLoyaltySettings, newSlab, newSlabSet, LOYALTY_PRESETS, tryAmount, simulateBills, pointsValue,
} from '../utils/loyalty';
import { toast } from './Toast';
import { confirmAction } from './ConfirmModal';
import HelpButton from './HelpButton';
import WhatsappSettings from './WhatsappSettings';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const BILL_TYPES = [['tax-invoice', 'Tax invoice'], ['bill-of-supply', 'Bill of supply'], ['composition', 'Composition bill']];
const PAY_MODES = [['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card'], ['bank-transfer', 'Bank'], ['cheque', 'Cheque'], ['other', 'Other']];
const GIVE_KINDS = [['random', 'Random between'], ['fixed', 'Fixed number'], ['percent', '% of the bill'], ['perAmount', 'Points per ₹'], ['fixedRandom', 'Fixed + random']];
const SHAPES = [['even', 'Even'], ['low', 'Mostly low'], ['high', 'Mostly high'], ['middle', 'Mostly middle']];
const ROUND_TO = [1, 5, 10, 50, 100];

const optVal = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
const shownOpt = (v) => (v === null || v === undefined ? '' : v);
const money = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
// Local dates (toISOString is UTC: in India before 5:30 am it is still yesterday).
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const todayStr = () => ymd(new Date());
const monthStart = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
const lastMonthRange = () => {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
  const from = monthStart(d);
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return [from, ymd(end)];
};

const S = {
  section: { marginBottom: '1.25rem' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '0.75rem 1rem' },
  label: { display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: 4, color: 'var(--text-secondary, #475569)' },
  hint: { fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 3 },
  small: { padding: '0.3rem 0.45rem', fontSize: '0.85rem' },
  chip: (on) => ({ padding: '0.2rem 0.55rem', borderRadius: 999, fontSize: '0.78rem', cursor: 'pointer', border: `1px solid ${on ? 'var(--primary, #2563eb)' : 'var(--border-color, #cbd5e1)'}`, background: on ? 'var(--primary, #2563eb)' : 'transparent', color: on ? '#fff' : 'inherit' }),
  row: { display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' },
};

function Field({ label, hint, children, style }) {
  return (
    <label style={{ display: 'block', ...style }}>
      <span style={S.label}>{label}</span>
      {children}
      {hint && <div style={S.hint}>{hint}</div>}
    </label>
  );
}

function Select({ value, onChange, options, style, ariaLabel }) {
  return (
    <select className="form-input" value={value} onChange={(e) => onChange(e.target.value)} style={{ ...S.small, ...style }} aria-label={ariaLabel}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

function Num({ value, onChange, placeholder, style, min = 0, step = 'any', ariaLabel }) {
  return <input type="number" className="form-input" value={value} min={min} step={step} placeholder={placeholder}
    onChange={(e) => onChange(e.target.value)} style={{ ...S.small, ...style }} aria-label={ariaLabel} />;
}

// Pick some of a list; null / empty = no condition ("any").
function Chips({ options, value, onChange, anyLabel = 'Any' }) {
  const list = Array.isArray(value) ? value : [];
  const toggle = (v) => {
    const next = list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
    onChange(next.length ? next : null);
  };
  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
      <button type="button" style={S.chip(!list.length)} onClick={() => onChange(null)}>{anyLabel}</button>
      {options.map(([v, l]) => <button type="button" key={v} style={S.chip(list.includes(v))} onClick={() => toggle(v)}>{l}</button>)}
    </div>
  );
}

function Panel({ title, doc, children, right }) {
  return (
    <div className="glass-panel" style={{ padding: '1rem 1.25rem', ...S.section }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: '0.75rem', flexWrap: 'wrap' }}>
        <h3 className="section-title" style={{ margin: 0 }}>{title} {doc && <HelpButton title={title} doc={doc} size={14} />}</h3>
        {right}
      </div>
      {children}
    </div>
  );
}

// One slab: the table row and, opened, everything else it can do.
function SlabRow({ sl, index, count, onChange, onMove, onCopy, onDelete, pointValue }) {
  const [open, setOpen] = useState(false);
  const g = sl.give;
  const set = (patch) => onChange({ ...sl, ...patch });
  const setGive = (patch) => set({ give: { ...g, ...patch } });
  const back = (() => {
    const lo = Math.max(1, Number(sl.from) || 0);
    const pts = g.kind === 'fixed' ? Number(g.points) : g.kind === 'percent' ? (lo * Number(g.percent)) / 100
      : g.kind === 'perAmount' ? (Number(g.every) > 0 ? Math.floor(lo / Number(g.every)) * Number(g.points || 1) : 0)
        : Number(g.max) + (g.kind === 'fixedRandom' ? Number(g.base) : 0);
    return ((pts * pointValue) / lo) * 100;
  })();
  return (
    <>
      <tr style={{ opacity: sl.on === false ? 0.5 : 1 }}>
        <td><input type="checkbox" checked={sl.on !== false} onChange={(e) => set({ on: e.target.checked })} aria-label="Slab on" /></td>
        <td><input className="form-input" style={{ ...S.small, width: 110 }} value={sl.name} placeholder="Name" onChange={(e) => set({ name: e.target.value })} aria-label="Slab name" /></td>
        <td><Num value={sl.from} onChange={(v) => set({ from: v === '' ? 0 : Number(v) })} style={{ width: 95 }} ariaLabel="Bill from" /></td>
        <td><Num value={shownOpt(sl.upTo)} onChange={(v) => set({ upTo: optVal(v) })} placeholder="No limit" style={{ width: 95 }} ariaLabel="Bill up to" /></td>
        <td>
          <div style={{ ...S.row, flexWrap: 'nowrap' }}>
            <Select value={g.kind} onChange={(v) => setGive({ kind: v })} options={GIVE_KINDS} ariaLabel="How points are given" style={{ width: 140 }} />
            {g.kind === 'fixedRandom' && <><Num value={g.base} onChange={(v) => setGive({ base: Number(v) || 0 })} style={{ width: 70 }} ariaLabel="Fixed points" /> +</>}
            {(g.kind === 'random' || g.kind === 'fixedRandom') && <>
              <Num value={g.min} onChange={(v) => setGive({ min: Number(v) || 0 })} style={{ width: 70 }} ariaLabel="Smallest points" />
              to
              <Num value={g.max} onChange={(v) => setGive({ max: Number(v) || 0 })} style={{ width: 70 }} ariaLabel="Largest points" />
            </>}
            {g.kind === 'fixed' && <Num value={g.points} onChange={(v) => setGive({ points: Number(v) || 0 })} style={{ width: 80 }} ariaLabel="Points" />}
            {g.kind === 'percent' && <><Num value={g.percent} onChange={(v) => setGive({ percent: Number(v) || 0 })} style={{ width: 70 }} ariaLabel="Percent" />%</>}
            {g.kind === 'perAmount' && <><Num value={g.points} onChange={(v) => setGive({ points: Number(v) || 0 })} style={{ width: 60 }} ariaLabel="Points" /> per ₹<Num value={g.every} onChange={(v) => setGive({ every: Number(v) || 0 })} style={{ width: 70 }} ariaLabel="Per rupees" /></>}
            {(g.kind === 'percent' || g.kind === 'perAmount') && <Num value={shownOpt(g.cap)} onChange={(v) => setGive({ cap: optVal(v) })} placeholder="Most" style={{ width: 70 }} ariaLabel="Most points" />}
          </div>
        </td>
        <td>
          <div style={S.row}>
            <Select value={String(sl.round?.to || 1)} onChange={(v) => set({ round: { ...sl.round, to: Number(v) } })} options={ROUND_TO.map((n) => [String(n), String(n)])} style={{ width: 62 }} ariaLabel="Round to" />
            <Select value={sl.round?.mode || 'down'} onChange={(v) => set({ round: { ...sl.round, mode: v } })} options={[['down', 'down'], ['nearest', 'nearest'], ['up', 'up']]} style={{ width: 88 }} ariaLabel="Rounding" />
          </div>
        </td>
        <td style={{ fontSize: '0.75rem', color: back > 5 ? '#d97706' : 'var(--text-muted)', whiteSpace: 'nowrap' }} title="Most the slab gives back, at its lowest bill amount">
          up to {back.toFixed(1)}%
        </td>
        <td style={{ whiteSpace: 'nowrap' }}>
          <button type="button" className="icon-btn" onClick={() => setOpen((o) => !o)} title="More: lucky bonus, bill types, payment modes, days, customers" aria-expanded={open}><Settings2 size={15} /></button>
          <button type="button" className="icon-btn" onClick={() => onMove(-1)} disabled={index === 0} title="Move up"><ChevronUp size={15} /></button>
          <button type="button" className="icon-btn" onClick={() => onMove(1)} disabled={index === count - 1} title="Move down"><ChevronDown size={15} /></button>
          <button type="button" className="icon-btn" onClick={onCopy} title="Duplicate"><Copy size={15} /></button>
          <button type="button" className="icon-btn icon-btn-red" onClick={onDelete} title="Delete"><Trash2 size={15} /></button>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={8} style={{ background: 'var(--bg-secondary, #f8fafc)', padding: '0.75rem 1rem' }}>
            <div style={S.grid}>
              {(g.kind === 'random' || g.kind === 'fixedRandom') && (
                <Field label="How random" hint="Even: every number as likely. Mostly low / high / middle lean that way.">
                  <Select value={g.shape || 'even'} onChange={(v) => setGive({ shape: v })} options={SHAPES} />
                </Field>
              )}
              <Field label="Lucky bonus" hint="A chance of extra points on a bill. The message can say Lucky bill!">
                <div style={S.row}>
                  <Num value={Math.round((Number(sl.lucky?.chance) || 0) * 1000) / 10} onChange={(v) => set({ lucky: { ...sl.lucky, chance: Math.min(100, Math.max(0, Number(v) || 0)) / 100 } })} style={{ width: 65 }} ariaLabel="Lucky chance percent" />% chance of
                  <Select value={sl.lucky?.kind || 'multiply'} onChange={(v) => set({ lucky: { ...sl.lucky, kind: v } })} options={[['multiply', '×'], ['add', '+']]} style={{ width: 55 }} ariaLabel="Lucky kind" />
                  <Num value={sl.lucky?.value ?? 2} onChange={(v) => set({ lucky: { ...sl.lucky, value: Number(v) || 0 } })} style={{ width: 65 }} ariaLabel="Lucky value" />
                </div>
              </Field>
              <Field label="Which bills">
                <Chips options={BILL_TYPES} value={sl.billTypes} onChange={(v) => set({ billTypes: v || BILL_TYPES.map(([x]) => x) })} anyLabel="All" />
              </Field>
              <Field label="Payment modes" hint="Unpaid bills follow 'Unpaid (credit) bills' below.">
                <Chips options={PAY_MODES} value={sl.paymentModes} onChange={(v) => set({ paymentModes: v })} />
              </Field>
              <Field label="Days">
                <Chips options={WEEKDAYS.map((d, i) => [i, d])} value={sl.weekdays} onChange={(v) => set({ weekdays: v })} anyLabel="Every day" />
              </Field>
              <Field label="Hours" hint="For example quiet hours 14 to 17. Blank: all day.">
                <div style={S.row}>
                  <Num value={sl.hours?.from ?? ''} onChange={(v) => set({ hours: v === '' ? null : { from: Math.min(23, Number(v)), to: sl.hours?.to ?? 24 } })} placeholder="from" style={{ width: 70 }} ariaLabel="From hour" />
                  to
                  <Num value={sl.hours?.to ?? ''} onChange={(v) => set({ hours: v === '' ? null : { from: sl.hours?.from ?? 0, to: Math.min(24, Number(v)) } })} placeholder="to" style={{ width: 70 }} ariaLabel="To hour" />
                </div>
              </Field>
              <Field label="Customers">
                <div style={S.row}>
                  <Select value={sl.customers?.kind || 'all'} onChange={(v) => set({ customers: { ...sl.customers, kind: v } })} options={[['all', 'Everyone'], ['new', 'New customers (first bill)'], ['returning', 'Returning customers'], ['minBills', 'With at least N bills']]} />
                  {sl.customers?.kind === 'minBills' && <Num value={sl.customers?.minBills ?? ''} onChange={(v) => set({ customers: { ...sl.customers, minBills: optVal(v) } })} style={{ width: 70 }} ariaLabel="Bills" />}
                </div>
              </Field>
              <Field label="Note (only for you)">
                <input className="form-input" style={S.small} value={sl.note || ''} onChange={(e) => set({ note: e.target.value })} />
              </Field>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function SettingsEditor({ initial, pinSet, onSaved, startDirty = false }) {
  const [s, setS] = useState(() => normalizeLoyaltySettings(initial));
  const [dirty, setDirty] = useState(startDirty);
  const [setId, setSetId] = useState(() => (normalizeLoyaltySettings(initial).slabSets.find((x) => x.default) || {}).id);
  const [tryAmt, setTryAmt] = useState('3200');
  const [sim, setSim] = useState(null);
  const [saving, setSaving] = useState(false);
  const update = (fn) => { setS((prev) => normalizeLoyaltySettings(typeof fn === 'function' ? fn(prev) : fn)); setDirty(true); };
  const patch = (key, p) => update((prev) => ({ ...prev, [key]: { ...prev[key], ...p } }));
  const check = useMemo(() => validateLoyaltySettings(s), [s]);
  const set = s.slabSets.find((x) => x.id === setId) || s.slabSets[0];
  const setSet = (fn) => update((prev) => ({ ...prev, slabSets: prev.slabSets.map((x) => (x.id === set.id ? fn(x) : x)) }));
  const setSlabs = (slabs) => setSet((x) => ({ ...x, slabs }));
  const pv = Number(s.redeem.pointValue) || 0;
  const tried = useMemo(() => (tryAmt === '' ? null : tryAmount(s, Number(tryAmt))), [s, tryAmt]);

  const save = async () => {
    if (check.errors.length) { toast(check.errors[0], 'warning'); return; }
    setSaving(true);
    try {
      const r = await saveLoyaltySettings(s);
      setS(normalizeLoyaltySettings(r.settings));
      setDirty(false);
      toast(r.settings.enabled ? 'Loyalty settings saved. New bills get points.' : 'Loyalty settings saved (points are switched off).', 'success');
      onSaved?.(r.settings);
    } catch (err) {
      toast(err?.body?.errors?.[0] || 'Could not save the loyalty settings', 'error');
    } finally { setSaving(false); }
  };
  const applyPreset = async (id) => {
    const p = LOYALTY_PRESETS[id];
    if (!(await confirmAction({ title: `Start from "${p.label}"?`, message: `${p.help} It replaces the slab sets and some redeem settings below. Nothing is saved until you click Save.`, confirmLabel: 'Use it' }))) return;
    update((prev) => p.apply(prev));
    setSetId('normal');
  };
  const runSim = async () => {
    try {
      const [from, to] = lastMonthRange();
      const [bills, products] = await Promise.all([getAllBills(), getAllProducts()]);
      const inMonth = bills.filter((b) => b.invoiceDate >= from && b.invoiceDate <= to);
      setSim({ from, to, ...simulateBills(inMonth, s, products) });
    } catch { toast('Could not read last month\'s bills', 'error'); }
  };
  const exportFile = () => {
    const blob = new Blob([JSON.stringify(s, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'loyalty-settings.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const importFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !Array.isArray(parsed.slabSets)) throw new Error('not loyalty settings');
        update(() => ({ ...parsed, enabled: s.enabled, startDate: s.startDate }));
        setSetId((parsed.slabSets.find((x) => x.default) || parsed.slabSets[0] || {}).id);
        toast('Settings loaded from the file. Check them, then click Save.', 'info');
      } catch { toast('That file is not a loyalty settings file', 'error'); }
    };
    reader.readAsText(file);
  };

  return (
    <div>
      {/* Save bar */}
      <div className="glass-panel" style={{ padding: '0.75rem 1rem', marginBottom: '1rem', position: 'sticky', top: 0, zIndex: 5, display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <label style={{ ...S.row, fontWeight: 600, cursor: 'pointer' }}>
          <input type="checkbox" checked={s.enabled} onChange={(e) => update((prev) => ({ ...prev, enabled: e.target.checked }))} />
          Give points on bills
        </label>
        {s.startDate && <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Bills from {s.startDate.split('-').reverse().join('-')} earn</span>}
        <span style={{ flex: 1 }} />
        {check.errors.length > 0 && <span style={{ color: '#dc2626', fontSize: '0.82rem' }}><AlertTriangle size={14} style={{ verticalAlign: -2 }} /> {check.errors.length} to fix</span>}
        {dirty && !check.errors.length && <span style={{ color: '#d97706', fontSize: '0.82rem' }}>Not saved yet</span>}
        <button className="btn btn-secondary" onClick={exportFile} title="Save these settings as a file, to copy them to another computer"><Download size={15} /> Export</button>
        <label className="btn btn-secondary" style={{ cursor: 'pointer' }} title="Load settings from a file"><Upload size={15} /> Import
          <input type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        <button className="btn btn-primary" onClick={save} disabled={saving || !!check.errors.length || !dirty}><Save size={15} /> Save</button>
      </div>

      {(check.errors.length > 0 || check.warnings.length > 0) && (
        <div className="glass-panel" style={{ padding: '0.75rem 1rem', marginBottom: '1rem', fontSize: '0.85rem' }}>
          {check.errors.map((e) => <div key={e} style={{ color: '#dc2626' }}>✗ {e}</div>)}
          {check.warnings.map((w) => <div key={w} style={{ color: '#b45309' }}>! {w}</div>)}
        </div>
      )}

      <Panel title="Program" doc="loyalty#program">
        <div style={S.grid}>
          <Field label="Program name" hint="On bills and in messages."><input className="form-input" style={S.small} value={s.programName} onChange={(e) => update((p) => ({ ...p, programName: e.target.value }))} /></Field>
          <Field label="Word for points" hint="Points, Coins, Stars..."><input className="form-input" style={S.small} value={s.pointName} onChange={(e) => update((p) => ({ ...p, pointName: e.target.value }))} /></Field>
          <Field label="Start from a preset" hint="Fills the slabs; change anything after.">
            <div style={S.row}>{Object.entries(LOYALTY_PRESETS).map(([id, p]) => <button key={id} type="button" className="btn btn-secondary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem' }} title={p.help} onClick={() => applyPreset(id)}>{p.label}</button>)}</div>
          </Field>
        </div>
      </Panel>

      <Panel title="Points slabs" doc="loyalty#slabs">
        {/* Slab sets */}
        <div style={{ ...S.row, marginBottom: '0.75rem' }}>
          <span style={S.label}>Slab set:</span>
          {s.slabSets.map((x) => (
            <button key={x.id} type="button" style={{ ...S.chip(x.id === set?.id), opacity: x.on === false ? 0.55 : 1 }} onClick={() => setSetId(x.id)}>
              {x.name || 'Set'}{x.default ? ' (default)' : ''}
            </button>
          ))}
          <button type="button" className="btn btn-secondary" style={{ padding: '0.25rem 0.6rem', fontSize: '0.8rem' }} onClick={() => { const n = newSlabSet({ name: 'Festival', priority: 2, slabs: [] }); update((p) => ({ ...p, slabSets: [...p.slabSets, n] })); setSetId(n.id); }}><Plus size={14} /> New set</button>
          {set && <button type="button" className="btn btn-secondary" style={{ padding: '0.25rem 0.6rem', fontSize: '0.8rem' }} onClick={() => { const n = { ...JSON.parse(JSON.stringify(set)), id: newSlabSet().id, name: `${set.name} copy`, default: false, slabs: set.slabs.map((x) => ({ ...x, id: newSlab().id })) }; update((p) => ({ ...p, slabSets: [...p.slabSets, n] })); setSetId(n.id); }}><Copy size={14} /> Duplicate</button>}
        </div>
        {set && (
          <>
            <div style={{ ...S.grid, marginBottom: '0.75rem' }}>
              <Field label="Set name"><input className="form-input" style={S.small} value={set.name} onChange={(e) => setSet((x) => ({ ...x, name: e.target.value }))} /></Field>
              <Field label="Default set" hint="Used when no dated set applies.">
                <label style={S.row}><input type="checkbox" checked={!!set.default} onChange={(e) => update((p) => ({ ...p, slabSets: p.slabSets.map((x) => ({ ...x, default: x.id === set.id ? e.target.checked : (e.target.checked ? false : x.default) })) }))} /> This is the default</label>
              </Field>
              <Field label="On"><label style={S.row}><input type="checkbox" checked={set.on !== false} onChange={(e) => setSet((x) => ({ ...x, on: e.target.checked }))} /> Use this set</label></Field>
              {!set.default && <>
                <Field label="From date" hint="Blank: no start."><input type="date" className="form-input" style={S.small} value={set.from || ''} onChange={(e) => setSet((x) => ({ ...x, from: e.target.value || null }))} /></Field>
                <Field label="To date" hint="Blank: no end."><input type="date" className="form-input" style={S.small} value={set.to || ''} onChange={(e) => setSet((x) => ({ ...x, to: e.target.value || null }))} /></Field>
                <Field label="Priority" hint="Higher wins when two sets apply."><Num value={set.priority} onChange={(v) => setSet((x) => ({ ...x, priority: Number(v) || 0 }))} /></Field>
                <Field label="Days"><Chips options={WEEKDAYS.map((d, i) => [i, d])} value={set.weekdays} onChange={(v) => setSet((x) => ({ ...x, weekdays: v }))} anyLabel="Every day" /></Field>
              </>}
              <Field label="Points from this set expire" hint="Blank: as in Expiry below.">
                <input type="date" className="form-input" style={S.small} value={set.expiry?.mode === 'on-date' ? set.expiry.date : ''} onChange={(e) => setSet((x) => ({ ...x, expiry: e.target.value ? { mode: 'on-date', date: e.target.value } : null }))} />
              </Field>
              {s.slabSets.length > 1 && (
                <Field label=" ">
                  <button type="button" className="btn btn-secondary" style={{ color: '#dc2626' }} onClick={async () => {
                    if (!(await confirmAction({ title: `Delete the set "${set.name}"?`, message: 'Its slabs go too. Points already given stay. Nothing is saved until you click Save.', confirmLabel: 'Delete', tone: 'danger' }))) return;
                    const rest = s.slabSets.filter((x) => x.id !== set.id);
                    update((p) => ({ ...p, slabSets: rest }));
                    setSetId((rest.find((x) => x.default) || rest[0]).id);
                  }}><Trash2 size={14} /> Delete set</button>
                </Field>
              )}
            </div>

            <div className="table-scroll">
              <table className="data-table" style={{ fontSize: '0.85rem', minWidth: 1120 }}>
                <thead><tr><th>On</th><th>Name</th><th>Bill from ₹</th><th>Bill up to ₹</th><th>Points</th><th>Round to</th><th>Back</th><th /></tr></thead>
                <tbody>
                  {set.slabs.map((sl, i) => (
                    <SlabRow key={sl.id} sl={sl} index={i} count={set.slabs.length} pointValue={pv}
                      onChange={(next) => setSlabs(set.slabs.map((x) => (x.id === sl.id ? next : x)))}
                      onMove={(d) => { const a = [...set.slabs]; const j = i + d; [a[i], a[j]] = [a[j], a[i]]; setSlabs(a); }}
                      onCopy={() => setSlabs([...set.slabs.slice(0, i + 1), { ...JSON.parse(JSON.stringify(sl)), id: newSlab().id, name: `${sl.name} copy` }, ...set.slabs.slice(i + 1)])}
                      onDelete={() => setSlabs(set.slabs.filter((x) => x.id !== sl.id))} />
                  ))}
                  {!set.slabs.length && <tr><td colSpan={8} style={{ color: 'var(--text-muted)' }}>No slabs yet. Add one.</td></tr>}
                </tbody>
              </table>
            </div>
            <div style={{ ...S.row, marginTop: '0.6rem' }}>
              <button type="button" className="btn btn-secondary" onClick={() => {
                const last = set.slabs[set.slabs.length - 1];
                const from = last ? (last.upTo !== null && last.upTo !== undefined ? Number(last.upTo) + 1 : Number(last.from) * 2 || 1000) : 1000;
                setSlabs([...set.slabs, newSlab({ name: '', from, give: { ...newSlab().give, kind: 'random', min: Math.round(from / 10), max: Math.round(from / 10 * 1.5) }, round: { to: 5, mode: 'down' } })]);
              }}><Plus size={15} /> Add slab</button>
            </div>
          </>
        )}

        <div style={{ ...S.row, marginTop: '1rem', padding: '0.6rem 0.75rem', borderRadius: 8, background: 'var(--bg-secondary, #f1f5f9)' }}>
          <span style={S.label}>Try a bill amount:</span>
          <span>₹</span><Num value={tryAmt} onChange={setTryAmt} style={{ width: 110 }} ariaLabel="Try a bill amount" />
          {tried && (tried.max > 0 ? (
            <span style={{ fontSize: '0.88rem' }}>
              {tried.set && <b>{tried.set}</b>}{tried.slab ? <> › <b>{tried.slab}</b></> : null}: <b>{tried.min === tried.max ? tried.min : `${tried.min} to ${tried.max}`}</b> {s.pointName.toLowerCase()}
              {' '}({money(tried.minValue)}{tried.minValue !== tried.maxValue ? ` to ${money(tried.maxValue)}` : ''}, {tried.minPercent.toFixed(1)}%{tried.minPercent.toFixed(1) !== tried.maxPercent.toFixed(1) ? ` to ${tried.maxPercent.toFixed(1)}%` : ''} back)
              {tried.luckyMax ? <> · lucky: up to {tried.luckyMax}</> : null}
            </span>
          ) : <span style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>No points for this amount</span>)}
          <span style={{ flex: 1 }} />
          <button type="button" className="btn btn-secondary" onClick={runSim} title="What last month's bills would have earned with these settings"><FlaskConical size={15} /> Test with last month&apos;s bills</button>
        </div>
        {sim && (
          <div style={{ marginTop: '0.5rem', fontSize: '0.85rem' }}>
            {sim.from.split('-').reverse().join('-')} to {sim.to.split('-').reverse().join('-')}: <b>{sim.bills}</b> bills ({money(sim.sales)} sales), <b>{sim.earning}</b> would earn, <b>{sim.withPhone}</b> had a phone number.
            {' '}Points: <b>{sim.pointsMin === sim.pointsMax ? sim.pointsMin : `${sim.pointsMin} to ${sim.pointsMax}`}</b>, worth <b>{money(sim.valueMin)}{sim.valueMin !== sim.valueMax ? ` to ${money(sim.valueMax)}` : ''}</b> ({sim.percentMin.toFixed(2)}% to {sim.percentMax.toFixed(2)}% of sales).
            {sim.withPhone < sim.bills && <span style={{ color: 'var(--text-muted)' }}> Only bills with a phone number get points.</span>}
          </div>
        )}
      </Panel>

      <Panel title="How a bill finds its slab" doc="loyalty#matching">
        <div style={S.grid}>
          <Field label="Bill amount used"><Select value={s.match.amount} onChange={(v) => patch('match', { amount: v })} options={[['total', 'Total with GST'], ['taxable', 'Total before GST'], ['beforeDiscount', 'Before any discount']]} /></Field>
          <Field label="Points used on the bill"><Select value={s.match.countRedeemed ? 'yes' : 'no'} onChange={(v) => patch('match', { countRedeemed: v === 'yes' })} options={[['no', 'Not counted in the amount'], ['yes', 'Counted']]} /></Field>
          <Field label="Matching"><Select value={s.match.rule} onChange={(v) => patch('match', { rule: v })} options={[['range', 'Slab whose from–up to holds the amount'], ['highest', 'Highest "from" reached']]} /></Field>
          <Field label="More than one slab matches"><Select value={s.match.multiple} onChange={(v) => patch('match', { multiple: v })} options={[['higher', 'Higher points win'], ['first', 'First in the list'], ['add', 'Add them together']]} /></Field>
          <Field label="Below the first slab">
            <div style={S.row}>
              <Select value={s.match.below.kind} onChange={(v) => patch('match', { below: { ...s.match.below, kind: v } })} options={[['none', 'No points'], ['perAmount', 'Points per ₹'], ['fixed', 'Fixed number']]} />
              {s.match.below.kind === 'perAmount' && <><Num value={s.match.below.points} onChange={(v) => patch('match', { below: { ...s.match.below, points: Number(v) || 0 } })} style={{ width: 55 }} ariaLabel="Points" /> per ₹<Num value={s.match.below.every} onChange={(v) => patch('match', { below: { ...s.match.below, every: Number(v) || 0 } })} style={{ width: 70 }} ariaLabel="Rupees" /></>}
              {s.match.below.kind === 'fixed' && <Num value={s.match.below.points} onChange={(v) => patch('match', { below: { ...s.match.below, points: Number(v) || 0 } })} style={{ width: 70 }} ariaLabel="Points" />}
            </div>
          </Field>
          <Field label="Above the last slab">
            <div style={S.row}>
              <Select value={s.match.above.kind} onChange={(v) => patch('match', { above: { ...s.match.above, kind: v } })} options={[['last', 'Use the last slab'], ['none', 'No points'], ['perAmount', 'Points per ₹']]} />
              {s.match.above.kind === 'perAmount' && <><Num value={s.match.above.points} onChange={(v) => patch('match', { above: { ...s.match.above, points: Number(v) || 0 } })} style={{ width: 55 }} ariaLabel="Points" /> per ₹<Num value={s.match.above.every} onChange={(v) => patch('match', { above: { ...s.match.above, every: Number(v) || 0 } })} style={{ width: 70 }} ariaLabel="Rupees" /></>}
            </div>
          </Field>
          <Field label="Between slabs (a gap)"><Select value={s.match.gap.kind} onChange={(v) => patch('match', { gap: { kind: v } })} options={[['none', 'No points'], ['below', 'The slab below'], ['above', 'The slab above']]} /></Field>
          <Field label="HSN codes that earn nothing" hint="Separated by commas, for example 2402.">
            <input className="form-input" style={S.small} value={(s.match.excludeHsn || []).join(', ')} onChange={(e) => patch('match', { excludeHsn: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} />
          </Field>
        </div>
      </Panel>

      <Panel title="Special bills" doc="loyalty#special">
        <div style={S.grid}>
          <Field label="Unpaid (credit) bills"><Select value={s.special.creditBills} onChange={(v) => patch('special', { creditBills: v })} options={[['at-once', 'Points at once'], ['on-paid', 'When fully paid'], ['in-parts', 'In parts as payments come']]} /></Field>
          <Field label="Bills with a big discount">
            <div style={S.row}>
              <Select value={s.special.discountedBills} onChange={(v) => patch('special', { discountedBills: v })} options={[['normal', 'Normal points'], ['none-above', 'No points above']]} />
              {s.special.discountedBills === 'none-above' && <><Num value={shownOpt(s.special.maxDiscountPercent)} onChange={(v) => patch('special', { maxDiscountPercent: optVal(v) })} style={{ width: 60 }} ariaLabel="Discount percent" />%</>}
            </div>
          </Field>
          <Field label="Bill edited, same slab"><Select value={s.special.editSameSlab} onChange={(v) => patch('special', { editSameSlab: v })} options={[['keep', 'Keep the number drawn'], ['redraw', 'Draw again']]} /></Field>
          <Field label="Bill edited into another slab"><Select value={s.special.editOtherSlab} onChange={(v) => patch('special', { editOtherSlab: v })} options={[['redraw', 'Draw for the new slab'], ['scale', 'Scale the old number by the amount']]} /></Field>
          <Field label="Goods returned (credit note)" hint="Write the original bill number in the credit note."><Select value={s.special.returns} onChange={(v) => patch('special', { returns: v })} options={[['proportional', 'Take back in proportion'], ['all', 'Take back all that bill\'s points'], ['none', 'Take back nothing']]} /></Field>
          <Field label="Returned, but the points were spent"><Select value={s.special.spentOnReturn} onChange={(v) => patch('special', { spentOnReturn: v })} options={[['negative', 'Balance goes below zero'], ['refund', 'Take the value from the refund'], ['forgive', 'Let it go']]} /></Field>
        </div>
      </Panel>

      <Panel title="Limits" doc="loyalty#limits">
        <div style={S.grid}>
          <Field label="Most points per bill"><Num value={shownOpt(s.limits.perBill)} onChange={(v) => patch('limits', { perBill: optVal(v) })} placeholder="No limit" /></Field>
          <Field label="Most per customer per day"><Num value={shownOpt(s.limits.perDay)} onChange={(v) => patch('limits', { perDay: optVal(v) })} placeholder="No limit" /></Field>
          <Field label="Most per customer per month"><Num value={shownOpt(s.limits.perMonth)} onChange={(v) => patch('limits', { perMonth: optVal(v) })} placeholder="No limit" /></Field>
          <Field label="Bills that earn per customer per day" hint="Stops one purchase split into many bills."><Num value={shownOpt(s.limits.billsPerDay)} onChange={(v) => patch('limits', { billsPerDay: optVal(v) })} placeholder="No limit" /></Field>
          <Field label="Smallest bill that earns (₹)"><Num value={s.limits.minBill} onChange={(v) => patch('limits', { minBill: Number(v) || 0 })} /></Field>
          <Field label="Warn when a slab gives back more than (%)"><Num value={s.limits.warnPercent} onChange={(v) => patch('limits', { warnPercent: Number(v) || 0 })} /></Field>
        </div>
      </Panel>

      <Panel title="Point value and redeeming" doc="loyalty#redeem">
        <div style={S.grid}>
          <Field label="1 point = ₹" hint={`So 100 points = ${money(100 * pv)}.`}><Num value={s.redeem.pointValue} onChange={(v) => patch('redeem', { pointValue: v === '' ? '' : Number(v) })} /></Field>
          <Field label="Minimum points to redeem"><Num value={s.redeem.min} onChange={(v) => patch('redeem', { min: Number(v) || 0 })} /></Field>
          <Field label="Redeem in steps of"><Num value={s.redeem.step} onChange={(v) => patch('redeem', { step: Math.max(1, Number(v) || 1) })} min={1} /></Field>
          <Field label="Most of a bill paid with points (%)"><Num value={s.redeem.maxBillPercent} onChange={(v) => patch('redeem', { maxBillPercent: Number(v) || 0 })} min={1} /></Field>
          <Field label="Smallest bill to redeem on (₹)"><Num value={s.redeem.minBill} onChange={(v) => patch('redeem', { minBill: Number(v) || 0 })} /></Field>
          <Field label="Points on a bill paid with points"><Select value={s.redeem.earnOnRedeemed} onChange={(v) => patch('redeem', { earnOnRedeemed: v })} options={[['money-part', 'Yes, on the part paid in money'], ['no', 'No points'], ['whole', 'Yes, on the whole bill']]} /></Field>
          <Field label="To redeem, ask for" hint={String(s.redeem.redeemBy).startsWith('otp') ? 'The code goes to the customer. Connect your number in the WhatsApp tab.' : 'The customer is not asked.'}>
            <Select value={s.redeem.redeemBy} onChange={(v) => patch('redeem', { redeemBy: v })} options={[['otp', 'OTP on the customer\'s WhatsApp'], ['otp-or-pin', 'OTP, or owner PIN if it cannot be sent'], ['pin', 'Owner PIN'], ['confirm', 'Confirmation only']]} />
          </Field>
          <Field label="To change points by hand, ask for" hint={pinSet ? 'Your PIN lock is set.' : 'No PIN lock is set: Settings › App lock.'}>
            <Select value={s.redeem.approval} onChange={(v) => patch('redeem', { approval: v })} options={[['pin', 'Owner PIN'], ['confirm', 'Confirmation only']]} />
          </Field>
        </div>
        <p style={S.hint}>Redeemed points pay part or all of a bill, like a payment. GST is charged on the full value of the goods. (Ask your CA if you prefer points as a discount before GST.)</p>
      </Panel>

      <Panel title="Expiry" doc="loyalty#expiry">
        <div style={S.grid}>
          <Field label="Points expire">
            <div style={S.row}>
              <Select value={s.expiry.mode} onChange={(v) => patch('expiry', { mode: v })} options={[['never', 'Never'], ['days', 'After N days'], ['months', 'After N months'], ['date', 'Every year on a date'], ['inactive', 'After N months with no purchase']]} />
              {s.expiry.mode === 'days' && <Num value={s.expiry.days} onChange={(v) => patch('expiry', { days: Number(v) || 1 })} style={{ width: 75 }} ariaLabel="Days" />}
              {s.expiry.mode === 'months' && <Num value={s.expiry.months} onChange={(v) => patch('expiry', { months: Number(v) || 1 })} style={{ width: 75 }} ariaLabel="Months" />}
              {s.expiry.mode === 'inactive' && <Num value={s.expiry.inactiveMonths} onChange={(v) => patch('expiry', { inactiveMonths: Number(v) || 1 })} style={{ width: 75 }} ariaLabel="Months" />}
              {s.expiry.mode === 'date' && <input className="form-input" style={{ ...S.small, width: 90 }} value={s.expiry.date} placeholder="03-31" onChange={(e) => patch('expiry', { date: e.target.value })} aria-label="Month and day, like 03-31" />}
            </div>
          </Field>
          <Field label="Points used first"><Select value={s.expiry.order} onChange={(v) => patch('expiry', { order: v })} options={[['oldest', 'Oldest first'], ['soonest', 'Soonest to expire first']]} /></Field>
        </div>
      </Panel>

      <Panel title="WhatsApp message after a bill" doc="loyalty#messages">
        <label style={{ ...S.row, cursor: 'pointer', marginBottom: '0.75rem' }}><input type="checkbox" checked={!!s.messages.earn} onChange={(e) => patch('messages', { earn: e.target.checked })} /> Send the customer their points and balance, by itself</label>
        <div style={S.grid}>
          <Field label="Monthly limit for WhatsApp (₹)" hint="Points messages stop here. OTPs keep going."><Num value={shownOpt(s.messages.monthlyLimit)} onChange={(v) => patch('messages', { monthlyLimit: optVal(v) })} placeholder="No limit" /></Field>
          <Field label="Price per points message (₹, before GST)" hint="Used for the estimate only. Check Meta's rate card."><Num value={s.messages.price} onChange={(v) => patch('messages', { price: v === '' ? '' : Number(v) })} step="0.001" /></Field>
        </div>
        <p style={S.hint}>It goes about a minute after the bill is last saved, once per bill, when your number is connected in the WhatsApp tab.</p>
      </Panel>

      <Panel title="On the printed bill" doc="loyalty#bill">
        <div style={S.row}>
          {[['showEarned', 'Points earned'], ['showSlab', 'Slab name'], ['showBalance', 'Balance'], ['showValue', 'Value in ₹']].map(([k, l]) => (
            <label key={k} style={{ ...S.row, marginRight: 12, cursor: 'pointer' }}><input type="checkbox" checked={!!s.bill[k]} onChange={(e) => patch('bill', { [k]: e.target.checked })} /> {l}</label>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function Report() {
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(todayStr());
  const [r, setR] = useState(null);
  useEffect(() => { getLoyaltyReport(from, to).then(setR).catch(() => toast('Could not load the loyalty report', 'error')); }, [from, to]);
  if (!r) return <div className="glass-panel p-4">Loading…</div>;
  const word = (r.pointName || 'Points').toLowerCase();
  const card = (label, value, sub) => (
    <div className="glass-panel" style={{ padding: '0.9rem 1rem', minWidth: 170, flex: 1 }}>
      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{label}</div>
      <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>{value}</div>
      {sub && <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{sub}</div>}
    </div>
  );
  const name = (x) => x.name || x.phone;
  return (
    <div>
      <div style={{ ...S.row, marginBottom: '1rem' }}>
        <span style={S.label}>From</span><input type="date" className="form-input" style={{ ...S.small, width: 160 }} value={from} onChange={(e) => setFrom(e.target.value)} />
        <span style={S.label}>to</span><input type="date" className="form-input" style={{ ...S.small, width: 160 }} value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
        {card(`${r.pointName} owed`, money(r.owedValue), `${r.owed} ${word} not used yet, ${r.customers} customers`)}
        {card('Given', r.given, 'in these dates')}
        {card('Used', r.used, `${money(pointsValue(r.used, { redeem: { pointValue: r.pointValue } }))}, in these dates`)}
        {card('Changed by hand', r.adjusted >= 0 ? `+${r.adjusted}` : r.adjusted)}
        {card('Expired', r.expired, 'all time')}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1rem' }}>
        <Panel title="By month">
          <div className="table-scroll"><table className="data-table" style={{ minWidth: 0 }}><thead><tr><th>Month</th><th>Given</th><th>Used</th><th>By hand</th></tr></thead>
            <tbody>{r.months.length ? r.months.map((m) => <tr key={m.month}><td>{m.month}</td><td>{m.given}</td><td>{m.used}</td><td>{m.adjusted}</td></tr>) : <tr><td colSpan={4} className="text-muted">Nothing in these dates</td></tr>}</tbody></table></div>
        </Panel>
        <Panel title="Top customers">
          <div className="table-scroll"><table className="data-table" style={{ minWidth: 0 }}><thead><tr><th>Customer</th><th>Earned</th><th>Balance</th></tr></thead>
            <tbody>{r.top.length ? r.top.map((x) => <tr key={x.phone}><td>{name(x)}</td><td>{x.points}</td><td>{x.balance}</td></tr>) : <tr><td colSpan={3} className="text-muted">Nothing in these dates</td></tr>}</tbody></table></div>
        </Panel>
        <Panel title="Redemptions">
          <div className="table-scroll"><table className="data-table" style={{ minWidth: 0 }}><thead><tr><th>Date</th><th>Customer</th><th>Bill</th><th>Points</th><th>Value</th><th>Approved</th></tr></thead>
            <tbody>{r.redemptions.length ? r.redemptions.map((x) => <tr key={x.billId || x.at}><td>{x.date}</td><td>{name(x)}</td><td>{x.invoiceNumber}</td><td>{x.points}</td><td>{money(x.value)}</td><td>{x.approvedBy === 'otp' ? 'WhatsApp OTP' : x.approvedBy === 'pin' ? 'PIN' : x.approvedBy === 'confirm' ? 'Confirmed' : x.approvedBy || '-'}</td></tr>) : <tr><td colSpan={6} className="text-muted">None in these dates</td></tr>}</tbody></table></div>
        </Panel>
        <Panel title="Changed by hand">
          <div className="table-scroll"><table className="data-table" style={{ minWidth: 0 }}><thead><tr><th>Date</th><th>Customer</th><th>Points</th><th>Reason</th><th>Approved</th></tr></thead>
            <tbody>{r.adjustments.length ? r.adjustments.map((x) => <tr key={x.id}><td>{x.date}</td><td>{name(x)}</td><td>{x.points > 0 ? `+${x.points}` : x.points}</td><td>{x.reason}{x.note ? `: ${x.note}` : ''}</td><td>{x.approvedBy === 'pin' ? 'PIN' : 'Confirmed'}</td></tr>) : <tr><td colSpan={5} className="text-muted">None in these dates</td></tr>}</tbody></table></div>
        </Panel>
      </div>
    </div>
  );
}

function VersionHistory({ onRestore }) {
  const [list, setList] = useState(null);
  useEffect(() => { getLoyaltyHistory().then(setList).catch(() => setList([])); }, []);
  if (!list) return <div className="glass-panel p-4">Loading…</div>;
  return (
    <Panel title="Earlier versions of the settings" doc="loyalty#history">
      <p style={S.hint}>Each save keeps the settings it replaced. Restore one, check it, then Save. Bills already saved keep their points.</p>
      <table className="data-table">
        <thead><tr><th>Replaced on</th><th>Points</th><th>Slab sets</th><th>Slabs</th><th>1 point</th><th /></tr></thead>
        <tbody>
          {list.length ? list.map((h) => (
            <tr key={h.id}>
              <td>{new Date(h.savedAt).toLocaleString('en-IN')}</td>
              <td>{h.enabled ? 'On' : 'Off'}</td><td>{h.sets}</td><td>{h.slabs}</td><td>{money(h.pointValue)}</td>
              <td><button className="btn btn-secondary" style={{ padding: '0.25rem 0.6rem', fontSize: '0.8rem' }} onClick={() => onRestore(h.settings)}><RotateCcw size={14} /> Restore</button></td>
            </tr>
          )) : <tr><td colSpan={6} className="text-muted">No earlier versions yet.</td></tr>}
        </tbody>
      </table>
    </Panel>
  );
}

export default function LoyaltyView() {
  const [tab, setTab] = useState('settings');
  const [data, setData] = useState(null);
  const [editorKey, setEditorKey] = useState(0);
  const [restored, setRestored] = useState(false);
  const load = () => getLoyaltySettings().then(setData).catch(() => toast('Could not load the loyalty settings', 'error'));
  useEffect(() => { load(); }, []);
  const ico = { size: 14, style: { verticalAlign: -2 } };
  const tabs = [['settings', 'Settings', <Settings2 key="i" {...ico} />], ['whatsapp', 'WhatsApp', <MessageCircle key="i" {...ico} />], ['report', 'Report', <BarChart3 key="i" {...ico} />], ['history', 'Earlier versions', <History key="i" {...ico} />]];
  return (
    <div className="dashboard-container">
      <div className="page-header">
        <div>
          <h1 className="page-title"><Award size={22} style={{ verticalAlign: -3 }} /> Loyalty points <HelpButton title="Loyalty points" doc="loyalty" size={16} /></h1>
          <p className="page-subtitle">
            {data?.settings?.enabled
              ? <><CheckCircle2 size={14} style={{ verticalAlign: -2, color: '#16a34a' }} /> On: bills with a phone number get points. Redeem from Clients.</>
              : 'Off: set the slabs, then tick "Give points on bills" and Save.'}
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 6, marginBottom: '1rem', flexWrap: 'wrap' }}>
        {tabs.map(([id, label, icon]) => (
          <button key={id} type="button" className={`type-chip ${tab === id ? 'type-chip-active' : ''}`} onClick={() => setTab(id)}>{icon} {label}</button>
        ))}
      </div>
      {!data ? <div className="glass-panel p-4">Loading…</div> : (
        <>
          {tab === 'settings' && <SettingsEditor key={editorKey} initial={data.settings} pinSet={data.pinSet} startDirty={restored} onSaved={(settings) => { setRestored(false); setData((d) => ({ ...d, settings })); }} />}
          {tab === 'whatsapp' && <WhatsappSettings status={data.whatsapp} onChanged={(whatsapp) => setData((d) => ({ ...d, whatsapp }))} />}
          {tab === 'report' && <Report />}
          {tab === 'history' && <VersionHistory onRestore={(settings) => {
            setData((d) => ({ ...d, settings: { ...settings, enabled: d.settings.enabled, startDate: d.settings.startDate } }));
            setRestored(true);
            setEditorKey((k) => k + 1);
            setTab('settings');
            toast('Earlier settings loaded. Check them, then click Save.', 'info');
          }} />}
        </>
      )}
    </div>
  );
}
