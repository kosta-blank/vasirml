import assert from "node:assert/strict";
import childProcess from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const packageRoot = fileURLToPath(new URL("../", import.meta.url));
// Also allow direct testing of the durable overlay before release generation.
const catalogRoot = fs.existsSync(path.join(packageRoot, "registry.json"))
  ? packageRoot : path.resolve(packageRoot, "../../output/vasir-slim");
const canonicalGroups = JSON.parse(fs.readFileSync(path.join(packageRoot, "skill-groups.json"), "utf8"));
const canonicalPriorities = JSON.parse(fs.readFileSync(path.join(packageRoot, "skill-priorities.json"), "utf8"));

function snapshot(directory) {
  const files = {};
  function visit(current, relative = "") {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const name = path.join(relative, entry.name);
      const absolute = path.join(current, entry.name);
      if (entry.isSymbolicLink()) files[name] = `link:${fs.readlinkSync(absolute)}`;
      else if (entry.isDirectory()) { files[name] = "directory"; visit(absolute, name); }
      else files[name] = fs.readFileSync(absolute).toString("base64");
    }
  }
  visit(directory);
  return files;
}

async function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "vasir-skill-groups-"));
  t.after(() => {
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(os.tmpdir()));
    assert.match(path.basename(directory), /^vasir-skill-groups-/);
    assert.equal(fs.lstatSync(directory).isSymbolicLink(), false);
    fs.rmSync(directory, { recursive: true, force: true });
  });
  const bundle = path.join(directory, "bundle");
  fs.mkdirSync(bundle);
  for (const relative of ["cli", "templates", ".agents/skills", "registry.json", "package.json", "node_modules"]) {
    const source = path.join(catalogRoot, relative);
    if (fs.existsSync(source)) fs.cpSync(source, path.join(bundle, relative), { recursive: true });
  }
  for (const relative of ["cli/command-runner.js", "cli/skill-groups.js", "cli/skill-priorities.js", "skill-groups.json", "skill-priorities.json"]) {
    fs.copyFileSync(path.join(packageRoot, relative), path.join(bundle, relative));
  }
  const project = path.join(directory, "project");
  const home = path.join(directory, "home");
  fs.mkdirSync(project);
  fs.mkdirSync(home);
  const { runCommandLine } = await import(pathToFileURL(path.join(bundle, "cli/command-runner.js")));
  const registry = JSON.parse(fs.readFileSync(path.join(bundle, "registry.json"), "utf8"));
  const writeGroups = (groups) => fs.writeFileSync(path.join(bundle, "skill-groups.json"), JSON.stringify(groups));
  const writePriorities = (priorities) => fs.writeFileSync(path.join(bundle, "skill-priorities.json"), JSON.stringify(priorities));
  async function invoke(args, options = {}) {
    let stdout = "";
    let stderr = "";
    const exitCode = await runCommandLine(["node", "vasir", ...args], {
      homeDirectory: home,
      currentWorkingDirectory: project,
      inputStream: { isTTY: false },
      outputStream: { isTTY: false },
      errorStream: { isTTY: false },
      environmentVariables: {},
      fetchImplementation: () => { throw new Error("Tests must never use the network or a model."); },
      spawnSyncImplementation: () => { throw new Error("Tests must never spawn a model or network command."); },
      stdoutWriter: (message) => { stdout += message; },
      stderrWriter: (message) => { stderr += message; },
      ...options
    });
    const payload = args.includes("--json") ? JSON.parse(exitCode === 0 ? stdout : stderr) : null;
    return { exitCode, stdout, stderr, payload };
  }
  return { directory, bundle, project, home, registry, invoke, writeGroups, writePriorities };
}

function expectedUnion(...names) {
  return [...new Set(names.flatMap((name) => canonicalGroups.groups[name].skills))];
}

function expectedSkillGroups(skillName) {
  return Object.entries(canonicalGroups.groups)
    .filter(([, group]) => group.skills.includes(skillName))
    .map(([groupName]) => groupName);
}

function assertInstalledBytes(f, names) {
  assert.deepEqual(fs.readdirSync(path.join(f.project, ".agents/skills")).sort(), [...names].sort());
  for (const name of names) {
    const entry = f.registry.skills.find((skill) => skill.name === name);
    assert.deepEqual(snapshot(path.join(f.project, ".agents/skills", name)), snapshot(path.join(f.bundle, entry.path)), name);
  }
}

