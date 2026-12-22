# Ollama log ownership during qualification

One worker admission can produce one private log ownership receipt. The worker
captures each active log from its file descriptor when it seals the file. It
verifies the file's identity across rotation and retains the identities of the
final active log and, when present, its rotated predecessor. The worker writes
the receipt under its existing lock in the parent of the log directory and
binds it to the service admission.

The worker publishes the child exit record before writing the log receipt.
Receipt publication failure leaves the child exit evidence available.

Qualification retirement verifies the worker's exit and released lock before
using the receipt. It resolves the two log paths from the admitted policy and
nonce, matches the current files to their recorded identities, and retains
the receipt with the phase closure evidence. A missing or replaced file
blocks cleanup when the receipt names it. Older workers' logs can still be
reclaimed when they match the original phase inventory.

The receipt leaves the log directory's two-file layout and the preparation
attempt directory's existing records intact.

## Qualification workspace ownership

The operator approved exclusive control of each disposable phase workspace
by its VM's qualification account, from exclusive creation through
retirement. Only the phase's owned processes use this workspace during the
phase. This makes the verified workspace inventory the ownership record for
files already present at closure. Borrowed inputs are established and checked
outside that workspace. Files that appear or change after the inventory
require separately verified phase evidence or block retirement.
