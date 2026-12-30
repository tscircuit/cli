/**
 * Calibration of `tsci quote estimate --circuithub`, fitted to real
 * CircuitHub quotes (tests/fixtures/circuithub-reference-quotes.json) by
 * `bun scripts/fit-circuithub-estimate.ts`, which writes this file.
 *
 * - boards.us: boards made in the US. Up to lotQuantity boards: base +
 *   perLnCm2 x ln(board area), plus an extra per service and layer count.
 *   More boards: a base + perCm2 of all the boards ordered, per service;
 *   not offered for fewer than minLayersAboveLot layers.
 * - boards.overseas: boards made overseas (Flexible, and Priority and
 *   Standard, which cost the same): base + perCm2 of all the boards ordered.
 * - assembly: on CircuitHub's US Grid line, per order and per placement per
 *   board, for each speed tier (see CIRCUITHUB_ESTIMATE_OFFERS for which
 *   offer assembles at which tier).
 * - parts: reference or estimated unit prices x priceFactor, plus a little
 *   per BOM line for spares and handling.
 * - gridProto: 75% off boards and assembly at US Priority (fastest), parts at
 *   full price, for 10 boards or fewer.
 */
import type { CircuithubEstimateCalibration } from "./estimate-circuithub-quote"

export const CIRCUITHUB_ESTIMATE_CALIBRATION: CircuithubEstimateCalibration = {
  quotedOn: "2026-11-30",
  calibratedLayers: [1, 2, 4],
  boards: {
    us: {
      lotQuantity: 10,
      minAreaCm2: 1,
      lot: {
        base: 289.19,
        perLnCm2: 98.88,
        extraByLayers: {
          priority_express: {
            "1": 0,
            "2": 148.53,
            "4": 0,
          },
          priority: {
            "1": 0,
            "2": 98.48,
            "4": 0,
          },
          standard: {
            "1": 4.78,
            "2": 67.59,
            "4": 0,
          },
          flexible: {
            "1": 4.78,
            "2": 67.59,
            "4": 0,
          },
        },
      },
      minLayersAboveLot: 2,
      volume: {
        priority_express: {
          baseByLayers: {
            "2": 159.13,
            "4": 1385.33,
          },
          perCm2: 1.202,
        },
        priority: {
          baseByLayers: {
            "2": 285.72,
            "4": 1297.65,
          },
          perCm2: 0.9149,
        },
        standard: {
          baseByLayers: {
            "2": 446.23,
            "4": 1162.54,
          },
          perCm2: 0.5903,
        },
        flexible: {
          baseByLayers: {
            "2": 446.23,
            "4": 1162.54,
          },
          perCm2: 0.5903,
        },
      },
    },
    overseas: {
      flexible: {
        baseByLayers: {
          "1": 287.99,
          "2": 281.46,
          "4": 550,
        },
        perCm2: 0.0531,
      },
      fast: {
        baseByLayers: {
          "1": 470.9,
          "2": 384.66,
          "4": 662.73,
        },
        perCm2: 0.08,
      },
    },
  },
  assembly: {
    express: {
      setup: 239.5,
      perBomLine: 7.59,
      perThroughHoleLine: 38.4,
      secondSide: 149.7,
      perPlacement: 0.396,
      perThroughHolePlacement: 1.974,
    },
    priority: {
      setup: 235.7,
      perBomLine: 5.33,
      perThroughHoleLine: 37.59,
      secondSide: 132,
      perPlacement: 0.312,
      perThroughHolePlacement: 1.715,
    },
    standard: {
      setup: 168.9,
      perBomLine: 6.93,
      perThroughHoleLine: 34.14,
      secondSide: 99.9,
      perPlacement: 0.332,
      perThroughHolePlacement: 2.011,
    },
    flexible: {
      setup: 129.1,
      perBomLine: 6.72,
      perThroughHoleLine: 31.39,
      secondSide: 97.9,
      perPlacement: 0.28,
      perThroughHolePlacement: 1.944,
    },
    overseas_standard: {
      setup: 223.3,
      perBomLine: 6.22,
      perThroughHoleLine: 34.48,
      secondSide: 119.2,
      perPlacement: 0.327,
      perThroughHolePlacement: 2.048,
    },
  },
  parts: {
    priceFactor: 0.98,
    perBomLine: 0.17,
  },
  leadTimeDays: {
    us: {
      priority_express: [7, 7],
      priority: [9, 10],
      standard: [8, 21],
      flexible: [9, 29],
    },
    overseas: {
      priority: [10, 16],
      standard: [17, 30],
      flexible: [21, 44],
    },
  },
  gridProto: {
    maxQuantity: 10,
    discount: 0.75,
  },
}