function assertGamedevAssets(f) {
  const whitepaper = "whitepaper-analyze-mmo-whitepaper";
  const nestedWhitepaper = "references/whitepaper-analyze-mmo-whitepaper/SKILL.md";
  const genre = f.registry.skills.find((skill) => skill.name === "game-genre-routing");
  const art = f.registry.skills.find((skill) => skill.name === "art-direction-defining-game-art");
  assert.ok(f.registry.skills.some((skill) => skill.name === whitepaper), "whitepaper is independently installable");
  assert.ok(genre.files.includes(nestedWhitepaper), "genre bundle retains its nested whitepaper reference");
  const nestedArtReferences = art.files.filter((file) => /^[^/]+\/references\/[^/]+\.md$/.test(file));
  assert.ok(nestedArtReferences.length > 0, "art direction retains nested reference libraries");
  for (const [name, file] of [[whitepaper, "SKILL.md"], [genre.name, nestedWhitepaper], ...nestedArtReferences.map((file) => [art.name, file])]) {
    assert.deepEqual(
      fs.readFileSync(path.join(f.project, ".agents/skills", name, file)),
      fs.readFileSync(path.join(f.bundle, ".agents/skills", name, file)),
      `${name}/${file}`
    );
  }
}

test("groups lists definitions and unions read-only, independent of cwd", async (t) => {
  const f = await fixture(t);
  const beforeHome = snapshot(f.home);
  const beforeProject = snapshot(f.project);
  const listed = await f.invoke(["groups", "--json"]);
  assert.equal(listed.exitCode, 0, listed.stderr);
  const configuredGroupNames = Object.keys(canonicalGroups.groups);
  assert.deepEqual(listed.payload.selectedGroups, configuredGroupNames);
  assert.deepEqual(listed.payload.skills, expectedUnion(...configuredGroupNames));
  assert.equal(listed.payload.skillCount, expectedUnion(...configuredGroupNames).length);
  for (const group of listed.payload.groups) {
    assert.equal(group.description, canonicalGroups.groups[group.name].description);
    assert.deepEqual(group.skills, canonicalGroups.groups[group.name].skills);
    assert.equal(group.skillCount, group.skills.length);
  }
  const detailed = await f.invoke(["groups", "frontend", "backend", "frontend", "--json"]);
  assert.equal(detailed.exitCode, 0, detailed.stderr);
  assert.deepEqual(detailed.payload.selectedGroups, ["frontend", "backend"]);
  assert.deepEqual(detailed.payload.skills, expectedUnion("frontend", "backend"));
  const text = await f.invoke(["groups", "backend"]);
  assert.equal(text.exitCode, 0, text.stderr);
  assert.ok(text.stdout.includes(`backend (${canonicalGroups.groups.backend.skills.length} skills)`));
  for (const name of expectedUnion("backend")) assert.ok(text.stdout.includes(name));
  const unsupported = await f.invoke(["groups", "--repo-root", path.join(f.directory, "absent"), "--json"]);
  assert.equal(unsupported.payload.code, "INVALID_COMMAND_FLAG");
  assert.equal(fs.existsSync(path.join(f.directory, "absent")), false);
  assert.deepEqual(snapshot(f.home), beforeHome);
  assert.deepEqual(snapshot(f.project), beforeProject);
});

test("the seven groups and priority tiers cover all 68 canonical skills", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(canonicalGroups.groups).map(([name, group]) => [name, group.skills.length])), {
    "software-development": 18,
    frontend: 15,
    backend: 12,
    "specs-and-documentation": 13,
    design: 7,
    "llm-tools": 8,
    gamedev: 29
  });
  assert.deepEqual(canonicalGroups.groups["software-development"].skills, expectedUnion("frontend", "backend"));
  const { A, B, C } = canonicalPriorities.tiers;
  assert.deepEqual([A.length, B.length, C.length], [21, 18, 29]);
  assert.deepEqual(C, canonicalGroups.groups.gamedev.skills);
  const registry = JSON.parse(fs.readFileSync(path.join(catalogRoot, "registry.json"), "utf8"));
  const allGroupSkills = new Set(Object.values(canonicalGroups.groups).flatMap((group) => group.skills));
  assert.equal(registry.skills.length, 68);
  assert.equal(allGroupSkills.size, 68);
  const allSkillNames = registry.skills.map((skill) => skill.name).sort();
  assert.deepEqual([...allGroupSkills].sort(), allSkillNames);
  assert.deepEqual([...A, ...B, ...C].sort(), allSkillNames);
});

