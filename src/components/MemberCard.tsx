import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

const COLOURS: [string, string, string][] = [
  ['student', '#1D3FAE', '#fff'], ['associate', '#0B7A4B', '#fff'], ['silver', '#C7CBD1', '#111'],
  ['gold', '#D9A928', '#111'], ['lifetime', '#111111', '#E6C15A'], ['royal', '#5B2A86', '#fff'],
];
const date = (d?: string) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const BENEFITS = ['Programmes and initiatives', 'Event and registration discounts', 'Networking and chapter engagement', 'Loyalty points and rewards', 'Digital certificate', 'Volunteer and leadership roles'];

export function MemberCard({ name, org, m }: { name: string; org: string; m: { memberNumber?: string; certificateNumber?: string; category?: string; joinDate?: string; expiresAt?: string; validUntil?: string } }) {
  const [qr, setQr] = useState('');
  const [printing, setPrinting] = useState<'card' | 'cert'>('card');
  const category = m.category || 'Member';
  const [, bg, fg] = COLOURS.find(([k]) => category.toLowerCase().includes(k)) ?? ['', '#0F5C4D', '#fff'];
  const aido = /aido/i.test(org);
  const expires = m.expiresAt || m.validUntil;
  useEffect(() => {
    if (m.certificateNumber) void QRCode.toDataURL(`${window.location.origin}/#/verify/${encodeURIComponent(m.certificateNumber)}`, { margin: 1 }).then(setQr);
  }, [m.certificateNumber]);
  const print = (what: 'card' | 'cert') => { setPrinting(what); setTimeout(() => window.print(), 100); };
  const code = qr && <img src={qr} alt="Scan to verify membership" className="w-20 h-20 bg-white rounded" />;

  return (
    <section className="space-y-4 text-[#0F172A]">
      <style>{`@media print { body * { visibility: hidden } .print-me, .print-me * { visibility: visible } .print-me { position: absolute; left: 0; top: 0 } * { -webkit-print-color-adjust: exact; print-color-adjust: exact } }`}</style>
      <div className={`flex flex-wrap gap-4 ${printing === 'card' ? 'print-me' : ''}`}>
        <div className="w-[340px] h-[214px] rounded-xl overflow-hidden border bg-[#FFFBF2] flex flex-col">
          <div className="px-4 py-2 font-bold" style={{ background: bg, color: fg }}>{org}<span className="block text-[10px] tracking-widest">MEMBERSHIP IDENTIFICATION</span></div>
          <div className="flex-1 flex justify-between gap-2 p-3 text-xs">
            <div>
              <p className="text-base font-bold">{name}</p>
              <p className="inline-block px-2 py-0.5 rounded font-bold uppercase" style={{ background: bg, color: fg }}>{category}</p>
              <p>No: <b>{m.memberNumber}</b></p>
              <p>Issued: {date(m.joinDate)}</p>
              <p>Expires: {date(expires) || 'Never'}</p>
            </div>
            {code}
          </div>
        </div>
        <div className="w-[340px] h-[214px] rounded-xl overflow-hidden border bg-[#FFFBF2] flex flex-col text-xs">
          <div className="px-4 py-2 font-bold bg-[#8B0D14] text-[#F6D77A]">{aido ? 'One Africa. One People. One Destiny.' : org}</div>
          <ul className="flex-1 px-4 py-2 list-disc list-inside">{BENEFITS.map((b) => <li key={b}>{b}</li>)}</ul>
          <div className="px-4 py-1 text-center font-bold" style={{ background: bg, color: fg }}>{m.memberNumber}</div>
        </div>
      </div>
      {m.certificateNumber && (
        <div className={`max-w-[760px] bg-[#FFFDF6] border-[10px] border-double border-[#B8860B] p-8 text-center space-y-2 ${printing === 'cert' ? 'print-me' : ''}`}>
          <p className="text-xl font-bold text-[#8B0D14]">{org}</p>
          <h2 className="text-2xl font-serif font-bold text-[#0B4A2E]">CERTIFICATE OF MEMBERSHIP</h2>
          <p>This is to certify that</p>
          <p className="text-3xl font-serif italic text-[#8B0D14]">{name}</p>
          <p>is a registered member of {org} in the category of</p>
          <p className="inline-block px-8 py-1 font-serif font-bold uppercase" style={{ background: bg, color: fg }}>{category}</p>
          {aido && <p className="text-sm italic">In recognition of commitment to Pan-African unity, cultural heritage, reparatory justice and the advancement of Africa and its diaspora.</p>}
          <div className="flex items-end justify-between gap-4 pt-4 text-xs text-left">
            <div>{code}<p>Certificate No. {m.certificateNumber}</p></div>
            <div className="text-right">
              <p className="border-t border-[#0F172A] pt-1">{aido ? <><b>HRH Ambassador Paul Jones</b><br />Global President</> : 'Authorised signatory'}</p>
              <p>Issued: {date(m.joinDate)}</p>
            </div>
          </div>
        </div>
      )}
      <div className="flex gap-3 text-sm">
        <button type="button" className="underline font-semibold" onClick={() => print('card')}>Print or save ID card</button>
        {m.certificateNumber && <button type="button" className="underline font-semibold" onClick={() => print('cert')}>Print or save certificate</button>}
      </div>
    </section>
  );
}
