// Two small windows of the Sale Entry screen (1.0.11):
//
//   SeCalc      - a pocket calculator (F9), for the sums a shopkeeper does
//                 beside the bill: change to return, a rate per piece...
//   SePayDialog - opens on Save: Paid or Unpaid, and how the customer paid
//                 (Cash, UPI, Card, UPI + Cash, Bank). Enter saves. With Cash
//                 it also works out the change to hand back.
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { calcEvaluate, calcShow } from '../utils/calc';

const money = (n) => (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const KEYS = ['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '.', '%', '+', 'C', '(', ')', '='];

export function SeCalc({ onClose }) {
  const [text, setText] = useState('');
  const [last, setLast] = useState(null); // { sum, result } after =
  const inputRef = useRef(null);
  useEffect(() => { inputRef.current?.focus(); }, []);
  const live = calcEvaluate(text);
  const equals = () => {
    const v = calcEvaluate(text);
    if (v == null) return;
    setLast({ sum: text, result: v });
    setText(calcShow(v));
  };
  const press = (k) => {
    if (k === 'C') { setText(''); setLast(null); }
    else if (k === '=') equals();
    else setText((t) => t + k);
    inputRef.current?.focus();
  };
  return (
    <div className="se-calc" role="dialog" aria-label="Calculator" data-se-calc=""
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
      <div className="se-calc-top">
        <span>Calculator</span>
        <button type="button" className="se-x" onClick={onClose} aria-label="Close the calculator" title="Close (Esc)"><X size={14} /></button>
      </div>
      <div className="se-calc-screen">
        <div className="se-calc-sum">{last ? `${last.sum} =` : (live != null && text && calcShow(live) !== text ? `= ${calcShow(live)}` : ' ')}</div>
        <input ref={inputRef} className="se-calc-input" value={text} aria-label="Sum" inputMode="decimal" autoComplete="off"
          onChange={(e) => { setText(e.target.value.replace(/[^0-9.+\-*/()%x×÷ ]/g, '')); setLast(null); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); e.stopPropagation(); equals(); }
          }} />
      </div>
      <div className="se-calc-keys">
        {KEYS.map((k) => (
          <button key={k} type="button" tabIndex={-1} className={`se-calc-key${'/*-+='.includes(k) ? ' se-calc-op' : ''}${k === 'C' ? ' se-calc-clear' : ''}`}
            onMouseDown={(e) => e.preventDefault()} onClick={() => press(k)}>{k === '*' ? '×' : k === '/' ? '÷' : k}</button>
        ))}
      </div>
    </div>
  );
}

const MODES = [['cash', 'Cash', '1'], ['upi', 'UPI', '2'], ['card', 'Card', '3'], ['upi-cash', 'UPI + Cash', '4'], ['bank-transfer', 'Bank', '5']];

export function SePayDialog({ total, info, print, onConfirm, onCancel }) {
  const [status, setStatus] = useState(info?.status === 'unpaid' ? 'unpaid' : 'paid');
  const [mode, setMode] = useState(MODES.some(([v]) => v === info?.mode) ? info.mode : 'cash');
  const [cashPart, setCashPart] = useState(info?.mode === 'upi-cash' && info?.cash !== '' ? String(info.cash) : '');
  const [given, setGiven] = useState('');
  const saveRef = useRef(null);
  useEffect(() => { saveRef.current?.focus(); }, []);
  const paid = status === 'paid';
  const change = paid && mode === 'cash' && Number(given) > 0 ? Number(given) - (Number(total) || 0) : null;
  const confirm = () => onConfirm({
    status, mode,
    ...(paid && mode === 'upi-cash' ? { lead: 'cash', cash: cashPart === '' ? '' : Math.max(0, Number(cashPart) || 0) } : {}),
  });
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); return; }
    const typing = e.target.tagName === 'INPUT';
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); confirm(); return; }
    if (typing || e.ctrlKey || e.altKey || e.metaKey) return;
    const k = e.key.toLowerCase();
    if (k === 'p') { e.preventDefault(); setStatus('paid'); }
    else if (k === 'u') { e.preventDefault(); setStatus('unpaid'); }
    else {
      const m = MODES.find(([, , key]) => key === k);
      if (m) { e.preventDefault(); setStatus('paid'); setMode(m[0]); }
    }
  };
  return (
    <div className="modal-overlay se-pay-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="se-pay" role="dialog" aria-modal="true" aria-label="Payment" data-se-pay="" onKeyDown={onKey}>
        <div className="se-pay-top">
          <span>Payment</span>
          <button type="button" className="se-x" onClick={onCancel} aria-label="Back to the bill" title="Back to the bill (Esc)"><X size={15} /></button>
        </div>
        <div className="se-pay-total"><span>Bill Value</span><b data-se-pay-total="">{money(total)}</b></div>
        <div className="se-pay-row" role="radiogroup" aria-label="Paid or unpaid">
          {[['paid', 'Paid', 'P'], ['unpaid', 'Unpaid (credit)', 'U']].map(([v, label, key]) => (
            <button key={v} type="button" role="radio" aria-checked={status === v}
              className={`se-pay-chip${status === v ? ' se-pay-on' : ''}`} onClick={() => setStatus(v)}>
              {label} <kbd>{key}</kbd>
            </button>
          ))}
        </div>
        {paid && (
          <>
            <div className="se-pay-label">Paid by</div>
            <div className="se-pay-row" role="radiogroup" aria-label="Payment mode">
              {MODES.map(([v, label, key]) => (
                <button key={v} type="button" role="radio" aria-checked={mode === v}
                  className={`se-pay-chip${mode === v ? ' se-pay-on' : ''}`} onClick={() => setMode(v)}>
                  {label} <kbd>{key}</kbd>
                </button>
              ))}
            </div>
            {mode === 'upi-cash' && (
              <div className="se-pay-two">
                <label>Cash part
                  <input type="number" min="0" step="any" value={cashPart} placeholder="0" aria-label="Cash part"
                    onChange={(e) => setCashPart(e.target.value)} />
                </label>
                <span>UPI part: <b>{money(Math.max(0, (Number(total) || 0) - (Number(cashPart) || 0)))}</b></span>
              </div>
            )}
            {mode === 'cash' && (
              <div className="se-pay-two">
                <label>Cash given
                  <input type="number" min="0" step="any" value={given} placeholder="optional" aria-label="Cash given by the customer"
                    onChange={(e) => setGiven(e.target.value)} />
                </label>
                {change != null && (
                  <span className={change < 0 ? 'se-pay-short' : ''} data-se-change="">
                    {change < 0 ? `Short by ${money(-change)}` : <>Change to return: <b>{money(change)}</b></>}
                  </span>
                )}
              </div>
            )}
          </>
        )}
        {!paid && <div className="se-pay-note">The bill is saved as due. Record the payment later from the Dashboard.</div>}
        <div className="se-pay-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel}>Back <kbd>Esc</kbd></button>
          <button type="button" ref={saveRef} className="btn btn-primary" onClick={confirm} data-se-pay-save="">
            {print ? 'Save & Print' : 'Save'} <kbd>Enter</kbd>
          </button>
        </div>
      </div>
    </div>
  );
}
