"""Firestore en memoria con lo justo para probar la copia."""


class FakeSnap:
    def __init__(self, doc_id, data):
        self.id = doc_id
        self.exists = data is not None
        self._data = data

    def to_dict(self):
        return dict(self._data) if self._data is not None else None


class FakeDocument:
    def __init__(self, store, path, doc_id):
        self.store, self.path, self.id = store, path, doc_id

    def collection(self, name):
        return FakeCollection(self.store, f"{self.path}/{self.id}/{name}")

    def get(self):
        return FakeSnap(self.id, self.store.get(self.path, {}).get(self.id))

    def set(self, data):
        self.store.setdefault(self.path, {})[self.id] = dict(data)


class FakeCollection:
    def __init__(self, store, path):
        self.store, self.path = store, path

    def document(self, doc_id):
        return FakeDocument(self.store, self.path, doc_id)

    def stream(self):
        return [FakeSnap(doc_id, data) for doc_id, data in self.store.get(self.path, {}).items()]


class FakeFirestoreDB:
    def __init__(self):
        self.store = {}

    def collection(self, name):
        return FakeCollection(self.store, name)
