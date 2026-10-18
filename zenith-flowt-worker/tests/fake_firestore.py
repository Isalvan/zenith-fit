"""
Fake de Firestore con transacciones reales por etapas (staged mutations),
prevención de escrituras antes del commit, soporte de versionado y barreras concurrentes.
"""

from typing import Dict, Any, Optional
import copy


class FakeSnap:
    def __init__(self, exists: bool, data: Optional[dict] = None, doc_id: str = ""):
        self.exists = exists
        self.id = doc_id
        self._data = copy.deepcopy(data) if data is not None else None

    def to_dict(self) -> Optional[dict]:
        return copy.deepcopy(self._data) if self._data is not None else None


class FakeDocRef:
    def __init__(self, doc_id: str, collection_name: str, db_store: dict):
        self.id = doc_id
        self.collection_name = collection_name
        self.db_store = db_store

    def collection(self, name: str):
        return FakeCollection(f"{self.collection_name}/{self.id}/{name}", self.db_store)

    def get(self, transaction=None) -> FakeSnap:
        if transaction is not None:
            return transaction.get(self)
        col = self.db_store.get(self.collection_name, {})
        if self.id in col:
            return FakeSnap(True, col[self.id], self.id)
        return FakeSnap(False, None, self.id)

    def set(self, data: dict, transaction=None):
        if transaction is not None:
            transaction.set(self, data)
        else:
            col = self.db_store.setdefault(self.collection_name, {})
            col[self.id] = copy.deepcopy(data)

    def update(self, data: dict, transaction=None):
        if transaction is not None:
            transaction.update(self, data)
        else:
            col = self.db_store.setdefault(self.collection_name, {})
            if self.id not in col:
                raise KeyError(f"Document {self.id} does not exist for update")
            col[self.id].update(copy.deepcopy(data))

    def delete(self, transaction=None):
        if transaction is not None:
            transaction.delete(self)
        else:
            col = self.db_store.get(self.collection_name, {})
            col.pop(self.id, None)



class FakeCollection:
    def __init__(self, name: str, db_store: dict):
        self.name = name
        self.db_store = db_store

    def document(self, doc_id: Optional[str] = None) -> FakeDocRef:
        col = self.db_store.setdefault(self.name, {})
        if not doc_id:
            doc_id = f"auto_id_{len(col) + 1}"
        return FakeDocRef(doc_id, self.name, self.db_store)

    def where(self, filter=None, **kwargs):
        return FakeQuery(self.name, self.db_store, filter)

    def stream(self):
        docs = []
        col = self.db_store.get(self.name, {})
        for doc_id, data in col.items():
            docs.append(FakeSnap(True, data, doc_id))
        return docs


class FakeQuery:
    def __init__(self, collection_name: str, db_store: dict, filter_obj=None):
        self.collection_name = collection_name
        self.db_store = db_store
        self.filter_obj = filter_obj

    def where(self, filter=None, **kwargs):
        if filter:
            self.filter_obj = filter
        return self

    def limit(self, count: int):
        return self

    def stream(self):
        col = self.db_store.get(self.collection_name, {})
        results = []
        for doc_id, data in col.items():
            if self.filter_obj is not None:
                field = getattr(self.filter_obj, "field_path", None) or getattr(self.filter_obj, "_field_path", None)
                val = getattr(self.filter_obj, "value", None) or getattr(self.filter_obj, "_value", None)
                if field:
                    if data.get(field) != val:
                        continue
            results.append(FakeSnap(True, data, doc_id))
        return results


class StagedTransaction:
    """
    Transacción de prueba que acumula las operaciones en un staging buffer.
    No aplica escrituras al db_store principal hasta que se llama a _commit().
    """
    def __init__(self, db_store: dict):
        self.db_store = db_store
        self._staged_writes = []
        self._read_only = False
        self.id = f"fake_tx_{id(self)}"
        self._id = self.id
        self._max_attempts = 5
        self.reads_count = 0
        self.writes_count = 0
        self.commits_count = 0

    def get(self, ref):
        if isinstance(ref, FakeQuery):
            snapshots = ref.stream()
            self.reads_count += len(snapshots)
            return snapshots
        self.reads_count += 1
        for op, col_name, doc_id, data in reversed(self._staged_writes):
            if col_name == ref.collection_name and doc_id == ref.id:
                if op == 'delete':
                    return FakeSnap(False, None, ref.id)
                return FakeSnap(True, data, doc_id)
        col = self.db_store.get(ref.collection_name, {})
        if ref.id in col:
            return FakeSnap(True, col[ref.id], ref.id)
        return FakeSnap(False, None, ref.id)


    def set(self, ref: FakeDocRef, data: dict):
        self.writes_count += 1
        self._staged_writes.append(('set', ref.collection_name, ref.id, copy.deepcopy(data)))

    def update(self, ref: FakeDocRef, data: dict):
        self.writes_count += 1
        current = None
        for op, col_name, doc_id, staged_data in reversed(self._staged_writes):
            if col_name == ref.collection_name and doc_id == ref.id:
                current = copy.deepcopy(staged_data)
                break
        if current is None:
            col = self.db_store.get(ref.collection_name, {})
            current = copy.deepcopy(col.get(ref.id, {}))
        current.update(copy.deepcopy(data))
        self._staged_writes.append(('set', ref.collection_name, ref.id, current))

    def delete(self, ref: FakeDocRef):
        self.writes_count += 1
        self._staged_writes.append(('delete', ref.collection_name, ref.id, None))

    def _clean_up(self):
        pass

    def _begin(self, retry_id=None):
        pass

    def _rollback(self):
        self._staged_writes.clear()

    def _commit(self):
        for op, col_name, doc_id, data in self._staged_writes:
            col = self.db_store.setdefault(col_name, {})
            if op == 'delete':
                col.pop(doc_id, None)
            else:
                col[doc_id] = copy.deepcopy(data)
        self.commits_count += 1
        self._staged_writes.clear()



class FakeBatch:
    """Lote mínimo con escrituras diferidas y commit atómico."""
    def __init__(self, db):
        self.db = db
        self.writes = []

    def set(self, ref, data):
        self.writes.append((ref, copy.deepcopy(data)))

    def commit(self):
        if self.db.fail_writes:
            raise RuntimeError("Escritura de prueba rechazada")
        if len(self.writes) > 400:
            raise ValueError("Lote demasiado grande")
        for ref, data in self.writes:
            ref.set(data)
        self.db.writes_count += len(self.writes)
        self.db.batch_sizes.append(len(self.writes))
        self.writes.clear()


class FakeFirestoreDB:
    def __init__(self):
        self.store = {}
        self.writes_count = 0
        self.batch_sizes = []
        self.fail_writes = False

    def batch(self):
        return FakeBatch(self)

    def collection(self, name: str) -> FakeCollection:
        return FakeCollection(name, self.store)

    def transaction(self) -> StagedTransaction:
        return StagedTransaction(self.store)
