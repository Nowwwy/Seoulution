"""In-memory journey store with revision checks (plan p.9: no database in the demo stage)."""
from __future__ import annotations

import time


def now_ms() -> int:
    return int(time.time() * 1000)


class MemoryTrips:
    def __init__(self):
        self.records: dict[str, dict] = {}

    def get(self, trip_id: str | None) -> dict | None:
        return self.records.get(trip_id) if trip_id else None

    def insert(self, trip: dict):
        self.records[trip['id']] = trip

    def replace(self, previous: dict, nxt: dict) -> bool:
        """Optimistic update: only succeeds if nobody replaced the journey in between."""
        if self.records.get(previous['id']) is not previous or previous['expires'] <= now_ms():
            return False
        self.records[previous['id']] = nxt
        return True

    def prune(self, now: int):
        for trip_id in [k for k, trip in self.records.items() if trip['expires'] <= now]:
            del self.records[trip_id]

    def count(self) -> int:
        return len(self.records)
