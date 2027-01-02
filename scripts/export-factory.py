"""Build the portable Factory preview locally. No build code enters the archive."""

import argparse
from contextlib import contextmanager
import hashlib
import io
import json
import os
from pathlib import Path
import re
import secrets
import stat
import sys
from zipfile import ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
VERSION = "0.1.0-preview.32"
CURRENT_ARCHIVE_DIGEST = "7a7aaf5403224591ee85da4bb79f0f90083aad8b616bcd160169df949bdb7e4a"
STABLE_VERSION = "0.1.0-preview.19"
HISTORIC_ARCHIVES = {
    "0.1.0-preview.31": "f9c83eca9f43241f611d810e3fbd6b11555b809e0d8b7223e662c7e262d4ef8c",
    "0.1.0-preview.30": "6211cc6a8aeaa10ceff93360a3318bdfe34987e4a4d6350971d2bf1b88917e32",
    "0.1.0-preview.29": "1e95c81ad4a0ec10468d962f37edac5bba6326e11a6078a656c093ea4d2c0fe5",
    "0.1.0-preview.28": "78e7b253a17ceb0c3e5c2a66d466d296207b33a567fcb43a3b97d0b6d721a9da",
    STABLE_VERSION: "0bfd507bc3538b6d268d5f4606db167c76299655f1b1300fb51dc3085668843b",
    "0.1.0-preview.20": "c5b954ceb77d0229b7883c19a2a2c1496599ffcd1597881e645d5e994abdd3b8",
    "0.1.0-preview.21": "a4584783e6650785464bd0d39964efe9f1bec6914f1597c858c7a3b4cc28d2e1",
    "0.1.0-preview.23": "67040f3d969a6bd19e45de0f6c65a1d51e3ba31bdd080f2b0a7763e0254395d4",
    "0.1.0-preview.24": "f9b978fc84ec725954db6cb8e702e53a4dbcf07e0dcdde7b3294034e2066443a",
    "0.1.0-preview.25": "bc83eff6411a01c3ce6b6510bd1fb83d73093c49f521b0caffdc91bc9732d93f",
    "0.1.0-preview.26": "5567aedfb186a84d300402c09cfc1f9f5f54ae13cde9cf58c6b1f824531adeaa",
    "0.1.0-preview.27": "c2eca9d6471c98d2a7846d8a4a9390cfc59d5e5a5a8a587b4029c6be439c295b",
}
ARCHIVE = f"codebyben-factory-{VERSION}.zip"
SKILLS = {
    "codebyben-factory": {"references/change.md", "references/evidence.md"},
    "codebyben-threads": {"references/dispatch.md"},
    "codebyben-checkpoint": {
        "references/storage.md",
        "references/reconcile.md",
        "references/ledger.md",
    },
}
FILES = {"README.md"} | {
    f"skills/{skill}/{member}"
    for skill, guides in SKILLS.items()
    for member in guides | {"SKILL.md"}
}
MAX_BYTES = 64 * 1024
# Even unquoted alphabetic words can become non-strings in YAML 1.1 or 1.2.
YAML_SCALARS = {"null", "true", "false", "y", "n", "yes", "no", "on", "off"}
PRIVATE_CONTENT = re.compile(
    r"file://|/(?:Users|home|tmp|private/var/folders)/|[A-Za-z]:[\\/](?:Users|Temp)[\\/]"
    r"|BEGIN [A-Z ]*PRIVATE KEY",
    re.IGNORECASE,
)


@contextmanager
def directory(path, parent=None):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)
    try:
        yield fd
    finally:
        os.close(fd)


def read_text(folder, name):
    fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=folder)
    with os.fdopen(fd, "rb") as source:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            raise ValueError(f"expected a regular file with one link: {name}")
        data = source.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES or b"\0" in data or not data.strip():
        raise ValueError(f"empty, binary or oversized input: {name}")
    text = data.decode("utf-8")
    if PRIVATE_CONTENT.search(text):
        raise ValueError(f"potential private material in {name}")
    return data


