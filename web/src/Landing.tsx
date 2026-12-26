/** The signed-out front page: what Genie does, one click into a demo profile, a looping recording and the real test results. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, go, rupees, type Meta, type User } from './api';
import { DIET, allergen, friendlyError } from './copy';
import { DishPhoto, Logo, PillButton, ThemeToggle, Tick, Tile, VegMark, cx } from './ui';

interface RunProof { passed: number; total: number; date: string; report: string }
interface FrontPage {
  demo: { name: string; diet: string; allergens: string[]; budget: number; city: string };
  proof: { genie: RunProof & { seconds_per_reply: number }; outside: RunProof | null; violations: number; conversations: number } | null;
}

const REPO = 'https://github.com/Sudhanshu-NITR/twiggy-genie';
const reportUrl = (r: RunProof) => `${REPO}/blob/main/evals/results/${r.report}`;

export function Landing({ meta, onAuthed }: { meta: Meta; onAuthed: (u: User) => void }) {
  const [page, setPage] = useState<FrontPage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { api<FrontPage>('/api/front-page').then(setPage).catch(() => {}); }, []);

  const tryDemo = async () => {
    setBusy(true); setError('');
    try { onAuthed((await api<{ user: User }>('/api/auth/demo', { body: {} })).user); }
    catch (e) { setError(friendlyError((e as Error).message)); setBusy(false); }
  };
  const d = page?.demo;

  return (
    <div className="min-h-screen px-4 lg:px-10 pt-4 lg:pt-5 pb-8 max-w-[1280px] mx-auto">
      <header className="flex items-center gap-3 h-11">
        <span className="flex items-center gap-2 min-w-0"><Logo /><span className="font-extrabold text-[17px] tracking-tight whitespace-nowrap">Twiggy Genie</span></span>
        <nav aria-label="Front page" className="ml-6 flex gap-6 text-[14px] font-semibold text-ink/70 max-md:hidden">
          <a href="#how" className="hover:text-ink">How it works</a>
          <Go to="/dev" className="hover:text-ink">For developers</Go>
        </nav>
        <div className="ml-auto flex items-center gap-2"><ThemeToggle /><PillButton size="sm" onClick={() => go('/login')}>Log in</PillButton></div>
      </header>

      <main>
        <div className="grid lg:grid-cols-12 gap-4 mt-4 lg:mt-6">
          <Tile span="lg:col-span-8" className="relative overflow-hidden flex flex-col justify-center lg:!p-12 lg:min-h-[580px]">
            {/* Composed with the food on the right and bare plaster under the words; on a phone there is no room for both. */}
            <img src="/hero-spread.webp" alt="" width={1536} height={1024} decoding="async" className="food-photo landing-photo object-left max-lg:hidden lg:absolute lg:inset-y-0 lg:left-9 lg:w-full lg:h-full" />
            <div className="relative">
              <h1 className="text-balance text-[38px] sm:text-[48px] lg:text-[60px] font-extrabold tracking-tight leading-[1.03] lg:max-w-[440px]">Tell Genie what you're craving.</h1>
              <p className="mt-4 lg:mt-5 text-[16px] lg:text-[18px] text-ink/70 text-pretty lg:max-w-[340px]">It finds the food, keeps to your diet and budget, and never orders without your yes.</p>
              <div className="mt-6 lg:mt-8 flex gap-3 flex-wrap items-center">
                <PillButton kind="primary" size="lg" disabled={busy} onClick={() => void tryDemo()} className="max-sm:w-full lg:!h-13 lg:!px-7 lg:!text-[15px]">{busy ? 'Setting the table…' : 'Try as a customer'}</PillButton>
                <a href="#tested" className="btn-secondary h-12 lg:h-13 px-6 inline-flex items-center justify-center text-[14px] font-bold max-sm:w-full">See how it's tested</a>
              </div>
              {/* The line is always there, so the page does not jump when the profile arrives. */}
              <p className="mt-4 text-[13px] text-ink/70 min-h-[20px] lg:max-w-[300px]">
                {d && <>No sign-up. You'll be {d.name}: {(DIET[d.diet]?.name ?? d.diet).toLowerCase()}, no {d.allergens.map(allergen).join(' or ')}, {rupees(d.budget)} an order, in {d.city}.</>}
              </p>
              {error && <p role="alert" className="mt-2 text-chilli-ink font-semibold text-[13px]">{error}</p>}
            </div>
          </Tile>
          <Tile span="lg:col-span-4" label="Demo" className="!bg-amber-bg flex flex-col items-center justify-center gap-3"><Demo /></Tile>
        </div>

        <h2 id="how" className="scroll-mt-6 text-[24px] lg:text-[28px] font-extrabold tracking-tight mt-10 lg:mt-14 mb-4">How it works</h2>
        <ol className="grid lg:grid-cols-12 gap-4">
          <Step n={1} span="lg:col-span-4" photo="Masala Dosa" title="Just say it">Type it or speak it, in English or Hinglish. “Kuch teekha, 300 ke andar” is enough.</Step>
          <Step n={2} span="lg:col-span-5" photo="Veg Thali" title="Genie checks everything">
            <span className="flex flex-wrap gap-x-4 gap-y-1.5 text-ink font-semibold">
              {['Diet', 'Allergies', 'Budget', 'Delivery time'].map((x) => <span key={x} className="inline-flex items-center gap-1.5"><Tick size={16} />{x}</span>)}
            </span>
          </Step>
          <Step n={3} span="lg:col-span-3" photo="Gulab Jamun" title="You say yes">Nothing is ordered before that. Above {rupees(meta.high_value_threshold)}, Genie asks twice.</Step>
        </ol>

        {page?.proof && <ProofStrip proof={page.proof} />}

        <div className="grid lg:grid-cols-12 gap-4 mt-4">
          <Tile span="lg:col-span-7" className="flex flex-col">
            <div className="label">For customers</div>
            <h2 className="text-[24px] lg:text-[30px] font-extrabold tracking-tight mt-2 leading-tight">Order dinner in one message</h2>
            <div className="mt-5 grid grid-cols-3 gap-2 lg:gap-3">
              {['Hyderabadi Chicken Biryani', 'Paneer Butter Masala', 'Rasmalai'].map((n) => <DishPhoto key={n} name={n} width={240} height={128} rounded="rounded-inner" className="w-full h-24 lg:h-32" />)}
            </div>
            <div className="mt-5 flex items-center gap-x-4 gap-y-2 flex-wrap"><PillButton onClick={() => go('/signup')}>Create your account</PillButton><span className="text-[13px] text-ink/70">Tell Genie how you eat once, and it remembers.</span></div>
          </Tile>
          <Tile span="lg:col-span-5" className="flex flex-col !bg-ink text-on-ink dark:!bg-tile-2 dark:text-ink dark:border dark:border-line">
            <div className="label !text-saffron">For developers</div>
            <h2 className="text-[24px] lg:text-[30px] font-extrabold tracking-tight mt-2 leading-tight">Use Twiggy inside your AI assistant</h2>
            <ul className="mt-5 flex flex-col gap-2 text-[14px] font-medium">
              {['Finds dishes that fit the food rules', 'Builds the cart and shows the total', 'Stops and waits for a yes'].map((x) => <li key={x} className="flex items-center gap-2.5"><Tick size={18} />{x}</li>)}
            </ul>
            <div className="mt-auto pt-5"><PillButton onClick={() => go('/dev')}>Open the developer console</PillButton></div>
          </Tile>
        </div>
      </main>

      <footer className="mt-8 flex flex-wrap justify-center gap-x-5 gap-y-2 text-[13px] text-ink/70">
        <span>A demo: no real food is delivered and nobody is charged.</span>
        <Go to="/dev" className="underline underline-offset-2 hover:text-ink">For developers</Go>
        <a href={REPO} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink">Source code</a>
      </footer>
    </div>
  );
}

