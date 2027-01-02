import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ACTIVE_SKILLS, SITE_FILES, SITEMAP_PATHS } from "../../catalog/inventory.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (file) => readFileSync(join(root, file));
const sha = (data) => createHash("sha256").update(data).digest("hex");
const page = read("catalog/public/factory-kit.html").toString();
const archive = "codebyben-factory-0.1.0-preview.32.zip";
const activeArchive = "codebyben-factory-0.1.0-preview.19.zip";
const historicalArchives = {
  "codebyben-factory-0.1.0-preview.31.zip":
    "f9c83eca9f43241f611d810e3fbd6b11555b809e0d8b7223e662c7e262d4ef8c",
  "codebyben-factory-0.1.0-preview.30.zip":
    "6211cc6a8aeaa10ceff93360a3318bdfe34987e4a4d6350971d2bf1b88917e32",
  "codebyben-factory-0.1.0-preview.29.zip":
    "1e95c81ad4a0ec10468d962f37edac5bba6326e11a6078a656c093ea4d2c0fe5",
  "codebyben-factory-0.1.0-preview.28.zip":
    "78e7b253a17ceb0c3e5c2a66d466d296207b33a567fcb43a3b97d0b6d721a9da",
  "codebyben-factory-0.1.0-preview.27.zip":
    "c2eca9d6471c98d2a7846d8a4a9390cfc59d5e5a5a8a587b4029c6be439c295b",
  "codebyben-factory-0.1.0-preview.26.zip":
    "5567aedfb186a84d300402c09cfc1f9f5f54ae13cde9cf58c6b1f824531adeaa",
  "codebyben-factory-0.1.0-preview.25.zip":
    "bc83eff6411a01c3ce6b6510bd1fb83d73093c49f521b0caffdc91bc9732d93f",
  "codebyben-factory-0.1.0-preview.24.zip":
    "f9b978fc84ec725954db6cb8e702e53a4dbcf07e0dcdde7b3294034e2066443a",
  "codebyben-factory-0.1.0-preview.23.zip":
    "67040f3d969a6bd19e45de0f6c65a1d51e3ba31bdd080f2b0a7763e0254395d4",
  "codebyben-factory-0.1.0-preview.21.zip":
    "a4584783e6650785464bd0d39964efe9f1bec6914f1597c858c7a3b4cc28d2e1",
  "codebyben-factory-0.1.0-preview.20.zip":
    "c5b954ceb77d0229b7883c19a2a2c1496599ffcd1597881e645d5e994abdd3b8",
  [activeArchive]: "0bfd507bc3538b6d268d5f4606db167c76299655f1b1300fb51dc3085668843b",
  "codebyben-factory-0.1.0-preview.11.zip":
    "39c427ed22b2c202b1daaa31df2344bba056c6eeab791520f1515f755a3cf12d",
  "codebyben-factory-0.1.0-preview.12.zip":
    "a3a5209218378c741b77a68b5aeddc17ecdc68e00f3581c855d5660082ee5755",
  "codebyben-factory-0.1.0-preview.13.zip":
    "73745bcfa882ecc576798b0c167d7d4d47396fb852140f64403dfd4a1b0325ed",
  "codebyben-factory-0.1.0-preview.14.zip":
    "955618ca7caad12d3b0ce92ff9121c9087a222e6c306cd712359acdebec197bb",
  "codebyben-factory-0.1.0-preview.15.zip":
    "a15a3950a6685de4cdaec90c17cb6f58d4415a00221a01762e7fca5424e2caac",
  "codebyben-factory-0.1.0-preview.16.zip":
    "6cfb38eddb500c3accfc6a5021fc784b1c35319cb493024d1c68a4f7341f9e53",
  "codebyben-factory-0.1.0-preview.17.zip":
    "6b8a8e51c3bef68025197dbc90639a23b80b4a161fa2a04ba009dbc44ee2e5cb",
};
const discovery = ".well-known/skills";
const install = "npx skills add codebyben.dev";
const digest = "7a7aaf5403224591ee85da4bb79f0f90083aad8b616bcd160169df949bdb7e4a";