def collect(folder, prefix, members):
    # Compare every directory before descending. Open children relative to
    # their checked parent, never via paths read from Markdown.
    expected = {name[len(prefix) :].split("/")[0] for name in FILES if name.startswith(prefix)}
    if set(os.listdir(folder)) != expected:
        raise ValueError(f"unexpected or missing files in {prefix or 'factory'}")
    for item in sorted(expected):
        path = prefix + item
        if path in FILES:
            members[path] = read_text(folder, item)
        else:
            with directory(item, folder) as child:
                collect(child, path + "/", members)


def validate_skills(members):
    for skill, guides in SKILLS.items():
        prefix = f"skills/{skill}/"
        body = members[prefix + "SKILL.md"].decode()
        # This package uses a deliberately small, single-line YAML subset.
        header = re.match(
            r"---\nname: ([a-z0-9]+(?:-[a-z0-9]+)*)\n"
            r"description: ([A-Za-z][^\n:#]{0,1023})\nlicense: MIT\n"
            r'(?:metadata:\n  version: "(\d+\.\d+\.\d+-preview\.\d+)"\n)?---\n\n# ',
            body,
        )
        if not header or header[1] != skill or len(skill) > 64:
            raise ValueError(f"invalid skill frontmatter: {skill}")
        description = header[2]
        if not description.isprintable() or description.strip().lower() in YAML_SCALARS:
            raise ValueError(f"expected a plain text description: {skill}")
        for member in guides | {"SKILL.md"}:
            text = members[prefix + member].decode()
            links = set(re.findall(r"\]\(([^)]*)\)", text))
            if links != (guides if member == "SKILL.md" else set()):
                raise ValueError(f"missing or unexpected guide link: {skill}/{member}")
            if re.search(r"https?://|\b(?:npx|npm install)\b", text):
                raise ValueError(f"external dependency in {skill}/{member}")


def sources():
    members = {}
    with directory(ROOT) as root:
        members["LICENSE"] = read_text(root, "LICENSE")
        with directory("product", root) as product, directory("factory", product) as factory:
            collect(factory, "", members)
    validate_skills(members)
    for skill in SKILLS:
        body = members[f"skills/{skill}/SKILL.md"].decode()
        if f'\nmetadata:\n  version: "{VERSION}"\n---\n' not in body or f"\n\nFactory {VERSION}\n\n" not in body:
            raise ValueError(f"expected release {VERSION} in {skill}")
    return members