/** A real link (it can be opened in a new tab) that stays inside the app on a plain click. */
function Go({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  return <a href={to} className={className} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(to); }}>{children}</a>;
}

/** On a phone the photo sits beside the words, so all three steps fit on about one screen. */
function Step({ n, span, photo, title, children }: { n: number; span: string; photo: string; title: string; children: ReactNode }) {
  return (
    <li className={cx('tile overflow-hidden flex lg:flex-col min-w-0', span)}>
      <DishPhoto name={photo} width={420} height={160} className="w-28 sm:w-40 lg:w-full shrink-0 self-stretch lg:h-40 max-lg:min-h-[128px]" />
      <div className="p-4 lg:p-6 min-w-0">
        <p className="text-[13px] font-bold text-ink/70" aria-hidden>{n}</p>
        <h3 className="text-[17px] lg:text-[20px] font-extrabold tracking-tight">{title}</h3>
        <div className="text-[14px] text-ink/70 mt-1.5">{children}</div>
      </div>
    </li>
  );
}

function ProofStrip({ proof }: { proof: NonNullable<FrontPage['proof']> }) {
  const { genie, outside } = proof;
  const day = new Date(genie.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <section id="tested" aria-labelledby="tested-h" className="tile mt-4 p-5 lg:px-10 lg:py-8 scroll-mt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="tested-h" className="text-[17px] font-extrabold">Tested, misses included</h2>
        <a href={reportUrl(genie)} target="_blank" rel="noreferrer" className="text-[13px] font-bold underline underline-offset-2">See the full results</a>
      </div>
      <dl className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-6">
        <Stat value={genie.passed} of={genie.total} label="food requests Genie handled correctly" />
        {outside && <Stat value={outside.passed} of={outside.total} label="handled correctly by a different AI assistant ordering through Twiggy" />}
        <Stat value={proof.violations} tone={proof.violations === 0} label={`food rules broken or orders placed without a yes, in ${proof.conversations} conversations`} />
        <Stat value={genie.seconds_per_reply} unit="s" label="for Genie to reply, on average" />
      </dl>
      <p className="mt-5 text-[12px] text-ink/70">Read from our latest full test runs, {day}. The customers in them are scripted.</p>
    </section>
  );
}
function Stat({ value, of, unit, label, tone }: { value: number; of?: number; unit?: string; label: string; tone?: boolean }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="text-[13px] text-ink/70 mt-2 max-w-[230px]">{label}</dt>
      <dd className={cx('text-[36px] lg:text-[44px] font-extrabold tracking-tight leading-none', tone && 'text-leaf-ink')}>{value}{of !== undefined && <span className="text-[20px] lg:text-[24px] text-mute"> / {of}</span>}{unit && <span className="text-[20px] lg:text-[24px] text-mute"> {unit}</span>}</dd>
    </div>
  );
}

