/* Shadow-DOM CSS styles for the Toggl Seclusion HUD bar & pills. */
(function (root) {
  const HUD_STYLES_CSS = `
    :host {
      display: block;
      direction: rtl;
      font-family: system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif;
      box-sizing: border-box;
    }
    .bar {
      --bg: #FFFFFF;
      --bg-soft: #F7F6FA;
      --border: #E8E6EE;
      --ink: #2C1338;
      --muted: #6E6778;
      --jade: #126A54;
      --jade-bg: #ECFDF5;
      --jade-border: #A7F3D0;
      --gold: #A15C07;
      --gold-bg: #FFFBEB;
      --gold-border: #FCD34D;
      --buff: #0F5E72;
      --buff-bg: #ECFEFF;
      --buff-border: #67E8F9;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px 12px;
      padding: 6px 18px;
      min-height: 36px;
      background: var(--bg);
      color: var(--ink);
      border-bottom: 1px solid var(--border);
      font-size: 12px;
      line-height: 1.3;
      box-sizing: border-box;
    }
    .bar.dark {
      --bg: #1B1920;
      --bg-soft: #25222C;
      --border: #34303D;
      --ink: #F3F1F6;
      --muted: #A39CAD;
      --jade: #3DD5A8;
      --jade-bg: #122E27;
      --jade-border: #1F5B4B;
      --gold: #F2CC67;
      --gold-bg: #2C2412;
      --gold-border: #8C6D23;
      --buff: #67E8F9;
      --buff-bg: #102A33;
      --buff-border: #1C5B6E;
    }
    .bar.slim-collapsed {
      padding: 4px 18px;
      min-height: 30px;
      background: var(--bg-soft);
    }
    .bar.compact-pill {
      display: inline-flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: 6px;
      padding: 3px 10px;
      min-height: 28px;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--bg-soft);
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
      max-width: 100%;
    }
    .bar.corner-pill {
      display: inline-flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: 6px;
      padding: 5px 12px;
      min-height: 32px;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--bg);
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.12);
    }
    .hidden { display: none !important; }
    .group {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      min-width: 0;
    }
    .bar.compact-pill .group,
    .bar.corner-pill .group {
      flex-wrap: nowrap;
      gap: 5px;
    }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 999px;
      background: var(--muted);
      flex-shrink: 0;
    }
    .dot.live { background: var(--jade); }
    .dot.urgent { background: var(--gold); }
    .timer {
      font-variant-numeric: tabular-nums;
      font-weight: 800;
      font-size: 13px;
      direction: ltr;
      unicode-bidi: isolate;
      color: var(--ink);
      white-space: nowrap;
    }
    .bar.compact-pill .timer { font-size: 12px; }
    .ltr {
      direction: ltr;
      unicode-bidi: isolate;
      font-variant-numeric: tabular-nums;
      display: inline-block;
    }
    .sep {
      color: var(--muted);
      opacity: 0.65;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 9px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--bg-soft);
      color: var(--ink);
      font-size: 11px;
      font-weight: 600;
      white-space: nowrap;
    }
    .bar.compact-pill .pill,
    .bar.slim-collapsed .pill {
      padding: 1px 7px;
      font-size: 10.5px;
      background: var(--bg);
    }
    .pill.jade {
      background: var(--jade-bg);
      border-color: var(--jade-border);
      color: var(--jade);
    }
    .pill.gold {
      background: var(--gold-bg);
      border-color: var(--gold-border);
      color: var(--gold);
    }
    .pill.buff {
      background: var(--buff-bg);
      border-color: var(--buff-border);
      color: var(--buff);
    }
    .cp-strip {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      flex-wrap: nowrap;
    }
    .cp {
      padding: 2px 6px;
      border-radius: 6px;
      font-size: 10px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      background: var(--bg-soft);
      color: var(--muted);
      border: 1px solid var(--border);
      white-space: nowrap;
    }
    .cp.done {
      background: var(--jade);
      color: #FFFFFF;
      border-color: var(--jade);
    }
    .bar.dark .cp.done { color: #091713; }
    .cp.next {
      border-color: var(--gold);
      color: var(--gold);
      background: var(--gold-bg);
    }
    .prompt-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      color: var(--muted);
      background: transparent;
      border: 1px solid transparent;
      white-space: nowrap;
    }
    .prompt-pill.urgent {
      color: var(--gold);
      background: var(--gold-bg);
      border-color: var(--gold-border);
    }
    .btn {
      background: var(--bg-soft);
      color: var(--ink);
      border: 1px solid var(--border);
      border-radius: 7px;
      padding: 2px 9px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      line-height: 1.4;
    }
    .bar.compact-pill .btn,
    .bar.slim-collapsed .btn {
      background: var(--bg);
      border-radius: 999px;
      padding: 1px 8px;
      font-size: 10.5px;
    }
    .btn:hover { border-color: var(--jade); color: var(--jade); }
  `;

  root.TogglHudStyles = { HUD_STYLES_CSS };
})(typeof globalThis !== 'undefined' ? globalThis : self);
