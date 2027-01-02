#!/usr/bin/env python3
"""Read-only integrity gate for committed Review scopes and stable 2.0.0."""
import hashlib
import io
import json
import os
import stat
import sys
import zipfile

PINS = {
    "2.1.0-preview.4": "3d8728a243305bc5b61e4db0a411413ce783acca7760fb0d6b3371569fa20ef7",
    "2.1.0-preview.3": "5d4c3c5cfdfe1c488889bb601f091edc0ee19d0746f49e6eee1b4baaeb91d750",
    "2.1.0-preview.2": "221e6569ee4989d6efd905807bbe55e951b9c84eaaf7b6b0445d4dcccbf7501c",
    "2.1.0-preview.1": "d959f955e94e3d4e4a14082df6698cb21a5c6a1c9302275c729bbca2223ca0e3",
    "2.0.0": "a015d1ea28c387abc0626ec9234d15ad4f106a408f43284174ad18fb7d0483af",
    "2.0.1": "75df97c1a381e5f48ab2383f35b8acd4ac1c4090383908e145d93fe5c9456814",
}
STABLE_METADATA = {
    ".claude-plugin/marketplace.json": "c9dcb3aca7a2df75f579f2c3973700912f0f4daed21de1612fbf2b6af0e97047",
    ".agents/plugins/marketplace.json": "12b52b2c960656738b5f97c51aa07a781643e4e8a29c6533ca4c3ad8c3e8a3b5",
    "plugins/codebyben-skills/plugin.json": "ba1edb504188342b1d096db4472987df782ee025ec4935182f36684326adac30",
    "plugins/codebyben-skills/.claude-plugin/plugin.json": "39a7c36f357013bb17051fc6cc01457154618c493991cef768561b8cd37f2731",
    "plugins/codebyben-skills/.codex-plugin/plugin.json": "a001a0439b07412c3ea00c42774a909cb9b7189e5c966673304a7811342c2e09",
    "catalog/public/skills/plugin.json": "f649f8a8547462e684d3822e2e78d658686ce4714afac1c0145d9afa97513de9",
}
FILES = {
    "LICENSE", "SKILL.md",
    *("assets/" + name for name in (
        "compare.schema.json", "defaults.json", "handoff.schema.json", "inspect.schema.json",
        "plan.schema.json", "preferences.schema.json", "result.schema.json", "results.schema.json",
        "review.html", "review.schema.json", "verify.schema.json",
    )),
    *("references/" + name + ".md" for name in (
        "compare", "context", "contract", "customize", "inspect", "plan", "resume",
        "review", "verify", "visual",
    )),
}
SCOPE = "catalog/public/review/versions"
DESCRIPTOR = ".well-known/agent-skills/index.json"
SCOPE_FILES = {"manifest.json", "codebyben.zip", "artifacts/codebyben.zip", DESCRIPTOR}
LIMIT = 4 * 1024 * 1024
DIR_FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
FILE_FLAGS = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def open_dir(root, path):
    fd = os.dup(root)
    try:
        for part in path.split("/"):
            require(part not in ("", ".", ".."), "invalid directory component")
            child = os.open(part, DIR_FLAGS, dir_fd=fd)
            os.close(fd)
            fd = child
        return fd
    except BaseException:
        os.close(fd)
        raise


def read(root, path):
    parent, name = path.rsplit("/", 1) if "/" in path else ("", path)
    fd = open_dir(root, parent) if parent else os.dup(root)
    try:
        handle = os.open(name, FILE_FLAGS, dir_fd=fd)
        try:
            s = os.fstat(handle)
            require(stat.S_ISREG(s.st_mode) and s.st_nlink == 1, f"not a single-link regular file: {path}")
            require(s.st_size <= LIMIT, f"oversize file: {path}")
            with os.fdopen(os.dup(handle), "rb") as stream:
                data = stream.read(LIMIT + 1)
            require(len(data) == s.st_size and len(data) <= LIMIT, f"unstable file: {path}")
            return data
        finally:
            os.close(handle)
    finally:
        os.close(fd)


def exact_tree(root, path, expected_files):
    fd = open_dir(root, path)
    try:
        expected_dirs = {part for name in expected_files for part in [name.split("/")[0]] if "/" in name}
        expected_leaf = {name for name in expected_files if "/" not in name}
        require(set(os.listdir(fd)) == expected_dirs | expected_leaf, f"unexpected or missing member: {path}")
        for child in expected_leaf:
            read(fd, child)
        for child in expected_dirs:
            exact_tree(fd, child, {name.split("/", 1)[1] for name in expected_files if name.startswith(child + "/")})
    finally:
        os.close(fd)


