import { Circuit } from "tscircuit"

export async function getAnalogInput() {
  const circuit = new Circuit()
  circuit.add(
    <board>
      <analogsimulation duration="1ms" />
    </board>,
  )
  await circuit.renderUntilSettled()
  return circuit.getCircuitJson()
}
