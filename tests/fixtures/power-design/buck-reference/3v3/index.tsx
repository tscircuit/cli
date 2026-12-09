import { PowerStage } from "./power-stage"

export default () => (
  <board width="20mm" height="10mm">
    <schematicsheet name="Power" />
    <PowerStage />
    <trace from=".R1 > .pin1" to="net.VOUT" />
    <trace from=".R1 > .pin2" to="net.GND" />
  </board>
)
