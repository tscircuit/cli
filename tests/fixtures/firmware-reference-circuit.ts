export const firmwareReferenceCircuit = `
export default () => (
  <board width="20mm" height="15mm" routingDisabled partsEngineDisabled>
    <chip name="U1" manufacturerPartNumber="MSPM0G3507"
      pinLabels={{ pin1: "VREF", pin2: "VSS" }}
      pinAttributes={{
        VREF: { requiresDecouplingCapacitor: true, decouplingGroundPin: "VSS", minDecouplingCapacitance: "0.7uF", maxDecouplingCapacitance: "1.15uF" },
        VSS: { requiresGround: true },
      }} />
    <net name="GND" />
    <trace from="U1.VSS" to="net.GND" />
  </board>
)
`