test("skills lists canonical IDs and concise descriptions, supports group filters, and stays read-only", async (t) => {
  const f = await fixture(t);
  const originalRegistry = JSON.parse(fs.readFileSync(path.join(f.bundle, "registry.json"), "utf8"));
  const longDescription = `  ${"A deliberately long description with useful words ".repeat(8)}  `;
  originalRegistry.skills[0].description = longDescription;
  fs.writeFileSync(path.join(f.bundle, "registry.json"), JSON.stringify(originalRegistry));
  const beforeHome = snapshot(f.home);
  const beforeProject = snapshot(f.project);

  const listed = await f.invoke(["skills", "--json"]);
  assert.equal(listed.exitCode, 0, listed.stderr);
  assert.deepEqual(listed.payload.selectedGroups, []);
  assert.equal(listed.payload.skillCount, originalRegistry.skills.length);
  assert.deepEqual(listed.payload.skills.map((skill) => skill.name), originalRegistry.skills.map((skill) => skill.name));
  for (const skill of listed.payload.skills) {
    assert.deepEqual(skill.groups, expectedSkillGroups(skill.name));
    assert.ok(skill.description.length <= 160);
    assert.equal(skill.description, skill.description.trim().replace(/\s+/g, " "));
  }
  const summarized = listed.payload.skills[0].description;
  assert.ok(summarized.endsWith("…") || summarized.endsWith("..."));
  const summaryText = summarized.replace(/(?:…|\.\.\.)$/, "");
  assert.ok(longDescription.trim().replace(/\s+/g, " ").startsWith(summaryText));
  assert.match(longDescription.trim().replace(/\s+/g, " ").slice(summaryText.length), /^\s/);

  const text = await f.invoke(["skills", "backend"]);
  assert.equal(text.exitCode, 0, text.stderr);
  for (const skillName of expectedUnion("backend")) {
    const summary = listed.payload.skills.find((skill) => skill.name === skillName).description;
    assert.ok(text.stdout.includes(skillName));
    assert.ok(text.stdout.includes(summary));
  }

  const filtered = await f.invoke(["skills", "design", "backend", "design", "--json"]);
  assert.equal(filtered.exitCode, 0, filtered.stderr);
  assert.deepEqual(filtered.payload.selectedGroups, ["design", "backend"]);
  const selectedNames = new Set(expectedUnion("design", "backend"));
  const expectedNames = f.registry.skills.filter((skill) => selectedNames.has(skill.name)).map((skill) => skill.name);
  assert.deepEqual(filtered.payload.skills.map((skill) => skill.name), expectedNames);
  assert.equal(filtered.payload.skillCount, expectedNames.length);
  const unknownGroup = await f.invoke(["skills", "missing", "--json"]);
  assert.equal(unknownGroup.exitCode, 1);
  assert.equal(unknownGroup.payload.code, "UNKNOWN_SKILL_GROUP");
  assert.deepEqual(snapshot(f.home), beforeHome);
  assert.deepEqual(snapshot(f.project), beforeProject);
});

test("fresh init installs Tier A and reruns preserve selected or all tracking", async (t) => {
  const f = await fixture(t);
  const gitInit = childProcess.spawnSync("git", ["init"], { cwd: f.project, encoding: "utf8" });
  if (gitInit.error) throw gitInit.error;
  assert.equal(gitInit.status, 0, gitInit.stderr);
  for (const [key, value] of [["user.email", "test@example.com"], ["user.name", "Test Runner"]]) {
    const result = childProcess.spawnSync("git", ["config", key, value], { cwd: f.project, encoding: "utf8" });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, result.stderr);
  }

  const tierANames = canonicalPriorities.tiers.A;
  const initialized = await f.invoke(["init", "--json"]);
  assert.equal(initialized.exitCode, 0, initialized.stderr);
  assert.deepEqual(fs.readdirSync(path.join(f.project, ".agents/skills")).sort(), [...tierANames].sort());
  let config = JSON.parse(fs.readFileSync(path.join(f.project, ".agents/vasir.json"), "utf8"));
  assert.equal(config.tracking.mode, "selected");
  assert.deepEqual(config.tracking.skillNames, [...tierANames].sort((a, b) => a.localeCompare(b)));

  const frontendNames = expectedUnion("frontend");
  const expandedNames = [...new Set([...tierANames, ...frontendNames])];
  const expanded = await f.invoke(["add", "--group", "frontend", "--json"]);
  assert.equal(expanded.exitCode, 0, expanded.stderr);
  assert.deepEqual(expanded.payload.installedSkills, frontendNames.filter(name => !tierANames.includes(name)));
  assert.deepEqual(expanded.payload.unchangedSkills, frontendNames.filter(name => tierANames.includes(name)));
  assertInstalledBytes(f, expandedNames);
  f.writePriorities({ schemaVersion: 1, tiers: { A: [f.registry.skills[0].name], B: [], C: [] } });
  const selectedRerun = await f.invoke(["init", "--json"]);
  assert.equal(selectedRerun.exitCode, 0, selectedRerun.stderr);
  config = JSON.parse(fs.readFileSync(path.join(f.project, ".agents/vasir.json"), "utf8"));
  assert.equal(config.tracking.mode, "selected");
  assert.deepEqual(config.tracking.skillNames, [...expandedNames].sort((a, b) => a.localeCompare(b)));
  assert.deepEqual(fs.readdirSync(path.join(f.project, ".agents/skills")).sort(), [...expandedNames].sort());

  const all = await f.invoke(["add", "all", "--json"]);
  assert.equal(all.exitCode, 0, all.stderr);
  const allNames = f.registry.skills.map((skill) => skill.name);
  assert.deepEqual(all.payload.installedSkills, allNames.filter(name => !expandedNames.includes(name)));
  assert.deepEqual(all.payload.unchangedSkills, allNames.filter(name => expandedNames.includes(name)));
  const allRerun = await f.invoke(["init", "--json"]);
  assert.equal(allRerun.exitCode, 0, allRerun.stderr);
  config = JSON.parse(fs.readFileSync(path.join(f.project, ".agents/vasir.json"), "utf8"));
  assert.equal(config.tracking.mode, "all");
  assert.deepEqual(fs.readdirSync(path.join(f.project, ".agents/skills")).sort(), [...allNames].sort());
});

