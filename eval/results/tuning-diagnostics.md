# Simulated tuning-only diagnostics

Tuning seeds 2026–2275 only; no held-out input read or executed.

- All results are simulated under fictional profiles; RiskConfig and DecisionConfig unchanged.
- Actual policy calls are recorded separately from ticks skipped by JourneyService's risk gate.
- Counts include repeated assessments of a trip; reason categories overlap.
- Actual decision calls include approval revalidation, so REQUEST_APPROVAL return counts exceed distinct rider proposals.
- NO_ELIGIBLE_BACKUP does not identify a unique filter cause; fare, availability, cooldown and attempts can interact.
- Auto-rebook decisions after driver cancellation do not need approval; their reasons are shown separately.
- No original arrival exists for cancelled, rejected-initial-booking or observation-censored originals; slack is undefined there.
- Initial quoted ETA is profile-defined and does not vary with sampled start distance. Proposed ETA is ceil(initial distance / sampled speed), before motion, without observing future arrival.
- Approved deadlines use initial movement ETA plus 3/8/15 minutes for all three strategies. Original main and held-out report artifacts are untouched.
- Rejected initial bookings have no sampled driver speed; their deadline uses quoted ETA plus bucket slack until a driver is accepted.
- Family overrides apply only to the original ride. Replacement rides use normal provider profiles and separate per-ride motion streams.
- The 30-minute pickup observation limit remains fixed and may censor pickups before a relaxed deadline.

## Simulated family breakdown

| Group | Strategy | n | Pickup success | Deadline met |
|---|---|---:|---:|---:|
| cancel_prone | B0 | 50 | 96.0% | 78.0% |
| cancel_prone | B1 | 50 | 98.0% | 80.0% |
| cancel_prone | B2 | 50 | 96.0% | 86.0% |
| healthy | B0 | 50 | 96.0% | 96.0% |
| healthy | B1 | 50 | 96.0% | 96.0% |
| healthy | B2 | 50 | 96.0% | 96.0% |
| stale_gps | B0 | 50 | 94.0% | 52.0% |
| stale_gps | B1 | 50 | 92.0% | 54.0% |
| stale_gps | B2 | 50 | 96.0% | 60.0% |
| stall | B0 | 50 | 30.0% | 14.0% |
| stall | B1 | 50 | 90.0% | 66.0% |
| stall | B2 | 50 | 92.0% | 82.0% |
| temporary_stop | B0 | 50 | 96.0% | 86.0% |
| temporary_stop | B1 | 50 | 98.0% | 94.0% |
| temporary_stop | B2 | 50 | 98.0% | 94.0% |

## Simulated deadline breakdown

| Group | Strategy | n | Pickup success | Deadline met |
|---|---|---:|---:|---:|
| normal | B0 | 93 | 89.2% | 67.7% |
| normal | B1 | 93 | 95.7% | 79.6% |
| normal | B2 | 93 | 94.6% | 81.7% |
| relaxed | B0 | 76 | 80.3% | 78.9% |
| relaxed | B1 | 76 | 96.1% | 96.1% |
| relaxed | B2 | 76 | 98.7% | 98.7% |
| tight | B0 | 81 | 76.5% | 49.4% |
| tight | B1 | 81 | 92.6% | 59.3% |
| tight | B2 | 81 | 93.8% | 71.6% |

## Failed simulated B2 trips

### stall

```json
{
  "failed_trips": 4,
  "actual_decision_calls": {
    "MONITOR": 0,
    "SEARCH_BACKUP": 0,
    "REQUEST_APPROVAL": 0,
    "REBOOK_AFTER_CANCEL": 0,
    "STOP": 0
  },
  "non_approval_reasons_by_call": {},
  "requested_blocker_counts": {
    "INSUFFICIENT_IMPROVEMENT": 0,
    "REJECTION_COOLDOWN": 0,
    "NO_ELIGIBLE_BACKUP": 0,
    "POLICY_RETRY_LIMIT": 0,
    "CANCELLATION_FEE_LIMIT": 0
  },
  "non_approval_reasons_trip_counts": {},
  "skipped_decision_ticks": {
    "NO_ACTIVE_RIDE": 722,
    "RISK_NOT_MEDIUM_OR_HIGH": 360
  },
  "trips_never_medium_or_high": 4,
  "trips_without_any_approval_request": 4,
  "trips_with_approval_request_but_failed": 0,
  "end_states": {
    "WAITING_FOR_RIDE": 2,
    "MONITORING": 1,
    "EXHAUSTED": 1
  }
}
```

