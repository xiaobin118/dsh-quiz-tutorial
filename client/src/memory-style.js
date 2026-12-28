const memoryStyles = `
.dsht-tools-heading { margin: 2px 0 -10px; }
.dsht-memory { max-width: 1080px; margin: 0 auto; padding: clamp(16px, 3vw, 36px); display: grid; gap: 18px; container: memory / inline-size; }
.dsht-memory :is(h1,h2,p) { margin: 0; }
.dsht-memory h1 { font-size: 28px; letter-spacing: -.03em; }
.dsht-memory h2 { font-size: 17px; }
.dsht-memory small { color: var(--teacher-muted); font-size: 13px; }
.dsht-memory :is(.mem-columns, .mem-stack, .mem-card, form, label) { display: grid; gap: 14px; min-width: 0; align-content: start; }
.dsht-memory .mem-columns { grid-template-columns: minmax(0, 1.8fr) minmax(280px, 1fr); gap: 20px; }
.dsht-memory .mem-card { border: 1px solid var(--teacher-line); background: var(--dsw-alias-bg-layer-1); padding: clamp(16px, 2.5cqi, 24px); border-radius: 16px; }
.dsht-memory .mem-metrics {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border-radius: 16px;
  background: linear-gradient(110deg, var(--teacher-tint), transparent), var(--dsw-alias-bg-layer-1);
  padding: 20px 0; border: 1px solid var(--teacher-line);
}
.mem-metrics div { display: grid; padding-inline: clamp(10px, 3cqi, 30px); font-size: 13px; }
.mem-metrics div + div { border-inline-start: 1px solid var(--teacher-line); }
.mem-metrics strong { color: var(--teacher-accent); font-size: 28px; font-variant-numeric: tabular-nums; }
.dsht-memory .mem-skill { padding-top: 10px; border-top: 1px solid var(--teacher-line); }
.mem-skill summary { cursor: pointer; font-size: 14px; }
.mem-skill summary :is(span,b) { display: inline-block; margin-inline-start: 12px; color: var(--teacher-accent); font-size: 13px; }
.mem-skill p { padding-top: 8px; font-size: 13px; }
.mem-row { display: flex; flex-wrap: wrap; gap: 2px 10px; justify-content: space-between; }
.mem-row small, .mem-row details { flex-basis: 100%; min-width: 0; }
.mem-row details { color: var(--teacher-muted); font-size: 13px; }
.mem-row summary { cursor: pointer; color: var(--teacher-accent); }
.mem-row + .mem-row { border-top: 1px solid var(--teacher-line); padding-top: 10px; }
.dsht-memory label { gap: 6px; }
.dsht-memory .mem-toggle { display: flex; gap: 8px; align-items: center; font-size: 13px; }
.dsht-memory input:not([type=checkbox]) { width: 100%; padding: 9px 12px; }
.dsht-memory [role=alert] { color: var(--dsw-alias-state-error-primary); }
@container memory (max-width: 740px) {
  .dsht-memory .mem-columns { grid-template-columns: minmax(0,1fr); }
  .dsht-memory aside { grid-row: 1; }
}
`
