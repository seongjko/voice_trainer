import { preview } from "vite";
import { spawn } from "node:child_process";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4175, strictPort: true },
});
try {
  for (const name of [
    "audio",
    "pitch",
    "ui",
    "self-connection",
    "notifications",
    "mobile",
  ]) {
    await new Promise((resolve, reject) => {
      const test = spawn(process.execPath, ["tests/" + name + ".mjs"], {
        stdio: "inherit",
        env: {
          ...process.env,
          UI_EMAIL: "",
          UI_PASSWORD: "",
          APP_URL: "http://127.0.0.1:4175",
        },
      });
      test.on("error", reject);
      test.on("exit", (code) =>
        code === 0 ? resolve() : reject(Error(name + " failed")),
      );
    });
  }
} finally {
  await server.close();
}
