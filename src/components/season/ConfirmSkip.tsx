"use client";

export type SkipKind = "match" | "innings" | "next";

const COPY: Record<
  SkipKind,
  { kicker: string; title: string; body: string; confirm: string }
> = {
  next: {
    kicker: "Fast-sim",
    title: "Simulate this match?",
    body: "The toss, tactics and every ball will be played by the engine. You will jump straight to the result.",
    confirm: "Simulate match",
  },
  match: {
    kicker: "Fast-sim",
    title: "Simulate the rest of the match?",
    body: "The remaining balls, Impact Player calls and any Super Over will be resolved instantly.",
    confirm: "Simulate rest of match",
  },
  innings: {
    kicker: "Fast-forward",
    title: "Simulate the rest of this innings?",
    body: "The remaining overs of this innings will be played instantly. You can still manage the next innings.",
    confirm: "Fast-forward innings",
  },
};

export function ConfirmSkip({
  kind,
  onCancel,
  onConfirm,
}: {
  kind: SkipKind;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const copy = COPY[kind];
  return (
    <div
      className='sn-modal-backdrop'
      role='dialog'
      aria-modal='true'
      aria-labelledby='sn-skip-title'
      onClick={onCancel}>
      <div className='sn-modal' onClick={(e) => e.stopPropagation()}>
        <div className='sn-kicker'>{copy.kicker}</div>
        <h2 id='sn-skip-title' className='sn-modal-title'>
          {copy.title}
        </h2>
        <p className='sn-modal-copy'>{copy.body}</p>
        <div className='sn-modal-actions'>
          <button
            type='button'
            className='sn-btn is-ghost'
            autoFocus
            onClick={onCancel}>
            Keep playing
          </button>
          <button type='button' className='sn-btn is-primary' onClick={onConfirm}>
            {copy.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
