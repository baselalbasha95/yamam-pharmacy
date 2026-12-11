/// <reference path="../pb_data/types.d.ts" />
// Daily automatic backup of the whole sync database at 03:00, keeping the last 14.
// Backups are zip files in pb_data/backups (download them from the admin panel: http://localhost:8090/_/#/settings/backups).
migrate((app) => {
  const settings = app.settings();
  settings.backups.cron = "0 3 * * *";
  settings.backups.cronMaxKeep = 14;
  app.save(settings);
}, (app) => {
  const settings = app.settings();
  settings.backups.cron = "";
  app.save(settings);
});
