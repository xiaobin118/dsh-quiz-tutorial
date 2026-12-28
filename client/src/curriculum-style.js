const curriculumStyles = `
.dsht-curriculum { max-width: 1080px; margin: 0 auto; padding: clamp(16px, 3vw, 36px); display: grid; gap: 18px; container: plan / inline-size; }
.dsht-curriculum :is(h1,h2,h3,p) { margin: 0; }
.dsht-curriculum h1 { font-size: 28px; letter-spacing: -.03em; }
.dsht-curriculum h2, .dsht-curriculum summary { font-size: 17px; font-weight: 600; }
.dsht-curriculum summary { cursor: pointer; }
.dsht-curriculum :is(.plan-layout,.plan-stack,.plan-task,.plan-card,form,label) {
  display: grid; min-width: 0; gap: 14px; align-content: start;
}
.dsht-curriculum .plan-layout { grid-template-columns: minmax(0,1fr) minmax(0,1.2fr); gap: 20px; }
.dsht-curriculum .plan-card { border: 1px solid var(--teacher-line); background: var(--dsw-alias-bg-layer-1); padding: clamp(16px,2.5cqi,24px); border-radius: 18px; }
.dsht-curriculum details.plan-card:not([open]) > summary ~ * { display: none; }
.dsht-curriculum small { color: var(--teacher-muted); font-size: 13px; }
.dsht-curriculum .plan-task { gap: 9px; padding: 18px 0 4px; border-top: 1px solid var(--teacher-line); }
.dsht-curriculum .plan-line { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.dsht-curriculum .plan-time { font-size: 12px; padding: 4px 10px; border-radius: 20px; white-space: nowrap; background: var(--teacher-tint); color: var(--teacher-accent); }
.dsht-curriculum .plan-budget { grid-template-columns: minmax(0,1fr) auto; align-items: end; }
.dsht-curriculum .plan-total { display: grid; gap: 8px; font-variant-numeric: tabular-nums; color: var(--teacher-accent); }
.dsht-curriculum progress { accent-color: var(--teacher-accent); width: 100%; height: 8px; }
.dsht-curriculum label { gap: 6px; font-size: 13px; }
.dsht-curriculum :is(input,select) { min-width: 0; max-width: 100%; color: inherit; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--teacher-line); padding: 8px 10px; border-radius: 8px; font: inherit; }
.dsht-curriculum .plan-form { background: var(--teacher-tint); border-radius: 12px; padding: 16px; }
.dsht-curriculum .plan-issues,.dsht-curriculum [role=alert] { color: var(--dsw-alias-state-error-primary); }
.dsht-curriculum [role=status] { color: var(--teacher-accent); }
@container plan (max-width: 730px) {
  .dsht-curriculum .plan-layout { grid-template-columns: minmax(0,1fr); }
}
`