### cancel_prone

```json
{
  "failed_trips": 2,
  "actual_decision_calls": {
    "MONITOR": 0,
    "SEARCH_BACKUP": 0,
    "REQUEST_APPROVAL": 0,
    "REBOOK_AFTER_CANCEL": 2,
    "STOP": 1
  },
  "non_approval_reasons_by_call": {
    "CONFIRMED_DRIVER_CANCELLATION": 2,
    "POLICY_RETRY_LIMIT": 1
  },
  "requested_blocker_counts": {
    "INSUFFICIENT_IMPROVEMENT": 0,
    "REJECTION_COOLDOWN": 0,
    "NO_ELIGIBLE_BACKUP": 0,
    "POLICY_RETRY_LIMIT": 1,
    "CANCELLATION_FEE_LIMIT": 0
  },
  "non_approval_reasons_trip_counts": {
    "CONFIRMED_DRIVER_CANCELLATION": 1,
    "POLICY_RETRY_LIMIT": 1
  },
  "skipped_decision_ticks": {
    "RISK_NOT_MEDIUM_OR_HIGH": 165,
    "NO_ACTIVE_RIDE": 361
  },
  "trips_never_medium_or_high": 2,
  "trips_without_any_approval_request": 2,
  "trips_with_approval_request_but_failed": 0,
  "end_states": {
    "EXHAUSTED": 1,
    "WAITING_FOR_RIDE": 1
  }
}
```

## Simulated original-driver deadline slack

```json
{
  "overall": {
    "n": 154,
    "min": -1352.0,
    "p10": -23.0,
    "median": 393.0,
    "p90": 897.0,
    "max": 900.0,
    "negative_slack_count": 21
  },
  "family": {
    "cancel_prone": {
      "n": 18,
      "min": 178.0,
      "p10": 178.0,
      "median": 479.5,
      "p90": 898.0,
      "max": 900.0,
      "negative_slack_count": 0
    },
    "healthy": {
      "n": 48,
      "min": 176.0,
      "p10": 177.0,
      "median": 476.5,
      "p90": 898.0,
      "max": 900.0,
      "negative_slack_count": 0
    },
    "stale_gps": {
      "n": 38,
      "min": -768.0,
      "p10": -430.0,
      "median": 38.5,
      "p90": 702.0,
      "max": 810.0,
      "negative_slack_count": 16
    },
    "stall": {
      "n": 7,
      "min": -1352.0,
      "p10": -1352.0,
      "median": -10.0,
      "p90": 899.0,
      "max": 899.0,
      "negative_slack_count": 4
    },
    "temporary_stop": {
      "n": 43,
      "min": -12.0,
      "p10": 74.0,
      "median": 338.0,
      "p90": 810.0,
      "max": 897.0,
      "negative_slack_count": 1
    }
  },
  "deadline": {
    "normal": {
      "n": 58,
      "min": -1352.0,
      "p10": -301.0,
      "median": 438.0,
      "p90": 479.0,
      "max": 480.0,
      "negative_slack_count": 9
    },
    "relaxed": {
      "n": 45,
      "min": -10.0,
      "p10": 481.0,
      "median": 826.0,
      "p90": 899.0,
      "max": 900.0,
      "negative_slack_count": 1
    },
    "tight": {
      "n": 51,
      "min": -768.0,
      "p10": -252.0,
      "median": 175.0,
      "p90": 179.0,
      "max": 180.0,
      "negative_slack_count": 11
    }
  },
  "undefined": {
    "driver_cancelled": 63,
    "no_arrival_or_cancellation_observed": 33
  }
}
```

## Approved simulated deadline calibration

Use the initial movement-based ETA plus 3 / 8 / 15 minutes for tight / normal / relaxed.
This differs from the profile's quoted ETA. Neither uses future realised arrival.

| Family | n | B0 pickup success | B0 deadline met |
|---|---:|---:|---:|
| cancel_prone | 50 | 96.0% | 78.0% |
| healthy | 50 | 96.0% | 96.0% |
| stale_gps | 50 | 94.0% | 52.0% |
| stall | 50 | 30.0% | 14.0% |
| temporary_stop | 50 | 96.0% | 86.0% |

The JSON includes per-failure decision timelines, overlapping reason counts, proposed slack distributions and ETA distributions.
