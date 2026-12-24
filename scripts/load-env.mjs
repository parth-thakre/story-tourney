import fs from "node:fs";

export function loadEnv(envFile) {
  if (!fs.existsSync(envFile)) {
    return;
  }
  if (!process.loadEnvFile) {
    console.error(`Reading .env requires Node 20.12 or newer (found ${process.version}).`);
    process.exit(1);
  }
  process.loadEnvFile(envFile);
}
