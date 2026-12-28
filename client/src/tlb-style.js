const tlbStyles = `
.dsht-tlb { container: tlb / inline-size; width: 100%; max-width: 1080px; margin-inline: auto; }
.dsht-tlb, .dsht-tlb .tlb-work, .dsht-tlb .tlb-panel, .dsht-tlb .tlb-live, .dsht-tlb .tlb-event {
  display: grid; min-width: 0; grid-template-columns: minmax(0,1fr); align-content: start; gap: 14px;
}
.dsht-tlb :is(h2,h3,p) { margin: 0; }
.dsht-tlb h2 { font-size: 21px; letter-spacing: -.025em; margin-bottom: 6px; }
.dsht-tlb h3 { display: flex; align-items: baseline; gap: 10px; font-size: 16px; }
.dsht-tlb h3 span { font-size: 12px; color: var(--teacher-accent); font-variant-numeric: tabular-nums; }
.dsht-tlb small { font-size: 13px; color: var(--teacher-muted); }
.dsht-tlb .tlb-work { grid-template-columns: minmax(0,1.4fr) minmax(0,1fr); align-items: start; }
.dsht-tlb .tlb-work > section { grid-column: 1; }
.dsht-tlb .tlb-work > aside { grid-area: 1 / 2 / span 3; gap: 8px; }
.dsht-tlb .tlb-panel {
  padding: clamp(14px,2cqi,22px); border-radius: 16px; border: 1px solid var(--teacher-line);
  background: var(--dsw-alias-bg-layer-1);
}
.dsht-tlb .tlb-inputs { display: grid; grid-template-columns: minmax(0,2fr) repeat(2,minmax(0,1fr)); align-items: end; gap: 12px; }
.dsht-tlb .tlb-field { display: grid; min-width: 0; max-width: 100%; gap: 6px; font-size: 13px; }
.dsht-tlb :is(input,select,textarea) {
  width: 100%; min-width: 0; max-width: 100%; font: inherit; color: inherit; border-radius: 9px;
  border: 1px solid var(--teacher-line); background: var(--dsw-alias-bg-base); padding: 9px; resize: vertical;
}
.dsht-tlb select:focus-visible { outline: 2px solid var(--teacher-accent); outline-offset: 3px; }
.dsht-tlb :is(button,summary) { min-height: 36px; }
.dsht-tlb summary { cursor: pointer; font-weight: 500; color: var(--teacher-accent); padding-block: 7px; }
.dsht-tlb :is([role=alert],[data-result=incorrect] strong) { color: var(--dsw-alias-state-error-primary); }
.dsht-tlb .tlb-stream { display: flex; flex-wrap: wrap; gap: 6px; }
.dsht-tlb .tlb-event { gap: 6px; }
.dsht-tlb .tlb-slots, .dsht-tlb .tlb-bits {
  display: grid; gap: 6px; grid-template-columns: repeat(auto-fit,minmax(min(76px,100%),1fr));
  font-variant-numeric: tabular-nums;
}
.dsht-tlb .tlb-slots { margin-bottom: 10px; }
.dsht-tlb .tlb-bits > div, .dsht-tlb .tlb-slot, .dsht-tlb .tlb-stream span {
  border-radius: 8px; padding: 8px 5px; text-align: center; background: var(--dsw-alias-bg-base); font-size: 13px;
}
.dsht-tlb .tlb-stream span { min-width: 36px; padding: 6px; }
.dsht-tlb .tlb-bits strong { display: block; font-size: 19px; }
.dsht-tlb .tlb-stream [aria-current=step], .dsht-tlb .tlb-slot.is-current {
  background: var(--teacher-tint); color: var(--teacher-accent); box-shadow: inset 0 0 0 1px currentColor; font-weight: 600;
}
.dsht-tlb [data-result], .dsht-tlb .tlb-event code {
  background: var(--teacher-tint); padding: 12px; border-radius: 10px; font-size: 14px;
}
.dsht-tlb .tlb-event code, .dsht-tlb [data-result=correct] strong { color: var(--teacher-accent); }
@container tlb (max-width: 720px) {
  .dsht-tlb .tlb-work { grid-template-columns: minmax(0,1fr); }
  .dsht-tlb .tlb-work > aside { grid-area: auto; }
  .dsht-tlb .tlb-inputs { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .dsht-tlb .tlb-inputs label:first-child { grid-column: 1 / -1; }
}
`
