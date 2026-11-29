# README media

These assets were captured from the local application on 29 November 2026. Providers, positions, fares and outcomes are simulated.

| Asset | Capture |
|---|---|
| s03-rescue.gif | Four actual S03 screens at 1180 × 1000. Initial pickup, stalled-driver proposal, approval with conditional fee notice, and confirmed replacement. The four frames run for 8.8 seconds in total. |
| s17-verifying.png | S17 after approval returns RECONCILING for an unknown original cancellation. Playback was paused to retain that real verification state for the screenshot. |

The local simulator was advanced through its tick endpoint between S03 stages. The GIF condenses simulated time into a short presentation. It does not measure wall-clock recovery latency.

The Next.js development indicator is hidden in the captures. Product copy and simulation labels are preserved. The benchmark image is linked directly from eval/results/simulated-deadline-rate.png.

S13's dedicated driver-message card is pending in the current frontend checkout. Capture that screenshot after the card lands. “Read by AI” attribution requires a successful live model answer, and fallback captures should retain their actual rule attribution.
