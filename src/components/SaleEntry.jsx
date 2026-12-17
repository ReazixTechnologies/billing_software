// Sale Entry: the invoice screen laid out the way MARG users bill, asked for
// by shops moving here from MARG. One keyboard-first screen: bill number and
// date, the party, a grid of item lines (the line being typed is highlighted),
// and under it the item's details and the bill's totals.
//
// It shows and edits the SAME invoice state as the standard screen
// (InvoiceGenerator passes it in), so numbering, stock, GST, payment, terms,
// saving and printing are unchanged. Only the way the bill is typed differs.
//
// Keys: Enter moves Date -> Client Name -> Mobile -> GSTIN -> the first line, then
// Product -> Qty -> Rate -> Disc% -> next line (1.0.11). In Product,
// a barcode or item code adds that product at once; a name shows matches
// (arrows to choose, Enter to pick). Enter on an empty Product line goes to
// Save, which asks Paid / Unpaid and how the customer paid. F2 goes to the
// client name, F8 to the discount on the whole bill, F9 opens the calculator. Ctrl+Delete removes the line.
// Up/Down move between lines.
import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { X, UserPlus, Calculator } from 'lucide-react';
import { SeCalc } from './SaleEntryParts';
import { calculateLineItemTax } from '../utils';
import { cleanBarcode, findByBarcode, isBlankLine, productBarcodes } from '../utils/products';

const FLOW = ['product', 'qty', 'rate', 'disc'];
const MIN_ROWS = 10;
const money = (n) => (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const numText = (v) => (v === 0 || v === '0' ? '0' : String(v ?? ''));
const showDate = (iso) => (iso ? String(iso).split('-').reverse().join('-') : '');

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const day = now.toLocaleDateString('en-IN', { weekday: 'short' });
  return <span className="se-clock">{showDate(now.toISOString().slice(0, 10))} | {day} | <b>{now.toLocaleTimeString('en-IN', { hour12: false })}</b></span>;
}

