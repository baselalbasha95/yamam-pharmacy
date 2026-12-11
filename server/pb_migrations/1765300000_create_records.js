/// <reference path="../pb_data/types.d.ts" />
// One generic collection holds every synced row of the app: (table, key) -> data.
// Access is protected by a shared sync key sent by the app in the "X-Sync-Key" header.
// Set it before the first start:  SYNC_KEY=your-secret ./pocketbase serve
migrate((app) => {
  const key = ($os.getenv("SYNC_KEY") || "").replace(/"/g, "");
  const rule = key ? `@request.headers.x_sync_key = "${key}"` : "";
  const collection = new Collection({
    type: "base",
    name: "records",
    listRule: rule,
    viewRule: rule,
    createRule: rule,
    updateRule: rule,
    deleteRule: null,
    fields: [
      { name: "table", type: "text", required: true, max: 40 },
      { name: "key", type: "text", required: true, max: 100 },
      { name: "data", type: "json", maxSize: 10000000 },
      { name: "updatedAt", type: "number" },
      { name: "deleted", type: "bool" },
      { name: "device", type: "text", max: 60 },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: [
      "CREATE UNIQUE INDEX idx_records_table_key ON records (`table`, `key`)",
      "CREATE INDEX idx_records_updated ON records (`updated`)",
    ],
  });
  app.save(collection);
}, (app) => {
  app.delete(app.findCollectionByNameOrId("records"));
});
