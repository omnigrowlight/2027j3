import React, { useState } from 'react';

const input = 'block w-full rounded border border-slate-300 bg-white px-2 py-2 mt-1';
const primary = 'rounded bg-[#0F5C4D] px-4 py-2 font-semibold text-white disabled:opacity-50';
const uid = () => Math.random().toString(36).slice(2, 10);
const STEPS = ['Event', 'Tickets', 'Questions', 'Publish'];

export function EventWizard({ currency, onCancel, onSave }: { currency: string; onCancel: () => void; onSave: (form: any, publish: boolean) => Promise<string> }) {
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState('');
  const [ev, setEv] = useState<any>({ date: '', endDate: '', time: '', venue: '', capacity: 0, waitlist: false, memberDiscount: false, pendingHoldHours: 24, payoutSchedule: 'after_event', types: [{ id: uid(), name: 'General Admission', price: 0, capacity: 0, salesStart: '', salesEnd: '' }] });
  const [questions, setQuestions] = useState('');
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (patch: any) => setEv({ ...ev, ...patch });
  const setType = (id: string, patch: any) => set({ types: ev.types.map((t: any) => (t.id === id ? { ...t, ...patch } : t)) });
  const paid = ev.types.some((t: any) => t.price > 0);
  const field = (label: string, key: string, type = 'text') => (
    <label className="block">{label}<input className={input} type={type} min={0} value={ev[key]} onChange={(e) => set({ [key]: type === 'number' ? Number(e.target.value) : e.target.value })} /></label>
  );

  const problem = () => {
    if (step === 0 && !title.trim()) return 'Enter the event name.';
    if (step === 0 && !ev.date) return 'Choose the start date.';
    if (step === 0 && ev.endDate && ev.endDate < ev.date) return 'The end date is before the start date.';
    if (step === 1 && (!ev.types.length || ev.types.some((t: any) => !t.name.trim()))) return 'Every ticket needs a name.';
    return '';
  };
  const next = () => { const p = problem(); setError(p); if (!p) setStep(step + 1); };

  const finish = async (publish: boolean) => {
    setBusy(true);
    const question = (label: string) => ({ id: `fld_${uid()}`, label, type: 'text', required: true, sensitive: false, options: [] });
    const labels = ['Email', ...questions.split('\n').map((q) => q.trim()).filter(Boolean)];
    const form = { id: `frm_${uid()}`, title: title.trim(), purpose: 'event_registration', publishStatus: 'draft', draftVersion: 1, publishedVersion: 0, pipeline: false, approval: false,
      fields: labels.map(question), event: ev, ...(link.trim() ? { payment: { link: link.trim(), woo: false } } : {}) };
    setError(await onSave(form, publish));
    setBusy(false);
  };

  return (
    <div className="max-w-xl space-y-4 text-sm">
      <h2 className="text-lg font-semibold">Create event</h2>
      <p>Step {step + 1} of {STEPS.length}: <strong>{STEPS[step]}</strong></p>
      <div className="h-2 rounded bg-slate-200"><div className="h-2 rounded bg-[#0F5C4D]" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} /></div>
      {step === 0 && (
        <>
          <label className="block">Event name<input className={input} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          {field('Start date', 'date', 'date')}{field('End date (leave empty for one day)', 'endDate', 'date')}
          {field('Start time', 'time', 'time')}{field('Venue', 'venue')}{field('Total capacity (0 for no limit)', 'capacity', 'number')}
        </>
      )}
      {step === 1 && (
        <>
          {ev.types.map((t: any) => (
            <div key={t.id} className="flex flex-wrap gap-2 items-end">
              <label className="flex-1">Ticket name<input className={input} value={t.name} onChange={(e) => setType(t.id, { name: e.target.value })} /></label>
              <label className="w-28">Price ({currency})<input className={input} type="number" min={0} value={t.price} onChange={(e) => setType(t.id, { price: Number(e.target.value) })} /></label>
              <label className="w-28">Quantity (0 = any)<input className={input} type="number" min={0} value={t.capacity} onChange={(e) => setType(t.id, { capacity: Number(e.target.value) })} /></label>
              {ev.types.length > 1 && <button type="button" className="underline py-2" onClick={() => set({ types: ev.types.filter((x: any) => x.id !== t.id) })}>Remove</button>}
            </div>
          ))}
          <button type="button" className="underline" onClick={() => set({ types: [...ev.types, { id: uid(), name: '', price: 0, capacity: 0, salesStart: '', salesEnd: '' }] })}>+ Add ticket</button>
          <label className="block"><input type="checkbox" checked={ev.waitlist} onChange={(e) => set({ waitlist: e.target.checked })} /> Offer a waitlist when sold out</label>
          <label className="block"><input type="checkbox" checked={ev.memberDiscount} onChange={(e) => set({ memberDiscount: e.target.checked })} /> Give members their discount</label>
        </>
      )}
      {step === 2 && (
        <label className="block">Name, phone and email are already asked. Add any other questions, one per line.
          <textarea className={input} rows={5} placeholder={'Organisation\nCountry\nDietary requirements'} value={questions} onChange={(e) => setQuestions(e.target.value)} />
        </label>
      )}
      {step === 3 && (
        <>
          <div className="rounded border border-slate-200 p-3">
            <strong>{title}</strong>
            <p>{ev.date}{ev.endDate && ` to ${ev.endDate}`} {ev.time}, {ev.venue || 'venue not set'}</p>
            {ev.types.map((t: any) => <p key={t.id}>{t.name}: {t.price ? `${currency} ${t.price}` : 'free'}</p>)}
          </div>
          {paid && (
            <label className="block">Payment link (optional)
              <input className={input} type="url" placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} />
              <span className="block text-slate-600">Your tickets are paid. Make sure buyers have a way to pay before you share the event.</span>
            </label>
          )}
        </>
      )}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-3 items-center">
        {step > 0 && <button type="button" className="underline" onClick={() => { setError(''); setStep(step - 1); }}>Back</button>}
        {step < 3 ? <button type="button" className={primary} onClick={next}>Next</button> : (
          <>
            <button type="button" className={primary} disabled={busy} onClick={() => finish(true)}>Publish event</button>
            <button type="button" className="underline" disabled={busy} onClick={() => finish(false)}>Save draft</button>
          </>
        )}
        <button type="button" className="underline ml-auto" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
