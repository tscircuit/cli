import { Circuit, simulation } from "tscircuit"

export async function getChannelBoard(ibisModelUrl = "./test.ibs") {
  const board = new Circuit()
  board.add(
    <board
      layers={4}
      thickness="1.6mm"
      routingDisabled
      fabricatorPreset="jlcpcb_standard"
    >
      <chip name="TX" footprint="soic4" pinLabels={{ pin1: "Y" }} pcbX={-5} />
      <chip name="RX" footprint="soic4" pinLabels={{ pin1: "A" }} pcbX={5} />
      <simulation.ibismodel
        componentRef=".TX"
        ibisModelUrl={ibisModelUrl}
        ibisComponentName="CHIP"
        ibisPinNameToPortLabel={{ "1": "Y" }}
      />
      <simulation.ibismodel
        componentRef=".RX"
        ibisModelUrl={ibisModelUrl}
        ibisComponentName="CHIP"
        ibisPinNameToPortLabel={{ "1": "A" }}
      />
      <trace from=".TX > .Y" to=".RX > .A" />
      <simulation.pcbtransientchannelsimulation
        name="TEST"
        allowUnroutedTraces
        bitRate="20Mbps"
      >
        <simulation.pcbdriverreceiverchannel
          name="DATA"
          driverRef=".TX > .Y"
          receiverRef=".RX > .A"
        />
      </simulation.pcbtransientchannelsimulation>
    </board>,
  )
  await board.renderUntilSettled()
  return board
}