def build(members):
    buffer = io.BytesIO()
    with ZipFile(buffer, "w") as archive:
        for path in sorted(members):
            entry = ZipInfo(path, (2020, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, members[path])
    with ZipFile(buffer) as archive:
        if archive.namelist() != sorted(members):
            raise ValueError("unexpected archive layout")
        for path, data in members.items():
            if archive.read(path) != data:
                raise ValueError(f"archive mismatch: {path}")
    return buffer.getvalue()


def write_archive(folder, data):
    # A short write or a competing export must leave the final name untouched.
    temporary = f".factory-{secrets.token_hex(12)}.tmp"
    fd = os.open(temporary, os.O_CREAT | os.O_EXCL | os.O_RDWR, 0o600, dir_fd=folder)
    try:
        with os.fdopen(fd, "w+b") as output:
            output.write(data)
            output.seek(0)
            if output.read() != data:
                raise ValueError("incomplete archive write")
        os.link(temporary, ARCHIVE, src_dir_fd=folder, dst_dir_fd=folder, follow_symlinks=False)
    finally:
        os.unlink(temporary, dir_fd=folder)



def discovery_members(members):
    """The Vercel well-known index exposes exactly the reviewed skill files."""
    output = {}
    entries = []
    for skill, guides in sorted(SKILLS.items()):
        files = sorted(guides | {"SKILL.md"})
        prefix = f"skills/{skill}/"
        # sources() has already validated this exact frontmatter and all
        # guide links. Do not copy the packaged README, license or other files.
        description = members[prefix + "SKILL.md"].decode().splitlines()[2][len("description: ") :]
        entries.append({"name": skill, "description": description, "files": files})
        for name in files:
            output[f"{skill}/{name}"] = members[prefix + name]
    output["index.json"] = (json.dumps({"skills": entries}, indent=2) + "\n").encode()
    return output


def ensure_directory(folder, name):
    try:
        os.mkdir(name, dir_fd=folder)
    except FileExistsError:
        pass


def check_discovery_tree(folder, prefix, members):
    # A previous generation may be incomplete but never contain extra or
    # nonregular entries. Refuse unreviewed output rather than publishing it.
    expected = {name[len(prefix) :].split("/")[0] for name in members if name.startswith(prefix)}
    actual = set(os.listdir(folder))
    if actual - expected:
        raise ValueError(f"unexpected Factory discovery file in {prefix or 'skills'}")
    for item in sorted(actual):
        path = prefix + item
        if path in members:
            info = os.stat(item, dir_fd=folder, follow_symlinks=False)
            if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
                raise ValueError(f"invalid Factory discovery output: {path}")
        else:
            with directory(item, folder) as child:
                check_discovery_tree(child, path + "/", members)


def replace_discovery_file(folder, name, data):
    temporary = f".factory-{secrets.token_hex(12)}.tmp"
    fd = os.open(temporary, os.O_CREAT | os.O_EXCL | os.O_RDWR, 0o644, dir_fd=folder)
    try:
        with os.fdopen(fd, "w+b") as output:
            output.write(data)
            output.seek(0)
            if output.read() != data:
                raise ValueError("incomplete discovery write")
        os.replace(temporary, name, src_dir_fd=folder, dst_dir_fd=folder)
    finally:
        try:
            os.unlink(temporary, dir_fd=folder)
        except FileNotFoundError:
            pass


def write_discovery_tree(folder, prefix, members):
    expected = {name[len(prefix) :].split("/")[0] for name in members if name.startswith(prefix)}
    # Publish the index last, after all listed files are in place.
    for item in sorted(expected, key=lambda name: (name == "index.json", name)):
        path = prefix + item
        if path in members:
            replace_discovery_file(folder, item, members[path])
        else:
            ensure_directory(folder, item)
            with directory(item, folder) as child:
                write_discovery_tree(child, path + "/", members)


def write_discovery(public_folder, members, archive_bytes):
    # The static discovery provider and manual package are one release.
    # A source change without a matching versioned archive fails closed.
    fd = os.open(ARCHIVE, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=public_folder)
    with os.fdopen(fd, "rb") as published:
        info = os.fstat(published.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            raise ValueError("expected regular versioned Factory archive")
        if published.read(len(archive_bytes) + 1) != archive_bytes:
            raise ValueError("versioned Factory archive does not match discovery inputs")
    output = discovery_members(members)
    ensure_directory(public_folder, ".well-known")
    with directory(".well-known", public_folder) as well_known:
        ensure_directory(well_known, "skills")
        with directory("skills", well_known) as folder:
            check_discovery_tree(folder, "", output)
            write_discovery_tree(folder, "", output)
    return len(output)


def immutable_members(members, version=VERSION):
    """Version-scoped V2 transport; the stable V1 index is not changed."""
    output = {}
    entries = []
    for entry in json.loads(discovery_members(members)["index.json"])["skills"]:
        name = entry["name"]
        prefix = f"skills/{name}/"
        artifact = f"artifacts/{name}.zip"
        data = build({path: members[prefix + path] for path in entry["files"]})
        output[artifact] = data
        entries.append({
            "name": name,
            "description": entry["description"],
            "type": "archive",
            "url": f"/versions/{version}/{artifact}",
            "digest": "sha256:" + hashlib.sha256(data).hexdigest(),
        })
    output[".well-known/agent-skills/index.json"] = (
        json.dumps({
            "$schema": "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
            "skills": entries,
        }, indent=2) + "\n"
    ).encode()
    return output


def verify_immutable_tree(folder, prefix, members, complete=False):
    check_discovery_tree(folder, prefix, members)
    expected = {name[len(prefix):].split("/")[0] for name in members if name.startswith(prefix)}
    if complete and set(os.listdir(folder)) != expected:
        raise ValueError(f"incomplete immutable Factory transport: {prefix}")
    # Refuse changes to existing versioned bytes before producing any new files.
    for item in sorted(os.listdir(folder)):
        path = prefix + item
        if path in members:
            fd = os.open(item, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=folder)
            with os.fdopen(fd, "rb") as source:
                info = os.fstat(source.fileno())
                if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1
                        or source.read(len(members[path]) + 1) != members[path]):
                    raise ValueError(f"immutable Factory transport mismatch: {path}")
        else:
            with directory(item, folder) as child:
                verify_immutable_tree(child, path + "/", members, complete)


def append_immutable_tree(folder, prefix, members):
    expected = {name[len(prefix):].split("/")[0] for name in members if name.startswith(prefix)}
    # Artifacts precede their scoped index. Never replace a used versioned URL.
    for item in sorted(expected, key=lambda name: (name == ".well-known", name)):
        path = prefix + item
        if path in members:
            if item in os.listdir(folder):
                continue
            temporary = f".factory-{secrets.token_hex(12)}.tmp"
            fd = os.open(temporary, os.O_CREAT | os.O_EXCL | os.O_RDWR, 0o644, dir_fd=folder)
            try:
                with os.fdopen(fd, "w+b") as target:
                    target.write(members[path])
                    target.seek(0)
                    if target.read() != members[path]:
                        raise ValueError("incomplete immutable transport write")
                os.link(temporary, item, src_dir_fd=folder, dst_dir_fd=folder, follow_symlinks=False)
            finally:
                os.unlink(temporary, dir_fd=folder)
        else:
            ensure_directory(folder, item)
            with directory(item, folder) as child:
                append_immutable_tree(child, path + "/", members)


def write_immutable_transport(public_folder, members, archive_bytes):
    # Same exact source guard as the existing V1 export, without touching V1.
    fd = os.open(ARCHIVE, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=public_folder)
    with os.fdopen(fd, "rb") as published:
        info = os.fstat(published.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1
                or published.read(len(archive_bytes) + 1) != archive_bytes):
            raise ValueError("versioned Factory archive does not match transport inputs")
    output = immutable_members(members)
    ensure_directory(public_folder, "versions")
    with directory("versions", public_folder) as versions:
        ensure_directory(versions, VERSION)
        with directory(VERSION, versions) as current:
            verify_immutable_tree(current, "", output)
            append_immutable_tree(current, "", output)
            verify_immutable_tree(current, "", output, complete=True)
    return len(output)

def write_preferred_transport(public_folder, members, archive_bytes):
    # Stage two never creates or repairs the scoped artifacts or stable V1.
    # Require the complete exact stage one bytes before publishing the root.
    fd = os.open(ARCHIVE, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=public_folder)
    with os.fdopen(fd, "rb") as published:
        info = os.fstat(published.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1
                or published.read(len(archive_bytes) + 1) != archive_bytes):
            raise ValueError("versioned Factory archive does not match transport inputs")
    output = immutable_members(members)
    with directory("versions", public_folder) as versions, directory(VERSION, versions) as current:
        verify_immutable_tree(current, "", output, complete=True)
    pointer = {"index.json": output[".well-known/agent-skills/index.json"]}
    with directory(".well-known", public_folder) as well_known:
        with directory("skills", well_known) as legacy:
            verify_immutable_tree(legacy, "", discovery_members(members), complete=True)
        ensure_directory(well_known, "agent-skills")
        with directory("agent-skills", well_known) as preferred:
            # First promotion only. Existing identical output is idempotent.
            # Refuse a different descriptor; a future version switch is a separate gate.
            verify_immutable_tree(preferred, "", pointer)
            append_immutable_tree(preferred, "", pointer)
            verify_immutable_tree(preferred, "", pointer, complete=True)
    return len(pointer)


def read_release_archive(folder, name, maximum):
    fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=folder)
    with os.fdopen(fd, "rb") as source:
        info = os.fstat(source.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            raise ValueError(f"expected regular versioned Factory archive: {name}")
        data = source.read(maximum + 1)
    if len(data) > maximum:
        raise ValueError(f"oversized Factory archive: {name}")
    return data


def verify_catalog_public(public_folder, members, archive_bytes):
    # A catalog rebuild verifies—not rewrites—the published default and every
    # retained immutable scope. Current source and the current scoped archive
    # must also agree; do not silently repair a missing or changed public file.
    if hashlib.sha256(archive_bytes).hexdigest() != CURRENT_ARCHIVE_DIGEST:
        raise ValueError(f"published Factory source archive mismatch: {ARCHIVE}")
    if read_release_archive(public_folder, ARCHIVE, len(archive_bytes)) != archive_bytes:
        raise ValueError("versioned Factory archive does not match transport inputs")
    with directory("versions", public_folder) as versions:
        with directory(VERSION, versions) as current:
            verify_immutable_tree(current, "", immutable_members(members), complete=True)
        for version, digest in HISTORIC_ARCHIVES.items():
            name = f"codebyben-factory-{version}.zip"
            data = read_release_archive(public_folder, name, 1024 * 1024)
            if hashlib.sha256(data).hexdigest() != digest:
                raise ValueError(f"historic Factory archive mismatch: {name}")
            with ZipFile(io.BytesIO(data)) as archive:
                if archive.namelist() != sorted(FILES | {"LICENSE"}):
                    raise ValueError(f"historic Factory archive layout mismatch: {name}")
                historic = {path: archive.read(path) for path in archive.namelist()}
            validate_skills(historic)
            transport = immutable_members(historic, version)
            with directory(version, versions) as scope:
                verify_immutable_tree(scope, "", transport, complete=True)
            if version == STABLE_VERSION:
                with directory(".well-known", public_folder) as well_known:
                    with directory("skills", well_known) as legacy:
                        verify_immutable_tree(legacy, "", discovery_members(historic), complete=True)
                    with directory("agent-skills", well_known) as preferred:
                        pointer = {"index.json": transport[".well-known/agent-skills/index.json"]}
                        verify_immutable_tree(preferred, "", pointer, complete=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--out", type=Path, help="existing output directory")
    mode.add_argument(
        "--well-known-public", type=Path, help="existing catalog public directory"
    )
    mode.add_argument("--verify-catalog-public", type=Path, help="verify current and historical catalog transport without writing")
    mode.add_argument("--immutable-public", type=Path, help="existing catalog public directory; append V2 scope only")
    mode.add_argument("--preferred-v2-public", type=Path, help="existing catalog public directory; promote already-staged exact V2 only")
    args = parser.parse_args()
    members = sources()
    data = build(members)
    if args.verify_catalog_public:
        with directory(args.verify_catalog_public) as folder:
            verify_catalog_public(folder, members, data)
        print(f"Factory catalog transport verified: default {STABLE_VERSION}, scoped {VERSION}")
    elif args.preferred_v2_public:
        with directory(args.preferred_v2_public) as folder:
            count = write_preferred_transport(folder, members, data)
        print(f"Factory preferred V2 discovery: {count} descriptor matches staged {ARCHIVE}")
    elif args.immutable_public:
        with directory(args.immutable_public) as folder:
            count = write_immutable_transport(folder, members, data)
        print(f"Factory immutable transport: {count} files match {ARCHIVE}")
    elif args.well_known_public:
        with directory(args.well_known_public) as folder:
            count = write_discovery(folder, members, data)
        print(f"Factory discovery: {count} files match {ARCHIVE}")
    else:
        with directory(args.out) as folder:
            write_archive(folder, data)
        print(f"{args.out / ARCHIVE}  {len(members)} files  {len(data)} bytes")
        print(f"SHA256 {hashlib.sha256(data).hexdigest()}")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as error:
        sys.exit(f"Factory export failed: {error}")
