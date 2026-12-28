const policyStyles = `
.dsht-policy > .dsht-heading .dsht-actions { flex: 0 1 auto; }
.dsht-policy .plan-layout > section:first-child { grid-area: 1 / 2; }
.dsht-policy .plan-layout > section:last-child { grid-area: 1 / 1; }
@container plan (max-width: 730px) {
  .dsht-policy .plan-layout > section:is(:first-child,:last-child) { grid-area: auto; }
  .dsht-policy > .dsht-heading { gap: 12px; align-items: start; flex-direction: column; }
  .dsht-policy > .dsht-heading > div { flex: auto; }
}
.dsht-policy .policy-lead { display: grid; gap: 12px; border-left: 4px solid var(--teacher-accent); }
.dsht-policy .policy-lead strong { font-size: 19px; }
.dsht-policy .policy-basis { display: grid; gap: 6px; }
.dsht-policy fieldset { min-width: 0; border: 0; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(auto-fit,minmax(min(140px,100%),1fr)); gap: 6px; }
.dsht-policy legend { font-size: 13px; margin-bottom: 8px; }
.dsht-policy .policy-check { display: flex; align-items: center; min-height: 32px; cursor: pointer; }
.dsht-policy input[type=checkbox] { width: 17px; height: 17px; flex-shrink: 0; accent-color: var(--teacher-accent); }
.dsht-policy .policy-log summary { font-size: 14px; color: var(--teacher-accent); }
.dsht-policy .plan-task > button { justify-self: start; }
`
