'use strict';

const fs = require('node:fs');
const { assertWithinCap } = require('./memory-layer');

/**
 * Encrypted scan history backed by the official Rizzbase Node SDK
 * (npm: rizzbase). Each history file is one sealed V1 .rizz project:
 * AES-256-GCM, passphrase-derived key, no account, no server.
 *
 * Rules this adapter follows:
 * - Official SDK only; the .rizz format is never hand-rolled here.
 * - The passphrase arrives from a prompt, lives in memory for the
 *   session, and is never written to disk or stored beside the file.
 *   There is no passphrase recovery — lose it, lose the history.
 * - Only the memory layer (aggregates) is stored, guarded against
 *   the SDK's 64 MiB whole-file cap before every write.
 * - One open per session: open/create once, batch writes through the
 *   same instance, then drop the reference.
 * - The SDK needs the Rizzbase engine binary installed separately
 *   (it never downloads one silently). If the engine is missing the
 *   SDK reports BINARY_UNAVAILABLE and the app says so plainly —
 *   scanning still works, history just stays in-session.
 */

const COLLECTION_NAME = 'scan-history';

class RizzHistory {
  /**
   * @param {string} filePath  Path of the .rizz history project.
   * @param {string} passphrase  Prompted from the user, memory-only.
   * @param {object} [deps]  Injection point for tests: { loadSdk }.
   */
  constructor(filePath, passphrase, deps = {}) {
    if (!filePath) throw new Error('A history file path is required.');
    if (!passphrase) throw new Error('A passphrase is required to open scan history.');
    this.filePath = filePath;
    this.passphrase = passphrase;
    this.loadSdk = deps.loadSdk || (() => require('rizzbase'));
    this.db = null;
    this.collectionId = null;
  }

  async open() {
    if (this.db) return this;
    const { Rizzbase } = this.loadSdk();
    const db = new Rizzbase(this.filePath, this.passphrase);
    if (fs.existsSync(this.filePath)) {
      await db.open();
    } else {
      await db.create('Rizzbase Storage — scan history');
    }
    const collections = await db.listCollections();
    const existing = collections.find((c) => c.name === COLLECTION_NAME);
    const collection = existing || (await db.createCollection(COLLECTION_NAME));
    this.db = db;
    this.collectionId = collection.id;
    return this;
  }

  /** Append one scan's memory layer. Returns the stored document id. */
  async appendScan(layer) {
    assertWithinCap(layer);
    await this.open();
    const id = `scan-${layer.scannedAt.replace(/[:.]/g, '-')}`;
    await this.db.createDocument(this.collectionId, id, layer);
    return id;
  }

  /** All stored memory layers, oldest first. */
  async listScans() {
    await this.open();
    const documents = await this.db.listDocuments(this.collectionId);
    return documents
      .map((doc) => doc.data)
      .sort((a, b) => String(a.scannedAt).localeCompare(String(b.scannedAt)));
  }

  async latestScan() {
    const scans = await this.listScans();
    return scans.length > 0 ? scans[scans.length - 1] : null;
  }

  /** Drop the passphrase and SDK instance. The file stays sealed. */
  close() {
    this.db = null;
    this.collectionId = null;
    this.passphrase = null;
  }
}

/** Turn SDK failures into a sentence a person can act on. */
function describeHistoryError(err) {
  switch (err && err.code) {
    case 'BINARY_UNAVAILABLE':
      return 'The Rizzbase engine is not installed yet, so encrypted history is unavailable. ' +
        'Install the engine from rizzbase.tech, then try again — scanning works without it.';
    case 'AUTHENTICATION_FAILED':
      return 'That passphrase did not open the history file. There is no recovery — check it and try again.';
    case 'HISTORY_TOO_LARGE':
      return err.message;
    default:
      return `Scan history unavailable: ${(err && err.message) || err}`;
  }
}

module.exports = { RizzHistory, describeHistoryError, COLLECTION_NAME };
