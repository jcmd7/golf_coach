import { spawn } from "node:child_process";
import { once } from "node:events";
const delegate = process.env.FAIRWAY_EVALUATION_DELEGATE || "GPU";
if (!["CPU", "GPU"].includes(delegate))
  throw new Error("Select CPU or GPU evaluation.");
const port = delegate === "CPU" ? "3111" : "3112";
const env = {
  ...process.env,
  NEXT_TELEMETRY_DISABLED: "1",
  NEXT_PUBLIC_POSE_DELEGATE: delegate,
  FAIRWAY_BUILD_DIR: ".next-evaluation-" + delegate.toLowerCase(),
  FAIRWAY_EVALUATION_DELEGATE: delegate,
  FAIRWAY_EVALUATION_URL: "http://127.0.0.1:" + port,
  OPENAI_API_KEY: "",
};
async function run(command, args) {
  const child = spawn(command, args, { stdio: "inherit", env });
  child.once("error", (error) => console.error(error.message));
  const [code] = await once(child, "exit");
  if (code !== 0) throw new Error("Evaluation step failed: " + command);
}
await run(process.execPath, ["scripts/prepare-browser-model.mjs"]);
await run(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build"]);
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    port,
  ],
  { stdio: ["ignore", "pipe", "inherit"], env },
);
let ownServerReady = false;
server.stdout.on("data", (chunk) => {
  process.stdout.write(chunk);
  if (String(chunk).includes("Ready in")) ownServerReady = true;
});
try {
  let ready = false;
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null)
      throw new Error(
        "Evaluation server stopped. Check whether the evaluation port is available.",
      );
    try {
      if (!ownServerReady) throw new Error("Waiting for this server to bind.");
      const response = await fetch("http://127.0.0.1:" + port, {
        signal: AbortSignal.timeout(500),
      });
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!ready) throw new Error("Evaluation server did not become ready.");
  await run(process.execPath, ["scripts/evaluate-demo.mjs"]);
} finally {
  if (server.exitCode === null) {
    const ended = once(server, "exit");
    server.kill("SIGTERM");
    await ended;
  }
}