test("the public Factory archive stays the audited export, separate from CodeByBen 2.0.0", (t) => {
  const out = mkdtempSync(join(tmpdir(), "factory-download-"));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  execFileSync("python3", ["scripts/export-factory.py", "--out", out], { cwd: root });
  const published = read(`catalog/public/${archive}`);
  assert.equal(sha(published), digest);
  assert.deepEqual(published, readFileSync(join(out, archive)));
  assert.deepEqual(
    execFileSync("unzip", ["-p", join(out, archive), "README.md"]),
    read("product/factory/README.md"),
  );
  assert.deepEqual(
    readdirSync(join(root, "catalog/public"), { recursive: true })
      .filter((f) => f.endsWith(".zip"))
      .sort(),
    [
      archive,
      ...Object.keys(historicalArchives),
      "codebyben.zip",
      ...[
        "2.0.0",
        "2.0.1",
        "2.1.0-preview.1",
        "2.1.0-preview.2",
        "2.1.0-preview.3",
        "2.1.0-preview.4",
      ].flatMap((version) =>
        ["codebyben.zip", "artifacts/codebyben.zip"].map(
          (name) => `review/versions/${version}/${name}`,
        ),
      ),
      ...["19", "20", "21", "23", "24", "25", "26", "27", "28", "29", "30", "31", "32"].flatMap(
        (version) =>
          ["checkpoint", "factory", "threads"].map(
            (name) => `versions/0.1.0-preview.${version}/artifacts/codebyben-${name}.zip`,
          ),
      ),
    ].sort(),
  );
  for (const [name, hash] of Object.entries(historicalArchives)) {
    assert.equal(sha(read(`catalog/public/${name}`)), hash, name);
  }
  for (const name of [archive, ...Object.keys(historicalArchives)]) {
    assert.ok(
      SITE_FILES.some(
        (item) => item.file === name && item.href === `/${name}` && item.directory === false,
      ),
    );
  }
  assert.ok(
    SITE_FILES.some(
      (item) => item.file === `${discovery}/index.json` && item.href === `/${discovery}/index.json`,
    ),
  );
  assert.ok(
    !read("catalog/public/docs/index.html").toString().includes(`href="/${discovery}/index.json"`),
  );
  assert.equal(
    sha(read("catalog/public/codebyben.zip")),
    "154b9bb9ab37d94b66c1488038378c72379a49dafbb0ad79950c556a98408d1b",
  );
  assert.deepEqual(
    ACTIVE_SKILLS.map((skill) => skill.name),
    ["codebyben"],
  );
  assert.match(read("catalog/public/skills/factory/SKILL.md").toString(), /Job: Verify/);
});

test("preview.32 manifest pins the nine canonical and staged archived skill members", () => {
  const manifest = read("examples/factory-onboarding/source-preview32-manifest.sha256");
  assert.equal(sha(manifest), "6c5f1e2dcce9a7fe229abe4c983fd236bae3091951531ba5a26f9c9128d26452");
  const zip = join(root, "catalog/public", archive);
  const members = manifest
    .toString("utf8")
    .trim()
    .split("\n")
    .map((line) => {
      const match = /^([a-f0-9]{64})  product\/factory\/(skills\/[a-zA-Z0-9_/.-]+)$/.exec(line);
      assert.ok(match, line);
      const [, hash, member] = match;
      assert.ok(member.split("/").every((part) => part && part !== "." && part !== ".."));
      const canonical = read(`product/factory/${member}`);
      assert.equal(sha(canonical), hash, member);
      assert.deepEqual(execFileSync("unzip", ["-p", zip, member]), canonical, member);
      return member;
    });
  assert.equal(members.length, 9);
  assert.deepEqual(
    execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" })
      .trim()
      .split("\n")
      .filter((member) => member.startsWith("skills/"))
      .sort(),
    members.sort(),
  );
});

