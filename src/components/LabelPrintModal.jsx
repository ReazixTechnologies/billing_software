// Barcode labels: pick products and how many of each, choose the sticker
// size, see the labels, then print or save the PDF. Products with no barcode
// can be given one here first (a shop's own EAN-13, see nextStoreBarcodes).
import { useEffect, useMemo, useState } from 'react';
import { X, Printer, Download, Search, WandSparkles, Loader, Tag } from 'lucide-react';
import { saveProduct, getProfile } from '../store';
import { getCountryConfig, isServiceProduct, trackedStock } from '../utils';
import { nextStoreBarcodes, productBarcodes } from '../utils/products';
import { LABEL_LAYOUTS, buildLabelsPdf, getLabelSettings, labelQueue, labelSvg, layoutFor, saveLabelSettings, encodeBars } from '../utils/labels';
import { listPrinters, printPdfDirect } from '../utils/directPrint';
import { toast } from './Toast';
import { confirmAction } from './ConfirmModal';
import HelpButton from './HelpButton';

const hasCode = (p) => productBarcodes(p).length > 0;

export default function LabelPrintModal({ products, initial = {}, onClose, onProductsChanged }) {
  const [settings, setSettingsState] = useState(getLabelSettings);
  const setSettings = (patch) => setSettingsState((s) => { const n = { ...s, ...patch }; saveLabelSettings(n); return n; });
  // id -> number of labels. Only products in here are printed.
  const [picks, setPicks] = useState(() => ({ ...initial }));
  const [search, setSearch] = useState('');
  const [shop, setShop] = useState({ name: '', currency: 'INR' });
  const [printers, setPrinters] = useState(null); // null = not known (list failed)
  const [busy, setBusy] = useState(false);
  // Pictures of the first few labels (SVG), drawn as they will print.
  const [preview, setPreview] = useState([]);

  useEffect(() => {
    getProfile().then((p) => setShop({ name: p?.businessName || '', currency: getCountryConfig(p?.country || 'India').currency || 'INR' })).catch(() => {});
    listPrinters().then((r) => setPrinters(r?.ok ? r.printers || [] : null)).catch(() => setPrinters(null));
  }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const goods = useMemo(() => (products || []).filter((p) => !isServiceProduct(p)), [products]);
  const byId = useMemo(() => new Map(goods.map((p) => [p.id, p])), [goods]);
  const q = search.trim().toLowerCase();
  const shown = q
    ? goods.filter((p) => (p.name || '').toLowerCase().includes(q) || productBarcodes(p).some((b) => b.toLowerCase().includes(q)))
    : goods;
  const chosen = Object.entries(picks).filter(([id, n]) => byId.has(id) && Number(n) > 0).map(([id, n]) => ({ product: byId.get(id), qty: n }));
  const total = labelQueue(chosen).length;
  const missingAll = goods.filter((p) => !hasCode(p));
  const layout = layoutFor(settings);

  const toggle = (p) => setPicks((cur) => {
    const n = { ...cur };
    if (p.id in n) delete n[p.id]; else n[p.id] = 1;
    return n;
  });
  const setQty = (id, v) => setPicks((cur) => ({ ...cur, [id]: v.replace(/[^\d]/g, '').slice(0, 4) }));
  const allShownPicked = shown.length > 0 && shown.every((p) => p.id in picks);
  const toggleAllShown = () => setPicks((cur) => {
    const n = { ...cur };
    for (const p of shown) { if (allShownPicked) delete n[p.id]; else if (!(p.id in n)) n[p.id] = 1; }
    return n;
  });
  const qtyFromStock = () => setPicks((cur) => {
    const n = { ...cur };
    for (const id of Object.keys(n)) {
      const s = trackedStock(byId.get(id));
      if (s !== null && s > 0) n[id] = String(Math.ceil(s));
    }
    return n;
  });

  // Give each of `list` a new shop barcode and save it. Returns the saved
  // products (id -> product) or null when it failed.
  const giveBarcodes = async (list) => {
    const codes = nextStoreBarcodes(products, list.length);
    const done = new Map();
    for (let i = 0; i < list.length; i++) {
      const updated = { ...list[i], barcode: codes[i] };
      try { await saveProduct(updated); done.set(updated.id, updated); }
      catch { toast(`Could not save ${list[i].name}. ${done.size} product${done.size === 1 ? '' : 's'} got barcodes.`, 'error'); onProductsChanged?.(); return null; }
    }
    onProductsChanged?.();
    return done;
  };
  const giveAllMissing = async () => {
    if (!missingAll.length) return;
    const ok = await confirmAction({
      title: `Give barcodes to ${missingAll.length} product${missingAll.length === 1 ? '' : 's'}?`,
      message: 'Each product with no barcode gets its own new code (starting 200, the range kept for codes a shop makes itself), and is saved. Products that already have a barcode are not changed.',
      confirmLabel: 'Give barcodes',
    });
    if (!ok) return;
    setBusy(true);
    const done = await giveBarcodes(missingAll);
    setBusy(false);
    if (done) toast(`${done.size} product${done.size === 1 ? '' : 's'} got a barcode`, 'success');
  };

  // The labels as they will print, with any just-given barcodes filled in.
  const makePdf = async (overrides = new Map()) => {
    const { jsPDF } = await import('jspdf');
    const queue = labelQueue(chosen.map((c) => ({ ...c, product: overrides.get(c.product.id) || c.product })));
    return buildLabelsPdf(jsPDF, queue, settings, shop);
  };

  // Live preview of the first labels, redrawn a moment after the last change.
  const PREVIEW_MAX = 8;
  const previewKey = JSON.stringify([chosen.map((c) => [c.product.id, c.product.barcode, c.product.name, c.product.sellingPrice, c.qty]), settings, shop]);
  useEffect(() => {
    if (!total) return undefined;
    let stale = false;
    const t = setTimeout(async () => {
      try {
        const { jsPDF } = await import('jspdf');
        const first = labelQueue(chosen).slice(0, PREVIEW_MAX);
        const svgs = first.map((p) => labelSvg(jsPDF, p, settings, shop));
        if (!stale) setPreview(svgs);
      } catch (err) { console.error('Label preview failed:', err); }
    }, 250);
    return () => { stale = true; clearTimeout(t); };
    // chosen, settings and shop are covered by previewKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey, total]);

  // Before printing: chosen products with no barcode can get one, or print
  // saying "No barcode".
  const ready = async () => {
    const missing = chosen.map((c) => c.product).filter((p) => !hasCode(p));
    if (!missing.length) return new Map();
    const ok = await confirmAction({
      title: `${missing.length} of these product${missing.length === 1 ? ' has' : 's have'} no barcode`,
      message: `Give ${missing.length === 1 ? 'it' : 'them'} new barcodes and save before printing? (${missing.slice(0, 3).map((p) => p.name).join(', ')}${missing.length > 3 ? '...' : ''})`,
      confirmLabel: 'Give barcodes and print',
    });
    if (!ok) return null;
    return giveBarcodes(missing);
  };

  const unprintable = chosen.filter((c) => hasCode(c.product) && !encodeBars(c.product.barcode)).map((c) => c.product.name);

  const doPrint = async () => {
    if (!total || busy) return;
    setBusy(true);
    try {
      const overrides = await ready();
      if (!overrides) return;
      const pdf = await makePdf(overrides);
      if (settings.printer) {
        await printPdfDirect(pdf.output('blob'), settings.printer, 1);
        toast(`${total} label${total === 1 ? '' : 's'} sent to ${settings.printer}`, 'success');
      } else {
        pdf.autoPrint();
        if (!window.open(pdf.output('bloburl'), '_blank')) pdf.save('Barcode-labels.pdf');
      }
    } catch (err) {
      toast(err?.message || 'Could not print the labels', 'error');
    } finally { setBusy(false); }
  };
  const doDownload = async () => {
    if (!total || busy) return;
    setBusy(true);
    try {
      const overrides = await ready();
      if (!overrides) return;
      (await makePdf(overrides)).save('Barcode-labels.pdf');
    } catch (err) {
      console.error('Label PDF failed:', err);
      toast('Could not make the PDF', 'error');
    } finally { setBusy(false); }
  };

  const label = { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: 4 };
  const check = { display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem', cursor: 'pointer' };

  return (
    <div className="modal-overlay" onClick={() => !busy && onClose()}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Print barcode labels"
        style={{ maxWidth: 1100, width: '95%', padding: '1.25rem 1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
          <h3 className="section-title" style={{ margin: 0 }}>
            <Tag size={18} style={{ verticalAlign: '-3px' }} /> Print barcode labels <HelpButton title="Barcode labels" doc="products#labels" size={16} />
          </h3>
          <button className="icon-btn" onClick={onClose} disabled={busy} title="Close" aria-label="Close"><X size={18} /></button>
        </div>

        {missingAll.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', padding: '0.6rem 0.8rem', borderRadius: 8, background: 'var(--bg-secondary, #f1f5f9)', marginBottom: '0.75rem', fontSize: '0.85rem' }}>
            <span><b>{missingAll.length}</b> product{missingAll.length === 1 ? ' has' : 's have'} no barcode.</span>
            <button className="btn btn-secondary" style={{ padding: '0.3rem 0.7rem', fontSize: '0.8rem' }} onClick={giveAllMissing} disabled={busy}>
              <WandSparkles size={14} /> Give them barcodes
            </button>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 1fr) minmax(300px, 1.1fr)', gap: '1.25rem' }}>
          {/* Products and how many labels of each */}
          <div style={{ minWidth: 0 }}>
            <div className="search-box" style={{ marginBottom: '0.5rem' }}>
              <Search size={16} className="search-icon" />
              <input type="text" className="search-input" placeholder="Search by name or barcode..." value={search}
                onChange={(e) => setSearch(e.target.value)} aria-label="Search products" />
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', fontSize: '0.8rem', marginBottom: '0.4rem', flexWrap: 'wrap' }}>
              <label style={check}><input type="checkbox" checked={allShownPicked} onChange={toggleAllShown} disabled={!shown.length} /> All{q ? ' shown' : ''}</label>
              <button type="button" className="btn btn-secondary" style={{ padding: '0.2rem 0.6rem', fontSize: '0.75rem' }} onClick={qtyFromStock} disabled={!chosen.length}
                title="For each chosen product, as many labels as it has in stock">Labels = stock</button>
              <span style={{ marginLeft: 'auto', color: 'var(--text-muted)' }}>{total} label{total === 1 ? '' : 's'}</span>
            </div>
            <div style={{ maxHeight: '50vh', overflowY: 'auto', border: '1px solid var(--border-color, #e2e8f0)', borderRadius: 8 }}>
              {shown.length === 0 ? (
                <p style={{ padding: '1rem', color: 'var(--text-muted)', margin: 0 }}>{goods.length ? 'No products match.' : 'No products yet. Add products first.'}</p>
              ) : shown.map((p) => {
                const on = p.id in picks;
                return (
                  <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0.4rem 0.6rem', borderBottom: '1px solid var(--border-color, #eef2f7)' }}>
                    <input type="checkbox" checked={on} onChange={() => toggle(p)} aria-label={`Print labels for ${p.name}`} />
                    <div style={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => toggle(p)}>
                      <div style={{ fontSize: '0.85rem', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</div>
                      <div style={{ fontSize: '0.72rem', color: hasCode(p) ? 'var(--text-muted)' : '#d97706' }}>
                        {hasCode(p) ? p.barcode || productBarcodes(p)[0] : 'No barcode'}
                        {trackedStock(p) !== null ? ` · Stock ${p.stock}` : ''}
                      </div>
                    </div>
                    {on && (
                      <input type="text" inputMode="numeric" className="form-input" value={picks[p.id]} onChange={(e) => setQty(p.id, e.target.value)}
                        style={{ width: 60, padding: '0.25rem 0.4rem', textAlign: 'right' }} aria-label={`Number of labels for ${p.name}`} title="Number of labels" />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sticker size, what goes on it, preview */}
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <div>
              <span style={label}>Label size</span>
              <select className="form-input" value={settings.layout} onChange={(e) => setSettings({ layout: e.target.value })} aria-label="Label size">
                {LABEL_LAYOUTS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>
            {layout.custom && (
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.85rem' }}>
                <input type="number" className="form-input" style={{ width: 80 }} value={settings.customW} min="20" max="120" onChange={(e) => setSettings({ customW: e.target.value })} aria-label="Label width in mm" />
                × <input type="number" className="form-input" style={{ width: 80 }} value={settings.customH} min="12" max="100" onChange={(e) => setSettings({ customH: e.target.value })} aria-label="Label height in mm" /> mm
              </div>
            )}
            {layout.kind === 'sheet' && (
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.85rem' }}>
                <span>Skip the first</span>
                <input type="number" className="form-input" style={{ width: 70 }} min="0" max={layout.cols * layout.rows - 1} value={settings.skip}
                  onChange={(e) => setSettings({ skip: e.target.value })} aria-label="Labels already used on the sheet" />
                <span>labels (already used on this sheet)</span>
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem 1rem' }}>
              <label style={check}><input type="checkbox" checked={settings.showShop} onChange={(e) => setSettings({ showShop: e.target.checked })} /> Shop name</label>
              <label style={check}><input type="checkbox" checked={settings.showName} onChange={(e) => setSettings({ showName: e.target.checked })} /> Product name</label>
              <label style={check}><input type="checkbox" checked={settings.showCode} onChange={(e) => setSettings({ showCode: e.target.checked })} /> Code under the bars</label>
              <label style={check}><input type="checkbox" checked={settings.showPrice} onChange={(e) => setSettings({ showPrice: e.target.checked })} /> Price</label>
              {settings.showPrice && (
                <select className="form-input" style={{ width: 'auto', padding: '0.2rem 0.4rem' }} value={settings.priceWord} onChange={(e) => setSettings({ priceWord: e.target.value })} aria-label="Word before the price">
                  <option value="MRP">MRP Rs. 120.00</option>
                  <option value="Price">Price Rs. 120.00</option>
                  <option value="">Rs. 120.00</option>
                </select>
              )}
            </div>
            {printers !== null && (
              <div>
                <span style={label}>Printer</span>
                <select className="form-input" value={settings.printer} onChange={(e) => setSettings({ printer: e.target.value })} aria-label="Printer">
                  <option value="">Choose in the print window</option>
                  {settings.printer && !printers.some((p) => p.name === settings.printer) && <option value={settings.printer}>{settings.printer} (not found)</option>}
                  {printers.map((p) => <option key={p.name} value={p.name}>{p.name}{p.isDefault ? ' (default)' : ''} - print straight away</option>)}
                </select>
              </div>
            )}
            <div style={{ flex: 1, minHeight: 220, border: '1px solid var(--border-color, #e2e8f0)', borderRadius: 8, overflow: 'hidden', background: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {total > 0 && preview.length ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center', alignContent: 'flex-start', padding: 12, width: '100%', maxHeight: '42vh', overflowY: 'auto' }}>
                  {preview.map((svg, i) => (
                    <img key={i} alt={`Label ${i + 1}`} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
                      style={{ width: layout.labelW * 4, maxWidth: '100%', boxShadow: '0 1px 4px rgba(0,0,0,0.18)', borderRadius: 3, background: '#fff' }} />
                  ))}
                  {total > preview.length && <p style={{ width: '100%', textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-muted)', margin: 0 }}>and {total - preview.length} more</p>}
                </div>
              ) : (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', padding: '1rem', textAlign: 'center' }}>Tick the products to print. The labels show here.</p>
              )}
            </div>
            {unprintable.length > 0 && (
              <p style={{ fontSize: '0.78rem', color: '#d97706', margin: 0 }}>
                {unprintable.slice(0, 3).join(', ')}{unprintable.length > 3 ? '...' : ''}: the barcode has letters no barcode can carry, so the label says so. Change it, or clear it and give a new one.
              </p>
            )}
          </div>
        </div>

        <div className="flex gap-2 justify-end mt-4" style={{ flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Close</button>
          <button className="btn btn-secondary" onClick={doDownload} disabled={!total || busy}><Download size={16} /> Save PDF</button>
          <button className="btn btn-primary" onClick={doPrint} disabled={!total || busy}>
            {busy ? <Loader size={16} className="spin" /> : <Printer size={16} />} Print {total ? `${total} label${total === 1 ? '' : 's'}` : 'labels'}
          </button>
        </div>
      </div>
    </div>
  );
}