test("fresh repo init validates priorities before installing project files", async (t) => {
  const f = await fixture(t);
  const [skillName] = canonicalPriorities.tiers.A;
  const validTiers = { A: [skillName], B: [], C: [] };
  for (const invalid of [
    { schemaVersion: 2, tiers: validTiers },
    { schemaVersion: 1, tiers: { A: [skillName], B: [] } },
    { schemaVersion: 1, tiers: { ...validTiers, D: [] } },
    { schemaVersion: 1, tiers: { ...validTiers, A: [] } },
    { schemaVersion: 1, tiers: { ...validTiers, A: [skillName, skillName] } },
    { schemaVersion: 1, tiers: { ...validTiers, B: [skillName] } },
    { schemaVersion: 1, tiers: { ...validTiers, C: ["missing-skill"] } },
    { schemaVersion: 1, tiers: { ...validTiers, A: ["Noncanonical"] } }
  ]) {
    f.writePriorities(invalid);
    const result = await f.invoke(["init", "--repo-root", f.project, "--json"]);
    assert.equal(result.exitCode, 1);
    assert.equal(result.payload.code, "INVALID_SKILL_PRIORITIES", result.stderr);
    assert.deepEqual(snapshot(f.project), {});
  }

  const prioritiesFile = path.join(f.bundle, "skill-priorities.json");
  fs.writeFileSync(prioritiesFile, "{broken");
  assert.equal((await f.invoke(["init", "--repo-root", f.project, "--json"])).payload.code, "INVALID_SKILL_PRIORITIES");
  fs.unlinkSync(prioritiesFile);
  assert.equal((await f.invoke(["init", "--repo-root", f.project, "--json"])).payload.code, "INVALID_SKILL_PRIORITIES");

  const cacheOnly = await f.invoke(["init", "--json"]);
  assert.equal(cacheOnly.exitCode, 0, cacheOnly.stderr);
  assert.equal(cacheOnly.payload.projectInitialized, false);
  assert.ok(fs.existsSync(path.join(f.home, ".agents/vasir/registry.json")));
  assert.deepEqual(snapshot(f.project), {});
});

test("backend plus frontend installs the exact byte-preserving union and tracks a concrete snapshot", async (t) => {
  const f = await fixture(t);
  const result = await f.invoke(["add", "--group", "backend", "--group", "frontend", "--agents-profile", "frontend", "--json"]);
  assert.equal(result.exitCode, 0, result.stderr);
  assert.deepEqual(result.payload.selectedGroups, ["backend", "frontend"]);
  assert.deepEqual(result.payload.installedSkills, expectedUnion("backend", "frontend"));
  assert.equal(result.payload.agentsProfile, "frontend");
  assert.equal(result.payload.agentsProfileSource, "flag");
  assert.equal(result.payload.wroteAgentsFile, true);
  assert.equal(result.payload.wroteClaudeFile, true);
  assertInstalledBytes(f, expectedUnion("backend", "frontend"));
  const config = JSON.parse(fs.readFileSync(path.join(f.project, ".agents/vasir.json")));
  assert.equal(config.tracking.mode, "selected");
  assert.deepEqual(config.tracking.skillNames, expectedUnion("backend", "frontend").sort((a, b) => a.localeCompare(b)));
  assert.equal("groups" in config.tracking, false);
});

test("gamedev installs all 29 pending bundles including whitepaper and nested reference bytes", async (t) => {
  const f = await fixture(t);
  const names = expectedUnion("gamedev");
  const metadata = JSON.parse(fs.readFileSync(path.join(packageRoot, "registry/review-metadata.json"), "utf8"));
  assert.equal(names.length, 29);
  assert.deepEqual([...names].sort(), metadata.skills.filter((skill) => skill.group === "gamedev" && skill.reviewStatus === "pending").map((skill) => skill.canonicalId).sort());
  const result = await f.invoke(["add", "--group", "gamedev", "--json"]);
  assert.equal(result.exitCode, 0, result.stderr);
  assert.deepEqual(result.payload.selectedGroups, ["gamedev"]);
  assert.deepEqual(result.payload.installedSkills, names);
  assertInstalledBytes(f, names);
  assertGamedevAssets(f);
  const config = JSON.parse(fs.readFileSync(path.join(f.project, ".agents/vasir.json")));
  assert.equal(config.tracking.mode, "selected");
  assert.deepEqual(config.tracking.skillNames, [...names].sort((a, b) => a.localeCompare(b)));
  const updated = await f.invoke(["update", "--json"]);
  assert.equal(updated.exitCode, 0, updated.stderr);
  assert.equal(updated.payload.unchangedSkills.length, names.length);
  assertInstalledBytes(f, names);
});

