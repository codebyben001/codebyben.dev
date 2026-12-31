import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const sources = {
  fieldroom: "../factory-fieldroom/starter",
  "team-desk": "../factory-onboarding/round3-host-assisted/synthetic-output",
};

export function replaceOnce(file, from, to) {
  const source = readFileSync(file, "utf8");
  if (source.split(from).length !== 2) throw new Error("Ambiguous mutation");
  writeFileSync(file, source.replace(from, to));
}

export function prepare(t, project, { reference = true, mutate } = {}) {
  const directory = mkdtempSync(join(tmpdir(), "factory-intent-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  cpSync(fileURLToPath(new URL(sources[project], import.meta.url)), directory, { recursive: true });
  if (reference) {
    const patch = fileURLToPath(new URL(`${project}-reference.patch`, import.meta.url));
    execFileSync("git", ["apply", "--check", patch], { cwd: directory });
    execFileSync("git", ["apply", patch], { cwd: directory });
  }
  mutate?.(directory);
  return directory;
}

export async function serve(t, project, options) {
  const directory = prepare(t, project, options);
  const module = await import(pathToFileURL(join(directory, "server.mjs")).href);
  const server = project === "fieldroom" ? module.createFieldroomServer() : module.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(path, actor, method = "GET", data) {
    const response = await fetch(base + path, {
      method,
      headers: {
        [project === "fieldroom" ? "x-demo-member" : "x-demo-user"]: actor,
        "content-type": "application/json",
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
    return { status: response.status, data: await response.json() };
  }
  return { base, request };
}
