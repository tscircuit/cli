import { simulation } from "@tscircuit/core"

export default () => (
  <board routingDisabled fabricatorPreset="jlcpcb_standard">
    <chip name="TX" footprint="soic4" pcbX={-5} />
    <chip name="RX" footprint="soic4" pcbX={5} />
    {["TX", "RX"].map((name) => (
      <simulation.ibismodel
        key={name}
        componentRef={`.${name}`}
        ibisModelUrl="./missing.ibs"
        ibisComponentName="CHIP"
        ibisPinNameToPortLabel={{ "1": "pin1" }}
      />
    ))}
    <trace from=".TX > .pin1" to=".RX > .pin1" />
    <simulation.pcbtransientchannelsimulation
      name="TEST"
      bitRate="20Mbps"
      allowUnroutedTraces
    >
      <simulation.pcbdriverreceiverchannel
        name="DATA"
        driverRef=".TX > .pin1"
        receiverRef=".RX > .pin1"
      />
    </simulation.pcbtransientchannelsimulation>
  </board>
)
