import { describeSglangProviderDiscoveryContract } from "mindcore/plugin-sdk/provider-test-contracts";

describeSglangProviderDiscoveryContract({
  load: () => import("./index.js"),
});