// Whatever is in web/src/demo at build time. Nothing there means no request for a missing file, just the still chat.
const first = (files: Record<string, string>) => Object.values(files)[0];
const MP4 = first(import.meta.glob<string>('./demo/*.mp4', { eager: true, query: '?url', import: 'default' }));
const WEBM = first(import.meta.glob<string>('./demo/*.webm', { eager: true, query: '?url', import: 'default' }));
const POSTER = first(import.meta.glob<string>('./demo/*.{webp,jpg,jpeg,png}', { eager: true, query: '?url', import: 'default' }));

function Demo() {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [wide, setWide] = useState(false);
  const has = (MP4 || WEBM) && !failed;
  useEffect(() => {
    // People who asked their device for less motion get the first frame and a play button.
    if (has && !matchMedia('(prefers-reduced-motion: reduce)').matches) video.current?.play().catch(() => {});
  }, [has]);

  if (!has) return <><Phone><StillChat /></Phone><p className="text-[12px] font-semibold text-amber-fg">What a chat looks like</p></>;
  const el = (
    <video ref={video} muted loop playsInline preload="metadata" poster={POSTER} aria-label="A recording of someone ordering dinner with Genie"
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onLoadedMetadata={(e) => setWide(e.currentTarget.videoWidth > e.currentTarget.videoHeight)}
      className={cx('block w-full', wide ? 'rounded-card' : 'h-full object-cover object-top')}>
      {WEBM && <source src={WEBM} type="video/webm" />}
      {/* The last source failing is what tells us that none of them can play. */}
      {MP4 && <source src={MP4} type="video/mp4" onError={() => setFailed(true)} />}
    </video>
  );
  return (
    <>
      <Phone bare={wide}>{el}</Phone>
      <button type="button" onClick={() => { const v = video.current; if (v) { if (v.paused) void v.play().catch(() => {}); else v.pause(); } }} className="chip px-4 h-9 text-[12px]">{playing ? 'Pause demo' : 'Play demo'}</button>
    </>
  );
}

/** One element for both shapes, so finding out that the recording is sideways does not remount and restart it. */
function Phone({ bare, children }: { bare?: boolean; children: ReactNode }) {
  return <div className={bare ? 'w-full' : 'w-[250px] aspect-[390/800] rounded-[36px] border-[6px] border-ink dark:border-line bg-cream overflow-hidden'}>{children}</div>;
}

/** Stands in for the recording. The dishes, prices and times are real ones from the Pune menu. */
function StillChat() {
  const me = 'self-end bg-ink text-on-ink rounded-[16px] rounded-br-[5px] px-3 py-2 max-w-[85%]';
  const genie = 'self-start bg-tile border border-line rounded-[16px] rounded-bl-[5px] px-3 py-2 max-w-[92%]';
  return (
    <div className="h-full flex flex-col gap-2.5 p-3 pt-4 text-[12px] font-medium leading-snug">
      <p className="flex items-center gap-2 font-extrabold text-[13px] pb-2.5 border-b border-line"><Logo size={22} />Genie</p>
      <p className={me}>kuch paneer wala, 300 ke andar, jaldi</p>
      <div className="grid grid-cols-2 gap-2">
        {([['Kadai Paneer', 228, 18, true], ['Chilli Paneer', 184, 43, false]] as const).map(([name, price, min, pick]) => (
          <div key={name} className={cx('bg-tile rounded-inner overflow-hidden border', pick ? 'border-leaf ring-2 ring-leaf/25' : 'border-line')}>
            <DishPhoto name={name} width={110} height={72} className="w-full h-[72px]" />
            <div className="p-2"><b className="flex items-center gap-1 text-[11.5px] whitespace-nowrap"><VegMark type="veg" size={10} />{name}</b><span className="text-ink/70 text-[11px]">{rupees(price)} · {min} min</span></div>
          </div>
        ))}
      </div>
      <p className={genie}>Kadai Paneer is quicker: {rupees(228)}, about 18 minutes. Shall I place it?</p>
      <p className={me}>haan, kar do</p>
      <p className="self-start bg-leaf-bg text-leaf-ink rounded-[16px] rounded-bl-[5px] px-3 py-2 font-bold">✓ Order placed. Arrives in 18 min</p>
      <p aria-hidden className="input !rounded-full mt-auto px-3.5 py-2.5 text-mute">Ask Genie for anything…</p>
    </div>
  );
}