test("backend, frontend, and gamedev install the exact deduplicated union with preserved bundle bytes", async (t) => {
  const f = await fixture(t);
  const names = expectedUnion("backend", "frontend", "gamedev");
  const result = await f.invoke(["add", "--group", "backend", "--group", "frontend", "--group", "gamedev", "--group", "gamedev", "whitepaper-analyze-mmo-whitepaper", "--json"]);
  assert.equal(result.exitCode, 0, result.stderr);
  assert.deepEqual(result.payload.selectedGroups, ["backend", "frontend", "gamedev"]);
  assert.deepEqual(result.payload.installedSkills, names);
  assert.equal(names.length, 47);
  assertInstalledBytes(f, names);
  assertGamedevAssets(f);
  const config = JSON.parse(fs.readFileSync(path.join(f.project, ".agents/vasir.json")));
  assert.equal(config.tracking.mode, "selected");
  assert.deepEqual(config.tracking.skillNames, [...names].sort((a, b) => a.localeCompare(b)));
});

test("overlap, repeated groups, and interleaved individual skills deduplicate in argument order", async (t) => {
  const f = await fixture(t);
  const [a, b, c] = f.registry.skills.map((entry) => entry.name);
  f.writeGroups({ schemaVersion: 1, groups: {
    backend: { description: "Backend", skills: [a, b] },
    frontend: { description: "Frontend", skills: [b, c] }
  } });
  const listed = await f.invoke(["groups", "--json"]);
  assert.deepEqual(listed.payload.skills, [a, b, c]);
  assert.equal(listed.payload.groups[0].skillCount, 2);
  const result = await f.invoke(["add", c, "--group", "backend", a, "--group", "frontend", "--group", "backend", "--json"]);
  assert.equal(result.exitCode, 0, result.stderr);
  assert.deepEqual(result.payload.selectedGroups, ["backend", "frontend"]);
  assert.deepEqual(result.payload.installedSkills, [c, a, b]);
  assertInstalledBytes(f, [a, b, c]);
});

for (const [tier, argument, count] of [["A", "a", 21], ["B", "B", 18], ["C", "c", 29]]) {
  test(`tier ${tier} installs its ${count} exact skill bundles`, async (t) => {
    const f = await fixture(t);
    const names = canonicalPriorities.tiers[tier];
    const result = await f.invoke(["add", "--tier", argument, "--json"]);
    assert.equal(result.exitCode, 0, result.stderr);
    assert.deepEqual(result.payload.selectedTiers, [tier]);
    assert.deepEqual(result.payload.selectedGroups, []);
    assert.equal(result.payload.installedSkills.length, count);
    assert.deepEqual(result.payload.installedSkills, names);
    assertInstalledBytes(f, names);
    const config = JSON.parse(fs.readFileSync(path.join(f.project, ".agents/vasir.json")));
    assert.deepEqual(config.tracking, {
      mode: "selected",
      skillNames: [...names].sort((left, right) => left.localeCompare(right))
    });
  });
}

test("tier add uses the effective override and deduplicates mixed selectors in argument order", async (t) => {
  const f = await fixture(t);
  const override = path.join(f.directory, "override");
  fs.cpSync(path.join(f.bundle, "templates"), path.join(override, "templates"), { recursive: true });
  const skills = f.registry.skills.slice(0, 5);
  const [first, second, third, fourth, fifth] = skills.map((entry) => entry.name);
  fs.writeFileSync(path.join(override, "registry.json"), JSON.stringify({ ...f.registry, skills }));
  for (const entry of skills) {
    fs.cpSync(path.join(f.bundle, entry.path), path.join(override, entry.path), { recursive: true });
  }
  const prioritiesPath = path.join(override, "skill-priorities.json");
  const writePriorities = (tiers) => fs.writeFileSync(prioritiesPath, JSON.stringify({ schemaVersion: 1, tiers }));
  fs.writeFileSync(path.join(override, "skill-groups.json"), JSON.stringify({ schemaVersion: 1, groups: {
    mixed: { description: "Mixed skills", skills: [third, fourth] }
  } }));
  const options = { repositoryUrl: pathToFileURL(override).href };
  writePriorities({ A: [first], B: [second, third], C: ["missing-skill"] });
  const invalid = await f.invoke(["add", "--tier", "B", "--json"], options);
  assert.equal(invalid.payload.code, "INVALID_SKILL_PRIORITIES", invalid.stderr);
  assert.match(invalid.payload.message, /effective catalog/);
  assert.deepEqual(snapshot(f.home), {});
  assert.deepEqual(snapshot(f.project), {});

  writePriorities({ A: [first], B: [second, third], C: [] });
  const result = await f.invoke([
    "add", fifth, "--tier", "b", "--group", "mixed", "--tier", "C", "--tier", "A", "--tier", "B", second, "--json"
  ], options);
  assert.equal(result.exitCode, 0, result.stderr);
  assert.deepEqual(result.payload.selectedTiers, ["B", "C", "A"]);
  assert.deepEqual(result.payload.selectedGroups, ["mixed"]);
  assert.deepEqual(result.payload.installedSkills, [fifth, second, third, fourth, first]);
  assertInstalledBytes(f, [first, second, third, fourth, fifth]);
});

