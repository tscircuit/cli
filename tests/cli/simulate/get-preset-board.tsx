import { Circuit } from "tscircuit"

export async function getPresetBoard() {
  const circuit = new Circuit()
  circuit.add(
    <board
      width={20}
      height={20}
      layers={4}
      thickness="1.6mm"
      fabricatorPreset="jlcpcb_standard"
    />,
  )
  await circuit.renderUntilSettled()
  return circuit
}
