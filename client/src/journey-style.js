const journeyStyles = `
.dsht-journey { border: 1px solid var(--teacher-line); border-radius: 18px; background: var(--dsw-alias-bg-layer-1); overflow: hidden; }
.dsht-journey .journey-select { display: flex; align-items: center; flex-wrap: wrap; gap: 14px; padding: 18px clamp(16px, 3cqi, 28px); }
.dsht-journey .journey-select > div { flex: 1 1 300px; min-width: 0; }
.dsht-journey select { max-width: 100%; background: var(--dsw-alias-bg-layer-1); color: inherit; font-size: 16px; font-weight: 600; padding: 8px 12px; border: 1px solid var(--teacher-line); border-radius: 10px; margin-top: 6px; }
.dsht-journey select:focus-visible { outline: 2px solid var(--teacher-accent); outline-offset: 2px; }
.dsht-journey .journey-grid { display: grid; grid-template-columns: minmax(0,1.5fr) minmax(0,1fr); border-top: 1px solid var(--teacher-line); }
.dsht-journey .journey-grid > * { display: grid; align-content: start; justify-items: start; gap: 7px; padding: clamp(18px,3cqi,28px); }
.dsht-journey .journey-action { background: linear-gradient(110deg,var(--teacher-tint),transparent); }
.dsht-journey .journey-evidence { border-inline-start: 1px solid var(--teacher-line); }
.dsht-journey .journey-meta { font-size: 14px; font-variant-numeric: tabular-nums; }
.dsht-journey .journey-grid h2 { font-size: 24px; letter-spacing: -.02em; }
.dsht-journey .journey-grid :is(.dsht-actions,aside button) { margin-top: 8px; }
.dsht-journey .journey-grid > * { min-width: 0; grid-template-columns: minmax(0,1fr); }
.dsht-journey .journey-counts { display: flex; flex-wrap: wrap; gap: 6px 16px; color: var(--teacher-muted); font-variant-numeric: tabular-nums; }
.dsht-journey .journey-check { width: 100%; margin-top: 10px; padding-top: 12px; border-top: 1px solid var(--teacher-line); }
.dsht-journey .journey-check summary { cursor: pointer; font-weight: 600; color: var(--teacher-accent); }
.dsht-journey .journey-check label { display: block; margin: 12px 0 6px; }
.dsht-journey .journey-check textarea { display: block; width: 100%; margin-top: 8px; resize: vertical; padding: 10px 12px; font-size: 16px; }
.dsht-journey .journey-check p { margin: 6px 0; color: var(--teacher-muted); font-size: 13px; }
.dsht-journey [role=alert] { color: var(--dsw-alias-state-error-primary); padding: 4px 18px 12px; }
.dsht-plan.dsht-quick { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; padding: 16px 22px; }
.dsht-plan.dsht-quick h2 { font-size: 16px; margin: 0; }
.dsht-plan.dsht-quick .dsht-plan-meta { flex: 1; margin: 0; }
.dsht-plan.dsht-quick .dsht-books { display: none; }
@container (max-width: 690px) {
  .dsht-journey .journey-grid { grid-template-columns: minmax(0,1fr); }
  .dsht-journey .journey-evidence { border-inline-start: none; border-top: 1px solid var(--teacher-line); }
  .dsht-plan.dsht-quick .dsht-plan-meta { flex: auto; }
}
`
