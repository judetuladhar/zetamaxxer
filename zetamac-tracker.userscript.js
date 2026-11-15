// ==UserScript==
// @name         zetamaxxer
// @namespace    https://github.com/judetuladhar/zetamaxxer
// @version      0.1.0
// @description  Precision latency tracking, telemetry, and post-run HUD for Zetamac Arithmetic
// @author       judetuladhar
// @match        https://arithmetic.zetamac.com/*
// @run-at       document-end
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // --- Configuration & Constants ---
  const STORAGE_KEY = 'zetamaxxer_sessions_v1';
  const MAX_HISTORY_ITEMS = 50;

  // --- SVG Icons (No Emojis) ---
  const ICONS = {
    zap: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>',
    clock: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>',
    target: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="6"></circle><circle cx="12" cy="12" r="2"></circle></svg>',
    chart: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>',
    alert: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>',
    close: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
    history: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v5h5"></path><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"></path><path d="M12 7v5l4 2"></path></svg>',
    copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>',
    check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>'
  };

  // --- Telemetry State ---
  const state = {
    status: 'idle', // 'idle' | 'running' | 'finished'
    sessionId: null,
    sessionStartTime: 0,
    sessionDurationSeconds: 120,
    problems: [],
    currentProblemIndex: 0,
    currentProblemText: '',
    currentProblemStartTime: 0,
    lastInputValue: '',
    gameClockInterval: null,
    observer: null
  };

  // --- Storage Helper Functions ---
  function getStoredSessions() {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      console.error('[zetamaxxer] Failed to read sessions from localStorage:', e);
      return [];
    }
  }

  function saveSessionToStorage(summary) {
    try {
      const sessions = getStoredSessions();
      sessions.unshift(summary);
      if (sessions.length > MAX_HISTORY_ITEMS) {
        sessions.length = MAX_HISTORY_ITEMS;
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
    } catch (e) {
      console.error('[zetamaxxer] Failed to persist session:', e);
    }
  }

  function clearStoredSessions() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      console.error('[zetamaxxer] Failed to clear history:', e);
    }
  }

  // --- Analytics & Statistics Computation ---
  function analyzeRun(problems, durationSec) {
    if (!problems || problems.length === 0) {
      return {
        totalScore: 0,
        avgLatencyMs: 0,
        medianLatencyMs: 0,
        minLatencyMs: 0,
        maxLatencyMs: 0,
        pacePerMin: 0,
        slowestProblems: [],
        operatorStats: {}
      };
    }

    const latencies = problems.map((p) => p.latencyMs);
    const totalScore = problems.length;
    const sumLatency = latencies.reduce((acc, curr) => acc + curr, 0);
    const avgLatencyMs = Math.round(sumLatency / totalScore);

    const sortedLatencies = [...latencies].sort((a, b) => a - b);
    const mid = Math.floor(sortedLatencies.length / 2);
    const medianLatencyMs =
      sortedLatencies.length % 2 !== 0
        ? sortedLatencies[mid]
        : Math.round((sortedLatencies[mid - 1] + sortedLatencies[mid]) / 2);

    const minLatencyMs = sortedLatencies[0];
    const maxLatencyMs = sortedLatencies[sortedLatencies.length - 1];
    const pacePerMin = Number(((totalScore / (durationSec || 120)) * 60).toFixed(1));

    // Top 5 slowest / hardest problems
    const sortedProblems = [...problems].sort((a, b) => b.latencyMs - a.latencyMs);
    const slowestProblems = sortedProblems.slice(0, 5);

    // Breakdown by arithmetic operator (+, -, *, /)
    const operatorStats = {};
    for (const item of problems) {
      let op = 'other';
      if (item.problem.includes('+')) op = '+';
      else if (item.problem.includes('–') || item.problem.includes('-')) op = '-';
      else if (item.problem.includes('×') || item.problem.includes('*')) op = '×';
      else if (item.problem.includes('÷') || item.problem.includes('/')) op = '÷';

      if (!operatorStats[op]) {
        operatorStats[op] = { count: 0, totalMs: 0 };
      }
      operatorStats[op].count += 1;
      operatorStats[op].totalMs += item.latencyMs;
    }

    Object.keys(operatorStats).forEach((op) => {
      operatorStats[op].avgMs = Math.round(
        operatorStats[op].totalMs / operatorStats[op].count
      );
    });

    return {
      totalScore,
      avgLatencyMs,
      medianLatencyMs,
      minLatencyMs,
      maxLatencyMs,
      pacePerMin,
      slowestProblems,
      operatorStats
    };
  }

  // --- Stylesheet Injection ---
  function injectStyles() {
    if (document.getElementById('zmx-styles')) return;

    const styleEl = document.createElement('style');
    styleEl.id = 'zmx-styles';
    styleEl.textContent = `
      :root {
        --zmx-bg-root: #0f172a;
        --zmx-bg-surface: #1e293b;
        --zmx-bg-elevated: #334155;
        --zmx-border-subtle: #334155;
        --zmx-border-strong: #475569;
        --zmx-text-primary: #f8fafc;
        --zmx-text-secondary: #94a3b8;
        --zmx-text-muted: #64748b;
        --zmx-accent: #38bdf8;
        --zmx-accent-dim: rgba(56, 189, 248, 0.15);
        --zmx-warning: #fbbf24;
        --zmx-warning-dim: rgba(251, 191, 36, 0.15);
        --zmx-radius-sm: 4px;
        --zmx-radius-md: 6px;
        --zmx-radius-lg: 8px;
        --zmx-ease: cubic-bezier(0.23, 1, 0.32, 1);
      }

      /* Ticker Overlay */
      #zmx-live-ticker {
        position: fixed;
        top: 14px;
        right: 14px;
        z-index: 9998;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 12px;
        background-color: var(--zmx-bg-surface);
        border: 1px solid var(--zmx-border-subtle);
        border-radius: var(--zmx-radius-md);
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 12px;
        color: var(--zmx-text-primary);
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
        user-select: none;
        pointer-events: auto;
      }
      #zmx-live-ticker .zmx-badge-dot {
        width: 6px;
        height: 6px;
        border-radius: 2px;
        background-color: var(--zmx-text-muted);
      }
      #zmx-live-ticker.zmx-active .zmx-badge-dot {
        background-color: var(--zmx-accent);
      }
      #zmx-live-ticker .zmx-metric-val {
        color: var(--zmx-accent);
        font-weight: 600;
      }

      /* Post-Run Modal Overlay */
      #zmx-overlay-backdrop {
        position: fixed;
        inset: 0;
        z-index: 9999;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        background-color: rgba(15, 23, 42, 0.75);
        backdrop-filter: blur(4px);
        opacity: 0;
        transition: opacity 180ms var(--zmx-ease);
      }
      #zmx-overlay-backdrop.zmx-visible {
        opacity: 1;
      }

      #zmx-modal-card {
        width: 100%;
        max-width: 680px;
        max-height: 90vh;
        overflow-y: auto;
        background-color: var(--zmx-bg-root);
        border: 1px solid var(--zmx-border-subtle);
        border-radius: var(--zmx-radius-lg);
        box-shadow: 0 20px 32px -8px rgba(0, 0, 0, 0.5);
        color: var(--zmx-text-primary);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        transform: scale(0.96);
        opacity: 0;
        transition: transform 180ms var(--zmx-ease), opacity 180ms var(--zmx-ease);
      }
      #zmx-overlay-backdrop.zmx-visible #zmx-modal-card {
        transform: scale(1);
        opacity: 1;
      }

      /* Modal Header */
      .zmx-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 16px 20px;
        border-bottom: 1px solid var(--zmx-border-subtle);
      }
      .zmx-header-brand {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .zmx-brand-title {
        font-size: 14px;
        font-weight: 700;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        color: var(--zmx-text-primary);
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .zmx-brand-tag {
        font-size: 11px;
        font-weight: 500;
        padding: 2px 8px;
        background: var(--zmx-accent-dim);
        color: var(--zmx-accent);
        border: 1px solid rgba(56, 189, 248, 0.3);
        border-radius: var(--zmx-radius-sm);
        letter-spacing: normal;
      }
      .zmx-header-actions {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      /* Buttons */
      .zmx-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 12px;
        font-size: 12px;
        font-weight: 500;
        color: var(--zmx-text-secondary);
        background-color: var(--zmx-bg-surface);
        border: 1px solid var(--zmx-border-subtle);
        border-radius: var(--zmx-radius-md);
        cursor: pointer;
        outline: none;
        user-select: none;
        transition: background-color 80ms var(--zmx-ease), border-color 80ms var(--zmx-ease), color 80ms var(--zmx-ease), transform 40ms var(--zmx-ease);
      }
      .zmx-btn:hover {
        background-color: var(--zmx-bg-elevated);
        border-color: var(--zmx-border-strong);
        color: var(--zmx-text-primary);
      }
      .zmx-btn:active {
        transform: scale(0.97);
      }
      .zmx-btn-icon {
        padding: 6px;
      }

      /* Content Layout */
      .zmx-body {
        padding: 20px;
        display: flex;
        flex-direction: column;
        gap: 20px;
      }

      /* Stats Grid */
      .zmx-stats-grid {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 12px;
      }
      @media (max-width: 600px) {
        .zmx-stats-grid {
          grid-template-columns: repeat(2, 1fr);
        }
      }
      .zmx-stat-card {
        padding: 14px;
        background-color: var(--zmx-bg-surface);
        border: 1px solid var(--zmx-border-subtle);
        border-radius: var(--zmx-radius-md);
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .zmx-stat-label {
        font-size: 11px;
        font-weight: 500;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: var(--zmx-text-muted);
        display: flex;
        align-items: center;
        gap: 5px;
      }
      .zmx-stat-value {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 24px;
        font-weight: 700;
        color: var(--zmx-text-primary);
      }
      .zmx-stat-sub {
        font-size: 11px;
        color: var(--zmx-text-secondary);
      }

      /* Section Cards */
      .zmx-section {
        background-color: var(--zmx-bg-surface);
        border: 1px solid var(--zmx-border-subtle);
        border-radius: var(--zmx-radius-md);
        padding: 16px;
      }
      .zmx-section-title {
        font-size: 12px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: var(--zmx-text-secondary);
        margin: 0 0 12px 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
      }

      /* Slowest Problems Table */
      .zmx-table {
        width: 100%;
        border-collapse: collapse;
      }
      .zmx-table th {
        text-align: left;
        font-size: 11px;
        font-weight: 500;
        color: var(--zmx-text-muted);
        padding: 6px 8px;
        border-bottom: 1px solid var(--zmx-border-subtle);
      }
      .zmx-table td {
        padding: 8px;
        font-size: 13px;
        border-bottom: 1px solid rgba(51, 65, 85, 0.4);
      }
      .zmx-table tr:last-child td {
        border-bottom: none;
      }
      .zmx-problem-expr {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-weight: 600;
        color: var(--zmx-text-primary);
      }
      .zmx-latency-badge {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 12px;
        font-weight: 600;
        color: var(--zmx-warning);
        background: var(--zmx-warning-dim);
        padding: 2px 6px;
        border-radius: var(--zmx-radius-sm);
        display: inline-block;
      }
      .zmx-bar-container {
        width: 100%;
        height: 6px;
        background-color: var(--zmx-bg-root);
        border-radius: 2px;
        overflow: hidden;
      }
      .zmx-bar-fill {
        height: 100%;
        background-color: var(--zmx-accent);
        border-radius: 2px;
      }

      /* Operator Pills */
      .zmx-op-grid {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 8px;
      }
      .zmx-op-card {
        background-color: var(--zmx-bg-root);
        border: 1px solid var(--zmx-border-subtle);
        border-radius: var(--zmx-radius-sm);
        padding: 8px 10px;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .zmx-op-symbol {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 13px;
        font-weight: 700;
        color: var(--zmx-accent);
      }
      .zmx-op-stat {
        font-size: 11px;
        color: var(--zmx-text-secondary);
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      }

      /* History Drawer / Modal */
      .zmx-history-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        max-height: 240px;
        overflow-y: auto;
      }
      .zmx-history-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 8px 12px;
        background-color: var(--zmx-bg-root);
        border: 1px solid var(--zmx-border-subtle);
        border-radius: var(--zmx-radius-sm);
        font-size: 12px;
      }
      .zmx-history-date {
        color: var(--zmx-text-muted);
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      }
      .zmx-history-metrics {
        display: flex;
        gap: 16px;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      }
    `;
    document.head.appendChild(styleEl);
  }

  // --- Live Ticker Widget ---
  function renderLiveTicker() {
    let ticker = document.getElementById('zmx-live-ticker');
    if (!ticker) {
      ticker = document.createElement('div');
      ticker.id = 'zmx-live-ticker';
      ticker.innerHTML = `
        <span class="zmx-badge-dot"></span>
        <span style="font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--zmx-text-muted);">ZETAMAXXER</span>
        <span id="zmx-ticker-content" style="display: inline-flex; gap: 8px; margin-left: 4px;">
          <span>Score: <span class="zmx-metric-val" id="zmx-tick-score">0</span></span>
          <span>Last: <span class="zmx-metric-val" id="zmx-tick-last">0ms</span></span>
          <span>Avg: <span class="zmx-metric-val" id="zmx-tick-avg">0ms</span></span>
        </span>
      `;
      document.body.appendChild(ticker);

      // Clicking ticker toggles history overlay
      ticker.addEventListener('click', () => {
        showHistoryModal();
      });
    }
    return ticker;
  }

  function updateLiveTicker(score, lastLatencyMs, avgLatencyMs, isActive) {
    const ticker = renderLiveTicker();
    if (isActive) {
      ticker.classList.add('zmx-active');
    } else {
      ticker.classList.remove('zmx-active');
    }
    const scoreEl = document.getElementById('zmx-tick-score');
    const lastEl = document.getElementById('zmx-tick-last');
    const avgEl = document.getElementById('zmx-tick-avg');

    if (scoreEl) scoreEl.textContent = String(score);
    if (lastEl) lastEl.textContent = `${lastLatencyMs}ms`;
    if (avgEl) avgEl.textContent = `${avgLatencyMs}ms`;
  }

  // --- HUD Overlay Render Logic ---
  function showPostRunHUD(sessionSummary) {
    removePostRunHUD();

    const backdrop = document.createElement('div');
    backdrop.id = 'zmx-overlay-backdrop';

    const {
      totalScore,
      avgLatencyMs,
      medianLatencyMs,
      minLatencyMs,
      pacePerMin,
      slowestProblems,
      operatorStats
    } = sessionSummary.analysis;

    // Build slowest problems rows
    const maxSlowLatency = slowestProblems.length > 0 ? slowestProblems[0].latencyMs : 1;
    const slowestRowsHtml = slowestProblems
      .map((item, idx) => {
        const pct = Math.min(100, Math.round((item.latencyMs / maxSlowLatency) * 100));
        return `
        <tr>
          <td style="color: var(--zmx-text-muted); width: 28px;">#${idx + 1}</td>
          <td class="zmx-problem-expr">${escapeHtml(item.problem)} = ${escapeHtml(item.answer || '?')}</td>
          <td style="width: 140px;">
            <div class="zmx-bar-container">
              <div class="zmx-bar-fill" style="width: ${pct}%;"></div>
            </div>
          </td>
          <td style="text-align: right; width: 90px;">
            <span class="zmx-latency-badge">${item.latencyMs.toLocaleString()} ms</span>
          </td>
        </tr>
      `;
      })
      .join('');

    // Build operator breakdown cards
    const opKeys = Object.keys(operatorStats);
    const opCardsHtml =
      opKeys.length > 0
        ? opKeys
            .map((op) => {
              const data = operatorStats[op];
              return `
          <div class="zmx-op-card">
            <span class="zmx-op-symbol">${op}</span>
            <span class="zmx-op-stat">${data.count} solved</span>
            <span class="zmx-op-stat">${data.avgMs.toLocaleString()} ms avg</span>
          </div>
        `;
            })
            .join('')
        : '<div style="color: var(--zmx-text-muted); font-size: 12px;">No operator data captured</div>';

    backdrop.innerHTML = `
      <div id="zmx-modal-card" role="dialog" aria-modal="true" aria-labelledby="zmx-modal-title">
        <div class="zmx-header">
          <div class="zmx-header-brand">
            <span class="zmx-brand-title">
              ${ICONS.target}
              <span id="zmx-modal-title">zetamaxxer</span>
            </span>
            <span class="zmx-brand-tag">Session Finished</span>
          </div>
          <div class="zmx-header-actions">
            <button class="zmx-btn" id="zmx-btn-copy" title="Copy session data to clipboard">
              ${ICONS.copy}
              <span>Copy JSON</span>
            </button>
            <button class="zmx-btn" id="zmx-btn-history" title="View past session records">
              ${ICONS.history}
              <span>History</span>
            </button>
            <button class="zmx-btn zmx-btn-icon" id="zmx-btn-close" title="Close HUD (Esc)">
              ${ICONS.close}
            </button>
          </div>
        </div>

        <div class="zmx-body">
          <div class="zmx-stats-grid">
            <div class="zmx-stat-card">
              <span class="zmx-stat-label">${ICONS.target} Score</span>
              <span class="zmx-stat-value">${totalScore}</span>
              <span class="zmx-stat-sub">problems solved</span>
            </div>
            <div class="zmx-stat-card">
              <span class="zmx-stat-label">${ICONS.clock} Avg Latency</span>
              <span class="zmx-stat-value">${avgLatencyMs.toLocaleString()}</span>
              <span class="zmx-stat-sub">ms per problem</span>
            </div>
            <div class="zmx-stat-card">
              <span class="zmx-stat-label">${ICONS.chart} Median</span>
              <span class="zmx-stat-value">${medianLatencyMs.toLocaleString()}</span>
              <span class="zmx-stat-sub">ms (fastest: ${minLatencyMs}ms)</span>
            </div>
            <div class="zmx-stat-card">
              <span class="zmx-stat-label">${ICONS.zap} Pace</span>
              <span class="zmx-stat-value">${pacePerMin}</span>
              <span class="zmx-stat-sub">problems / minute</span>
            </div>
          </div>

          <div class="zmx-section">
            <div class="zmx-section-title">
              <span>Hardest Problems (Slowest Response)</span>
              <span style="font-size: 11px; color: var(--zmx-text-muted);">Top ${slowestProblems.length}</span>
            </div>
            ${
              slowestProblems.length > 0
                ? `<table class="zmx-table"><tbody>${slowestRowsHtml}</tbody></table>`
                : '<div style="color: var(--zmx-text-muted); font-size: 12px; padding: 12px 0;">No problems recorded this session.</div>'
            }
          </div>

          <div class="zmx-section">
            <div class="zmx-section-title">
              <span>Latency by Operator</span>
            </div>
            <div class="zmx-op-grid">
              ${opCardsHtml}
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);

    // Snappy entrance transition
    requestAnimationFrame(() => {
      backdrop.classList.add('zmx-visible');
    });

    // Button event listeners
    const btnClose = backdrop.querySelector('#zmx-btn-close');
    const btnCopy = backdrop.querySelector('#zmx-btn-copy');
    const btnHistory = backdrop.querySelector('#zmx-btn-history');

    if (btnClose) {
      btnClose.addEventListener('click', removePostRunHUD);
    }

    if (btnCopy) {
      btnCopy.addEventListener('click', () => {
        navigator.clipboard
          .writeText(JSON.stringify(sessionSummary, null, 2))
          .then(() => {
            btnCopy.innerHTML = `${ICONS.check} <span>Copied</span>`;
            setTimeout(() => {
              btnCopy.innerHTML = `${ICONS.copy} <span>Copy JSON</span>`;
            }, 1500);
          })
          .catch((err) => {
            console.error('[zetamaxxer] Copy failed:', err);
          });
      });
    }

    if (btnHistory) {
      btnHistory.addEventListener('click', () => {
        showHistoryModal();
      });
    }

    // Backdrop click to dismiss
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        removePostRunHUD();
      }
    });
  }

  function removePostRunHUD() {
    const backdrop = document.getElementById('zmx-overlay-backdrop');
    if (backdrop) {
      backdrop.classList.remove('zmx-visible');
      setTimeout(() => {
        if (backdrop.parentNode) {
          backdrop.parentNode.removeChild(backdrop);
        }
      }, 180);
    }
  }

  // --- History Modal View ---
  function showHistoryModal() {
    removePostRunHUD();

    const backdrop = document.createElement('div');
    backdrop.id = 'zmx-overlay-backdrop';

    const sessions = getStoredSessions();
    const rowsHtml =
      sessions.length > 0
        ? sessions
            .map((s, idx) => {
              const dateStr = new Date(s.timestamp).toLocaleDateString([], {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
              });
              const score = s.analysis ? s.analysis.totalScore : s.problems.length;
              const avg = s.analysis ? s.analysis.avgLatencyMs : 0;
              return `
            <div class="zmx-history-row">
              <span style="color: var(--zmx-text-muted); width: 24px;">#${idx + 1}</span>
              <span class="zmx-history-date">${dateStr}</span>
              <div class="zmx-history-metrics">
                <span>Score: <strong style="color: var(--zmx-text-primary);">${score}</strong></span>
                <span>Avg: <strong style="color: var(--zmx-accent);">${avg}ms</strong></span>
              </div>
            </div>
          `;
            })
            .join('')
        : '<div style="color: var(--zmx-text-muted); font-size: 13px; text-align: center; padding: 24px 0;">No sessions saved yet. Complete a Zetamac run to start logging.</div>';

    backdrop.innerHTML = `
      <div id="zmx-modal-card" role="dialog" aria-modal="true">
        <div class="zmx-header">
          <div class="zmx-header-brand">
            <span class="zmx-brand-title">
              ${ICONS.history}
              <span>Session History</span>
            </span>
            <span class="zmx-brand-tag">${sessions.length} recorded</span>
          </div>
          <div class="zmx-header-actions">
            ${
              sessions.length > 0
                ? `<button class="zmx-btn" id="zmx-btn-clear-hist"><span>Clear All</span></button>`
                : ''
            }
            <button class="zmx-btn zmx-btn-icon" id="zmx-btn-close-hist">
              ${ICONS.close}
            </button>
          </div>
        </div>
        <div class="zmx-body">
          <div class="zmx-history-list">
            ${rowsHtml}
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);
    requestAnimationFrame(() => {
      backdrop.classList.add('zmx-visible');
    });

    const btnClose = backdrop.querySelector('#zmx-btn-close-hist');
    if (btnClose) btnClose.addEventListener('click', removePostRunHUD);

    const btnClear = backdrop.querySelector('#zmx-btn-clear-hist');
    if (btnClear) {
      btnClear.addEventListener('click', () => {
        if (confirm('Clear all stored zetamaxxer session telemetry?')) {
          clearStoredSessions();
          showHistoryModal();
        }
      });
    }

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) removePostRunHUD();
    });
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // --- Keyboard Shortcuts ---
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      removePostRunHUD();
    }
  });

  // --- Core Zetamac DOM Monitoring Engine ---
  function findProblemElement() {
    return (
      document.querySelector('.problem') ||
      document.querySelector('#game .problem') ||
      document.querySelector('[class*="problem"]')
    );
  }

  function findInputElement() {
    return (
      document.querySelector('input.answer') ||
      document.querySelector('#game input') ||
      document.querySelector('input[type="text"]') ||
      document.querySelector('input[type="tel"]') ||
      document.querySelector('input[type="number"]')
    );
  }

  function findGameOverElement() {
    return (
      document.querySelector('.game-over') ||
      document.querySelector('#game .game-over') ||
      document.querySelector('[class*="game-over"]')
    );
  }

  function getProblemText(el) {
    if (!el) return '';
    return el.textContent.replace(/\s+/g, ' ').trim();
  }

  function startSession() {
    state.status = 'running';
    state.sessionId = 'zmx_' + Date.now();
    state.sessionStartTime = Date.now();
    state.problems = [];
    state.currentProblemIndex = 0;
    state.currentProblemText = '';
    state.currentProblemStartTime = performance.now();
    state.lastInputValue = '';

    updateLiveTicker(0, 0, 0, true);
    console.log('[zetamaxxer] Session tracking initiated.');
  }

  function recordProblemTransition(newProblemText) {
    const now = performance.now();

    // If there was an active problem being timed, commit its latency
    if (state.currentProblemText && state.currentProblemStartTime > 0) {
      const latencyMs = Math.round(now - state.currentProblemStartTime);
      const problemRecord = {
        index: state.currentProblemIndex,
        problem: state.currentProblemText,
        answer: state.lastInputValue,
        latencyMs: latencyMs,
        recordedAt: Date.now()
      };
      state.problems.push(problemRecord);

      // Live ticker updates
      const totalScore = state.problems.length;
      const sum = state.problems.reduce((a, b) => a + b.latencyMs, 0);
      const avg = Math.round(sum / totalScore);
      updateLiveTicker(totalScore, latencyMs, avg, true);
    }

    // Set up new problem stopwatch
    state.currentProblemIndex += 1;
    state.currentProblemText = newProblemText;
    state.currentProblemStartTime = now;
    state.lastInputValue = '';
  }

  function concludeSession() {
    if (state.status !== 'running') return;
    state.status = 'finished';

    const durationSec = Math.round((Date.now() - state.sessionStartTime) / 1000) || 120;
    const analysis = analyzeRun(state.problems, durationSec);

    const sessionSummary = {
      id: state.sessionId,
      timestamp: state.sessionStartTime,
      durationSeconds: durationSec,
      problems: state.problems,
      analysis: analysis
    };

    saveSessionToStorage(sessionSummary);
    updateLiveTicker(analysis.totalScore, 0, analysis.avgLatencyMs, false);
    showPostRunHUD(sessionSummary);

    console.log('[zetamaxxer] Session concluded and recorded:', sessionSummary);
  }

  function attachInputListeners(inputEl) {
    if (!inputEl || inputEl.dataset.zmxBound) return;
    inputEl.dataset.zmxBound = 'true';

    // Track user input as they type to grab the submitted answer when Zetamac auto-clears on match
    inputEl.addEventListener('input', (e) => {
      const val = e.target.value;
      if (val !== '') {
        state.lastInputValue = val;
      }
    });

    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const val = e.target.value;
        if (val !== '') {
          state.lastInputValue = val;
        }
      }
    });
  }

  function initObserver() {
    const targetNode = document.body;
    if (!targetNode) return;

    let previousProblemText = '';

    const observerCallback = () => {
      const problemEl = findProblemElement();
      const inputEl = findInputElement();
      const gameOverEl = findGameOverElement();

      // Check for Game Over condition
      if (gameOverEl && state.status === 'running') {
        concludeSession();
        return;
      }

      // Check if problem is present
      if (problemEl) {
        const currentText = getProblemText(problemEl);

        // Attach listeners to input field whenever active
        if (inputEl) {
          attachInputListeners(inputEl);
        }

        if (currentText && currentText !== previousProblemText) {
          previousProblemText = currentText;

          if (state.status !== 'running') {
            startSession();
          }

          recordProblemTransition(currentText);
        }
      } else if (state.status === 'running' && !problemEl) {
        // Problem element unmounted; likely finished
        concludeSession();
      }
    };

    state.observer = new MutationObserver(observerCallback);
    state.observer.observe(targetNode, {
      childList: true,
      subtree: true,
      characterData: true
    });

    // Initial pass in case game is already rendered
    observerCallback();
  }

  // --- Bootstrap ---
  function init() {
    injectStyles();
    renderLiveTicker();
    initObserver();
    console.log('[zetamaxxer] v0.1.0 telemetry suite loaded.');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

