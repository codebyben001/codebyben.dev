# Safe storage

## Choose a destination

Save only on request with host permission. Use a confirmed private, project-scoped host note with conditional updates, or an approved local workspace directory outside version control. The host may use a remote model. Keep state in chat when privacy, exclusion from tracking or safe file operations are uncertain.

A first save can start with an absent directory. Check for authority and safe creation separately. For a chat-only request, return the handoff without probing writes. Distinguish a missing path, an unavailable safe operation and a confirmed refusal in the report.

For local storage use only `.codebyben/factory/<group>/g<number>.json` beneath the authorized workspace. Use an ignored location or one outside a repository. Leave ignore rules untouched. Accept only a full ASCII group match of `^[a-z][a-z0-9]{0,23}-[1-9][0-9]{0,5}$` with no whitespace. Use positive decimal generations without leading zeros. Reject imported paths and unsafe labels before lookup. Keep host IDs out of paths.

Check the workspace boundary and every component before reading or writing. Refuse traversal, symbolic or hard links, redirected directories, tracked files, unrelated contents and unsafe permissions. Require private, link-safe operations throughout. Create each new group exclusively. On collision reconcile the existing group or choose the next unused counter for genuinely separate work.

## Save a generation

Read the highest complete numeric generation and compare it with the version you started from. Check that the filename, group and generation match. For a new group start at 1. Publish one complete generation with a conditional note update or a private, exclusive temporary file followed by atomic publication without replacement in the same directory. Ordinary overwrite or unconditional rename is unsafe. Read back the committed contents and compare them with the intended generation.

If another writer wins, reread and reconcile before further changes. On a conflict, partial write, missing generation, denied access or unavailable primitive, stop dependent dispatch and return a safe handoff in chat. Preserve the last confirmed generation. Keep one authoritative ledger and mark any inline continuation unsaved.