def archive(data, prefix, files):
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        records = z.infolist()
        names = [entry.filename for entry in records]
        dirs = {prefix, prefix + "assets/", prefix + "references/"} if prefix else set()
        require(len(names) == len(set(names)) and set(names) == dirs | {prefix + f for f in files}, "archive member set mismatch")
        total = 0
        for entry in records:
            kind = stat.S_IFMT(entry.external_attr >> 16)
            require(entry.compress_type == zipfile.ZIP_STORED and not entry.flag_bits & 1, "unsupported archive encoding")
            if entry.filename in dirs:
                require(entry.is_dir() and entry.file_size == 0 and kind in (0, stat.S_IFDIR), "invalid directory member")
                continue
            require(not entry.is_dir() and kind in (0, stat.S_IFREG), "invalid file member")
            require(entry.file_size <= LIMIT, "oversize archive member")
            total += entry.file_size
            require(total <= LIMIT, "oversize archive payload")
            require(sha(z.read(entry)) == files[entry.filename[len(prefix):]], "archive payload mismatch")


def verify(root):
    # The complete portable archive is the immutable versioned source. Do not
    # compare new source to the old active canonical or regenerate either scope.
    exact_tree(root, "catalog/public/review", {"versions/" + version + "/" + name for version in PINS for name in SCOPE_FILES})
    # Preserve the old catalog builder's native package allowlist without
    # invoking its writer. An explicit distribution release can revise it.
    exact_tree(root, ".agents", {"plugins/marketplace.json"})
    exact_tree(root, ".claude-plugin", {"marketplace.json"})
    exact_tree(root, "skills", {"codebyben/" + name for name in FILES - {"LICENSE"}})
    plugin = {"LICENSE", "plugin.json", ".claude-plugin/plugin.json", ".codex-plugin/plugin.json"}
    plugin |= {"skills/codebyben/" + name for name in FILES - {"LICENSE"}}
    exact_tree(root, "plugins", {"codebyben-skills/" + name for name in plugin})
    for name in ("plugin.json", ".codex-plugin"):
        try:
            os.stat(name, dir_fd=root, follow_symlinks=False)
        except FileNotFoundError:
            continue
        raise ValueError("unexpected root plugin source: " + name)
    stable = None
    for version, pin in PINS.items():
        scope = SCOPE + "/" + version + "/"
        raw = read(root, scope + "manifest.json")
        require(sha(raw) == pin, "immutable Review manifest mismatch: " + version)
        manifest = json.loads(raw)
        files = manifest["files"]
        require(manifest["product"] == "codebyben-review" and manifest["version"] == version, "Review scope mismatch")
        expected_files = FILES | ({"assets/notes-v2.schema.json"} if version in {"2.1.0-preview.1", "2.1.0-preview.2", "2.1.0-preview.3", "2.1.0-preview.4"} else set())
        require(set(files) == expected_files, "Review payload member set mismatch")
        require(sha(json.dumps(files, sort_keys=True, separators=(",", ":")).encode()) == manifest["payloadTreeSha256"], "Review payload tree mismatch")
        portable = read(root, scope + "codebyben.zip")
        flat = read(root, scope + "artifacts/codebyben.zip")
        descriptor = read(root, scope + DESCRIPTOR)
        require(sha(portable) == manifest["portableSha256"], "Review portable archive mismatch")
        require(sha(flat) == manifest["transportSha256"], "Review flat archive mismatch")
        require(sha(descriptor) == manifest["descriptorSha256"], "Review descriptor mismatch")
        entries = json.loads(descriptor)["skills"]
        require(len(entries) == 1 and entries[0]["name"] == "codebyben" and entries[0]["type"] == "archive", "Review descriptor skill mismatch")
        require(entries[0]["url"] == "/review/versions/" + version + "/artifacts/codebyben.zip" and entries[0]["digest"] == "sha256:" + sha(flat), "Review descriptor transport mismatch")
        archive(portable, "codebyben/", files)
        archive(flat, "", files)
        if version == "2.0.0":
            stable = manifest
    require(sha(read(root, "catalog/public/codebyben.zip")) == stable["portableSha256"], "stable Review ZIP mismatch")
    files = stable["files"]
    for folder in ("product/codebyben", "skills/codebyben", "plugins/codebyben-skills/skills/codebyben", "catalog/public/skills/codebyben"):
        exact_tree(root, folder, FILES - {"LICENSE"})
        for name in FILES - {"LICENSE"}:
            require(sha(read(root, folder + "/" + name)) == files[name], "stable Review payload mismatch: " + folder + "/" + name)
    for path in ("LICENSE", "plugins/codebyben-skills/LICENSE"):
        require(sha(read(root, path)) == files["LICENSE"], "stable Review license mismatch")
    for path, digest in STABLE_METADATA.items():
        require(sha(read(root, path)) == digest, "stable Review metadata mismatch: " + path)


if __name__ == "__main__":
    try:
        root = os.open(sys.argv[1], DIR_FLAGS)
        try:
            verify(root)
        finally:
            os.close(root)
        print("Review scopes and stable distribution verified")
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as error:
        sys.exit("Review scope verification failed: " + str(error))
