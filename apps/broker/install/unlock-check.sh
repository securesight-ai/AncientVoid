#!/bin/sh
# Checks one password against the hub account (ADR-0170) and answers "ja" or "nein", nothing else.
# Started by ancientvoid-unlock.socket as root, one process per question; only av-broker may ask.
# The account comes from root's own file, never from the caller. unix_chkpwd belongs to PAM.
set -u
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH

password=""
IFS= read -r password || :
user=$(cat "${1:-/etc/ancientvoid-broker}/user" 2>/dev/null) || user=""
if ! command -v unix_chkpwd >/dev/null; then
  echo "unlock: unix_chkpwd fehlt (Paket pam)" >&2
  echo fehlt
elif [ -n "$user" ] && [ -n "$password" ] && printf '%s\0' "$password" | unix_chkpwd "$user" nonull >/dev/null 2>&1; then
  echo ja
else
  # One question at a time (MaxConnections=1) and this pause: guessing stays slow for the service's account too.
  sleep 2
  echo nein
fi
