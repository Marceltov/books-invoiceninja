#!/usr/bin/env bash
# Before anything of this repository is published: searches the tracked files for the words of a list kept outside the repository
# (one business's ids, tags, addresses, names, account), case ignored. The list never comes in here: it is what must not.
# Usage: scripts/check-public.sh <file with one word or regular expression per line>
set -euo pipefail
list="${1:?usage: scripts/check-public.sh <file of words, one per line>}"
[ -s "$list" ] || { echo "check-public: $list is empty" >&2; exit 2; }
found=0
while IFS= read -r word || [ -n "$word" ]; do
  case "$word" in "" | "#"*) continue ;; esac
  if git grep -n -i -E -e "$word" -- . ':!package-lock.json' >/tmp/check-public.$$ 2>/dev/null; then
    echo "== $word"
    cat /tmp/check-public.$$
    found=1
  fi
done <"$list"
rm -f /tmp/check-public.$$
if [ "$found" -eq 0 ]; then echo "check-public: nothing of the list in the tree"; fi
exit "$found"
