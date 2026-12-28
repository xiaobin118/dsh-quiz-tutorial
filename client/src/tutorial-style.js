const tutorialStyles = `
.dsht-tutorial { margin: 0 auto; max-width: 1060px; padding: clamp(14px, 3vw, 36px); }
.dsht-tutorial :is(h1,h2,h3,p) { margin: 0; }
.dsht-tutorial h1 { font-size: 23px; line-height: 1.4; }
.dsht-tutorial h2 { font-size: 17px; }
.dsht-tutorial .tut-layout { display: grid; grid-template-columns: minmax(0, 2fr) minmax(245px, 1fr); gap: 18px; align-items: start; }
.dsht-tutorial :is(.tut-card,.tut-stack,label) { display: grid; gap: 12px; min-width: 0; }
.dsht-tutorial .tut-card { border: 1px solid var(--teacher-line); border-radius: 16px; padding: clamp(14px, 2vw, 24px); background: var(--dsw-alias-bg-layer-1); }
.dsht-tutorial .tut-source { padding: 14px; border-inline-start: 3px solid var(--teacher-accent); background: var(--teacher-tint); border-radius: 10px; }
.dsht-tutorial .tut-source pre { max-height: 18rem; overflow: auto; margin: 0; font: 14px/1.7 ui-monospace, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
.dsht-tutorial .tut-source .tut-line { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 12px; }
.dsht-tutorial .tut-source .tut-line small { color: var(--teacher-accent); user-select: none; }
.tut-lab-return { max-width: 1080px; margin: 0 auto; padding: 14px clamp(12px, 3vw, 30px) 0; }
.dsht-tutorial .tut-response { white-space: pre-wrap; background: var(--teacher-tint); padding: 14px; border-radius: 12px; }
.dsht-tutorial .tut-tag { color: var(--teacher-accent); font-weight: 600; }
.dsht-tutorial small { font-size: 13px; color: var(--teacher-muted); }
.dsht-tutorial label { gap: 6px; }
.dsht-tutorial label:has([type=checkbox]) { display: flex; align-items: center; }
.dsht-tutorial :is(input:not([type=checkbox]),textarea,select) { font: inherit; padding: 9px 12px; width: 100%; color: inherit; border: 1px solid var(--teacher-line); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); }
.dsht-tutorial textarea { resize: vertical; min-height: 82px; }
.dsht-tutorial summary { cursor: pointer; padding-block: 6px; color: var(--teacher-accent); }
.dsht-tutorial [role=alert] { color: var(--dsw-alias-state-error-primary); }
.dsht-tutorial ol { margin: 0; padding-inline-start: 22px; line-height: 2; }
.dsht-tutorial.tut-stack { display: grid; gap: 16px; }
.dsht-tutorial { container: tutorial / inline-size; }
.dsht-tutorial .tut-card {
  --tut-pad: clamp(16px, 2.7cqi, 28px);
  padding: var(--tut-pad); gap: 18px; border-radius: 19px;
  box-shadow: 0 4px 16px color-mix(in srgb, var(--dsw-alias-label-primary) 3%, transparent);
}
.dsht-tutorial :is(.tut-path,.tut-meta,.tut-path span,.tut-step,.tut-hero small,.tut-share strong,.tut-bottom) {
  display: flex; align-items: center; gap: 9px; flex-wrap: wrap;
}
.dsht-tutorial .tut-path, .dsht-tutorial .tut-bottom { justify-content: space-between; }
.dsht-tutorial .tut-path { color: var(--teacher-muted); font-size: 13px; }
.dsht-tutorial .tut-path svg:first-child, .dsht-tutorial .tut-step svg, .dsht-tutorial .tut-share svg { color: var(--teacher-accent); }
.dsht-tutorial .tut-hero {
  margin: calc(-1 * var(--tut-pad)); margin-bottom: 0; padding: 23px 24% 23px var(--tut-pad);
  border-radius: 18px 18px 0 0; display: grid; gap: 9px; position: relative;
  border-bottom: 1px solid var(--teacher-line); background: linear-gradient(109deg,
    var(--teacher-tint), transparent 57%, var(--teacher-tint));
}
.dsht-tutorial .tut-hero small { font-size: 12px; font-variant-numeric: tabular-nums; }
.dsht-tutorial .tut-hero small svg { width: 15px; height: 15px; }
.dsht-tutorial .tut-orbits { position: absolute; inset: 10% 1% auto auto; height: 80%; width: 24%; color: var(--teacher-accent); }
.dsht-tutorial .tut-status { display: inline-flex; align-items: center; gap: 6px; color: var(--teacher-accent); font-size: 12px; font-weight: 650; }
.dsht-tutorial .tut-status::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.dsht-tutorial h1 { font-size: clamp(22px, 2.6cqi, 28px); letter-spacing: -.025em; text-wrap: balance; }
.dsht-tutorial .tut-prompt { font-size: 16px; line-height: 1.8; padding: 0 0 5px; background: none; }
.dsht-tutorial .tut-stack { gap: 15px; }
.dsht-tutorial label { font-weight: 550; }
.dsht-tutorial :is(textarea,input:not([type=checkbox]),select) { font-weight: 400; line-height: 1.65; }
.dsht-tutorial :is(textarea,input,select):focus-visible { outline: 2px solid var(--teacher-accent); outline-offset: 2px; }
.dsht-tutorial textarea { padding: 12px 15px; background: color-mix(in srgb, var(--dsw-alias-bg-base) 60%, transparent); }
.dsht-tutorial .tut-extra { font-size: 13px; }
.dsht-tutorial .tut-extra[open] { flex: 1 0 100%; min-width: 0; }
.dsht-tutorial .tut-extra[open] summary { margin-bottom: 5px; }
.dsht-tutorial .tut-share { gap: 9px; border-top: 1px solid var(--teacher-line); padding-top: 16px; }
.dsht-tutorial .tut-share strong { font-weight: 600; }
.dsht-tutorial .tut-share button { color: var(--teacher-accent); }
.dsht-tutorial .tut-bottom { border-top: 1px solid var(--teacher-line); padding-top: 15px; }
.dsht-tutorial .tut-bottom button:not(.dsht-primary), .dsht-tutorial [data-action=delete] {
  border-color: transparent; color: var(--teacher-muted); padding: 5px;
}
.dsht-tutorial .tut-bottom button:hover, .dsht-tutorial [data-action=delete]:hover { color: var(--teacher-accent); }
.dsht-tutorial ol { padding: 0; list-style: none; counter-reset: objective; }
.dsht-tutorial li { display: flex; position: relative; gap: 14px; padding-block: 7px; align-items: center; }
.dsht-tutorial li::before {
  counter-increment: objective; content: counter(objective, decimal-leading-zero);
  display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; font-size: 12px;
  background: var(--dsw-alias-fill-l1); font-variant-numeric: tabular-nums;
}
.dsht-tutorial .tut-tag::before { background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-inverted); }
.dsht-tutorial li:not(:last-child)::after { content: ''; position: absolute; inset: calc(50% + 15px) auto auto 15px; height: 14px; border-left: 1px solid var(--teacher-line); }
.dsht-tutorial aside .tut-card { gap: 12px; }
.dsht-tutorial [role=alert] { background: var(--dsw-alias-bg-layer-1); padding: 10px; border-inline-start: 3px solid currentColor; }
@container tutorial (max-width: 740px) {
  .dsht-tutorial .tut-layout { grid-template-columns: minmax(0,1fr); }
  .dsht-tutorial .tut-path > small, .dsht-tutorial .tut-orbits { display: none; }
  .dsht-tutorial .tut-hero { padding: var(--tut-pad); }
  .dsht-tutorial .tut-card { gap: 14px; }
  .dsht-tutorial .dsht-actions button { padding: 7px 9px; }
}
`
