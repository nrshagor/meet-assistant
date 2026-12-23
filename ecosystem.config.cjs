// PM2 setup. Start or update with: bash deploy/pm2.sh
const fs = require("node:fs");
const path = require("node:path");
const { parseEnv } = require("node:util");

const file = parseEnv(fs.readFileSync(path.join(__dirname, ".env"), "utf8"));
const env = {
  UPLOAD_DIR: path.join(__dirname, "data", "uploads"), // outside run/, which every update replaces
  ...file,
  PORT: file.PORT || "3010",
  HOSTNAME: "127.0.0.1", // only nginx on this server can reach it
  NODE_ENV: "production",
  NEXT_TELEMETRY_DISABLED: "1",
};
const app = {
  cwd: path.join(__dirname, "run"),
  interpreter: process.execPath,
  exec_mode: "fork",
  instances: 1, // the worker must stay at one copy
  env, // given here, so variables of other projects in the shell cannot replace them
  time: true,
  exp_backoff_restart_delay: 500,
  kill_timeout: 5000,
};

module.exports = {
  apps: [
    { ...app, name: "meetassistant-web", script: "server.js" },
    { ...app, name: "meetassistant-worker", script: "worker.mjs" },
  ],
};
