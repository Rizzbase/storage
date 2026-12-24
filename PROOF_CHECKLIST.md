# Sunday proof checklist

Proof target: Sunday, 27 December 2026. Branch: proof-v1. Main stays untouched until the proof is reviewed.

## Safety rule for the whole proof

Scanning reads only. The cleanup plan proposes only. Nothing in this proof deletes, moves, or renames a user file. Quarantine and undo work comes after the proof, as its own reviewed step.

## Exact Windows run, in order

1. Install Node.js 20 or newer and the Rizzbase engine. Confirm the engine is reachable from a fresh terminal before opening the app. If history reports the engine is missing, stop and fix the engine path first; do not fake the history step.
2. Install dependencies and run the test suite. Record the full pass count in the proof notes.
3. Start the app and scan one real folder with known contents first, not a whole drive. Check the total, file count, largest folders, largest files, and skipped entry count against what Windows shows.
4. Unlock encrypted history with a passphrase chosen for the proof. Save that scan to history and record the saved confirmation.
5. Change one thing inside the scanned folder in a controlled way, for example add one large test file created only for the proof. Rescan the same folder and confirm the growth view names the change with the right direction and size.
6. Save the second scan to history.
7. Close the app completely. Reopen it, unlock history with the same passphrase, and confirm both saved scans are still there with the latest time and folder label shown.
8. Try one wrong passphrase after locking. It must fail plainly and must not create a second history or damage the sealed file. Unlock again with the right passphrase to prove the file still opens.
9. Scan a larger real location, ideally a drive root if time and machine allow. Record scan duration, file count, total size, and skipped entries. Access denied entries must be counted, not crash the scan.
10. Open the cleanup plan on screen. Confirm safe, review, and never touch groups render with totals, and state in the proof notes that nothing was deleted or moved.

## Evidence to capture

- Test output with pass count.
- Screenshot of the first real scan result.
- Screenshot of growth after the controlled change.
- Screenshot after close, reopen, and unlock showing saved scan count.
- Screenshot or exact message for the wrong passphrase failure.
- Screenshot of the cleanup plan.
- Short notes: Windows version, Node version, engine version, folder or drive scanned, scan duration, and any skipped entry count.

## Known limits to state honestly in the proof

- History stores aggregates only, not every file path, so cross session growth is folder level.
- The same folder name in two different places can look alike to history matching, so use one clear proof folder and say its full path in the notes, not only its label.
- Saving the same scan twice is not guarded yet, so save each proof scan once.
- A first unlock creates the history file with whatever passphrase is typed, so type it carefully and keep it recorded privately for the proof. There is no recovery.
- Whole drive scans keep file records in memory during the scan, so a very large drive may be slow. Report the real duration instead of hiding it.
- Cleanup labels are proposals for review. A log or old file is not automatically safe in every app, so the proof must not present the safe group as permission to delete.

## Pass bar

The proof passes when a real Windows scan, encrypted history save, controlled growth diff, close and reopen unlock, wrong passphrase failure, and cleanup plan display all work end to end with evidence above, and no user file was deleted or moved.