for (const [version, digest] of [
  ["15", "a9aa892a75d5d737eedcacf82db6d997a29b206ea88c8a72e21fd0b08f2573ec"],
  ["16", "8dc042944a1eb6c038a99b5e781be0c92641ef2c4fc9b1f6ddfcd6ec2d4bd348"],
  ["17", "e56f948e0736c1ac756e093450a7f48024b1227bd1114777c5c0f268ed4bc0be"],
  ["19", "25565432d866599869121787a80fa20b0facc99c975eb0b24aa6e2977e6e60dd"],
  ["20", "8870e731097ec57e83573038accedab6aee033bc4540f51c3bd0ae86e214a127"],
  ["21", "ac0644c42707fbec1160c436be421d06f1f0da705e3c1a4c2a194607909c24fd"],
  ["23", "6b5d8954309694d2dc3744756f4bea23dcd0b61625288df6fce82a1524fcd96a"],
  ["24", "5a9dce3934825387a85901db070f688aec7ed8eea56636cc8bbacc421346244f"],
  ["25", "349e760e8cdbf8ae885989ee432a065bca80628f1bed42bcc6438401622280b9"],
  ["26", "b8db8adacc84feb449960aea9d8afe42efe095816d190c11983b055680532991"],
  ["27", "884bdfd2d15913dcc0086b269d0fd84dc5ee0cb3b2b0190342737313c5ff5302"],
  ["28", "fea8baf180dcc7c23ec770ef9641073a5bc18ee3dd72322103263c34e28f9124"],
  ["29", "58951d7a63cf45abfa56ca6a548abc985e18c71ea0015af3086221362f2b7257"],
  ["30", "dd5813b0d109d894aea1f3eb1c1a9c544255e04af1f9f53c99ae67bab58ccdbe"],
  ["31", "1b5d24ec2a5d79b24365d345e212017a36a34092d701f89f0411f4b9af1cb891"],
]) {
  test(`preview.${version} manifest retains the exact nine historic archived skill members`, () => {
    const manifest = read(`examples/factory-onboarding/source-preview${version}-manifest.sha256`);
    assert.equal(sha(manifest), digest);
    const zip = join(root, "catalog/public", `codebyben-factory-0.1.0-preview.${version}.zip`);
    const members = manifest
      .toString("utf8")
      .trim()
      .split("\n")
      .map((line) => {
        const match = /^([a-f0-9]{64})  product\/factory\/(skills\/[a-zA-Z0-9_/.-]+)$/.exec(line);
        assert.ok(match, line);
        const [, hash, member] = match;
        assert.ok(member.split("/").every((part) => part && part !== "." && part !== ".."));
        assert.equal(sha(execFileSync("unzip", ["-p", zip, member])), hash, member);
        return member;
      });
    assert.equal(members.length, 9);
    assert.deepEqual(
      execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" })
        .trim()
        .split("\n")
        .filter((member) => member.startsWith("skills/"))
        .sort(),
      members.sort(),
    );
  });
}

function discoveryFiles(publicDir) {
  const dir = join(publicDir, discovery);
  const entries = readdirSync(dir, { recursive: true, withFileTypes: true });
  assert.ok(entries.every((entry) => entry.isFile() || entry.isDirectory()));
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
    .sort();
}

test("well-known discovery is exactly the tested index and nine audited ZIP members", () => {
  const index = read(`catalog/public/${discovery}/index.json`);
  assert.equal(sha(index), "8792814ed254ada08c3d6faed87f89f49b9437adeb12c29a055560756ea3eac0");
  const parsed = JSON.parse(index);
  const zip = join(root, "catalog/public", activeArchive);
  const members = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" })
    .trim()
    .split("\n")
    .filter((name) => name.startsWith("skills/"));
  const names = ["codebyben-checkpoint", "codebyben-factory", "codebyben-threads"];
  const expected = names.map((name) => {
    const prefix = `skills/${name}/`;
    const files = members
      .filter((member) => member.startsWith(prefix))
      .map((member) => member.slice(prefix.length))
      .sort();
    const description = execFileSync("unzip", ["-p", zip, prefix + "SKILL.md"], {
      encoding: "utf8",
    })
      .split("\n")[2]
      .slice("description: ".length);
    return { name, description, files };
  });
  assert.deepEqual(parsed, { skills: expected });
  const explicit = [
    "index.json",
    ...members.map((member) => member.slice("skills/".length)),
  ].sort();
  assert.equal(explicit.length, 10);
  assert.deepEqual(discoveryFiles(join(root, "catalog/public")), explicit);
  for (const member of members) {
    const file = member.slice("skills/".length);
    assert.deepEqual(
      read(`catalog/public/${discovery}/${file}`),
      execFileSync("unzip", ["-p", zip, member]),
      member,
    );
  }
});

