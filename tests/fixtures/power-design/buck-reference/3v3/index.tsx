export default () => (
  <board width="20mm" height="10mm">
    <schematicsheet name="Power" />
    <resistor name="R1" resistance="33" footprint="0402" />
    <trace from=".R1 > .pin1" to="net.VOUT" />
    <trace from=".R1 > .pin2" to="net.GND" />
  </board>
)
