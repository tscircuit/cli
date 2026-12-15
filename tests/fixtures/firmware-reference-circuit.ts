export const firmwareReferenceCircuit = `
export default () => (
  <board width="20mm" height="15mm" routingDisabled partsEngineDisabled>
    <chip name="U1"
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
