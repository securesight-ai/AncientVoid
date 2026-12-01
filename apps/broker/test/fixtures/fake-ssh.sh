#!/bin/sh
# Stand-in for ssh: shows what it was given.
echo "pw=$("$SSH_ASKPASS")"
echo "env=$AV_ASKPASS_SECRET" >&2
echo "stdin=$(cat)"
exit 3
