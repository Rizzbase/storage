# Rizzbase Storage

Built by Tochukwu.

Rizzbase Storage is an experimental tool for seeing what is taking space on your computer and understanding how that space changes over time.

Scan a folder or drive, see the biggest folders and files in a clear visual map, save the scan history inside an encrypted Rizzbase file, compare growth since the last scan, and prepare a safe cleanup plan before anything is deleted.

Plain treemap viewers already exist and do that job well. This build is about the part they don't give you: **memory**. What grew since last week? Which caches keep coming back? What can safely be removed — and what should never be touched?

## Status

Public proof build, developed in the open. **First proof due Sunday, 27 December 2026.** Nothing here is a finished release yet.

Working on the `proof-v1` branch:

- Read-only scanner: folder sizes sorted by size, file-type breakdown, largest files. Survives access-denied folders and skips symlinks/junctions instead of following them.
- Squarified treemap with drill-down, plus a size-sorted folder tree.
- Growth diff between scans: new, grown, shrunk and deleted, biggest movers first.
- Cleanup plan in three buckets — safe to remove, review first, never touch. **Proposal only: the app deletes and moves nothing on its own.**
- Encrypted scan history via the official [Rizzbase Node SDK](https://www.rizzbase.tech/sdks/): only aggregates are stored (totals, top folders, growth, plan summary) in a sealed `.rizz` project, guarded against the SDK's 64 MiB limit. Your passphrase is prompted, kept in memory for the session, never stored — and cannot be recovered if lost.

Still to come before the proof: quarantine folder with undo log for approved cleanup, a real-drive Windows test, and packaging.

## Run it

Requires Node.js 20 or newer.

```sh
npm install
npm start
```

Scan history additionally needs the Rizzbase engine installed separately — the SDK never downloads it silently. Without the engine the app still scans and diffs in-session; it will tell you plainly that history is unavailable. See [rizzbase.tech](https://rizzbase.tech) for engine installation.

Run the tests (synthetic drive, no real files touched):

```sh
npm test
```

## Safety

- Scanning only reads. Cleanup planning only proposes.
- System files and locations (`.dll`, `.sys`, Windows and Program Files folders) are classified never-touch.
- Scan history never leaves the machine: one encrypted `.rizz` file, no account, no server.

## Built with Rizzbase

Build your backend. Own your database.

The database that never phones home.

Learn more at https://rizzbase.tech
