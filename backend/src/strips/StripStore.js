// In-memory table of the current flight strips, merged from Flight Plan Records
// and Traffic Position Records. This is intentionally not persisted - Aurora is
// always the source of truth; on restart we simply re-request "#TR" and rebuild.
class StripStore {
  constructor() {
    this.strips = new Map();
  }

  knownCallsigns() {
    return Array.from(this.strips.keys());
  }

  get(callsign) {
    return this.strips.get(callsign);
  }

  all() {
    return Array.from(this.strips.values());
  }

  upsertFlightPlan(callsign, record) {
    const existing = this.strips.get(callsign) || { callsign };
    this.strips.set(callsign, { ...existing, ...record, callsign, lastUpdated: Date.now() });
  }

  // Returns true if any field actually changed, so callers can skip no-op broadcasts.
  upsertPosition(callsign, record) {
    const existing = this.strips.get(callsign);
    if (!existing) {
      this.strips.set(callsign, { callsign, ...record, lastUpdated: Date.now() });
      return true;
    }
    const changed = Object.keys(record).some((key) => String(existing[key]) !== String(record[key]));
    if (changed) {
      this.strips.set(callsign, { ...existing, ...record, lastUpdated: Date.now() });
    }
    return changed;
  }

  remove(callsign) {
    return this.strips.delete(callsign);
  }

  // Generic merge for fields Aurora has no command for at all (VAPP marker,
  // ground-handling status, runway/approach assignment, remembered transfer
  // frequency, ...). These never touch the Aurora connection - they ride
  // along on the same strip record purely as this tool's own local state,
  // synced to every connected iPad via the normal strips:update broadcast.
  patchLocal(callsign, patch) {
    const existing = this.strips.get(callsign);
    if (!existing) return null;
    const updated = { ...existing, ...patch, lastUpdated: Date.now() };
    this.strips.set(callsign, updated);
    return updated;
  }
}

module.exports = StripStore;