test("discovery generator replaces only reviewed files and refuses drift or unlisted outputs", (t) => {
  const out = mkdtempSync(join(tmpdir(), "factory-discovery-"));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const versioned = join(out, archive);
  const zip = read(`catalog/public/${archive}`);
  const original = Buffer.from("synthetic previous download");
  const index = join(out, discovery, "index.json");
  const extra = join(out, discovery, ".unlisted.txt");
  const command = () =>
    execFileSync("python3", ["scripts/export-factory.py", "--well-known-public", out], {
      cwd: root,
      stdio: "pipe",
    });
  // --well-known-public writes current source to its target; the public default
  // V1 index stays preview.19 (pinned by digest above) and must not be used as
  // the expected bytes once current descriptions diverge from the default.
  const expectedIndexBytes = Buffer.from(
    JSON.stringify(
      {
        skills: ["codebyben-checkpoint", "codebyben-factory", "codebyben-threads"].map((name) => ({
          name,
          description: read(`product/factory/skills/${name}/SKILL.md`)
            .toString("utf8")
            .split("\n")[2]
            .slice("description: ".length),
          files: [
            "SKILL.md",
            ...readdirSync(join(root, `product/factory/skills/${name}/references`)).map(
              (file) => `references/${file}`,
            ),
          ].sort(),
        })),
      },
      null,
      2,
    ) + "\n",
  );
  const expectedMember = (file) =>
    file === "index.json" ? expectedIndexBytes : read(`product/factory/skills/${file}`);
  writeFileSync(versioned, zip);
  command();
  assert.deepEqual(discoveryFiles(out), discoveryFiles(join(root, "catalog/public")));
  for (const file of discoveryFiles(out)) {
    assert.deepEqual(readFileSync(join(out, discovery, file)), expectedMember(file), file);
  }
  writeFileSync(index, original);
  command();
  const expected = readFileSync(index);
  assert.deepEqual(expected, expectedIndexBytes);
  assert.equal(sha(expected), sha(expectedIndexBytes));
  writeFileSync(versioned, original);
  assert.throws(command, /versioned Factory archive does not match discovery inputs/);
  assert.deepEqual(readFileSync(index), expected);
  writeFileSync(versioned, zip);
  writeFileSync(extra, original);
  assert.throws(command, /unexpected Factory discovery file/);
  assert.deepEqual(readFileSync(extra), original);
  assert.deepEqual(readFileSync(index), expected);
  rmSync(extra);
  rmSync(index);
  symlinkSync(versioned, index);
  assert.throws(command, /invalid Factory discovery output/);
  assert.deepEqual(readFileSync(versioned), zip);
});

const assemblyScript = '<script defer src="/factory-line.js"></script>';

