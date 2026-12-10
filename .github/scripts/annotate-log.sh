#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Show the end of a log file as an error annotation on the workflow run page,
# so a failure can be read without opening the full log.
f="$1"
[ -f "$f" ] || exit 0
msg=$(tail -n 80 "$f" | sed -e 's/%/%25/g' -e 's/\r/%0D/g' | awk '{printf "%s%%0A", $0}')
echo "::error title=Last lines of $(basename "$f")::$msg"
