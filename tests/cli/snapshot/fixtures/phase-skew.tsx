export default () => (
  <board width="18mm" height="5mm" routeRemaining={false}>
    <testpoint
      name="P_IN"
      footprintVariant="pad"
      padDiameter={0.4}
      pcbX={-7}
      pcbY={0.4}
    />
    <testpoint
      name="N_IN"
      footprintVariant="pad"
      padDiameter={0.4}
      pcbX={-7}
      pcbY={-0.4}
    />
    <testpoint
      name="P_OUT"
      footprintVariant="pad"
      padDiameter={0.4}
      pcbX={7}
      pcbY={0.4}
    />
    <testpoint
      name="N_OUT"
      footprintVariant="pad"
      padDiameter={0.4}
      pcbX={7}
      pcbY={-0.4}
    />
    <trace
      name="USB_P"
      from=".P_IN > .pin1"
      to=".P_OUT > .pin1"
      thickness="0.2mm"
      pcbPath={[
        { x: 4, y: 0 },
        { x: 5, y: 1 },
        { x: 6, y: 0 },
        { x: 7, y: 0 },
      ]}
    />
    <trace
      name="USB_N"
      from=".N_IN > .pin1"
      to=".N_OUT > .pin1"
      thickness="0.2mm"
      pcbPath={[{ x: 7, y: 0 }]}
    />
    <differentialpair
      name="USB"
      positiveConnection="USB_P"
      negativeConnection="USB_N"
      maxLengthSkew="0.1mm"
    />
  </board>
)
