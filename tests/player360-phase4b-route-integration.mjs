import assert from "node:assert/strict";
import fs from "node:fs";

const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
const layout = fs.readFileSync(new URL("../views/LayoutView.js", import.meta.url), "utf8");
const permissions = fs.readFileSync(new URL("../security/permissions.js", import.meta.url), "utf8");

assert.match(
  app,
  /import\s+\{\s*UnifiedTrainingV93View\s*\}\s+from\s+["']\.\/views\/training\/UnifiedTrainingV93View\.js["']/,
  "app.js debe importar UnifiedTrainingV93View"
);

assert.match(
  app,
  /case\s+["']training["'][\s\S]{0,500}new\s+UnifiedTrainingV93View\(/,
  "La ruta #/training debe instanciar UnifiedTrainingV93View"
);

assert.match(
  layout,
  /key:\s*"training"[\s\S]{0,250}route:\s*"training"/,
  "LayoutView debe declarar la ruta de Entrenamientos"
);

assert.match(layout,/data-route-key="\$\{item.key\}"/);
assert.match(layout,/\#\/"\+item.route/);
assert.match(layout,/disabled: isTrainingRestricted/);
assert.match(
  permissions,
  /training:\s*Permission\.VIEW_TRAINING/,
  "La ruta training debe conservar gate RBAC"
);

console.log("PLAYER360_PHASE4B_ROUTE_INTEGRATION_OK");
