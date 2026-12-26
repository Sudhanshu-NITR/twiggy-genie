/** The results of the latest full test runs, read live from the server. Developer side only: customers get the trust strip on the front page. */
import { useEffect, useState } from 'react';
import { api } from './api';
import { cx } from './ui';

interface RunProof { passed: number; total: number; date: string; report: string }
interface Proof { genie: RunProof & { seconds_per_reply: number }; outside: RunProof | null; violations: number; conversations: number }

export const REPO = 'https://github.com/Sudhanshu-NITR/twiggy-genie';
const reportUrl = (r: RunProof) => `${REPO}/blob/main/evals/results/${r.report}`;

/** Shows nothing until the numbers arrive, and nothing at all if the server has no saved runs. */
export function TestResults() {
  const [proof, setProof] = useState<Proof | null>(null);
  useEffect(() => { api<{ proof: Proof | null }>('/api/proof').then((r) => setProof(r.proof)).catch(() => {}); }, []);
  return proof && <ProofStrip proof={proof} />;
}

function ProofStrip({ proof }: { proof: Proof }) {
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
      <p className="mt-5 text-[12px] text-ink/70">Read from our latest full test runs, {day}. The customers in them are scripted or played by a second AI model.</p>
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
