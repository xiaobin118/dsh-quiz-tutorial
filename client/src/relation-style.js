const relationStyles = `
.kg-page { max-width: 1060px; margin: auto; padding: clamp(14px, 3vw, 40px); }
.kg-page h1 { margin: 4px 0 22px; font-size: clamp(22px, 3vw, 30px); }
.kg-view {
  --kg-line: var(--dsw-alias-border-l1); --kg-paper: var(--dsw-alias-bg-layer-1);
  --kg-ink: var(--dsw-alias-label-primary); --kg-muted: var(--dsw-alias-label-secondary);
  --kg-focus: var(--dsw-alias-brand-primary); --kg-wash: color-mix(in srgb, var(--kg-focus) 7%, var(--kg-paper));
  container-type: inline-size; color: var(--kg-ink); background: var(--kg-paper);
  border: 1px solid var(--kg-line); border-radius: 18px; overflow-wrap: anywhere;
  margin: 12px 0; font-size: 14px; line-height: 1.45; min-width: 0;
}
.kg-view *, .kg-view *::before { box-sizing: border-box; min-width: 0; }
.kg-view :is(input, select, button) {
  font: inherit; color: inherit; padding: 8px 12px; border-radius: 9px; max-width: 100%;
  background: var(--kg-paper); border: 1px solid var(--kg-line); min-height: 38px;
}
.kg-view :is(summary, select, button) { cursor: pointer; }
.kg-view :is(button, select):disabled { opacity: .54; cursor: default; }
.kg-view button:hover:not(:disabled) { border-color: var(--kg-focus); background: var(--kg-wash); }
.kg-view :is(button, summary, input, select):focus-visible { outline: 2px solid var(--kg-focus); outline-offset: 2px; }
.kg-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.kg-toolbar { padding: 18px 18px 8px; }
.kg-toolbar :is(input,select[name=point]) { flex: 1 1 155px; }
.kg-toolbar select[name=relation] { flex: 0 1 165px; }
.kg-legend, .kg-caption { padding: 10px 18px 16px; gap: 8px 18px; color: var(--kg-muted); font-size: 13px; }
.kg-legend span:first-child { margin-right: auto; }
.kg-legend i { display: inline-block; width: 21px; margin-right: 6px; vertical-align: middle; border-top: 2px solid var(--link); }
.kg-legend .kg-composition i { border-top-style: dashed; }
.kg-legend .kg-related i { border-top-style: dotted; }
.kg-prerequisite { --link: color-mix(in srgb, #4383ff 78%, var(--kg-ink)); }
.kg-composition { --link: color-mix(in srgb, #15aa91 76%, var(--kg-ink)); }
.kg-related { --link: color-mix(in srgb, #ae71eb 80%, var(--kg-ink)); }
.kg-board {
  display: grid; grid-template-columns: 36% 28% 36%; align-items: center;
  background-color: color-mix(in srgb, var(--kg-paper) 40%, var(--dsw-alias-bg-base));
  background-image: radial-gradient(var(--kg-line) .9px, transparent 1px); background-size: 18px 18px;
  border-block: 1px solid var(--kg-line); padding: 22px 2.5%; min-height: 210px;
}
.kg-arm { position: relative; display: grid; grid-auto-rows: 88px; align-items: center; }
.kg-arm svg { position: absolute; top: 0; height: 100%; width: 26%; pointer-events: none; }
.kg-arm svg g { color: var(--link); }
.kg-arm .kg-composition path { stroke-dasharray: 7 4; }
.kg-arm .kg-related path { stroke-dasharray: 2 4; }
.kg-in svg { right: 0; }
.kg-out svg { left: 0; }
.kg-out button { justify-self: end; }
.kg-view button.kg-node, .kg-center {
  text-align: left; display: grid; gap: 2px; line-height: 1.28; align-content: center;
  border-radius: 12px; box-shadow: 0 3px 9px color-mix(in srgb,var(--kg-ink) 5%,transparent);
}
.kg-view button.kg-node { width: 74%; height: 76px; border-inline-start: 3px solid var(--link); }
.kg-center {
  --link: var(--kg-focus); background: var(--kg-wash); border: 2px solid var(--kg-focus);
  padding: 16px; gap: 7px; box-shadow: 0 0 0 5px var(--kg-paper), 0 6px 22px var(--kg-line);
}
.kg-name { display: grid; gap: 2px; }
.kg-view .kg-name strong { font-size: 14px; color: var(--kg-ink); }
.kg-view .kg-center strong { font-size: 18px; }
.kg-node :is(strong, small), .kg-kind { white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
.kg-kind { font-size: 12px; font-weight: 600; color: color-mix(in srgb, var(--link) 62%,var(--kg-ink)); }
.kg-view small { font-size: 12px; color: var(--kg-muted); }
.kg-caption { justify-content: space-between; }
.kg-selection, .kg-view > p { padding: 14px 18px; display: grid; gap: 6px; border-top: 1px solid var(--kg-line); }
.kg-study > span:first-child { margin-right: auto; color: var(--kg-muted); }
.kg-study > [role=status] { flex-basis: 100%; }
.kg-view button[data-graph=practice] { background: var(--kg-wash); border-color: var(--kg-focus); font-weight: 600; }
.kg-route { padding: 16px 18px; border-top: 1px solid var(--kg-line); }
.kg-route > .kg-row, .kg-selection > .kg-row { justify-content: space-between; }
.kg-steps { margin-top: 14px; }
.kg-steps small { display: block; margin-bottom: 6px; }
.kg-steps button span { font-variant-numeric: tabular-nums; margin-right: 8px; color: var(--kg-muted); }
.kg-steps button[aria-current] { background: var(--kg-wash); border-color: var(--kg-focus); }
.kg-view details { padding: 0 18px; border-top: 1px solid var(--kg-line); }
.kg-view details[open] { padding-bottom: 16px; }
.kg-view summary { padding: 14px 0; font-weight: 600; }
.kg-view details p { margin: 0 0 10px; color: var(--kg-muted); }
.kg-view details .kg-row { margin-bottom: 10px; }
.kg-edit :is(input, select[name=to]) { flex: 1 1 180px; }
.kg-edit .kg-row > span { flex: 1 1 220px; }
.kg-edit [role=alert] { color: var(--dsw-alias-state-error-primary); }
.kg-review ul { margin: 0; padding: 0; }
.kg-review li { justify-content: space-between; }
.kg-review li span { color: var(--kg-muted); font-size: 13px; }
.kg-review button[aria-current] { background: var(--kg-wash); border-color: var(--kg-focus); }
.kg-warning { color: var(--dsw-alias-state-error-primary); }
.gg-page header h1 { margin-bottom: 4px; }
.gg-page header p { margin: 0 0 18px; color: var(--teacher-muted); }
.gg-tabs, .gg-controls, .gg-links > .kg-row { display: flex; align-items: center; flex-wrap: wrap; justify-content: space-between; gap: 10px; }
.gg-tabs { padding: 6px; background: transparent; border: 0; }
.gg-tabs .kg-row { gap: 2px; border: 1px solid var(--kg-line); border-radius: 12px; padding: 3px; background: var(--kg-paper); }
.gg-tabs button { background: transparent; border-color: transparent; font-size: 13px; }
.gg-tabs button[aria-pressed=true] { color: var(--kg-focus); background: var(--kg-wash); font-weight: 600; }
.gg-controls { padding: 10px 18px; gap: 4px 12px; }
.gg-controls > .kg-row { flex-wrap: wrap; color: var(--kg-muted); }
.gg-controls > details { flex: 1 1 auto; padding: 0; border-top: 0; }
.gg-controls > details:not([open]) summary { text-align: right; }
.gg-controls > details[open] { flex-basis: 100%; }
.gg-controls > details summary { padding: 8px 0; color: var(--kg-focus); }
.gg-controls > p { margin: 0; flex-basis: 100%; }
.gg-choices { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 12px; max-height: 224px; overflow: auto; }
.gg-choices label { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; border: 1px solid var(--kg-line); padding: 7px 12px; border-radius: 9px; cursor: pointer; }
.gg-choices input[type=checkbox] { min-height: 16px; width: 16px; margin: 0; accent-color: var(--kg-focus); }
.gg-choices label:has(:checked) { background: var(--kg-wash); }
.gg-links { padding: 16px 18px; }
.gg-links h2 { margin: 0; font-size: 17px; }
.gg-cards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 14px; }
.gg-cards button { text-align: left; padding: 14px; display: grid; align-content: start; background: var(--kg-wash); }
.gg-kind { font-size: 12px; font-weight: 600; color: var(--kg-focus); }
.gg-cards button[data-bridge=shared] .gg-kind { color: color-mix(in srgb, #16ac98 70%, var(--kg-ink)); }
.gg-pair { margin-top: 9px; display: grid; align-items: center; gap: 6px; grid-template-columns: 1fr auto 1fr; }
.gg-pair b { color: var(--kg-focus); }
.gg-pair small, .gg-pair strong { display: block; }
.gg-example { font-size: 13px; color: var(--teacher-muted); margin: 0 6px; }
.rm-view .kg-toolbar select { flex: 1 1 230px; }
.rm-track { border-top: 1px solid var(--kg-line); background-image: radial-gradient(var(--kg-line) .85px, transparent 1px); background-size: 16px 16px; }
.rm-section { display: grid; grid-template-columns: 28% 1fr; align-items: center; position: relative; padding: 13px 22px; }
.rm-section:first-child { padding-top: 22px; }
.rm-section:last-child { padding-bottom: 22px; }
.rm-section::before { position: absolute; content: ''; left: 14%; top: 0; bottom: 0; border-left: 2px solid var(--kg-focus); opacity: .45; }
.rm-section:first-child::before { top: 50%; }
.rm-section:last-child::before { bottom: 50%; }
.rm-section h3 { position: relative; display: flex; align-items: center; gap: 10px; font-size: 15px; background: var(--kg-wash); border: 1px solid color-mix(in srgb,var(--kg-focus) 48%,var(--kg-line)); padding: 13px; border-radius: 12px; margin: 0; }
.rm-section h3 span { color: var(--kg-focus); font-size: 12px; flex: none; font-variant-numeric: tabular-nums; }
.rm-topics { position: relative; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding-left: 28px; }
.rm-topics::before { content: ''; position: absolute; top: 50%; left: 0; width: 28px; border-top: 1px dashed var(--kg-focus); }
.rm-topics button, .rm-text { text-align: left; background: var(--kg-paper); font-size: 13px; }
.rm-text { padding: 7px 12px; border: 1px dashed var(--kg-line); border-radius: 8px; }
.rm-topics small { display: block; }
.rm-topics button[aria-current] { border-color: var(--kg-focus); color: var(--kg-focus); }
@container (max-width: 740px) {
  .gg-cards { grid-template-columns: 1fr; }
  .gg-controls > details:not([open]) summary { text-align: left; }
  .rm-section { grid-template-columns: 1fr; gap: 10px; padding: 10px 14px; }
  .rm-section::before { left: 30px; }
  .rm-section:first-child::before { top: 40px; }
  .rm-section:last-child::before { bottom: auto; height: 40px; }
  .rm-topics { padding-left: 32px; gap: 6px; }
  .rm-topics::before { left: 16px; width: 16px; }
}
@container (max-width: 630px) {
  .kg-toolbar :is(input,select[name=point]) { flex-basis: 100%; font-size: 16px; }
  .kg-toolbar select[name=relation] { flex: 1 1 100px; }
  .kg-legend span:first-child { flex-basis: 100%; }
  .kg-board { grid-template-columns: minmax(0,1fr); gap: 10px; padding: 14px; min-height: auto; }
  .kg-arm { grid-auto-rows: auto; gap: 8px; }
  .kg-arm svg, .kg-arm:empty { display: none; }
  .kg-view button.kg-node { width: 100%; height: auto; min-height: 60px; grid-template-columns: 38% 62%; align-items: center; }
  .kg-arm .kg-kind::before { content: '↓ '; }
  .kg-arm .kg-related .kg-kind::before { content: '↔ '; }
  .kg-center { padding: 14px; }
}
`
