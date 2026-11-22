#!/usr/bin/env bash
# Local development database for Speed Credit.
#
# Prisma's MongoDB connector cannot express a *sparse* unique index, and a plain
# unique index stores absent values as null - which would make the second
# phone-less (or email-less) account collide. Those indexes are therefore created
# here, directly in MongoDB, after Prisma has pushed the rest of the schema.
#
#   ./scripts/dev-db-setup.sh
#   MONGO_DIR=/some/where DB=speed-credit-dev ./scripts/dev-db-setup.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MONGO_DIR=${MONGO_DIR:-"$HOME/.speed-credit-dev/mongo"}
PORT=${PORT:-27017}
DB=${DB:-speed-credit-dev}
export DATABASE_URL="mongodb://127.0.0.1:$PORT/$DB?replicaSet=rs0"

mkdir -p "$MONGO_DIR"

if ! mongosh --quiet --port "$PORT" --eval "db.runCommand({ping:1}).ok" >/dev/null 2>&1; then
  echo "starting mongod on 127.0.0.1:$PORT (dbpath $MONGO_DIR)"
  mongod --replSet rs0 --dbpath "$MONGO_DIR" --port "$PORT" --bind_ip 127.0.0.1 \
    --logpath "$MONGO_DIR/mongod.log" --fork >/dev/null
fi

# Prisma's $transaction needs an interactive transaction, and MongoDB only offers
# one inside a replica set - a standalone mongod is not enough.
if ! mongosh --quiet --port "$PORT" --eval "rs.status().ok" >/dev/null 2>&1; then
  echo "initiating single-node replica set rs0"
  mongosh --quiet --port "$PORT" --eval "rs.initiate({_id:'rs0', members:[{_id:0, host:'127.0.0.1:$PORT'}]})" >/dev/null
fi

until mongosh --quiet --port "$PORT" --eval "db.hello().isWritablePrimary" 2>/dev/null | grep -q true; do
  echo "waiting for primary"
  sleep 1
done

cd "$SCRIPT_DIR"
echo "pushing schema to $DB"
npx prisma db push --skip-generate
npx prisma generate

echo "applying sparse unique indexes"
mongosh --quiet --port "$PORT" "$DB" --eval '
  const specs = [
    { collection: "User", keys: { email: 1 }, name: "User_email_sparse_unique", partialFilterExpression: { email: { $type: "string" } } },
    { collection: "User", keys: { phone: 1 }, name: "User_phone_sparse_unique", partialFilterExpression: { phone: { $type: "string" } } },
    { collection: "LoanTransaction", keys: { idempotencyKey: 1 }, name: "LoanTransaction_idempotencyKey_sparse_unique", partialFilterExpression: { idempotencyKey: { $type: "string" } } },
  ]
  for (const spec of specs) {
    const collection = db.getCollection(spec.collection)
    if (collection.getIndexes().some((i) => i.name === spec.name)) {
      print(`  already present: ${spec.collection}.${spec.name}`)
      continue
    }
    collection.createIndex(spec.keys, { name: spec.name, unique: true, partialFilterExpression: spec.partialFilterExpression })
    print(`  created: ${spec.collection}.${spec.name}`)
  }
  // A leftover non-sparse index from an earlier schema would still reject nulls.
  const stale = [
    ["User", "User_email_key"],
    ["User", "User_phone_key"],
    ["LoanTransaction", "LoanTransaction_idempotencyKey_key"],
  ]
  for (const pair of stale) {
    const collection = db.getCollection(pair[0])
    if (!collection.getIndexes().some((i) => i.name === pair[1])) continue
    collection.dropIndex(pair[1])
    print(`  dropped stale ${pair[0]}.${pair[1]}`)
  }
'

echo
echo "done. the app should use:"
echo "  DATABASE_URL=\"$DATABASE_URL\""