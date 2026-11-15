# zetamaxxer

Lightweight Chrome userscript for Zetamac Arithmetic telemetry, high-precision latency tracking, and post-run performance analysis.

---

## Overview

`zetamaxxer` hooks into [Zetamac Arithmetic](https://arithmetic.zetamac.com/) to monitor problem transitions, capture keystroke evaluations, and record per-equation latency using the browser `performance.now()` API. When your 120-second session finishes, it presents a telemetry HUD overlay detailing your score, response times, hardest problems, and operator breakdowns.

All run summaries persist locally in `localStorage` so historical telemetry remains available across sessions.

---

## Core Features

- **Microsecond Precision Stopwatch**: Measures the exact duration from the moment a problem renders in the DOM until the correct answer evaluates or submits.
- **Subtle Live Ticker**: Positioned in the upper corner with live score, previous latency, and running average.
- **Post-Run HUD Overlay**:
  - Total score and problems solved per minute (pace).
  - Average, median, and minimum latency metrics.
  - Ranked breakdown of the top 5 hardest and slowest problems with latency comparison bars.
  - Operator latency distribution (+, -, ×, ÷).
  - One-click JSON export to the clipboard.
- **Local Run History**: Stores historical sessions in `localStorage` with a dedicated review drawer.
- **Zero Dependencies**: Pure vanilla JavaScript. No external libraries, build steps, or tracking scripts required.

---

## Installation Guide

### Option 1: Tampermonkey (Recommended)

1. Install the [Tampermonkey Chrome Extension](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo).
2. Click the Tampermonkey extension icon in your browser toolbar and choose **Create a new script...**.
3. Clear the default template.
4. Copy the entire contents of [`zetamac-tracker.userscript.js`](./zetamac-tracker.userscript.js) and paste it into the editor.
5. Press `Ctrl + S` (or `Cmd + S` on macOS) to save the script.
6. Navigate to [arithmetic.zetamac.com](https://arithmetic.zetamac.com/) and start a game.

### Option 2: Violentmonkey

1. Install [Violentmonkey](https://chromewebstore.google.com/detail/violentmonkey/jinjaccalgkegednnccohejagnlnfdag).
2. Open the Violentmonkey dashboard and click **+** (New script).
3. Paste the contents of [`zetamac-tracker.userscript.js`](./zetamac-tracker.userscript.js).
4. Save and ensure the script toggle is set to active.

---

## Repository Structure

```text
zetamaxxer/
├── README.md                     # Documentation and setup instructions
├── package.json                  # Project manifest and lint scripts
├── zetamac-tracker.userscript.js # Core Tampermonkey userscript
└── .gitignore                    # Standard Git exclusions
```

---

## How It Works

### 1. DOM Observer & Telemetry Loop
Zetamac renders math problems inside `.problem` and receives input via `input.answer`. When a correct solution matches, Zetamac immediately clears the input field and swaps the text inside `.problem`.

`zetamaxxer` initializes a `MutationObserver` on the game container:
1. When a new equation appears, a timestamp is captured via `performance.now()`.
2. When the equation changes, the latency is computed (`performance.now() - startTime`).
3. The previous input value is captured right before clearing, pairing the equation with the user answer.
4. When `.game-over` renders or the clock expires, the session concludes and computes statistical distributions.

### 2. Telemetry Schema
Each session produces a structured telemetry payload:

```json
{
  "id": "zmx_1731632400000",
  "timestamp": 1731632400000,
  "durationSeconds": 120,
  "analysis": {
    "totalScore": 64,
    "avgLatencyMs": 1875,
    "medianLatencyMs": 1620,
    "minLatencyMs": 840,
    "maxLatencyMs": 4210,
    "pacePerMin": 32.0,
    "slowestProblems": [
      {
        "index": 14,
        "problem": "78 ÷ 6",
        "answer": "13",
        "latencyMs": 4210,
        "recordedAt": 1731632428000
      }
    ],
    "operatorStats": {
      "÷": { "count": 16, "totalMs": 35200, "avgMs": 2200 },
      "×": { "count": 16, "totalMs": 32000, "avgMs": 2000 },
      "+": { "count": 16, "totalMs": 24000, "avgMs": 1500 },
      "-": { "count": 16, "totalMs": 28800, "avgMs": 1800 }
    }
  }
}
```

---

## Keyboard Shortcuts

- `Esc`: Dismiss the post-run HUD overlay or session history drawer.
- Click the top-right ticker at any time to open your past session history.

---

## License

MIT