test("invalid and empty tier selections fail before cache or project mutation", async (t) => {
  const f = await fixture(t);
  f.writePriorities({ schemaVersion: 1, tiers: { A: [f.registry.skills[0].name], B: [], C: [] } });
  for (const [args, code] of [
    [["add", "--tier"], "TIER_FLAG_VALUE_REQUIRED"],
    [["add", "--tier", "D"], "UNKNOWN_SKILL_TIER"],
    [["add", "--tier", "B,C"], "UNKNOWN_SKILL_TIER"],
    [["add", "ALL", "--tier", "A"], "ALL_SKILLS_REQUEST_CONFLICT"],
    [["init", "--tier", "A"], "INVALID_COMMAND_FLAG"],
    [["remove", "--tier", "A"], "INVALID_COMMAND_FLAG"],
    [["groups", "--tier", "A"], "INVALID_COMMAND_FLAG"],
    [["add", "--tier=B"], "UNKNOWN_FLAG"],
    [["add", "--tier", "B", "--tier", "c"], "SKILL_NAME_REQUIRED"]
  ]) {
    const result = await f.invoke([...args, "--json"]);
    assert.equal(result.exitCode, 1, args.join(" "));
    assert.equal(result.payload.code, code, result.stderr);
    assert.equal(result.stdout, "");
    assert.ok(result.payload.suggestion);
    assert.deepEqual(snapshot(f.home), {});
    assert.deepEqual(snapshot(f.project), {});
  }
  fs.writeFileSync(path.join(f.bundle, "skill-priorities.json"), "{broken");
  const malformed = await f.invoke(["add", "--tier", "A", "--json"]);
  assert.equal(malformed.payload.code, "INVALID_SKILL_PRIORITIES", malformed.stderr);
  assert.deepEqual(snapshot(f.home), {});
  assert.deepEqual(snapshot(f.project), {});
});

for (const [args, code] of [
  [["add", "--group"], "GROUP_FLAG_VALUE_REQUIRED"],
  [["add", "--group", "--json"], "GROUP_FLAG_VALUE_REQUIRED"],
  [["add", "--group", "missing"], "UNKNOWN_SKILL_GROUP"],
  [["groups", "missing"], "UNKNOWN_SKILL_GROUP"],
  [["add", "--group", "backend,frontend"], "UNKNOWN_SKILL_GROUP"],
  [["add", "--group", "Backend"], "UNKNOWN_SKILL_GROUP"],
  [["add", "--group", "backend", "missing-skill"], "UNKNOWN_SKILL"],
  [["add", "all", "--group", "backend"], "ALL_SKILLS_REQUEST_CONFLICT"],
  [["remove", "--group", "backend"], "INVALID_COMMAND_FLAG"],
  [["init", "--group", "backend"], "INVALID_COMMAND_FLAG"],
  [["groups", "--group", "backend"], "INVALID_COMMAND_FLAG"],
  [["add", "--group=backend"], "UNKNOWN_FLAG"]
]) {
  test(`invalid selection ${args.join(" ")} fails before mutation`, async (t) => {
    const f = await fixture(t);
    const result = await f.invoke([...args.filter((arg) => arg !== "--json"), "--json"]);
    assert.equal(result.exitCode, 1);
    assert.equal(result.payload.code, code, result.stderr);
    assert.ok(result.payload.suggestion);
    assert.deepEqual(snapshot(f.project), {});
    assert.deepEqual(snapshot(f.home), {});
  });
}

