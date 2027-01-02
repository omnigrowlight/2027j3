import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

import {
  matchFieldValue,
  parsePrefillFromPath,
  type CrmPrefillRecord,
} from '../utils/crmPrefill';
import {
  deleteDraft,
  formatDraftTime,
  loadDraftById,
  loadLatestDraft,
  readHashQueryParam,
  saveUniqueDraft,
} from '../utils/draftLinks';

const box = 'mt-1 w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-normal';

export function PublicForm({
  path = '',
  preview,
  prefill,
}: {
  path?: string;
  preview?: { business: string; currency: string; form: any };
  prefill?: CrmPrefillRecord | null;
}) {
  const [slug, formId] = path.split('?')[0].split('/');
  const url = `/api/public-form/${slug}/${formId}`;
  const [fetched, setInfo] = useState<any>(null);
  const [state, setState] = useState(preview ? 'ready' : 'loading');
  const [clearedPrefill, setClearedPrefill] = useState(false);
  const info = preview ?? fetched;

  const pathPrefill = React.useMemo(() => parsePrefillFromPath(path), [path]);
  const activePrefillKey = `${prefill?.id ?? ''}|${path.split('?')[1] ?? ''}`;

  useEffect(() => {
    setClearedPrefill(false);
  }, [activePrefillKey]);

  const effectivePrefill = React.useMemo(() => {
    if (clearedPrefill) {
      return {
        name: '',
        phone: '',
        email: '',
        address: '',
        emergency: '',
        dob: '',
        notes: '',
        fieldValues: {} as Record<string, string>,
        hasAny: false,
      };
    }
    if (prefill) {
      return {
        name: prefill.fullName || pathPrefill.name,
        phone: prefill.phone || pathPrefill.phone,
        email: prefill.email || pathPrefill.email,
        address: prefill.address || pathPrefill.address,
        emergency: prefill.emergencyContact || pathPrefill.emergency,
        dob: prefill.dateOfBirth || pathPrefill.dob,
        notes: prefill.notes || pathPrefill.notes,
        fieldValues: pathPrefill.fieldValues,
        hasAny: true,
      };
    }
    return pathPrefill;
  }, [clearedPrefill, prefill, pathPrefill]);

  const getFieldDefault = (f: any): string => {
    if (clearedPrefill) return '';
    if (f.type === 'file') return '';
    const direct = effectivePrefill.fieldValues[f.id];
    if (direct) return direct;
    if (prefill) {
      const fromRecord = matchFieldValue(String(f.label ?? ''), String(f.type ?? ''), prefill);
      if (fromRecord) return fromRecord;
    }
    const synthetic: CrmPrefillRecord = {
      id: 'url',
      kind: 'client',
      fullName: effectivePrefill.name,
      phone: effectivePrefill.phone,
      email: effectivePrefill.email || undefined,
      address: effectivePrefill.address || undefined,
      emergencyContact: effectivePrefill.emergency || undefined,
      dateOfBirth: effectivePrefill.dob || undefined,
      notes: effectivePrefill.notes || undefined,
      subtitle: '',
    };
    return matchFieldValue(String(f.label ?? ''), String(f.type ?? ''), synthetic);
  };

  useEffect(() => {
    if (preview) {
      setState('ready');
      return;
    }
    let cancelled = false;
    setInfo(null);
    setState('loading');
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        if (!cancelled) {
          setInfo(d);
          setState('ready');
        }
      })
      .catch(() => {
        if (!cancelled) setState('missing');
      });
    return () => {
      cancelled = true;
    };
  }, [url, preview]);

  const [qty, setQty] = useState<Record<string, number>>({});
  const items: any[] = info?.form?.items ?? [];
  const total = items.reduce((s, i) => s + i.price * (qty[i.id] || 0), 0);

  const [planId, setPlanId] = useState('');

  const [ticketId, setTicketId] = useState('');
  const [waitlisted, setWaitlisted] = useState(false);
  const [failReason, setFailReason] = useState('');
  const [code, setCode] = useState('');
  const [pay, setPay] = useState<any>(null);
  const [payQr, setPayQr] = useState('');
  const formRef = React.useRef<HTMLFormElement | null>(null);
  const draftScope = `public_form:${slug || 'preview'}:${formId || 'default'}`;
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draftResumeUrl, setDraftResumeUrl] = useState('');
  const [draftSavedAt, setDraftSavedAt] = useState('');
  const [draftNotice, setDraftNotice] = useState('');
  const [draftData, setDraftData] = useState<Record<string, unknown> | null>(null);
  const [draftRestoreRevision, setDraftRestoreRevision] = useState(0);

  useEffect(() => {
    if (!info || preview) return;
    const urlDraftId = readHashQueryParam('draftId');
    const found = urlDraftId
      ? loadDraftById<Record<string, unknown>>(draftScope, urlDraftId)
      : loadLatestDraft<Record<string, unknown>>(draftScope);
    if (!found) return;
    if (urlDraftId) {
      setDraftId(found.id);
      setDraftSavedAt(found.savedAt);
      setDraftData(found.data);
      if (found.data.quantities && typeof found.data.quantities === 'object') {
        setQty(found.data.quantities as Record<string, number>);
      }
      if (typeof found.data.planId === 'string') setPlanId(found.data.planId);
      if (typeof found.data.ticketId === 'string') setTicketId(found.data.ticketId);
      setDraftRestoreRevision((v) => v + 1);
      setDraftNotice(`Draft resumed (saved ${formatDraftTime(found.savedAt)}).`);
    } else {
      setDraftId(found.id);
      setDraftSavedAt(found.savedAt);
      setDraftNotice(`Saved draft found from ${formatDraftTime(found.savedAt)}.`);
    }
  }, [info, preview, draftScope]);

  const handleSaveDraft = () => {
    const formEl = formRef.current;
    if (!formEl || !info) return;
    const fd = new FormData(formEl);
    const answers = Object.fromEntries(
      info.form.fields
        .filter((f: any) => f.type !== 'file')
        .map((f: any) => [f.id, String(fd.get(f.id) ?? '')])
    );
    const payload: Record<string, unknown> = {
      name: String(fd.get('_name') ?? ''),
      phone: String(fd.get('_phone') ?? ''),
      answers,
      quantities: qty,
      planId,
      ticketId,
    };
    const saved = saveUniqueDraft(draftScope, payload, draftId);
    setDraftId(saved.draftId);
    setDraftResumeUrl(saved.resumeUrl);
    setDraftSavedAt(saved.savedAt);
    setDraftData(payload);
    navigator.clipboard?.writeText(saved.resumeUrl).catch(() => {});
    setDraftNotice(
      `Draft saved (${saved.draftId})${saved.storageKind === 'session' ? ' in session state' : ' on this device'}.`
    );
  };

  const handleResumeLocalDraft = () => {
    if (!draftId) return;
    const found = loadDraftById<Record<string, unknown>>(draftScope, draftId);
    if (!found) return;
    setDraftData(found.data);
    setDraftSavedAt(found.savedAt);
    if (found.data.quantities && typeof found.data.quantities === 'object') {
      setQty(found.data.quantities as Record<string, number>);
    }
    if (typeof found.data.planId === 'string') setPlanId(found.data.planId);
    if (typeof found.data.ticketId === 'string') setTicketId(found.data.ticketId);
    setDraftRestoreRevision((v) => v + 1);
    setDraftNotice(`Draft resumed (saved ${formatDraftTime(found.savedAt)}).`);
  };

  const handleClearDraft = () => {
    deleteDraft(draftScope, draftId);
    setDraftId(null);
    setDraftResumeUrl('');
    setDraftSavedAt('');
    setDraftData(null);
    setDraftNotice('');
  };

  useEffect(() => {
    if (!pay?.link) {
      setPayQr('');
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(pay.link, { width: 320, margin: 1 })
      .then((dataUrl) => {
        if (!cancelled) setPayQr(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setPayQr('');
      });
    return () => {
      cancelled = true;
    };
  }, [pay]);

  const send = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (preview) return;
    const data = new FormData(e.currentTarget);
    const answers = Object.fromEntries(info.form.fields.map((f: any) => [f.id, String(data.get(f.id) ?? '')]));
    setState('sending');
    const files: Record<string, { name: string; data: string }> = {};
    try {
      for (const f of info.form.fields.filter((x: any) => x.type === 'file')) {
        const file = data.get(f.id) as File;
        if (!file?.size) continue;
        if (file.size > 5 * 1024 * 1024) return setState('failed');
        const url64 = await new Promise<string>((ok, no) => {
          const r = new FileReader();
          r.onload = () => ok(String(r.result));
          r.onerror = () => no(new Error('read_failed'));
          r.readAsDataURL(file);
        });
        files[f.id] = { name: file.name, data: url64.split(',')[1] };
      }
    } catch {
      return setState('failed');
    }
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: data.get('_name'), phone: data.get('_phone'), consent: true, answers, files, quantities: qty, planId, ticketId, memberNumber: data.get('_member') }),
    }).catch(() => null);
    const out = await res?.json().catch(() => null);
    if (res?.ok) {
      deleteDraft(draftScope, draftId);
      setDraftId(null);
      setDraftResumeUrl('');
      setDraftNotice('');
    }
    if (res?.ok && out?.ticket) setCode(out.ticket);
    if (res?.ok && out?.pay) setPay(out.pay);
    setWaitlisted(Boolean(out?.waitlisted));
    setFailReason(res?.ok ? '' : String(out?.error || ''));
    setState(res?.ok ? 'sent' : res?.status === 409 ? 'soldout' : 'failed');
  };

  const draftAnswers = (draftData?.answers as Record<string, string> | undefined) ?? {};
  const formResetKey = `${info?.form?.id ?? ''}:${clearedPrefill ? 'cleared' : activePrefillKey}:r${draftRestoreRevision}`;

  return (
    <main className={preview ? '' : 'min-h-screen bg-[#F7F8FA] px-4 py-10'}>
      <div className={`${preview ? '' : 'max-w-md mx-auto'} bg-white border border-[#E4E7EC] rounded-2xl p-6 space-y-4 text-sm text-[#0F172A]`}>
        {state === 'loading' && <p>Loading form…</p>}
        {state === 'missing' && <p>This form is not available. Check the link with the sender.</p>}
        {info && <h1 className="text-2xl font-semibold">{info.form.title}</h1>}
        {info && <p>{info.business}</p>}
        {info && state !== 'sent' && effectivePrefill.hasAny && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#EAF3F1]/70 border border-[#C6DDD7] text-xs text-[#0F172A]">
            <span>
              Pre-filled{effectivePrefill.name ? <> for <strong>{effectivePrefill.name}</strong></> : ''}. Review and update anything before sending.
            </span>
            <button
              type="button"
              onClick={() => setClearedPrefill(true)}
              className="font-semibold text-[#0F5C4D] hover:underline cursor-pointer shrink-0"
            >
              Clear
            </button>
          </div>
        )}
        {state === 'sent' && <p role="status">{waitlisted ? 'This ticket is full. You are on the waitlist, and the organiser will contact you if a place opens.' : 'Your reply was sent.'}{code && <> <a className="underline" href={`#/ticket/${code}`} target="_blank" rel="noreferrer">Open your ticket</a></>}</p>}
        {state === 'sent' && pay && (
          <div className="space-y-3 text-center">
            <p className="text-lg font-semibold">Amount to pay: {pay.amount}</p>
            {Array.isArray(pay.options) && pay.options.length > 0 ? (
              <div className="space-y-2">
                {pay.options.map((opt: { id: string; label: string; url: string; group?: string }, idx: number) => (
                  <a
                    key={`${opt.id}-${idx}`}
                    className={`block py-2.5 px-4 rounded-lg font-semibold ${
                      idx === 0
                        ? 'bg-[#0F5C4D] text-white'
                        : 'border border-[#0F5C4D] text-[#0F5C4D] bg-white'
                    }`}
                    href={opt.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {opt.label}
                  </a>
                ))}
                {pay.link && payQr && (
                  <img src={payQr} alt="Payment QR code" className="mx-auto w-44 h-44" />
                )}
                <p className="text-xs text-[#475569]">
                  Use this reference: <span className="font-mono font-semibold">{pay.reference}</span>
                </p>
              </div>
            ) : (
              <>
                {pay.woo && <a className="block py-2.5 rounded-lg bg-[#0F5C4D] text-white" href={pay.woo}>Pay at checkout</a>}
                {pay.link && (
                  <>
                    <a className="block py-2.5 rounded-lg border border-[#0F5C4D]" href={pay.link} target="_blank" rel="noreferrer">Pay with payment link</a>
                    {payQr && <img src={payQr} alt="Payment QR code" className="mx-auto w-44 h-44" />}
                    <p>Use this reference: <span className="font-mono">{pay.reference}</span></p>
                  </>
                )}
                {!pay.woo && !pay.link && <p>We will contact you about payment.</p>}
              </>
            )}
          </div>
        )}
        {state === 'soldout' && <p role="alert">That ticket is sold out. Choose another.</p>}
        {info && state !== 'sent' && (draftNotice || draftResumeUrl) && (
          <div className="p-3 rounded-lg bg-[#EAF3F1]/70 border border-[#C6DDD7] space-y-2 text-xs text-[#0F172A]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-[#0F5C4D]">{draftNotice || `Saved ${formatDraftTime(draftSavedAt)}`}</span>
              <div className="flex items-center gap-2">
                {!draftData && draftId && (
                  <button
                    type="button"
                    onClick={handleResumeLocalDraft}
                    className="font-semibold text-[#0F5C4D] hover:underline cursor-pointer"
                  >
                    Resume
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClearDraft}
                  className="text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
            {draftResumeUrl && (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={draftResumeUrl}
                  aria-label="Unique draft resume link"
                  className="flex-1 h-8 px-2 rounded border border-[#C6DDD7] bg-white font-mono text-[11px] min-w-0"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(draftResumeUrl).catch(() => {});
                    setDraftNotice('Resume link copied.');
                  }}
                  className="h-8 px-2.5 rounded bg-white border border-[#0F5C4D]/40 text-[#0F5C4D] font-semibold cursor-pointer shrink-0"
                >
                  Copy
                </button>
              </div>
            )}
          </div>
        )}
        {info && state !== 'sent' && (
          <form ref={formRef} key={formResetKey} onSubmit={send} className="space-y-3 font-semibold">
            <label className="block">{(info.form as any).awards ? 'Your name' : 'Full name'}<input className={box} name="_name" autoComplete="name" defaultValue={typeof draftData?.name === 'string' && draftData.name ? draftData.name : effectivePrefill.name} required /></label>
            <label className="block">{(info.form as any).awards ? 'Phone number (yours, or a parent\u2019s or teacher\u2019s)' : 'WhatsApp number'}<input className={box} name="_phone" type="tel" minLength={7} defaultValue={typeof draftData?.phone === 'string' && draftData.phone ? draftData.phone : effectivePrefill.phone} required /></label>
            {info.form.fields.map((f: any) => {
              const defVal = typeof draftAnswers[f.id] === 'string' && draftAnswers[f.id] ? draftAnswers[f.id] : getFieldDefault(f);
              const defChecked = /^(yes|true|1|checked)$/i.test(defVal);
              const selectMatch =
                f.type === 'select' && Array.isArray(f.options)
                  ? f.options.find((o: string) => o.toLowerCase() === defVal.toLowerCase()) ?? ''
                  : '';
              return (
                <label key={f.id} className="block">
                  {f.label}{f.required ? '' : ' (optional)'}
                  {f.type === 'textarea' ? <textarea className={box} name={f.id} rows={3} defaultValue={defVal} required={f.required} />
                    : f.type === 'select' ? (
                      <select className={box} name={f.id} defaultValue={selectMatch} required={f.required}>
                        <option value="">Choose one</option>
                        {f.options.map((o: string) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    ) : f.type === 'checkbox' ? <input className="ml-2" type="checkbox" name={f.id} value="Yes" defaultChecked={defChecked} required={f.required} />
                    : f.type === 'file' ? <input className={box} type="file" name={f.id} accept=".pdf,.jpg,.jpeg,.png" required={f.required} />
                    : <input className={box} type={f.type} name={f.id} defaultValue={defVal} required={f.required} />}
                </label>
              );
            })}
            {info.form.membership && (
              <label className="block">Membership category
                <select className={box} required value={planId} onChange={(e) => setPlanId(e.target.value)}>
                  <option value="">Choose one</option>
                  {info.form.membership.plans.map((p: any) => (
                    <option key={p.id} value={p.id}>{p.name}, {info.currency} {p.fee}{p.months ? ` for ${p.months} months` : ' once'}</option>
                  ))}
                </select>
              </label>
            )}
            {info.form.event && (
              <div className="space-y-1.5">
                <label className="block">{info.form.event.date}{info.form.event.endDate ? ` to ${info.form.event.endDate}` : ''} {info.form.event.venue}
                  <select className={box} aria-label="Ticket" required value={ticketId} onChange={(e) => setTicketId(e.target.value)}>
                    <option value="">Choose a ticket</option>
                    {info.form.event.types.map((t: any) => <option key={t.id} value={t.id}>{t.name}, {t.price ? `${info.currency} ${t.price}` : 'free'}</option>)}
                  </select>
                </label>
                {info.form.event.memberDiscount && (
                  <label className="block">Member number, for your discount (optional)
                    <input className={box} name="_member" placeholder="e.g. AIDO-000001" />
                  </label>
                )}
                <div className="flex flex-wrap gap-3 text-xs font-normal text-[#0F5C4D]">
                  {info.form.event.linkedPackageSlug && (
                    <a href={`#/package/${encodeURIComponent(info.form.event.linkedPackageSlug)}`} className="underline">
                      View event package &amp; vendors
                    </a>
                  )}
                  {slug && (
                    <a href={`#/checkout/${encodeURIComponent(slug)}`} className="underline">
                      Buy via one-page checkout
                    </a>
                  )}
                </div>
              </div>
            )}
            {items.map((i) => (
              <label key={i.id} className="flex items-center justify-between gap-3">
                <span>{i.name}<span className="block font-normal">{info.currency} {i.price}</span></span>
                <input className="w-20 px-2 py-1.5 border border-[#CBD5E1] rounded-lg" type="number" min={0} max={99} placeholder="0"
                  aria-label={`Quantity of ${i.name}`} onChange={(e) => setQty({ ...qty, [i.id]: Number(e.target.value) })} />
              </label>
            ))}
            {items.length > 0 && <p>Total: {info.currency} {total.toFixed(2)}. No payment is taken on this form.</p>}
            <label className="flex gap-2 font-normal"><input type="checkbox" required />I consent to {info.business} storing these details under POPIA.</label>
            {state === 'failed' && <p role="alert">{failReason || 'Your reply was not sent. Files must be PDF, JPG or PNG, under 5 MB, two at most.'}</p>}
            <div className="flex flex-col sm:flex-row gap-2">
              <button className="flex-1 py-2.5 rounded-lg bg-[#0F5C4D] text-white cursor-pointer disabled:opacity-60" disabled={!!preview || state === 'sending'}>
                {state === 'sending' ? 'Sending…' : 'Send'}
              </button>
              {!preview && (
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  className="sm:w-auto px-4 py-2.5 rounded-lg border border-[#CBD5E1] bg-white hover:border-[#0F5C4D] text-[#0F172A] font-medium cursor-pointer whitespace-nowrap"
                >
                  Save draft
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </main>
  );
}

export function TicketPage({ code }: { code: string }) {
  const [t, setT] = useState<any>(null);
  const [missing, setMissing] = useState(false);
  const [qr, setQr] = useState('');
  const [badge, setBadge] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setQr('');
    void QRCode.toDataURL(`${window.location.origin}/#/ticket/${encodeURIComponent(code)}`, { width: 320, margin: 1 })
      .then((dataUrl) => {
        if (!cancelled) setQr(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQr('');
      });
    return () => {
      cancelled = true;
    };
  }, [code]);
  useEffect(() => {
    let cancelled = false;
    setT(null);
    setMissing(false);
    fetch(`/api/ticket/${encodeURIComponent(code)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        if (!cancelled) setT(d);
      })
      .catch(() => {
        if (!cancelled) setMissing(true);
      });
    return () => {
      cancelled = true;
    };
  }, [code]);
  return (
    <main className="min-h-screen bg-[#F7F8FA] px-4 py-10">
      {missing && <p className="text-center">Ticket not found.</p>}
      {t && (
        <div className="max-w-sm mx-auto space-y-3 text-center text-[#0F172A]">
          <div className="bg-white border-2 border-[#0F5C4D] rounded-2xl overflow-hidden" style={{ printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}>
            <div className="bg-[#0F5C4D] text-white p-4">
              <p className="text-sm">{t.business}</p>
              <h1 className="text-xl font-semibold">{t.event}</h1>
              <p className="text-sm">{t.date} {t.venue}</p>
            </div>
            <div className="p-5 space-y-2">
              <p className={badge ? 'text-3xl font-bold py-3' : 'text-lg font-semibold'}>{t.name}</p>
              <p className={badge ? 'text-xl font-semibold uppercase bg-[#FEF3C7] py-2 rounded-lg' : ''}>{t.type}{badge ? ' delegate' : ''}</p>
              {qr && <img src={qr} alt="Ticket QR code" className="mx-auto w-44 h-44" />}
              <p className="font-mono">{t.number}</p>
              {t.checkedInAt && !badge && <p className="font-semibold text-[#B91C1C] print:hidden">Already checked in</p>}
            </div>
          </div>
          <div className="flex justify-center gap-2 print:hidden">
            <button className="px-4 py-2 rounded-lg border border-[#0F5C4D] bg-white" onClick={() => setBadge(!badge)}>{badge ? 'Show ticket' : 'Show delegate badge'}</button>
            <button className="px-4 py-2 rounded-lg bg-[#0F5C4D] text-white" onClick={() => window.print()}>Print or save as PDF</button>
          </div>
        </div>
      )}
    </main>
  );
}
