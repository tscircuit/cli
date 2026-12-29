import { test } from "bun:test"
import assert from "node:assert/strict"
import { getJlcpcbOrderOptions } from "../../../cli/quote/estimate/get-jlcpcb-order-options"

test("forward panel count independently of production and assembly counts", () => {
  const options = getJlcpcbOrderOptions({
    quantity: 10,
    assembly: true,
    assembled: 2,
    pcba: "economic",
    finish: "hasl_leaded",
    panelDesigns: 3,
    pcbPanelFee: 15.75,
    pcbBaseCost: 20.5,
    carrier: "dhl",
    shippingCost: 18.5,
  })
  assert.deepEqual(options, {
    quantity: 10,
    assembledQuantity: 2,
    assembly: "economic",
    surfaceFinish: "hasl_leaded",
    panelDesigns: 3,
    pcbPanelFee: 15.75,
    pcbBaseCost: 20.5,
    carrier: "dhl",
    shippingCost: 18.5,
    shippingWeightKg: undefined,
    unresolvedParts: "exclude",
  })
})
