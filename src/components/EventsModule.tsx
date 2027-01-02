import React, { useEffect, useState } from 'react';
import { EventWizard } from './EventWizard';
import { getAuthToken } from '../utils/saasApi';

const input = 'block w-full rounded border border-slate-300 bg-white px-2 py-1.5';
const primary = 'rounded bg-[#0F5C4D] px-4 py-2 font-semibold text-white disabled:opacity-50';
const uid = () => Math.random().toString(36).slice(2, 10);

export function EventsModule({ tenantId, onEditQuestions, onOpenPackages }: { tenantId?: string; onEditQuestions: () => void; onOpenPackages: () => void }) {
  const [data, setData] = useState<any>(null);
  const [openId, setOpenId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [wizard, setWizard] = useState(false);

  const call = async (init?: RequestInit) => {
    const r = await fetch(`/api/forms/${tenantId}`, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAuthToken()}` } });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(body.error || 'Could not reach the server.');
    return body;
  };
  useEffect(() => {
    if (tenantId) call().then(setData).catch((e) => setNote(e.message));
  }, [tenantId]);

  if (!tenantId) return <p>Events needs a signed-in workspace, so it isn’t available in demo mode. Choose “Back to sign-in” at the bottom of the sidebar, then sign in.</p>;
  if (!data) return <p>{note || 'Loading events'}</p>;

  const events = data.forms.filter((f: any) => f.event);
  const form = events.find((f: any) => f.id === openId);
  const edit = (patch: any) => {
    setData({ ...data, forms: data.forms.map((f: any) => (f.id === openId ? { ...f, ...patch } : f)) });
    setNote('Unsaved changes');
  };
  const setEvent = (patch: any) => edit({ event: { ...form.event, ...patch } });
  const setType = (id: string, patch: any) => setEvent({ types: form.event.types.map((t: any) => (t.id === id ? { ...t, ...patch } : t)) });
  const newType = (name: string) => ({ id: uid(), name, price: 0, capacity: 0, salesStart: '', salesEnd: '' });

  const create = () => {
    if (data.forms.length >= 30) return setNote('You have reached the limit of 30 forms and events.');
    setNote('');
    setWizard(true);
  };

  const save = async (publish: boolean) => {
    setBusy(true);
    try {
      const res = await call({ method: 'PUT', body: JSON.stringify({ forms: data.forms, ...(publish ? { publishFormId: openId } : {}) }) });
      setData({ ...data, forms: res.forms });
      setNote(publish ? 'Published. The registration link is live.' : 'Draft saved.');
    } catch (e) {
      setNote((e as Error).message);
    }
    setBusy(false);
  };

  const registered = (id: string) => (data.submissions ?? []).filter((s: any) => s.formId === id && s.status !== 'Declined' && !s.waitlisted).length;
  const waiting = (data.submissions ?? []).filter((s: any) => s.formId === openId && s.waitlisted && s.status !== 'Declined')
    .sort((a: any, b: any) => a.createdAt.localeCompare(b.createdAt));
  const promote = async (id: string) => {
    const r = await fetch(`/api/forms/${tenantId}/submissions/${id}/promote`, { method: 'POST', headers: { Authorization: `Bearer ${getAuthToken()}` } });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) return setNote(body.error || 'Could not give a place.');
    setData(await call());
    setNote('Place given. Contact them to confirm, and collect payment if the ticket is paid.');
  };

  const saveNew = async (created: any, publish: boolean) => {
    try {
      const res = await call({ method: 'PUT', body: JSON.stringify({ forms: [...data.forms, created], ...(publish ? { publishFormId: created.id } : {}) }) });
      setData({ ...data, forms: res.forms });
      setOpenId(created.id);
      setNote(publish ? 'Published. The registration link is live.' : 'Draft saved.');
      setWizard(false);
      return '';
    } catch (e) {
      return (e as Error).message;
    }
  };
  if (wizard) return <EventWizard currency={data.currency} onCancel={() => setWizard(false)} onSave={saveNew} />;

  return (
    <div className="max-w-3xl space-y-4 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Events</h2>
        <button type="button" className={primary} onClick={create}>Create event</button>
      </div>
      <button type="button" className="underline" onClick={onOpenPackages}>Event packages and promo codes</button>
      {note && <p role="status">{note}</p>}
      {events.length === 0 && <p>No events yet. Create one to sell tickets and take registrations.</p>}
      {events.map((f: any) => (
        <button key={f.id} type="button" onClick={() => setOpenId(f.id)} className={`block w-full rounded border p-3 text-left ${f.id === openId ? 'border-[#0F5C4D]' : 'border-slate-200'}`}>
          <strong>{f.title}</strong>
          <span className="block text-slate-600">{f.event.date || 'Date not set'}, {f.event.venue || 'venue not set'}. {registered(f.id)} registrations.</span>
        </button>
      ))}
      {form && (
        <fieldset className="space-y-2 rounded border border-slate-200 p-4">
          <label className="block">Event name<input className={input} value={form.title} onChange={(e) => edit({ title: e.target.value })} /></label>
          {[['date', 'Start date', 'date'], ['endDate', 'End date', 'date'], ['time', 'Time', 'time'], ['venue', 'Venue', 'text'], ['capacity', 'Total capacity (0 for no limit)', 'number']].map(([k, label, type]) => (
            <label key={k} className="block">{label}<input className={input} type={type} value={form.event[k] ?? ''} onChange={(e) => setEvent({ [k]: type === 'number' ? Number(e.target.value) : e.target.value })} /></label>
          ))}
          <h3 className="font-semibold">Tickets</h3>
          {form.event.types.map((t: any) => (
            <div key={t.id} className="flex gap-2">
              <label className="flex-1">Ticket name<input className={input} value={t.name} onChange={(e) => setType(t.id, { name: e.target.value })} /></label>
              <label className="flex-1">Price ({data.currency}, 0 for free)<input className={input} type="number" min={0} value={t.price} onChange={(e) => setType(t.id, { price: Number(e.target.value) })} /></label>
              <label className="flex-1">Number available (0 for no limit)<input className={input} type="number" min={0} value={t.capacity} onChange={(e) => setType(t.id, { capacity: Number(e.target.value) })} /></label>
            </div>
          ))}
          <button type="button" className="underline" onClick={() => setEvent({ types: [...form.event.types, newType('New ticket')] })}>+ Add another ticket (e.g. VIP, Early bird)</button>
          <label className="block"><input type="checkbox" checked={!!form.event.waitlist} onChange={(e) => setEvent({ waitlist: e.target.checked })} /> Offer a waitlist when sold out</label>
          <label className="block"><input type="checkbox" checked={!!form.event.memberDiscount} onChange={(e) => setEvent({ memberDiscount: e.target.checked })} /> Give members their discount on tickets</label>
          {waiting.map((s: any) => (
            <p key={s.id}>Waiting: {s.name}, {s.phone} <button type="button" className="underline" onClick={() => promote(s.id)}>Give a place</button></p>
          ))}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button type="button" className={primary} disabled={busy} onClick={() => save(true)}>Publish event</button>
            <button type="button" className="underline" disabled={busy} onClick={() => save(false)}>Save draft</button>
            <button type="button" className="underline" onClick={onEditQuestions}>Edit extra questions in Forms</button>
          </div>
          {form.publishedVersion > 0 && <p className="break-all">Registration link: {`${window.location.origin}/#/form/${data.slug}/${form.id}`}</p>}
        </fieldset>
      )}
    </div>
  );
}
