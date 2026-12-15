# Existing-metadata regressions

The TPS63001 response uses the existing datasheet record’s `shouldHaveDecouplingCapacitor` flags, including VIN and VINA. No new requirement fields or API deployment are needed. The regulator uses the DRC VSON land pattern and physical pin labels for targeted electrical checks; it is not a complete fabrication design. A capacitor must reach a declared ground net; exact ground-pad layout and capacitance limits are outside this check.

The small configured CC2340 fixture covers existing GPIO/I2C selections through the CLI adapter. The complete published pedometer regression stays in the converter repository, where it already exists; it is not copied into the CLI repository.
