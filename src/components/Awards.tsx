import React, { useEffect, useState } from 'react';

const button = 'block w-full rounded-lg bg-red-800 px-5 py-4 text-lg font-semibold text-white text-center disabled:opacity-50';

export function Awards({ slug, formId }: { slug: string; formId: string }) {
  const url = `/api/awards/${slug}/${formId}`;
  const [data, setData] = useState<any>(null);
  const [view, setView] = useState<'' | 'finalists' | 'vote'>('');
  const [contact, setContact] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    fetch(url).then(async (r) => (r.ok ? setData(await r.json()) : setMessage('These awards are not available yet.'))).catch(() => setMessage('Could not load. Check your connection.'));
  }, [url]);

  const vote = async (finalist: string) => {
    const r = await fetch(`${url}/vote`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ finalist, contact }) });
    const body = await r.json().catch(() => ({}));
    setMessage(r.ok ? 'Your vote is counted. Thank you.' : body.error || 'Vote not sent. Try again.');
  };
  const categories: string[] = [...new Set<string>((data?.finalists ?? []).map((f: any) => f.category))];

  return (
    <main className="min-h-screen bg-amber-50 text-slate-900 px-4 py-8">
      <div className="mx-auto max-w-md space-y-4">
        <h1 className="text-3xl font-bold">{data?.info.heading || data?.title || 'Awards'}</h1>
        {data?.info.tagline && <p>{data.info.tagline}</p>}
        {message && <p role="status" className="font-semibold">{message}</p>}
        {data && (
          <>
            {data.nominationsOpen ? <a className={button} href={`#/form/${slug}/${formId}`}>Nominate someone</a> : <p>Nominations have closed.</p>}
            <button className={button} onClick={() => setView('finalists')}>Meet the finalists</button>
            <button className={button} onClick={() => setView('vote')}>Cast your vote</button>
            <p className="text-sm">{data.info.closes && `Nominate by ${data.info.closes}. `}{data.info.event}</p>
            {view === 'vote' && !data.votingOpen && <p>Voting is not open yet.</p>}
            {view === 'vote' && data.votingOpen && (
              <label className="block">Your phone number or email
                <input className="w-full rounded border border-slate-400 bg-white p-3" value={contact} onChange={(e) => setContact(e.target.value)} />
              </label>
            )}
            {view && categories.length === 0 && <p>Finalists have not been announced yet.</p>}
            {view && categories.map((category) => (
              <section key={category}>
                <h2 className="font-bold border-b border-slate-400 py-2">{category}</h2>
                {data.finalists.filter((f: any) => f.category === category).map((f: any) => (
                  <div key={f.id} className="flex items-center justify-between gap-3 py-2">
                    {f.photo && <img src={`${url}/photo/${f.id}`} alt={f.name} loading="lazy" className="h-20 w-20 rounded-lg object-cover" />}
                    <span className="flex-1">{f.name}, {f.country}</span>
                    {view === 'vote' && data.votingOpen && <button className="rounded border border-red-800 px-4 py-2" onClick={() => vote(f.id)}>Vote</button>}
                  </div>
                ))}
              </section>
            ))}
          </>
        )}
      </div>
    </main>
  );
}
