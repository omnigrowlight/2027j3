import fs from 'fs';
import path from 'path';

export function cleanAwards(a: any) {
  const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 200) : '');
  const pick = (o: any, keys: string[]) => Object.fromEntries(keys.map((k) => [k, text(o?.[k])]));
  return { ...pick(a, ['heading', 'tagline', 'event', 'closes', 'voteOpens', 'voteCloses', 'tz']), map: pick(a.map, ['category', 'nominee', 'country', 'age', 'guardian', 'photo']) };
}

const end = (a: any, date: string) => Date.parse(`${date}T23:59:59${a.tz || '+02:00'}`);
const start = (a: any, date: string) => Date.parse(`${date}T00:00:00${a.tz || '+02:00'}`);
const nominating = (a: any) => !a.closes || Date.now() <= end(a, a.closes);
const voting = (a: any) => Boolean(a.voteOpens && a.voteCloses) && Date.now() >= start(a, a.voteOpens) && Date.now() <= end(a, a.voteCloses);

export function awardError(form: any, answers: { value: string }[]): string {
  const a = form.awards;
  if (!a) return '';
  if (!nominating(a)) return 'Nominations have closed.';
  const index = (id: string) => form.fields.findIndex((f: any) => f.id === id);
  const age = index(a.map?.age);
  // The first option of the age question is the under-age one.
  if (age >= 0 && answers[age].value === form.fields[age].options?.[0] && !answers[index(a.map?.guardian)]?.value) {
    return 'Ask a parent, guardian or teacher to help, and enter their name.';
  }
  return '';
}

export function registerAwards(app: any, findForm: (slug: string, formId: string) => any, dir: string, owns: (req: any, res: any) => any, uploadDir: (tenantId: string) => string) {
  // The stored picture for a nomination, if the photo question holds a JPG or PNG.
  const photoFile = (c: any, s: any): string => {
    const label = c.form.fields.find((f: any) => f.id === c.form.awards.map?.photo)?.label;
    const file = s.answers.find((a: any) => a.label === label)?.file ?? '';
    return /\.(jpg|png)$/.test(file) ? file : '';
  };
  const file = path.join(dir, 'award-votes.json');
  const read = (): Record<string, string> => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {});
  // A finalist is a nomination the committee has marked Approved. Only name, country and category are public.
  const finalists = (c: any) =>
    (c.store.submissions?.[c.tenant.id] ?? [])
      .filter((s: any) => s.formId === c.form.id && s.status === 'Approved')
      .map((s: any) => {
        const at = (key: string) => {
          const label = c.form.fields.find((f: any) => f.id === c.form.awards.map?.[key])?.label;
          return s.answers.find((a: any) => a.label === label)?.value ?? '';
        };
        return { id: s.id, name: at('nominee'), country: at('country'), category: at('category'), photo: Boolean(photoFile(c, s)) };
      });
  const find = (req: any, res: any) => {
    const c = findForm(req.params.slug, req.params.formId);
    const live = c && (c.form.publishedSnapshot ? { ...c.form.publishedSnapshot, id: c.form.id } : c.form.publishStatus === 'draft' ? null : c.form);
    if (live?.awards) return { ...c, form: live };
    res.status(404).json({ error: 'Awards not found.' });
    return null;
  };

  app.get('/api/awards/:slug/:formId', (req: any, res: any) => {
    const c = find(req, res);
    if (c) res.json({ finalists: finalists(c), info: c.form.awards, title: c.form.title, votingOpen: voting(c.form.awards), nominationsOpen: nominating(c.form.awards) });
  });

  // Public only while the nomination is a finalist.
  app.get('/api/awards/:slug/:formId/photo/:id', (req: any, res: any) => {
    const c = find(req, res);
    if (!c) return;
    const s = (c.store.submissions?.[c.tenant.id] ?? []).find((x: any) => x.id === req.params.id && x.formId === c.form.id && x.status === 'Approved');
    const file = s && photoFile(c, s);
    if (!file) return res.status(404).end();
    res.set('X-Content-Type-Options', 'nosniff');
    res.sendFile(path.resolve(uploadDir(c.tenant.id), file), { dotfiles: 'allow' });
  });

  app.post('/api/awards/:slug/:formId/vote', (req: any, res: any) => {
    const c = find(req, res);
    if (!c) return;
    if (!voting(c.form.awards)) return res.status(403).json({ error: 'Voting is not open.' });
    const pick = finalists(c).find((f: any) => f.id === req.body?.finalist);
    const raw = String(req.body?.contact ?? '').trim().toLowerCase();
    const contact = raw.includes('@') ? raw : raw.replace(/\D+/g, '').slice(-9);
    if (!pick || contact.length < 7) return res.status(400).json({ error: 'Enter your phone number or email.' });
    const votes = read();
    const key = `${c.form.id}|${pick.category}|${contact}`;
    if (votes[key]) return res.status(409).json({ error: 'You have already voted in this category.' });
    votes[key] = pick.id;
    fs.writeFileSync(file, JSON.stringify(votes));
    res.status(201).json({ voted: true });
  });

  // Vote counts, for the signed-in workspace that owns the form.
  app.get('/api/forms/:tenantId/awards/:formId/results', (req: any, res: any) => {
    const own = owns(req, res);
    if (!own) return;
    const form = own.store.forms?.[own.tenant.id]?.find((f: any) => f.id === req.params.formId);
    if (!form?.awards) return res.status(404).json({ error: 'Publish the awards form first.' });
    const c = { ...own, form };
    const votes = Object.entries(read()).filter(([k]) => k.startsWith(`${c.form.id}|`));
    res.json(finalists(c).map((f: any) => ({ ...f, votes: votes.filter(([, id]) => id === f.id).length })));
  });
}
