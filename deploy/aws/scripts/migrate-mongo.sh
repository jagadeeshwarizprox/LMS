#!/usr/bin/env bash
# Copy the LMS database from where it is today (Railway) to the new cluster.
# Dump to a local archive first, restore second, so there is always a file to go
# back to. Nothing is deleted at the source. Nothing runs without an explicit "yes".
#
#   SOURCE_URI='mongodb://...railway.../pib_lms?...' \
#   TARGET_URI='mongodb+srv://lms:...@....mongodb.net/pib_lms' \
#   scripts/migrate-mongo.sh
#
# Needs MongoDB Database Tools (mongodump / mongorestore): https://www.mongodb.com/try/download/database-tools
# Run it during a quiet window with the Railway API stopped (or read-only), so no
# writes land after the dump. Then point the AWS API at TARGET_URI (set-secrets.sh).
set -euo pipefail

: "${SOURCE_URI:?SOURCE_URI (current database) is required}"
: "${TARGET_URI:?TARGET_URI (new database) is required}"
command -v mongodump >/dev/null || { echo "mongodump not found"; exit 1; }
command -v mongorestore >/dev/null || { echo "mongorestore not found"; exit 1; }

STAMP="$(date +%Y%m%d-%H%M%S)"
ARCHIVE="${ARCHIVE:-pib_lms-$STAMP.archive.gz}"

echo "This will:"
echo "  1. dump database pib_lms from the SOURCE to $ARCHIVE"
echo "  2. restore it into the TARGET (existing collections there are dropped first)"
echo "The source is never modified."
read -r -p "Type yes to continue: " ok
[ "$ok" = "yes" ] || { echo "aborted"; exit 1; }

echo "== dumping"
mongodump --uri="$SOURCE_URI" --db=pib_lms --archive="$ARCHIVE" --gzip
ls -lh "$ARCHIVE"

echo "== restoring into the target"
mongorestore --uri="$TARGET_URI" --archive="$ARCHIVE" --gzip --drop \
  --nsFrom='pib_lms.*' --nsTo='pib_lms.*'

echo "== counts on the target"
mongosh "$TARGET_URI" --quiet --eval '
  db.getCollectionNames().sort().forEach(c => print(c.padEnd(32), db.getCollection(c).countDocuments()))' \
  2>/dev/null || echo "(mongosh not found; check counts in Atlas or Compass)"

echo "done. Keep $ARCHIVE until the AWS environment has run cleanly for a week."
