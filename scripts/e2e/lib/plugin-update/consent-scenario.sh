#!/usr/bin/env bash
set -euo pipefail

source scripts/lib/mindcore-e2e-instance.sh
mindcore_e2e_eval_test_state_from_b64 "${MINDCORE_TEST_STATE_SCRIPT_B64:?missing isolated state}"
mindcore_e2e_install_package /tmp/consent-install.log "mounted MindCore package" /tmp/consent-prefix
package_root="$(mindcore_e2e_package_root /tmp/consent-prefix)"
entry="$package_root/mindcore.mjs"
export PATH="/tmp/consent-prefix/bin:$PATH"
export NPM_CONFIG_PREFIX=/tmp/consent-prefix
node scripts/e2e/lib/plugin-update/probe.mjs consent "$entry" "$MINDCORE_CURRENT_PACKAGE_TGZ"
