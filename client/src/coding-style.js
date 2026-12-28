const codingStyles = `
.dsht-coding header, .dsht-coding [data-coding=report] {
  display: grid; gap: 8px; padding: clamp(12px, 2vw, 20px);
  background: linear-gradient(110deg, var(--teacher-tint), transparent), var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--teacher-line); border-inline-start: 4px solid var(--teacher-accent); border-radius: 14px;
}
.dsht-coding .dsht-stack { align-content: start; min-width: 0; }
.dsht-coding pre { user-select: text; font: 13px/1.65 ui-monospace, Consolas, monospace; }
.dsht-coding pre code { font: inherit; }
.dsht-coding :is(textarea, select) { width: 100%; padding: 9px 12px; background: var(--dsw-alias-bg-base); border: 1px solid var(--teacher-line); }
.dsht-coding select { max-width: 340px; }
.dsht-coding textarea { resize: vertical; min-height: 80px; }
.dsht-coding ol { margin: 0; padding-inline-start: 22px; }
.dsht-coding li + li { margin-top: 8px; }
.dsht-coding li::marker, .dsht-coding small[role=status] { color: var(--teacher-accent); }
.dsht-coding [data-coding=report] p { white-space: pre-wrap; }
`
