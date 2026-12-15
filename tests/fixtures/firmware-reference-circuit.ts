export const firmwareReferenceCircuit = `
export default () => (
  <board width="20mm" height="15mm" routingDisabled partsEngineDisabled>
    <chip name="U1" manufacturerPartNumber="MSPM0G3507"
      pinLabels={{ pin1: "VREF", pin2: "VSS" }}
      pinAttributes={{
        VREF: { shouldHaveDecouplingCapacitor: true },
        VSS: { requiresGround: true },
      }} />
    <net name="GND" />
    <trace from="U1.VSS" to="net.GND" />
  </board>
)
`
