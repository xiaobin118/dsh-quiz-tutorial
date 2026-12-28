const autonomyStyles = `
.dsht-autonomy [data-autonomy-state] { color: var(--teacher-muted); font-size: 12px; padding: 4px 10px; border: 1px solid var(--teacher-line); border-radius: 20px; }
.dsht-autonomy [data-autonomy-state=active] { background: var(--teacher-tint); border-color: transparent; color: var(--teacher-accent); }
.dsht-autonomy .autonomy-grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%,175px),1fr)); }
.dsht-autonomy select { font: inherit; min-width: 0; width: 100%; border: 1px solid var(--teacher-line); border-radius: 9px; padding: 9px 12px; color: inherit; background: var(--dsw-alias-bg-layer-1); }
.dsht-autonomy select:focus-visible { outline: 2px solid var(--teacher-accent); outline-offset: 3px; }
.dsht-autonomy .autonomy-enable { display: grid; gap: 6px; padding: 12px; border-radius: 10px; background: var(--teacher-tint); }
.dsht-autonomy input[type=checkbox] { width: 17px; height: 17px; accent-color: var(--teacher-accent); flex: none; }
.dsht-autonomy [role=status] { color: var(--teacher-accent); font-size: 13px; }
`
