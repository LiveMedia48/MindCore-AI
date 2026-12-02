// Matrix tests cover device health plugin behavior.
import { describe, expect, it } from "vitest";
import { listStaleMindCoreMatrixDevices } from "./device-health.js";

describe("matrix device health", () => {
  it("summarizes stale MindCore-managed devices separately from the current device", () => {
    const devices = [
      {
        deviceId: "du314Zpw3A",
        displayName: "MindCore Gateway",
        current: true,
      },
      {
        deviceId: "BritdXC6iL",
        displayName: "MindCore Gateway",
        current: false,
      },
      {
        deviceId: "G6NJU9cTgs",
        displayName: "MindCore Debug",
        current: false,
      },
      {
        deviceId: "phone123",
        displayName: "Element iPhone",
        current: false,
      },
      { deviceId: "unnamed", displayName: null, current: false },
    ];

    expect(listStaleMindCoreMatrixDevices(devices)).toEqual([devices[1], devices[2]]);
  });
});
