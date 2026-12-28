const peerStyles = `
.dsht-peer { container: peer / inline-size; }
.dsht-peer :is(small, summary) { font-size: 13px; color: var(--teacher-muted); }
.dsht-peer summary { color: var(--teacher-accent); font-weight: 600; cursor: pointer; }
.dsht-peer details[open] > summary { margin-bottom: 12px; }
.dsht-peer textarea { width: 100%; padding: 12px; resize: vertical; background: var(--dsw-alias-bg-base); font: 13px/1.55 ui-monospace, Consolas, monospace; }
.dsht-peer .peer-question { font-size: 17px; font-weight: 600; }
.dsht-peer .peer-results { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 14px; }
.dsht-peer .peer-results > div { background: var(--dsw-alias-bg-base); padding: 14px; border-radius: 12px; }
.dsht-peer .peer-results strong { display: block; font-size: 24px; }
.dsht-peer .peer-math { background: var(--teacher-tint); color: var(--teacher-accent); border-radius: 12px; padding: 12px; font-weight: 600; }
.dsht-peer .peer-issues, .dsht-peer [role=alert] { color: var(--dsw-alias-state-error-primary); }
.dsht-peer .peer-trace { display: flex; gap: 8px; flex-wrap: wrap; padding: 0; list-style: none; margin: 0; }
.dsht-peer .peer-trace li { padding: 6px 10px; border: 1px solid var(--teacher-line); border-radius: 10px; }
@container peer (max-width: 540px) { .dsht-peer .peer-results { grid-template-columns: minmax(0,1fr); } }
`
