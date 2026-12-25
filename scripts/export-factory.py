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
VERSION = "0.1.0-preview.11"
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
            r"description: ([A-Za-z][^\n:#]{0,1023})\nlicense: MIT\n---\n\n# ",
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--out", type=Path, help="existing output directory")
    mode.add_argument(
        "--well-known-public", type=Path, help="existing catalog public directory"
    )
    args = parser.parse_args()
    members = sources()
    data = build(members)
    if args.well_known_public:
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
