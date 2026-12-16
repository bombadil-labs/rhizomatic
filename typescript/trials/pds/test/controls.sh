#!/bin/sh
# Give the scripted server the same network boundary as the service.
set -eu
node_path=$(command -v node)
ip_path=$(command -v ip)
exec /usr/bin/env -i /usr/bin/unshare -Urn --fork --pid --kill-child -- \
  /bin/sh -ec '"$0" link set lo up; node="$1"; shift; exec "$node" --max-old-space-size=512 --test --test-concurrency=4 --test-reporter=tap "$@" test/controls.test.ts test/blob.test.ts test/size.test.ts test/media.test.ts test/retry.test.ts test/repair.test.ts' \
  "$ip_path" "$node_path" "$@"
