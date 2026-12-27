#!/usr/bin/env bash
# Shared scratch-directory helpers for the live hosted exercise scripts.
# Every file the exercises write lives under an owner-only 0700 directory.

umask 077

# Create a 0700 scratch dir when HARNESS_TMP is unset; export it and require 0700.
harness_tmp_init() {
  if [[ -z "${HARNESS_TMP:-}" ]]; then
    HARNESS_TMP="$(mktemp -d)"
    chmod 700 "$HARNESS_TMP"
  fi
  export HARNESS_TMP
  harness_tmp_require
}

# Refuse to run unless HARNESS_TMP names an existing 0700 directory.
harness_tmp_require() {
  if [[ -z "${HARNESS_TMP:-}" || ! -d "${HARNESS_TMP:-}" ]]; then
    echo "✗ HARNESS_TMP is not set — export it to the directory printed by exercise-award-service.sh" >&2
    exit 2
  fi
  local mode
  mode="$(stat -c '%a' "$HARNESS_TMP")"
  if [[ "$mode" != "700" ]]; then
    echo "✗ HARNESS_TMP ($HARNESS_TMP) is mode $mode, not 700 — refusing" >&2
    exit 2
  fi
  export HARNESS_TMP
}
