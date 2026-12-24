import React, { useState } from 'react';
import {
  AccusationSlip, BlackCatToken, Button, CandleStage, Ledger, NameRoll, Peek, PeekStripFace, PipLegend,
  RecordFact, RolePip, RolePips, RoomCode, RunningHead, TryalBack, TryalCard, TryalFace, WaxSeal,
  StageActions, BandRow, Sheet, SeatChip,
} from './index';
import type { Phase } from './types';

/**
 * Dev-only gallery. Mount it when the URL has ?gallery, e.g.
 *   if (new URLSearchParams(location.search).has('gallery')) return <Gallery/>;
 * All names are invented.
 */
const NAMES = ['Mercy Wren', 'Josiah Crane', 'Temperance Bligh', 'Ezra Holt', 'Patience Marsh', 'Gideon Fairweather', 'Hannah Pell', 'Silas Thorne', 'Ruth Ashby', 'Caleb Penrose'];

export const Gallery: React.FC = () => {
  const [phase, setPhase] = useState<Phase>('day');
  const [progress, setProgress] = useState(0.3);
  const [revealed, setRevealed] = useState(false);
  const [pick, setPick] = useState<string | null>('n1');
  const [many, setMany] = useState(false);
  const [sheet, setSheet] = useState(false);
  const night = phase === 'night';

  const rows = NAMES.slice(0, many ? 10 : 6).map((name, i) => ({
    id: `n${i}`,
    name,
    you: i === 5,
    dead: i === 4,
    status: i === 0 ? 'accusing' : i === 1 ? 'accused, waiting' : i === 4 ? 'taken, night 1' : i === 3 ? 'offline' : undefined,
    tone: (i === 0 ? 'accusing' : i === 1 ? 'accused' : i === 3 ? 'offline' : 'plain') as 'accusing' | 'accused' | 'offline' | 'plain',
    pips: night ? undefined : <RolePips roles={i === 4 ? ['NOT_A_WITCH', 'NOT_A_WITCH', 'CONSTABLE'] : ['NOT_A_WITCH', 'HIDDEN', 'HIDDEN']} separateAfter={i === 4 ? undefined : 1} size={20} />,
  }));

  return (
    <CandleStage
      phase={phase}
      progress={progress}
      header={<RunningHead phase={phase} title={phase === 'night' ? 'The second night' : phase === 'end' ? 'The candle is out' : phase === 'lobby' ? 'Before the first day' : 'The second day'} seat={<SeatChip name="Gideon Fairweather" host onClick={() => setSheet(true)} />} />}
    >
      <StageActions zone="host">
        {night ? <Button variant="primary" disabled>Waiting for 3 to seal</Button>
          : phase === 'end' ? <Button variant="primary">Play again</Button>
          : <BandRow><Button variant="quiet" onClick={() => setSheet(true)}>Start conspiracy</Button><Button variant="primary">Start the night</Button></BandRow>}
      </StageActions>
      {night && (
        <StageActions zone="screen">
          <Button variant="night-outline" icon={<WaxSeal size={26} />}>Seal my choice: Mercy Wren</Button>
        </StageActions>
      )}
      <Sheet open={sheet} title="Start the conspiracy?" onDismiss={() => setSheet(false)}
        actions={<><Button variant="primary" onClick={() => setSheet(false)}>Start conspiracy</Button><Button variant="quiet" onClick={() => setSheet(false)}>Cancel</Button></>}>
        <p>Everyone takes one hidden card from the player on their left.</p>
      </Sheet>
      <h1 className="oc-h1">Component gallery</h1>
      <p className="oc-lede" style={{ marginTop: 8 }}>Dev only. Every piece of the By One Candle kit.</p>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
        {(['lobby', 'day', 'night', 'end'] as Phase[]).map((p) => (
          <Button key={p} small variant={p === phase ? 'night-outline' : 'quiet'} onClick={() => setPhase(p)}>{p}</Button>
        ))}
      </div>
      <label className="oc-small" style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 12 }}>
        Candle burnt {Math.round(progress * 100)}%
        <input type="range" min={0} max={1} step={0.05} value={progress} onChange={(e) => setProgress(Number(e.target.value))} />
      </label>

      <h2 className="oc-label" style={{ marginTop: 24 }}>Room code</h2>
      <RoomCode code="K7R4" />
      <div style={{ marginTop: 8 }}><RoomCode code="K7R4" size="sm" /></div>

      <h2 className="oc-label" style={{ marginTop: 24 }}>Your Tryal cards (press and hold)</h2>
      <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
        <Peek label="Hold to read your first card" style={{ width: 150, aspectRatio: '166 / 226' }} cover={<TryalBack />} secret={<TryalFace type="WITCH" />} />
        <Peek label="Hold to read your second card" style={{ width: 150, aspectRatio: '166 / 226' }} cover={<TryalBack />} secret={<TryalFace type="NOT_A_WITCH" />} />
        <Peek label="Hold to read your third card" style={{ width: 150, aspectRatio: "166 / 226" }} cover={<TryalBack />} secret={<TryalFace type="CONSTABLE" />} />
      </div>

      <h2 className="oc-label" style={{ marginTop: 24 }}>Turned before the court</h2>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', marginTop: 8 }}>
        <TryalCard type="CONSTABLE" revealed={revealed} sealed />
        <TryalCard type="NOT_A_WITCH" revealed size="sm" />
        <TryalCard type="WITCH" revealed size="sm" />
        <TryalCard type="WITCH" revealed={false} size="xs" />
      </div>
      <div style={{ marginTop: 10, maxWidth: 220 }}><Button small variant="quiet" onClick={() => setRevealed((v) => !v)}>{revealed ? 'Turn face down' : 'Turn the card'}</Button></div>

      <h2 className="oc-label" style={{ marginTop: 24 }}>Where you stand (night strip)</h2>
      <Peek variant="strip" label="Hold to see where you stand" hint={<>Hold here to see where you stand</>} secret={<PeekStripFace>You stand with the town. Your pick has no effect.</PeekStripFace>} style={{ marginTop: 8 }} />

      <h2 className="oc-label" style={{ marginTop: 24 }}>Pips</h2>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8 }}>
        <RolePip role="NOT_A_WITCH" /><RolePip role="CONSTABLE" /><RolePip role="WITCH" /><RolePip role="HIDDEN" />
        <RolePip role="WITCH" size={32} />
      </div>
      <PipLegend className="" />

      <h2 className="oc-label" style={{ marginTop: 24 }}>Tokens</h2>
      <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginTop: 8 }}>
        <BlackCatToken /><WaxSeal size={44} stamp delay={300} label="On the record" />
      </div>

      <AccusationSlip accuser="Mercy Wren" accused="Josiah Crane" note="Waiting for Josiah to accept. Then Mercy picks one of his cards to turn." sealed>
        <div style={{ display: 'flex', gap: 8 }}>
          <TryalCard type="WITCH" revealed={false} size="xs" />
          <TryalCard type="WITCH" revealed={false} size="xs" />
          <TryalCard type="WITCH" revealed={false} size="xs" />
        </div>
      </AccusationSlip>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 16 }}>
        <span className="oc-label">The town</span>
        <Button small variant="quiet" onClick={() => setMany((v) => !v)}>{many ? '6 players' : '10 players'}</Button>
      </div>
      <NameRoll
        rows={rows}
        columns={night ? 'auto' : 1}
        onSelect={night ? setPick : undefined}
        selectedId={pick}
        showMark={night}
      />

      <RecordFact>The court of oyer and terminer first sat in June 1692. The governor dissolved it that October.</RecordFact>

      <h2 className="oc-label" style={{ marginTop: 24 }}>The ledger</h2>
      <Ledger rows={[{ label: 'Days the court sat', value: 3 }, { label: 'Hanged at trial', value: 2 }, { label: 'Taken in the night', value: 3 }]} />
    </CandleStage>
  );
};

export default Gallery;