test("malformed group files and unknown registry references fail read-only", async (t) => {
  const f = await fixture(t);
  for (const invalid of [null, { schemaVersion: 2, groups: {} }, { schemaVersion: 1, groups: [] },
    { schemaVersion: 1, groups: {} },
    { schemaVersion: 1, groups: { Backend: { description: "bad name", skills: [f.registry.skills[0].name] } } },
    { schemaVersion: 1, groups: { backend: { description: "", skills: [f.registry.skills[0].name] } } },
    { schemaVersion: 1, groups: { backend: { description: "Empty", skills: [] } } },
    { schemaVersion: 1, groups: { backend: { description: "Wrong type", skills: [12] } } },
    { schemaVersion: 1, groups: { backend: { description: "Unknown", skills: ["missing-skill"] } } },
    { schemaVersion: 1, unexpected: true, groups: canonicalGroups.groups },
    { schemaVersion: 1, groups: { all: { description: "Reserved", skills: [f.registry.skills[0].name] } } },
    { schemaVersion: 1, groups: { backend: { description: "Extra field", skills: [f.registry.skills[0].name], unexpected: true } } },
    { schemaVersion: 1, groups: { backend: { description: "Duplicate", skills: [f.registry.skills[0].name, f.registry.skills[0].name] } } }
  ]) {
    f.writeGroups(invalid);
    for (const args of [["groups", "--json"], ["add", "--group", "backend", "--json"]]) {
      const result = await f.invoke(args);
      assert.equal(result.payload.code, "INVALID_SKILL_GROUPS", result.stderr);
    }
  }
  fs.writeFileSync(path.join(f.bundle, "skill-groups.json"), "{broken");
  assert.equal((await f.invoke(["groups", "--json"])).payload.code, "INVALID_SKILL_GROUPS");
  fs.unlinkSync(path.join(f.bundle, "skill-groups.json"));
  assert.equal((await f.invoke(["groups", "--json"])).payload.code, "INVALID_SKILL_GROUPS");
  assert.deepEqual(snapshot(f.project), {});
  assert.deepEqual(snapshot(f.home), {});
});

test("group definitions validate against the effective local catalog override", async (t) => {
  const f = await fixture(t);
  const override = path.join(f.directory, "override");
  fs.mkdirSync(override);
  fs.mkdirSync(path.join(override, "templates"));
  fs.mkdirSync(path.join(override, ".agents/skills"), { recursive: true });
  fs.writeFileSync(path.join(override, "registry.json"), JSON.stringify({ ...f.registry, skills: [] }));
  for (const args of [["groups", "--json"], ["add", "--group", "backend", "--json"]]) {
    const result = await f.invoke(args, { repositoryUrl: pathToFileURL(override).href });
    assert.equal(result.payload.code, "INVALID_SKILL_GROUPS", result.stderr);
    assert.match(result.payload.message, /effective catalog/);
  }
  assert.deepEqual(snapshot(f.project), {});
  assert.deepEqual(snapshot(f.home), {});
});

test("plain individual add and add all retain installation and tracking behavior", async (t) => {
  const f = await fixture(t);
  const name = f.registry.skills[0].name;
  const individual = await f.invoke(["add", name, "--json"]);
  assert.equal(individual.exitCode, 0, individual.stderr);
  assert.deepEqual(individual.payload.installedSkills, [name]);
  assert.deepEqual(individual.payload.selectedGroups, []);
  assert.deepEqual(individual.payload.selectedTiers, []);
  const duplicates = await f.invoke(["add", name, name, "--replace", "--json"]);
  assert.equal(duplicates.payload.code, "DUPLICATE_SKILL_REQUEST");
  const all = await f.invoke(["add", "all", "--replace", "--json"]);
  assert.equal(all.exitCode, 0, all.stderr);
  assert.deepEqual(all.payload.installedSkills, f.registry.skills.map((entry) => entry.name));
  const config = JSON.parse(fs.readFileSync(path.join(f.project, ".agents/vasir.json")));
  assert.equal(config.tracking.mode, "all");
  assertInstalledBytes(f, f.registry.skills.map((entry) => entry.name));
});

test("tier refresh retains other installed skills and rejects unsafe replacements", async (t) => {
  const f = await fixture(t);
  const [name] = canonicalPriorities.tiers.B;
  const target = path.join(f.project, ".agents/skills", name, "SKILL.md");
  const addTier = ["add", "--tier", "B", "--json"];
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, "Untracked local skill\n");
  const untracked = snapshot(f.project);
  const blockedUntracked = await f.invoke([...addTier, "--replace"]);
  assert.equal(blockedUntracked.payload.code, "PROJECT_SKILL_UNTRACKED", blockedUntracked.stderr);
  assert.deepEqual(snapshot(f.project), untracked);
  fs.unlinkSync(target);
  fs.rmdirSync(path.dirname(target));

  const all = await f.invoke(["add", "all", "--json"]);
  assert.equal(all.exitCode, 0, all.stderr);
  const repeated = await f.invoke(addTier);
  assert.equal(repeated.exitCode, 0, repeated.stderr);
  assert.deepEqual(repeated.payload.unchangedSkills, canonicalPriorities.tiers.B);
  assert.deepEqual(repeated.payload.installedSkills, []);
  const refreshed = await f.invoke([...addTier, "--replace"]);
  assert.equal(refreshed.exitCode, 0, refreshed.stderr);
  assert.deepEqual(refreshed.payload.replacedSkills, canonicalPriorities.tiers.B);
  const allNames = f.registry.skills.map((entry) => entry.name);
  assertInstalledBytes(f, allNames);
  const config = JSON.parse(fs.readFileSync(path.join(f.project, ".agents/vasir.json")));
  assert.deepEqual(config.tracking, {
    mode: "selected",
    skillNames: [...allNames].sort((left, right) => left.localeCompare(right))
  });

  fs.appendFileSync(target, "\nLocal customization\n");
  const modified = snapshot(f.project);
  const blockedModified = await f.invoke([...addTier, "--replace"]);
  assert.equal(blockedModified.payload.code, "PROJECT_SKILL_MODIFIED", blockedModified.stderr);
  assert.deepEqual(snapshot(f.project), modified);
});

