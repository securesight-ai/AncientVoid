#!/bin/sh
# ssh asks here for the password or passphrase of the rule in use. The broker
# puts it into the environment of that one ssh process.
printf '%s\n' "$AV_ASKPASS_SECRET"