function assertFactoryPageScripts(html) {
  // Permit exactly the dedicated first-party enhancement, not inline JS,
  // rewritten entrypoints, third-party scripts or event handlers.
  assert.equal(html.split(assemblyScript).length, 2);
  assert.doesNotMatch(
    html.replace(assemblyScript, ""),
    /<script\b|\son[a-z]+\s*=|(?:href|src)\s*=\s*["']javascript:/i,
  );
}

test("Factory allows only the deferred assembly enhancer and rejects alternate scripts", () => {
  assertFactoryPageScripts(page);
  for (const unsafe of [
    page.replace(assemblyScript, '<script src="/factory-line.js"></script>'),
    page.replace(assemblyScript, '<script defer src="/first-visit.js"></script>'),
    page + '<script>document.body.innerText="wrong"</script>',
    page + '<script defer src="https://example.invalid/anything.js"></script>',
    page + '<a href="#" onclick="go()">bad</a>',
    page + '<a href="javascript:go()">bad</a>',
    page + assemblyScript,
  ]) {
    assert.throws(() => assertFactoryPageScripts(unsafe));
  }
  const art = read("catalog/public/factory-kit.svg").toString().trim();
  assert.ok(page.includes(art), "page and canonical OG artwork share exact geometry");
  assert.deepEqual(
    [...art.matchAll(/data-story-part="([^"]+)"/g)].map((match) => match[1]),
    ["prompt", "plan", "editor", "review", "report", "receipts", "finished"],
  );
  for (const stage of ["request", "plan", "work", "review", "checkpoint", "evidence", "decision"]) {
    assert.ok(page.includes(`id="line-${stage}"`), "existing bookmark retained");
  }
  assert.doesNotMatch(page, /line-jumps|data-factory-jump|data-factory-workpiece|01 — 07/);
  assert.match(art, />Make team<\/text>/);
  assert.match(art, />onboarding<\/text>/);
  assert.match(art, />self-serve\.<\/text>/);
  for (const source of ["GitHub", "Slack", "GitLab"]) assert.ok(art.includes(`>${source}<`));
  assert.match(art, /Recipient-bound · 24h · single use/);
  assert.match(art, /One complete journey/);
  assert.match(art, /Clock rollback revives an invite\./);
  assert.match(art, /Decision notes\./);
  assert.match(art, /Expiry regression/);
  assert.match(art, /Access stays separate\./);
  assert.match(art, /Member joined\./);
  assert.match(art, /Release\?/);
  const enhancer = read("catalog/public/factory-line.js").toString();
  assert.match(enhancer, /data-story-part/);
  assert.match(enhancer, /prefers-reduced-motion/);
  assert.doesNotMatch(
    enhancer,
    /(?:preventDefault|setTimeout|setInterval|fetch|localStorage)\s*\(/,
  );
});

test("Factory keeps preview.19 as the default and pins existing installs and exposes the latest opt-in", () => {
  const hero = page.match(/<article id="line-request"[\s\S]*?<\/article>/)?.[0];
  const section = page.match(/<section id="install"[\s\S]*?<\/section>/)?.[0];
  assert.ok(hero && section);
  const [primary] = section.split("<details");
  const optional = section.match(/<details class="install-option">([\s\S]*?)<\/details>/)?.[1];
  assert.ok(optional);
  const scoped = "npx skills add https://factory.codebyben.dev/versions/0.1.0-preview.24";
  const commands = (html) =>
    [...html.matchAll(/<code>(npx skills add [^<]+)<\/code>/g)].map((match) => match[1]);
  assert.deepEqual(commands(hero), [install]);
  assert.deepEqual(commands(primary), [install]);
  assert.deepEqual(commands(optional), [scoped]);
  assert.deepEqual(commands(page), [install, install, scoped]);
  assert.match(primary, /0\.1\.0-preview\.19.*default/);
  assert.doesNotMatch(primary, /preview\.24/);
  assert.match(optional, /<summary>Try an opt-in preview<\/summary>/);
  assert.match(optional, /preview\.19.*frozen locks we tested.*no automatic upgrade/);
  assert.match(optional, /Latest experimental preview \(.32\)/);
  assert.match(optional, /Hosted CLI installation hasn’t been verified/);
  assert.match(optional, /data-versioned-install="\/versions\/0\.1\.0-preview\.32"/);
  assert.match(
    optional,
    /href="\/versions\/0\.1\.0-preview\.32\/\.well-known\/agent-skills\/index\.json"/,
  );
  assert.match(optional, /<pre class="install-command" hidden><code><\/code><\/pre>/);
  assert.match(optional, /<noscript>[\s\S]*?this page’s origin[\s\S]*?<\/noscript>/);
  assert.doesNotMatch(section, /\/(?:tree|blob)\/main\//);
  assert.ok(primary.includes(`href="/${discovery}/index.json"`));
  const repository = "https://github.com/codebyben001/codebyben.dev";
  for (const [html, version, revision] of [
    [primary, "19", "008d82d2cb08be5569066e030b480e7939da6317"],
    [optional, "24", "cbde3ee75f267d667a635a727773513e244847ee"],
  ]) {
    const links = [...html.matchAll(/href="(https:\/\/github\.com\/[^"]+)"/g)];
    assert.deepEqual(
      links.map((match) => match[1]),
      [
        `${repository}/tree/${revision}/product/factory/skills`,
        `${repository}/blob/${revision}/examples/factory-onboarding/source-preview${version}-manifest.sha256`,
      ],
    );
  }
});

test("the static kit page retains hosted installation, request links and trial evidence", () => {
  assert.ok(!SITEMAP_PATHS.includes("/factory-kit"));
  assert.match(page, /rel="canonical" href="https:\/\/factory\.codebyben\.dev\/"/);
  assertFactoryPageScripts(page);
  assert.doesNotMatch(page, /first-visit\.js|href="\/factory\.css"|href="\/codebyben\.zip"/i);
  assert.doesNotMatch(page, /\.zip\b|\bZIP\b|\bchecksum\b|\bdownload\b|Manual install/i);
  assert.ok(
    !page.includes(digest) &&
      Object.values(historicalArchives).every((hash) => !page.includes(hash)),
  );
  assert.match(page, /aria-label="Factory skills"/);
  assert.match(page, /class="wrap ending"[\s\S]*?href="#install">Install Factory/);
  assert.match(page, /Node\.js 22\.20\.0 or newer/);
  assert.match(page, /Vercel/);
  assert.match(page, /project scope/);
  for (const doc of ["README.md", "catalog/README.md", "product/FACTORY.md"]) {
    assert.ok(read(doc).toString().includes(install), doc);
  }
  const readme = read("product/factory/README.md").toString();
  const request = "Make team onboarding self-serve.";
  assert.match(readme, /^> Make team onboarding self-serve\.$/m);
  assert.ok(readme.includes("Make checkout reliable."));
  const example = page.match(/<section id="example"[\s\S]*?<\/section>/)?.[0];
  assert.ok(example?.includes(`<blockquote>${request}</blockquote>`));
  assert.match(
    example.split("<blockquote>")[0].replace(/<\/?a\b[^>]*>/g, ""),
    /If your project already has the Factory instruction, send the goal alone\. Otherwise, select the installed Factory skill for this request, then send the goal\./,
  );
  const starterGuide = read("examples/factory-onboarding/README.md").toString();
  const starterIntro = starterGuide.split(`> ${request}`)[0];
  assert.match(
    starterIntro,
    /Enable the \[project instruction or select the local Factory skill\]/,
  );
  assert.doesNotMatch(
    example,
    /Use codebyben-factory|find the cause|spawn|wait for|stop before release/i,
  );
  assert.match(page, /Earlier guided trials · 25 Dec 2026/);
  assert.match(page, /One onboarding goal\./);
  assert.match(page, /recorded source-linked alternatives before its first dependent edit/);
  assert.match(page, /initial run timed out at its 600-second bound/);
  assert.match(page, /separate 112-second continuation in the same native session/);
  assert.match(page, /No post-fix model re-review or browser interaction was observed/);
  assert.match(page, /separate host-assisted fix.*no additional measured model calls/);
  assert.match(page, /final fixture passed 16\/16 local tests/);
  assert.match(page, /not a one-shot model result or production security certification/);
  assert.match(page, /examples\/factory-onboarding\/round3-host-assisted/);
  assert.match(page, /observed Factory loading only with the explicit prompt/);
  assert.match(page, /Neither arm completed native coordination discovery/);
  assert.match(page, /One synthetic run per prompt, both on HOLD/);
  assert.ok(page.includes("examples/factory-onboarding/preview16-activation"));
  assert.ok(readme.includes("examples/factory-onboarding/preview16-activation"));
  assert.match(page, /explicit selection and project opt-in both loaded Factory/);
  assert.match(
    page,
    /neither completed native coordination discovery, and separate UI risks and unverified handoffs left both on HOLD/,
  );
  assert.ok(page.includes("examples/factory-fieldroom/preview17-activation"));
  assert.ok(readme.includes("examples/factory-fieldroom/preview17-activation"));
  assert.match(page, /intended recipient could join/);
  assert.match(page, /15\/15 authored tests/);
  assert.match(page, /11\/11 new HTTP checks, 3\/3 browser checks/);
  assert.match(page, /wrong-account privacy probe also passed/);
  assert.match(page, /not a production security certification or proof of universal behavior/);
  assert.match(page, /first trial.*harness denied source discovery/);
  assert.match(page, /invitation preview revealed target email and workspace metadata/);
  assert.match(page, /Earlier checkout pair · preview\.12/);
  assert.match(page, /examples\/factory-onboarding\/round2\/synthetic-starter/);
  assert.match(page, /Both fixes passed all 10 independent checks/);
  assert.match(page, /separate read-only reviewer, improved its tests/);
  assert.match(page, /110\.7 seconds; Factory took 211\.4 seconds and used more tokens/);
  assert.match(page, /not evidence that Factory is faster or produces better code/);
  assert.match(page, /examples\/factory-orders\/natural-prompt-pair/);
  const defaultInstruction =
    "For software changes or vague improvement goals, load and follow codebyben-factory first unless the task is a trivial mechanical edit or I ask otherwise.";
  assert.ok(readme.includes(defaultInstruction));
  assert.ok(page.includes(defaultInstruction));
  for (const token of ["$codebyben-factory", "@codebyben-factory", ".agents/skills/"]) {
    assert.ok(readme.includes(token) && page.includes(token), token);
  }
  for (const skill of ["Factory", "Threads", "Checkpoint"]) {
    assert.match(
      page,
      new RegExp(
        `<h2><span class="skill-mark mark-[a-z]+" aria-hidden="true"></span>${skill}</h2>`,
      ),
    );
  }
  const image = read("catalog/public/og/factory-kit.png");
  assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [1200, 630]);
});

test("the matrix keeps the two preview.10 runs distinct from preview.11", () => {
  const rows = [...page.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].slice(1);
  assert.deepEqual(
    rows.map((row) =>
      row[1]
        .replace(/<[^>]*>/g, " ")
        .trim()
        .replace(/\s+/g, " "),
    ),
    [
      "Starter 3/7 0/2 0/1",
      "Control 7/7 2/2 1/1",
      "Luna preview.10 7/7 2/2 1/1",
      "DeepSeek preview.10 7/7 2/2 1/1",
      "Kimi preview.11 7/7 2/2 1/1",
    ],
  );
  assert.ok(page.includes("node examples/factory-orders/replay.mjs"));
  assert.ok(page.includes("You decide what ships."));
});

test("the public replay runs the original implementations and independent checks", () => {
  // The evaluator identified software by hashing its sorted filename-to-SHA-256 mapping.
  const hash = (file) => sha(read(`examples/factory-orders/fixtures/${file}`));
  const expected = {
    starter: "b8c5f6fb5f4cfa8ec533ea0fe3f277be134e75e948fc96a7771c670f5a9df508",
    control: "b24ee720969e25ad52527e025163f75345cb82b293e4f68c07b7f293bc4973f1",
    luna: "55cfaeba52d34a58302663481abda342462c31584ccecf685fbafeda21d8f029",
    deepseek: "b172c1a79389ecfb44fe31a2d9ad230ab78fff94a38b1e427082370e5a6fc673",
    kimi: "7d129152d05de5bd8526247b369affb01af7b93aeccf8e08fed56127aed22910",
  };
  for (const [name, identity] of Object.entries(expected)) {
    const files = {
      "orders.mjs": hash(`${name}/orders.mjs`),
      "orders.test.mjs": hash(`${name === "control" ? "starter" : name}/orders.test.mjs`),
      "server.mjs": hash("starter/server.mjs"),
    };
    assert.equal(sha(JSON.stringify(files)), identity, name);
  }
  const checks = {
    http: "78554272fac9eda4def3fa34b79b4b19dcd2b1e96de887b521f9e845b9ba19ae",
    overlap: "83179ded68056cd5e533ba7d29941f45bbdc7853412890e030b670f59afd2b94",
    "shop-pair": "54f9c97a3ed4b97e6a3dca2caafe0290a2eb2856e1ac91b92607c4902d6cb04b",
    "lost-reply": "f7a3d664d6fa5814337411b549837865aef498789a396b3231dcd79b0dc5dbf5",
  };
  for (const [name, digest] of Object.entries(checks)) {
    assert.equal(hash(`checks/${name}.mjs`), digest, name);
  }
  const result = execFileSync(process.execPath, ["examples/factory-orders/replay.mjs"], {
    cwd: root,
    encoding: "utf8",
    timeout: 90000,
  });
  for (const name of ["Luna .10", "DeepSeek .10", "Kimi .11"]) {
    const row = result.split("\n").find((line) => line.includes(name));
    assert.match(row, /7\/7.*2\/2.*1\/1.*2 slips/);
  }
});
