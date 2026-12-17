import { expect, test } from "bun:test"
import { join } from "node:path"
import { Circuit, simulation } from "tscircuit"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("PCB simulation reports incomplete materials before loading IBIS", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const circuit = new Circuit()
  circuit.add(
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
    </board>,
  )
  await circuit.renderUntilSettled()
  await Bun.write(
    join(tmpDir, "board.json"),
    JSON.stringify(circuit.getCircuitJson()),
  )
  const result = await runCommand("tsci simulate board.json --output out")
  expect(result.exitCode).toBe(1)
  expect(JSON.parse(result.stderr.trim().split("\n").at(-1)!)).toMatchObject({
    code: "stackup",
    text: expect.stringContaining("pcb_stackup"),
  })
}, 30000)
