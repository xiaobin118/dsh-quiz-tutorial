const sceneStyles = `
.dsht-scene { border-top: 1px solid var(--teacher-line); padding-top: 12px; min-width: 0; }
.dsht-scene summary { color: var(--teacher-accent); font-size: 14px; }
.dsht-scene .scene-content { display: grid; grid-template-columns: minmax(0,1fr); gap: 12px; margin-top: 12px; }
.dsht-scene .scene-prompt { border-left: 3px solid var(--teacher-accent); padding-inline-start: 12px; }
.dsht-scene .scene-prompt p + p { margin-top: 6px; }
.dsht-scene .scene-report { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(168px,100%),1fr)); gap: 12px; align-items: end; }
.dsht-scene .scene-answer { display: flex; flex-wrap: wrap; gap: 10px; align-items: end; }
.dsht-scene .scene-answer label { flex: 1 1 126px; }
.dsht-scene .scene-content > button { justify-self: start; }
.dsht-scene button[aria-pressed=true] { border-color: var(--teacher-accent); background: var(--teacher-tint); color: var(--teacher-accent); }
.dsht-scene select:focus-visible { outline: 2px solid var(--teacher-accent); outline-offset: 3px; }
`