test("repeated group add preserves safeguards and safe refresh preserves AGENTS and model choices", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.invoke(["add", "--group", "backend", "--json"])).exitCode, 0);
  const configPath = path.join(f.project, ".agents/vasir.json");
  const config = JSON.parse(fs.readFileSync(configPath));
  config.agents = { ...config.agents, modelRouting: { codex: { execution: { model: "gpt-6.1-sol", reasoningEffort: "high" } } } };
  // Use the established model-routing shape as normalized by the implementation.
  const { readProjectConfig } = await import(pathToFileURL(path.join(f.bundle, "cli/project-config.js")));
  const { buildProjectPaths } = await import(pathToFileURL(path.join(f.bundle, "cli/path-layout.js")));
  fs.writeFileSync(configPath, JSON.stringify(config));
  const expectedConfig = readProjectConfig({ projectPaths: buildProjectPaths({ currentWorkingDirectory: f.project }) });
  const agentsBytes = fs.readFileSync(path.join(f.project, "AGENTS.md"));
  const before = snapshot(path.join(f.project, ".agents/skills"));
  const repeated = await f.invoke(["add", "--group", "backend", "--json"]);
  assert.equal(repeated.exitCode, 0, repeated.stderr);
  assert.deepEqual(repeated.payload.unchangedSkills, expectedUnion("backend"));
  assert.deepEqual(repeated.payload.installedSkills, []);
  assert.deepEqual(snapshot(path.join(f.project, ".agents/skills")), before);
  const replaced = await f.invoke(["add", "--group", "backend", "--replace", "--json"]);
  assert.equal(replaced.exitCode, 0, replaced.stderr);
  assert.deepEqual(replaced.payload.replacedSkills, expectedUnion("backend"));
  assert.deepEqual(fs.readFileSync(path.join(f.project, "AGENTS.md")), agentsBytes);
  assert.deepEqual(JSON.parse(fs.readFileSync(configPath)).agents, expectedConfig.agents);
  const target = path.join(f.project, ".agents/skills", expectedUnion("backend")[0], "SKILL.md");
  fs.appendFileSync(target, "\nLocal customization\n");
  const modified = snapshot(f.project);
  const overlap = await f.invoke(["add", "--group", "frontend", "--group", "backend", "--json"]);
  assert.equal(overlap.payload.code, "PROJECT_SKILL_MODIFIED");
  assert.deepEqual(snapshot(f.project), modified);
  const blocked = await f.invoke(["add", "--group", "backend", "--replace", "--json"]);
  assert.equal(blocked.payload.code, "PROJECT_SKILL_MODIFIED");
  assert.deepEqual(snapshot(f.project), modified);
});

test("update honors the group snapshot and refuses modified skills", async (t) => {
  const f = await fixture(t);
  const names = expectedUnion("backend");
  assert.equal((await f.invoke(["add", "--group", "backend", "--json"])).exitCode, 0);
  const extra = f.registry.skills.find((entry) => !names.includes(entry.name)).name;
  const expanded = structuredClone(canonicalGroups);
  expanded.groups.backend.skills.push(extra);
  f.writeGroups(expanded);
  const sourceSkill = path.join(f.bundle, ".agents/skills", names[0], "SKILL.md");
  fs.appendFileSync(sourceSkill, "\nUpdated managed fixture content\n");
  const result = await f.invoke(["update", "--json"]);
  assert.equal(result.exitCode, 0, result.stderr);
  assert.equal(result.payload.trackingMode, "selected");
  assert.ok(result.payload.updatedSkills.includes(names[0]));
  assert.equal(fs.existsSync(path.join(f.project, ".agents/skills", extra)), false);
  assertInstalledBytes(f, names);
  const target = path.join(f.project, ".agents/skills", names[0], "SKILL.md");
  fs.appendFileSync(target, "\nLocal user edit\n");
  const before = snapshot(f.project);
  const dryRun = await f.invoke(["update", "--dry-run", "--json"]);
  assert.equal(dryRun.exitCode, 0, dryRun.stderr);
  assert.ok(dryRun.payload.blockedSkills.some((skill) => skill.code === "PROJECT_SKILL_MODIFIED"));
  const blocked = await f.invoke(["update", "--json"]);
  assert.equal(blocked.payload.code, "PROJECT_SKILL_MODIFIED");
  assert.deepEqual(snapshot(f.project), before);
});
