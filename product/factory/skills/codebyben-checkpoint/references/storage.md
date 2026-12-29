# Safe storage

## Choose a destination

Save only on request with host permission. Use a confirmed private, project-scoped host note with conditional updates, or an approved local workspace directory outside version control. The host may use a remote model. Keep state in chat when privacy, exclusion from tracking or safe file operations are uncertain.

A first save can start with an absent directory. Check for authority and safe creation separately. For a chat-only request, return the handoff without probing writes. Distinguish a missing path, an unavailable safe operation and a confirmed refusal in the report.

For local storage use only `.codebyben/factory/<group>/g<number>.json` beneath the authorized workspace. Use an ignored location or one outside a repository. Leave ignore rules untouched. Accept only a full ASCII group match of `^[a-z][a-z0-9]{0,23}-[1-9][0-9]{0,5}$` with no whitespace. Use positive decimal generations without leading zeros. Reject imported paths and unsafe labels before lookup. Keep host IDs out of paths.

## Read gate

Before reading any checkpoint bytes, verify the authorized workspace, group and generation. For a host note verify the selected project's private note and read authority. For local storage check the physical workspace boundary and that the checkpoint is ignored and untracked or outside a repository. Verify ownership and owner-only permissions of the checkpoint directories and file. Traverse each component relative to its verified parent with no-follow directory handles or an equivalent link-safe primitive. Open the final candidate without following links or blocking on nonregular objects. Check that the handle is a regular file and matches the checked directory entry, then check owner, permissions and single link on that handle, then read bytes from the same verified handle. A path check after reading cannot satisfy this gate. Refuse traversal, symbolic or hard links, redirected directories, tracked files, unrelated contents and unsafe permissions. If the host cannot bind the read to the verified object, leave the bytes unread and use a confirmed private host note or redacted chat handoff.

Create each new group exclusively within the verified private directory. On collision reconcile the existing group or choose the next unused counter for genuinely separate work.

## Save a generation

Apply the Read gate to the highest complete numeric generation and compare it with the version you started from. Check that the filename, group and generation match. For a new group start at 1. Publish one complete generation with a conditional note update or a private, exclusive temporary file followed by atomic publication without replacement in the same verified directory. Bind temporary creation, publication and metadata checks to that directory handle or an equivalent bound primitive; never re-resolve the path after verification. If unavailable, fail closed. Ordinary overwrite or unconditional rename is unsafe. Read back the committed contents through the Read gate and compare them with the intended generation.

If a saved generation contains an incorrect claim, preserve its bytes and publish a corrected next generation through the same gate. In the new record identify the superseded generation, unsupported claim and correction; carry any unresolved required proof into gaps. Never silently rewrite or remove a published generation.

If another writer wins, reread and reconcile before further changes. On a conflict, partial write, missing generation, denied access or unavailable primitive, stop dependent dispatch and return a safe handoff in chat. Preserve the last confirmed generation. Keep one authoritative ledger and mark any inline continuation unsaved.