export default function SaleEntry({
  title = 'SALE ENTRY', billNo, date, onDateChange, readOnly,
  client, onClientChange, clientMatches = [], onPickClient, onNewClient,
  items, products = [], taxInclusive, showGST,
  onItemChange, onPickProduct, onScan, onRemoveItem, onDoneItems,
  totals, onSave, onSavePrint, saving, shop, onMore, moreOpen,
  attendedBy = '', onAttendedByChange, staffNames = [], startAtDate = false,
  billDiscount = '', billDiscountType = 'fixed', onBillDiscountChange, currencySymbol = '₹', loyaltyNote = null,
}) {
  const rootRef = useRef(null);
  const wrapRef = useRef(null);
  // On a desktop the screen fits the window, as MARG does: the grid takes
  // the room left and the totals and Save stay in sight at 100% zoom. On a
  // phone or a very short window it flows with the page instead.
  const [fitH, setFitH] = useState(null);
  const [fitRows, setFitRows] = useState(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = rootRef.current;
      if (!el) return;
      if (window.innerWidth < 900 || window.innerHeight < 560) { setFitH(null); setFitRows(null); return; }
      // The box that scrolls (the invoice's editor pane, or the page) ends
      // where the room ends; the screen fills it from its own top.
      const sc = el.closest('.editor-pane') || el.closest('.main-content');
      const bottom = sc ? sc.getBoundingClientRect().bottom : window.innerHeight;
      const top = el.getBoundingClientRect().top + (sc ? sc.scrollTop : 0);
      setFitH(Math.max(420, Math.floor(bottom - top - 10)));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!fitH || !wrap || typeof ResizeObserver === 'undefined') return undefined;
    const count = () => {
      const head = wrap.querySelector('thead')?.offsetHeight || 0;
      const row = wrap.querySelector('tbody tr')?.offsetHeight || 35;
      setFitRows(Math.max(1, Math.floor((wrap.clientHeight - head) / row)));
    };
    count();
    const ro = new ResizeObserver(count);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [fitH]);
  const saveRef = useRef(null);
  const dateRef = useRef(null);
  const billDiscRef = useRef(null);
  const partyRef = useRef(null);
  const mobileRef = useRef(null);
  const gstinRef = useRef(null);
  const [calcOpen, setCalcOpen] = useState(false);
  const [discText, setDiscText] = useState(null); // while typing, so "12." stays
  // F9 opens / closes the calculator, from anywhere on this screen.
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === 'F9') { e.preventDefault(); setCalcOpen((v) => !v); }
      // F8 - the discount on the whole bill.
      if (e.key === 'F8' && !document.querySelector('.modal-overlay')) { e.preventDefault(); billDiscRef.current?.focus(); billDiscRef.current?.select(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // A new bill starts at its date: Enter goes to the client name, then on.
  // Left alone if a window is open or something is being typed already.
  useEffect(() => {
    if (!startAtDate) return undefined;
    const t = setTimeout(() => {
      if (document.querySelector('.modal-overlay') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
      dateRef.current?.focus({ preventScroll: true });
    }, 50);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [activeId, setActiveId] = useState(null);
  const [pick, setPick] = useState({ rowId: null, idx: 0 });
  const [partyList, setPartyList] = useState({ open: false, idx: -1 });
  const pendingFocus = useRef(null);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const filled = items.filter((i) => !isBlankLine(i) && !i.isCharge);

  const cell = (rowId, col) => rootRef.current?.querySelector(`[data-se-row="${CSS.escape(String(rowId))}"][data-se-col="${col}"]`);
  const focusCell = (rowId, col) => requestAnimationFrame(() => { const el = cell(rowId, col); if (el) { el.focus(); el.select?.(); } });

  // Put the cursor where the last action wants it once the items have updated
  // (a picked product can merge into an existing line, so look it up).
  useEffect(() => {
    const want = pendingFocus.current;
    if (!want) return;
    pendingFocus.current = null;
    let rowId = want.rowId;
    if (want.productId) rowId = items.find((i) => i.productId === want.productId && !i.isCharge)?.id;
    if (want.ready) rowId = items.find(isBlankLine)?.id;
    if (rowId) focusCell(rowId, want.col || 'product');
  });


  const lines = items; // delivery charges too, so they can be changed here
  const rowIndex = (id) => lines.findIndex((i) => i.id === id);

  const matchesFor = (row) => {
    if (pick.rowId !== row.id) return [];
    const q = String(row.name || '').trim().toLowerCase();
    if (!q || row.productId) return [];
    const hits = products.filter((p) => String(p.name || '').toLowerCase().includes(q)
      || productBarcodes(p).some((b) => b.toLowerCase().startsWith(q)));
    hits.sort((a, b) => (String(b.name).toLowerCase().startsWith(q) - String(a.name).toLowerCase().startsWith(q)));
    return hits.slice(0, 8);
  };

  const choose = (row, product) => {
    setPick({ rowId: null, idx: 0 });
    pendingFocus.current = { productId: product.id, col: 'qty' };
    onPickProduct(row.id, product);
  };

  const nextCol = (row, col) => {
    const at = FLOW.indexOf(col);
    if (at >= 0 && at < FLOW.length - 1) { focusCell(row.id, FLOW[at + 1]); return; }
    const next = lines[rowIndex(row.id) + 1] || items.find(isBlankLine);
    if (next && next.id !== row.id) focusCell(next.id, 'product');
    else saveRef.current?.focus();
  };

  const onCellKey = (e, row, col) => {
    setActiveId(row.id);
    if (e.key === 'Delete' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (!isBlankLine(row)) { const next = lines[rowIndex(row.id) + 1]; onRemoveItem(row.id); if (next) focusCell(next.id, col); }
      return;
    }
    const list = col === 'product' ? matchesFor(row) : [];
    if (list.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setPick((p) => ({ rowId: row.id, idx: (p.idx + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length }));
      return;
    }
    if (e.key === 'Escape' && list.length) { e.preventDefault(); setPick({ rowId: null, idx: 0 }); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const to = lines[rowIndex(row.id) + (e.key === 'ArrowDown' ? 1 : -1)];
      if (to) { e.preventDefault(); focusCell(to.id, col); }
      return;
    }
    if (e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Done with the items: on to Payment (as on the standard screen).
      if (onDoneItems?.()) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent?.isComposing) return;
    e.preventDefault();
    e.stopPropagation();
    if (col !== 'product') { nextCol(row, col); return; }
    const typed = cleanBarcode(row.name);
    if (!typed) { if (filled.length) saveRef.current?.focus(); return; } // empty line: done, go to Save
    if (row.productId) { nextCol(row, col); return; }
    // A barcode or item code adds the product straight away and leaves the
    // cursor on the next line, so a scanner can scan item after item (it ends
    // each code with Enter). Checked before the name matches: a code is exact.
    if (findByBarcode(products, typed)) {
      setPick({ rowId: null, idx: 0 });
      pendingFocus.current = { ready: true };
      onScan(typed, row.id);
      return;
    }
    if (list.length && pick.rowId === row.id) { choose(row, list[Math.min(pick.idx, list.length - 1)]); return; }
    const exact = products.find((p) => String(p.name || '').trim().toLowerCase() === typed.toLowerCase());
    if (exact) { choose(row, exact); return; }
    nextCol(row, col); // an item not in Products: typed by hand
  };

  const active = items.find((i) => i.id === activeId) || filled[filled.length - 1];
  const activeProduct = active?.productId ? productById.get(active.productId) : null;
  const rates = [...new Set(filled.map((i) => Number(i.taxPercent) || 0).filter((r) => r > 0))];
  const oneRate = rates.length === 1 ? rates[0] : null;
  const qtyTotal = filled.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
  const discount = Number(totals?.totalDiscount) || 0; // on the items; the whole bill's is under Bill Value
  const billDiscountAmount = Number(totals?.invoiceDiscountAmount) || 0;
  // The bill in figures, MARG style: goods at their rates, less discount, the
  // taxable value, the GST (split by rate when there is more than one).
  const inclusive = !!(taxInclusive && showGST);
  const goodsValue = filled.reduce((sum, i) => sum + (Number(i.quantity) || 0) * (Number(i.rate) || 0), 0);
  const gstTotal = (Number(totals?.cgst) || 0) + (Number(totals?.sgst) || 0) + (Number(totals?.utgst) || 0) + (Number(totals?.igst) || 0);
  const byRate = (() => {
    if (!showGST) return [];
    const m = new Map();
    for (const i of filled) {
      const r = Number(i.taxPercent) || 0;
      if (!r) continue;
      const t = calculateLineItemTax(i, inclusive);
      m.set(r, (m.get(r) || 0) + (Number(t.taxAmount) || 0));
    }
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  })();
  const pad = Math.max(0, (fitRows ?? MIN_ROWS) - lines.length);

  const partyHits = partyList.open && String(client?.name || '').trim() ? clientMatches.slice(0, 8) : [];
  const onPartyKey = (e) => {
    if (partyHits.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setPartyList((p) => ({ open: true, idx: (p.idx + (e.key === 'ArrowDown' ? 1 : partyHits.length - 1) + partyHits.length) % partyHits.length }));
      return;
    }
    if (e.key === 'Escape') { setPartyList({ open: false, idx: -1 }); return; }
    if (e.key !== 'Enter' || e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    const hit = partyHits[partyList.idx] || (partyHits.length === 1 ? partyHits[0] : null);
    if (hit) onPickClient(hit);
    setPartyList({ open: false, idx: -1 });
    mobileRef.current?.focus();
    mobileRef.current?.select?.();
  };
  // Mobile -> GSTIN -> the first line, one Enter each.
  const toFirstLine = () => {
    const first = lines.find((i) => !isBlankLine(i)) || items.find(isBlankLine);
    if (first) focusCell(first.id, 'product');
  };
  const plainEnter = (e) => e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && !e.nativeEvent?.isComposing;
  const onDateKey = (e) => {
    if (!plainEnter(e)) return;
    e.preventDefault();
    e.stopPropagation();
    focusParty();
  };
  const onMobileKey = (e) => {
    if (!plainEnter(e)) return;
    e.preventDefault();
    e.stopPropagation();
    gstinRef.current?.focus();
    gstinRef.current?.select?.();
  };
  const onToLinesKey = (e) => {
    if (!plainEnter(e)) return;
    e.preventDefault();
    e.stopPropagation();
    toFirstLine();
  };

  // F2 (the "new" key) goes to the party, as in MARG.
  const focusParty = () => { partyRef.current?.focus(); partyRef.current?.select?.(); };

  const lineAmount = (row) => {
    const t = calculateLineItemTax(row, !!(taxInclusive && showGST));
    return showGST ? t.total : t.afterDiscount;
  };

  return (
    <div className={`se-root${fitH ? ' se-fit' : ''}`} ref={rootRef} data-enter-native="" data-sale-entry=""
      style={fitH ? { height: fitH } : undefined}>
      <div className="se-titlebar">
        <span className="se-title">
          <span>{title}</span>
          {shop?.businessName && (
            <span className="se-shop" data-se-shop="">
              <b>{shop.businessName}</b>
              {[shop.address, shop.city].filter(Boolean).join(', ') ? <span>{[shop.address, shop.city].filter(Boolean).join(', ')}</span> : null}
            </span>
          )}
        </span>
        <Clock />
      </div>

      <div className="se-head">
        <div className="se-field"><span className="se-label">Bill No.</span><span className="se-colon">:</span><span className="se-value se-big">{billNo || '-'}</span></div>
        <div className="se-field se-right">
          <span className="se-label">Date</span><span className="se-colon">:</span>
          <input ref={dateRef} type="date" className="se-input se-big" value={date || ''} onKeyDown={onDateKey} onChange={(e) => onDateChange(e.target.value)} disabled={readOnly} aria-label="Bill date" />
        </div>
        <div className="se-field se-party">
          <button type="button" className="se-label se-linkish" data-shortcut="new" onClick={focusParty} title="Client name (F2)">Client Name <span className="se-fkey">F2</span></button>
          <span className="se-colon">:</span>
          <div className="se-party-box">
            <input ref={partyRef} type="text" className="se-input" value={client?.name || ''} disabled={readOnly} autoComplete="off"
              placeholder="Cash sale, or client name" aria-label="Party name"
              onChange={(e) => { onClientChange({ name: e.target.value }); setPartyList({ open: true, idx: -1 }); }}
              onFocus={() => setPartyList((p) => ({ ...p, open: true }))}
              onBlur={() => setTimeout(() => setPartyList({ open: false, idx: -1 }), 150)}
              onKeyDown={onPartyKey} />
            {partyHits.length > 0 && (
              <div className="se-list" role="listbox" aria-label="Saved parties">
                {partyHits.map((c, i) => (
                  <button type="button" key={c.id || c.name} role="option" aria-selected={i === partyList.idx}
                    className={`se-list-item ${i === partyList.idx ? 'se-on' : ''}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => { onPickClient(c); setPartyList({ open: false, idx: -1 }); }}>
                    <b>{c.name}</b><span>{[c.phone, c.gstin, c.city || c.state].filter(Boolean).join(' · ')}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {!readOnly && <button type="button" className="se-mini" onClick={onNewClient} title="Save a new party"><UserPlus size={14} /></button>}
        </div>
        <div className="se-field"><span className="se-label">Mobile</span><span className="se-colon">:</span>
          <input ref={mobileRef} type="tel" className="se-input" value={client?.phone || ''} disabled={readOnly} aria-label="Party mobile" onKeyDown={onMobileKey} onChange={(e) => onClientChange({ phone: e.target.value })} /></div>
        {loyaltyNote && <div className="se-field se-loyalty" style={{ gridColumn: '1 / -1' }}>{loyaltyNote}</div>}
        <div className="se-field"><span className="se-label">GSTIN</span><span className="se-colon">:</span>
          <input ref={gstinRef} type="text" className="se-input" value={client?.gstin || ''} disabled={readOnly} aria-label="Party GSTIN" maxLength={15} onKeyDown={onToLinesKey} onChange={(e) => onClientChange({ gstin: e.target.value.toUpperCase() })} /></div>
        <div className="se-field"><span className="se-label">Attended by</span><span className="se-colon">:</span>
          <input type="text" className="se-input" value={attendedBy || ''} disabled={readOnly || !onAttendedByChange} aria-label="Attended by"
            list={staffNames.length ? 'se-staff-list' : undefined} autoComplete="off" placeholder={staffNames.length ? 'Staff name' : ''}
            onKeyDown={onToLinesKey} onChange={(e) => onAttendedByChange?.(e.target.value)} />
          {staffNames.length > 0 && <datalist id="se-staff-list">{staffNames.map((n) => <option key={n} value={n} />)}</datalist>}
        </div>
      </div>

      <div className="se-grid-wrap" ref={wrapRef}>
        <table className="se-grid">
          <thead>
            <tr>
              <th className="se-c-product">PRODUCT</th>
              <th className="se-c-code">CODE</th>
              <th className="se-num">QTY</th>
              <th className="se-c-unit">UNIT</th>
              <th className="se-num">RATE</th>
              <th className="se-num">DISC%</th>
              <th className="se-num">GST%</th>
              <th className="se-num se-c-amount">AMOUNT</th>
              <th className="se-c-x" aria-label="Remove" />
            </tr>
          </thead>
          <tbody>
            {lines.map((row) => {
              const list = matchesFor(row);
              const product = row.productId ? productById.get(row.productId) : null;
              const blank = isBlankLine(row);
              const on = row.id === activeId;
              const pct = row.discountType === 'percent';
              const inp = (col, props) => (
                <input data-se-row={row.id} data-se-col={col} className="se-cell" disabled={readOnly} autoComplete="off"
                  onFocus={(e) => { setActiveId(row.id); e.target.select?.(); }} onKeyDown={(e) => onCellKey(e, row, col)} {...props} />
              );
              return (
                <tr key={row.id} className={`${on ? 'se-row-on' : ''}`} data-se-line={row.id}>
                  <td className="se-c-product">
                    {inp('product', {
                      type: 'text', value: row.name || '', 'aria-label': 'Product',
                      placeholder: blank && !readOnly ? (filled.length ? 'Next item: name, code or scan' : 'Item name, code or scan') : '',
                      onChange: (e) => { onItemChange(row.id, 'name', e.target.value); if (row.productId) onItemChange(row.id, 'productId', undefined); setPick({ rowId: row.id, idx: 0 }); },
                      onBlur: () => setTimeout(() => setPick((p) => (p.rowId === row.id ? { rowId: null, idx: 0 } : p)), 150),
                    })}
                    {list.length > 0 && (
                      <div className="se-list" role="listbox" aria-label="Matching products">
                        {list.map((p, i) => (
                          <button type="button" key={p.id} role="option" aria-selected={i === pick.idx}
                            className={`se-list-item ${i === pick.idx ? 'se-on' : ''}`}
                            onMouseDown={(e) => e.preventDefault()} onClick={() => choose(row, p)}>
                            <b>{p.name}</b>
                            <span>{[productBarcodes(p)[0], `Stock ${p.stock ?? '-'}`, money(p.sellingPrice ?? p.rate)].filter(Boolean).join(' · ')}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="se-c-code se-dim">{product ? productBarcodes(product)[0] || '' : ''}</td>
                  <td className="se-num">{!blank && inp('qty', { type: 'text', inputMode: 'decimal', value: numText(row.quantity), 'aria-label': 'Quantity', onChange: (e) => onItemChange(row.id, 'quantity', e.target.value) })}</td>
                  <td className="se-c-unit">{!blank && inp('unit', { type: 'text', value: row.unit || '', 'aria-label': 'Unit', onChange: (e) => onItemChange(row.id, 'unit', e.target.value) })}</td>
                  <td className="se-num">{!blank && inp('rate', { type: 'text', inputMode: 'decimal', value: numText(row.rate), 'aria-label': 'Rate', onChange: (e) => onItemChange(row.id, 'rate', e.target.value) })}</td>
                  <td className="se-num">{!blank && inp('disc', {
                    type: 'text', inputMode: 'decimal', 'aria-label': 'Discount %',
                    value: pct || !Number(row.discount) ? numText(row.discount || '') : `₹${row.discount}`,
                    title: pct || !Number(row.discount) ? 'Discount %' : 'A discount in rupees; type a number to make it a percentage',
                    onChange: (e) => { const v = e.target.value.replace(/[₹\s]/g, ''); onItemChange(row.id, 'discountType', 'percent'); onItemChange(row.id, 'discount', v); },
                  })}</td>
                  <td className="se-num">{!blank && (showGST
                    ? inp('gst', { type: 'text', inputMode: 'decimal', value: numText(row.taxPercent), 'aria-label': 'GST %', onChange: (e) => onItemChange(row.id, 'taxPercent', e.target.value) })
                    : <span className="se-dim">-</span>)}</td>
                  <td className="se-num se-c-amount">{blank ? '' : money(lineAmount(row))}</td>
                  <td className="se-c-x">
                    {!blank && !readOnly && (
                      <button type="button" className="se-x" tabIndex={-1} title="Remove this line (Ctrl+Delete)" aria-label={`Remove ${row.name || 'line'}`}
                        onClick={() => onRemoveItem(row.id)}><X size={13} /></button>
                    )}
                  </td>
                </tr>
              );
            })}
            {Array.from({ length: pad }, (_, i) => (
              <tr key={`pad${i}`} className="se-pad" aria-hidden="true"><td colSpan={9}>&nbsp;</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="se-foot">
        <div className="se-box se-item">
          <div><span className="se-label">Item</span><span className="se-colon">:</span><b className="se-green">{active && !isBlankLine(active) ? `${active.name}${active.unit ? ` ${active.unit}` : ''}` : ''}</b></div>
          <div><span className="se-label">Code</span><span className="se-colon">:</span>{activeProduct ? productBarcodes(activeProduct).join(', ') : ''}</div>
          <div className="se-two">
            <span><span className="se-label">Stock</span><span className="se-colon">:</span>{activeProduct ? (activeProduct.stock ?? '-') : ''}</span>
            <span><span className="se-label">HSN</span><span className="se-colon">:</span>{active && !isBlankLine(active) ? (active.hsn || '') : ''}</span>
          </div>
          <div className="se-two">
            <span><span className="se-label">Lines</span><span className="se-colon">:</span>{filled.length}</span>
            <span><span className="se-label">Qty</span><span className="se-colon">:</span>{qtyTotal}</span>
          </div>
        </div>
        <div className="se-box se-totals">
          <div className="se-billvalue"><span>Bill Value</span><b data-se-total="">{money(totals?.total)}</b></div>
          <div className="se-billdisc">
            <span className="se-nowrap">Total Discount <span className="se-fkey">F8</span></span>
            <span className="se-billdisc-in">
              <input ref={billDiscRef} type="text" inputMode="decimal" autoComplete="off" value={discText ?? numText(billDiscount)} placeholder="0" disabled={readOnly || !onBillDiscountChange}
                aria-label="Discount on the whole bill" title="Taken off the whole bill, after GST. The GST itself does not change; for a discount before GST use Disc% on the item."
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
                  setDiscText(v);
                  onBillDiscountChange({ invoiceDiscountValue: Number(v) || 0 });
                }}
                onBlur={() => setDiscText(null)}
                onKeyDown={(e) => { if (plainEnter(e)) { e.preventDefault(); e.stopPropagation(); saveRef.current?.focus(); } }} />
              <select value={billDiscountType} disabled={readOnly || !onBillDiscountChange} aria-label="Discount in rupees or percent"
                onChange={(e) => onBillDiscountChange({ invoiceDiscountType: e.target.value })}>
                <option value="fixed">{currencySymbol}</option>
                <option value="percent">%</option>
              </select>
            </span>
          </div>
          {showGST && (totals?.isInterstate
            ? <div><span>IGST{oneRate ? ` ${oneRate}%` : ''}</span><span>{money(totals?.igst)}</span></div>
            : <>
                <div><span>SGST{oneRate ? ` ${oneRate / 2}%` : ''}</span><span>{money((totals?.sgst || 0) + (totals?.utgst || 0))}</span></div>
                <div><span>CGST{oneRate ? ` ${oneRate / 2}%` : ''}</span><span>{money(totals?.cgst)}</span></div>
              </>)}
          {Number(totals?.cess) ? <div><span>Cess</span><span>{money(totals.cess)}</span></div> : null}
          {showGST && <div className="se-strong"><span>Total GST</span><span data-se-gst="">{money(gstTotal)}</span></div>}
          {Number(totals?.roundOff) ? <div><span>Round off</span><span>{money(totals.roundOff)}</span></div> : null}
        </div>
        <div className="se-box se-totals">
          <div><span>VALUE OF GOODS</span><span data-se-goods="">{money(goodsValue)}</span></div>
          <div><span>ITEM DISCOUNT</span><span>{discount ? `-${money(discount)}` : money(0)}</span></div>
          <div><span>{showGST ? 'TAXABLE VALUE' : 'NET VALUE'}</span><span>{money(totals?.taxableAmount)}</span></div>
          {showGST && byRate.length > 1 && byRate.map(([r, v]) => (
            <div key={r} className="se-dim"><span>GST {r}%</span><span>{money(v)}</span></div>
          ))}
          {showGST && <div><span>GST</span><span>{money(gstTotal)}</span></div>}
          {billDiscountAmount > 0 && <div className="se-strong"><span>TOTAL DISCOUNT</span><span data-se-billdisc-amount="">-{money(billDiscountAmount)}</span></div>}
          {taxInclusive && showGST ? <div className="se-dim"><span>Rates include GST</span><span /></div> : null}
        </div>
      </div>

      <div className="se-keys">
        <span><b>Enter</b> next</span><span><b>F2</b> client</span><span><b>F8</b> discount</span><span><b>F9</b> calculator</span><span><b>Ctrl+Del</b> remove line</span>
        <span><b>Ctrl+S</b> save</span><span><b>F11</b> print</span><span><b>Shift+Enter</b> payment</span>
        <span className="se-actions">
          <button type="button" className="btn btn-secondary" aria-pressed={calcOpen} onClick={() => setCalcOpen((v) => !v)} title="Calculator (F9)">
            <Calculator size={15} /> Calc
          </button>
          {onMore && (
            <button type="button" role="switch" aria-checked={!!moreOpen} className={`se-switch${moreOpen ? ' se-switch-on' : ''}`} onClick={onMore}
              title="Show or hide the type of bill, party's state and address, payment and terms under the bill">
              <span className="se-switch-track" aria-hidden="true"><span className="se-switch-dot" /></span>
              More details <b>{moreOpen ? 'On' : 'Off'}</b>
            </button>
          )}
          <button type="button" ref={saveRef} className="btn btn-primary" data-se-save="" onClick={onSave} disabled={saving || readOnly}>{saving ? 'Saving…' : 'Save'}</button>
          <button type="button" className="btn btn-secondary" onClick={onSavePrint} disabled={saving}>Save & Print</button>
        </span>
      </div>
      {calcOpen && <SeCalc onClose={() => { setCalcOpen(false); const blank = items.find(isBlankLine); if (blank && !readOnly) focusCell(blank.id, 'product'); }} />}
    </div>
  );
}
