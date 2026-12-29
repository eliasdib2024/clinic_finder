#!/usr/bin/env python3
"""Turns `aws ssm get-parameters-by-path … --output json` (on stdin) into an environment file for systemd.

/clinicfinder/prod/JWT_SECRET → JWT_SECRET="…"   Values are double-quoted with \\ and " escaped, which is how
systemd reads EnvironmentFile=: spaces, # and $ inside a value are kept exactly as they are."""
import json
import re
import sys

prefix = sys.argv[1]
out = []
for p in json.load(sys.stdin):
    name, value = p["Name"], p["Value"]
    key = name[len(prefix):] if name.startswith(prefix) else name.rsplit("/", 1)[-1]
    if not re.fullmatch(r"[A-Z_][A-Z0-9_]*", key):
        sys.exit(f"{name}: the part after {prefix} must be a setting name like JWT_SECRET")
    if "\n" in value:
        sys.exit(f"{key}: the value must be on one line")
    out.append(key + '="' + value.replace("\\", "\\\\").replace('"', '\\"') + '"')
print("\n".join(out))
