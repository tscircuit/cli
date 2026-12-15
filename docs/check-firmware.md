# Hardware metadata and TI pin warnings

`tsci check`, `tsci check netlist` and builds load known component facts through the existing datasheet loader. Existing `shouldHaveDecouplingCapacitor` metadata produces a warning when no populated, positive capacitor connects that pin’s net to an explicitly declared ground net. Project overrides retain precedence. Nominal recommendations are not hard limits.

The CLI also reuses the existing request-free CC2340R52E0RGER pin validator. Missing GPIO directions and conflicting pin choices are warnings. Neither check compiles arbitrary firmware or verifies power/wake sequencing, effective capacitance, a particular PGND pad or physical layout. Unknown parts retain existing behavior; a successful build is not a firmware-compatibility certificate.

Metadata service failures and unmatched decoupling pins produce an unverified warning. Requests are deduplicated and bounded through the existing loader. Geometry-only commands on prebuilt JSON do not refresh these facts. Warning-only checks/builds succeed; Gerber export retains its existing behavior. Invalid input and execution failures still fail normally.

The package smoke test installs the packed CLI with the public runtime library preview and immutable schema/util/checks/Core previews. It verifies warnings before the capacitor fix, cleared warnings afterward, and both Gerber board outlines. No extra props, API, datasheet or parts-engine source PR is required. The runtime dependency delivery PR is required for ordinary npm/global installs, where nested overrides are ignored.
